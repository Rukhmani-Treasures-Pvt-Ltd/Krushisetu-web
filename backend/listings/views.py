"""Crop listings API.

Public:  browse active listings (search, sort by best match / newest / price), open one, count a view,
         Sponsored rows (boosted listings, turns rotate every hour).
Farmers: create (multipart: fields + photos), edit, delete, list their own, price hint, test-mode boost,
         boost preview (where the listing would show with and without a boost), boost report
         (Algorithm 4: how often each boost was shown and opened).
Errors the app shows come back as {"code": "...", "detail": "..."} like the accounts API.
"""
import json
import re
from datetime import datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import BooleanField, Case, Count, F, Prefetch, Q, Value, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import User
from accounts.throttles import IpScopedThrottle
from accounts.views import error
from notifications import send as alerts
from buyers import interests

from . import impressions, nothing_found, suggest
from .models import BoostRun, Listing, ListingPhoto
from core.photos import PhotoError, process_photo
from .ranking import rank, score_listings
from .search import current_speller, filter_listings, item_key, parse_query
from .serializers import BoostSerializer, ListingBuyerSerializer, ListingSerializer, ListingWriteSerializer, PriceHintSerializer

VIEW_REPEAT_SECONDS = 6 * 60 * 60
# Words that say nothing about which crop it is (same list as the React price hint).
GENERIC_WORDS = {'fresh', 'organic', 'hybrid', 'premium', 'grade', 'red', 'green', 'golden', 'seed', 'local', 'desi', 'new', 'best'}


class IsFarmer(IsAuthenticated):
    message = 'Only farmer accounts can sell crops.'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.FARMER


class ListingPagination(PageNumberPagination):
    page_size = 24
    page_size_query_param = 'pageSize'
    max_page_size = 100


def with_details(queryset):
    return (
        queryset.select_related('owner')
        .prefetch_related(Prefetch('photos', queryset=ListingPhoto.objects.order_by('position', 'id')))
        .annotate(contact_count=Count('unlocks__buyer', distinct=True))
    )


def boosted_first(queryset):
    now = timezone.now()
    return queryset.annotate(
        boosted=Case(When(boosted_until__gt=now, then=Value(True)), default=Value(False), output_field=BooleanField())
    )


def serialize(listing, request):
    return ListingSerializer(listing, context={'request': request}).data


def reload(listing):
    return with_details(Listing.objects.filter(pk=listing.pk)).get()


class PhotoProblem(Exception):
    def __init__(self, code, detail):
        self.code = code
        self.detail = detail


def photo_plan(request, listing=None):
    """Works out the photo list from the upload.

    `newPhotos`: the uploaded files. `photoOrder` (optional, JSON): the final order, where each
    item is the id of a photo the listing already has, or "new" for the next uploaded file.
    Without photoOrder, existing photos stay first and new ones are added after them.
    Returns [(existing ListingPhoto or None, processed file or None), ...].
    """
    files = request.FILES.getlist('newPhotos')
    existing = {str(photo.id): photo for photo in listing.photos.all()} if listing else {}
    raw_order = request.data.get('photoOrder')
    if raw_order in (None, ''):
        if listing and not files:
            return None  # photos not touched
        order = list(existing) + ['new'] * len(files)
    else:
        try:
            order = [str(item) for item in json.loads(raw_order)]
        except (TypeError, ValueError):
            raise PhotoProblem('invalid', 'photoOrder must be a JSON list.')
    if order.count('new') != len(files):
        raise PhotoProblem('invalid', 'photoOrder does not match the uploaded photos.')
    kept = [item for item in order if item != 'new']
    if any(item not in existing for item in kept) or len(set(kept)) != len(kept):
        raise PhotoProblem('invalid', 'photoOrder has an unknown photo.')
    if not 1 <= len(order) <= settings.LISTING_MAX_PHOTOS:
        raise PhotoProblem('photo_count', f'Add between 1 and {settings.LISTING_MAX_PHOTOS} photos.')

    processed = iter([process_photo(upload) for upload in files])  # raises PhotoError
    return [(None, next(processed)) if item == 'new' else (existing[item], None) for item in order]


def save_photos(listing, plan):
    keep = {photo.id for photo, _ in plan if photo}
    listing.photos.exclude(id__in=keep).delete()
    for position, (photo, upload) in enumerate(plan):
        if photo:
            if photo.position != position:
                photo.position = position
                photo.save(update_fields=['position'])
        else:
            ListingPhoto.objects.create(listing=listing, image=upload, position=position)


def owned_listing(request, pk):
    return get_object_or_404(Listing.objects.exclude(status=Listing.Status.DELETED), pk=pk, owner=request.user)


class ListingListCreateView(APIView):
    """GET: active listings (newest, price or best match). POST (farmer, multipart): publish a listing."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]
    throttle_scope = 'listing_create'

    def get_permissions(self):
        return [AllowAny()] if self.request.method == 'GET' else [IsFarmer()]

    def get_throttles(self):
        return [ScopedRateThrottle()] if self.request.method == 'POST' else []

    def get(self, request):
        listings = with_details(boosted_first(Listing.objects.filter(status=Listing.Status.ACTIVE)))
        params = request.query_params

        category = params.get('category', '').strip()
        if category:
            listings = listings.filter(Q(group=category) | Q(category=category))
        if params.get('delivery') in ('1', 'true'):
            listings = listings.exclude(delivery=Listing.Delivery.PICKUP)
        # Algorithm 1: local names (kanda = onion) and, only when nothing matches, spelling fixes.
        query = parse_query(params.get('q', ''))
        found = filter_listings(listings, query)
        nothing, kind, related = False, None, []
        if not query.empty and not found.exists():
            fixed = parse_query(params.get('q', ''), current_speller())
            if fixed.corrected:
                query, found = fixed, filter_listings(listings, fixed)
            if not found.exists():
                # Algorithm 8: nothing matches every word -> any word, then the same category.
                nothing = True
                found, kind, related = nothing_found.fallback(listings, query, category)
                if params.get('page', '1') == '1':
                    nothing_found.record_gap(request, query, Listing.objects.filter(status=Listing.Status.ACTIVE))
        listings = found
        if (not query.empty or category) and params.get('page', '1') == '1':
            # Algorithm 5: a buyer's search (first page only, so paging does not count again).
            interests.record(request.user, 'search', query=query, category=category)
        if params.get('sort') == 'best':
            # Algorithm 2: score out of 100 (match, nearness to the viewer, freshness, quality, popularity),
            # plus Smart Boost bonus points for boosted listings (at most 3 per 12 results, marked sponsored).
            # Related listings (Algorithm 8) are ranked as browsing: they do not contain the words.
            ranking_query = parse_query('') if kind == 'related' else query
            listings = rank(listings, ranking_query, request.user if request.user.is_authenticated else None)
        else:
            # The buyer chose this order, so a boost does not change it.
            sort = {
                'price-low': ['price_per_quintal', '-created_at'],
                'price-high': ['-price_per_quintal', '-created_at'],
            }.get(params.get('sort'), ['-created_at'])
            listings = listings.order_by(*sort)

        paginator = ListingPagination()
        page = paginator.paginate_queryset(listings, request, view=self)
        if params.get('sort') == 'best' and page:
            # Algorithm 4: each listing the boost placed on this page counts as shown, at its place.
            first = paginator.page.start_index()
            impressions.count_shown(request, [(item, first + i) for i, item in enumerate(page) if getattr(item, 'sponsored', False)])
        response = paginator.get_paginated_response(ListingSerializer(page, many=True, context={'request': request}).data)
        if not query.empty:
            # correctedTo: the words actually searched when a typo was fixed ("tamato" -> "tomato").
            response.data['search'] = {'correctedTo': query.text if query.corrected else None, 'items': sorted(query.items)}
            if nothing:
                # Algorithm 8: what is shown instead (any | related | None) and the requirement to suggest.
                response.data['search'].update(
                    noExactMatch=True, fallback=kind, relatedTo=related,
                    requirement=nothing_found.requirement_draft(query, params.get('q', '')),
                )
        return response

    def post(self, request):
        form = ListingWriteSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            plan = photo_plan(request)
        except PhotoProblem as problem:
            return error(problem.code, problem.detail)
        except PhotoError as problem:
            return error(problem.code, problem.message)
        owner = request.user
        with transaction.atomic():
            listing = form.save(owner=owner, state=owner.state, district=owner.district)
            save_photos(listing, plan)
        alerts.listing_posted(listing)  # staff
        return Response(serialize(reload(listing), request), status=status.HTTP_201_CREATED)


class ListingDetailView(APIView):
    """GET: an active listing (or your own). PATCH/DELETE: your own listing."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        return [AllowAny()] if self.request.method == 'GET' else [IsFarmer()]

    def get(self, request, pk):
        visible = Q(status=Listing.Status.ACTIVE)
        if request.user.is_authenticated:
            visible |= Q(owner=request.user) & ~Q(status=Listing.Status.DELETED)
        listing = get_object_or_404(with_details(Listing.objects.filter(visible)), pk=pk)
        return Response(serialize(listing, request))

    def patch(self, request, pk):
        listing = owned_listing(request, pk)
        form = ListingWriteSerializer(listing, data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        try:
            plan = photo_plan(request, listing)
        except PhotoProblem as problem:
            return error(problem.code, problem.detail)
        except PhotoError as problem:
            return error(problem.code, problem.message)
        extra = {}
        if listing.status == Listing.Status.REJECTED:
            # Fixed after a rejection: it goes live again (staff can still reject it).
            extra = {'status': Listing.Status.ACTIVE, 'reject_reason': ''}
        with transaction.atomic():
            form.save(**extra)
            if plan is not None:
                save_photos(listing, plan)
        return Response(serialize(reload(listing), request))

    def delete(self, request, pk):
        listing = owned_listing(request, pk)
        now = timezone.now()
        with transaction.atomic():
            listing.status = Listing.Status.DELETED
            listing.boosted_until = None
            listing.save(update_fields=['status', 'boosted_until'])
            BoostRun.objects.filter(listing=listing, ends_at__gt=now).update(ends_at=now)  # the boost history ends here
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyListingsView(APIView):
    """The signed-in farmer's listings (every status except deleted), newest first."""

    permission_classes = [IsFarmer]

    def get(self, request):
        listings = list(
            with_details(Listing.objects.filter(owner=request.user).exclude(status=Listing.Status.DELETED))
            .prefetch_related(Prefetch('boost_runs', queryset=BoostRun.objects.order_by('-started_at', '-id')))[:200]
        )
        # Counts still waiting in Redis for each listing's latest run, read in one round trip.
        latest = [runs[0].id for runs in (list(listing.boost_runs.all()) for listing in listings) if runs]
        context = {'request': request, 'pending': impressions.pending(latest)}
        return Response(ListingSerializer(listings, many=True, context=context).data)


class ListingBuyersView(APIView):
    """GET: the buyers who got the farmer's number from this listing, newest first. Only for the
    farmer who owns it. Name, area and date only: a buyer's phone number is never sent."""

    permission_classes = [IsFarmer]

    def get(self, request, pk):
        from buyers.models import ContactUnlock  # buyers imports listings, so import here

        listing = get_object_or_404(Listing.objects.exclude(status=Listing.Status.DELETED), pk=pk, owner=request.user)
        latest = {}
        for unlock in ContactUnlock.objects.filter(listing=listing).select_related('buyer').order_by('-created_at'):
            latest.setdefault(unlock.buyer_id, unlock)  # one row per buyer, their latest unlock
        return Response(ListingBuyerSerializer(latest.values(), many=True, context={'request': request}).data)


class ListingViewView(APIView):
    """POST: count one view. Repeat views by the same person within 6 hours, and the owner's own, are not counted."""

    permission_classes = [AllowAny]
    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'listing_view'

    def post(self, request, pk):
        listing = get_object_or_404(Listing.objects.filter(status=Listing.Status.ACTIVE), pk=pk)
        user = request.user if request.user.is_authenticated else None
        counted = False
        if listing.owner_id != getattr(user, 'id', None):
            who = f'user:{user.id}' if user else f'ip:{IpScopedThrottle().get_ident(request)}'
            if cache.add(f'listing-view:{listing.pk}:{who}', 1, VIEW_REPEAT_SECONDS):
                Listing.objects.filter(pk=listing.pk).update(views=F('views') + 1)
                interests.record(user, 'open', category=listing.category, variety=listing.variety)  # Algorithm 5
                if listing.is_boosted:
                    # Algorithm 4: views during the boost, and opens from a sponsored card (the click rate).
                    changes = {'views': F('views') + 1}
                    if request.data.get('from') == 'sponsored':
                        changes['opened'] = F('opened') + 1
                    now = timezone.now()
                    BoostRun.objects.filter(listing=listing, started_at__lte=now, ends_at__gt=now).update(**changes)
                counted = True
        listing.refresh_from_db(fields=['views'])
        return Response({'views': listing.views, 'counted': counted})


def crop_words(text):
    return [re.sub(r'(es|s)$', '', word) for word in re.findall(r'[a-z]{3,}', (text or '').lower())]


class PriceHintView(APIView):
    """GET ?category=&variety=&unit=&exclude= -> {count, low, high, average} in ₹ per chosen unit."""

    permission_classes = [IsFarmer]

    def get(self, request):
        form = PriceHintSerializer(data=request.query_params)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        category = data['category']
        listings = Listing.objects.filter(status=Listing.Status.ACTIVE)
        if 'exclude' in data:
            listings = listings.exclude(pk=data['exclude'])

        if category in Listing.CROP_CATEGORIES:
            listings = listings.filter(category=category)
        else:
            words = [word for word in crop_words(data.get('variety')) if word not in GENERIC_WORDS]
            if not words:
                return Response({'count': 0})
            group = Listing.GROUPS[category]
            listings = listings.filter(group=group) if group else listings.filter(category=category)
            match = Q()
            for word in words:
                match |= Q(variety__icontains=word)
            listings = listings.filter(match)

        # The 500 newest matches are plenty for a hint.
        prices = list(listings.order_by('-created_at').values_list('price_per_quintal', flat=True)[:500])
        if not prices:
            return Response({'count': 0})
        per_unit = Listing.PER_QUINTAL[data['unit']]

        def to_unit(per_quintal):
            return int((Decimal(per_quintal) / per_unit).quantize(Decimal(1)))

        return Response({
            'count': len(prices),
            'low': to_unit(min(prices)),
            'high': to_unit(max(prices)),
            'average': to_unit(sum(prices) / len(prices)),
        })


class BoostView(APIView):
    """POST {plan} -> boosts your active listing. Test mode: no payment is taken yet."""

    permission_classes = [IsFarmer]

    def post(self, request, pk):
        listing = owned_listing(request, pk)
        form = BoostSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        if not settings.PAYMENTS_TEST_MODE:
            return error('test_mode_off', 'Online payment is not available yet.', status.HTTP_403_FORBIDDEN)
        if listing.status != Listing.Status.ACTIVE:
            return error('listing_not_active', 'Only live listings can be boosted.')
        plan = form.validated_data['plan']
        now = timezone.now()
        running = listing.is_boosted
        # A new plan adds its hours after the running boost, so the bonus never stops in between.
        until = (listing.boosted_until if running else now) + timedelta(hours=settings.BOOST_PLANS[plan])
        if until - now > timedelta(days=settings.BOOST_MAX_DAYS_AHEAD):
            return error('boost_too_long', f'A listing can be boosted at most {settings.BOOST_MAX_DAYS_AHEAD} days ahead.')
        crop = item_key(listing.category, listing.variety)
        others = Listing.objects.filter(owner=request.user, status=Listing.Status.ACTIVE, boosted_until__gt=now).exclude(pk=listing.pk)
        if any(item_key(other.category, other.variety) == crop for other in others):
            return error('boost_same_crop', 'You already have a boosted listing of this crop. Boost one listing per crop at a time.')
        hours = settings.BOOST_PLANS[plan]
        with transaction.atomic():
            # Extending keeps the same run (one report for the whole continuous boost); otherwise a new run.
            run = BoostRun.objects.select_for_update().filter(listing=listing, ends_at__gt=now).first() if running else None
            if run:
                run.ends_at, run.plan, run.hours_paid = until, plan, run.hours_paid + hours
                run.save(update_fields=['ends_at', 'plan', 'hours_paid'])
            else:
                BoostRun.objects.create(listing=listing, plan=plan, hours_paid=hours, started_at=now, ends_at=until)
            listing.boosted_until = until
            listing.boost_plan = plan
            listing.save(update_fields=['boosted_until', 'boost_plan'])
        alerts.boost_bought(listing, plan, until, test_mode=True)  # staff
        return Response(serialize(reload(listing), request))


class SuggestView(APIView):
    """GET ?q= -> {suggestions: [{kind, key, text, count, query, category?}]}: Algorithm 7, words to finish
    what the buyer is typing (crops in any language, categories, places, variety words), from an
    in-memory trie. A signed-in buyer's crops and categories (Algorithm 5) come first."""

    permission_classes = [AllowAny]
    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'listing_suggest'

    def get(self, request):
        typed = request.query_params.get('q', '')[:60]
        liked = None
        if interests.learns_from(request.user):
            liked = interests.top_interests(request.user, items=10, categories=5)
        return Response({'suggestions': suggest.suggest(typed, liked)})


class SponsoredListingsView(APIView):
    """GET ?category=&limit= -> boosted listings for the Sponsored rows, one per farmer.

    Ordered by score + Smart Boost bonus for this viewer, then rotated by one place every hour so every
    boosted farmer gets turns at the front (no longer just the newest four). Listings whose bonus is 0
    (price more than 50% above the market average) are left out."""

    permission_classes = [AllowAny]

    def get(self, request):
        try:
            limit = min(max(int(request.query_params.get('limit', 8)), 1), 24)
        except ValueError:
            limit = 8
        now = timezone.now()
        listings = with_details(boosted_first(Listing.objects.filter(status=Listing.Status.ACTIVE, boosted_until__gt=now)))
        category = request.query_params.get('category', '').strip()
        if category:
            listings = listings.filter(Q(group=category) | Q(category=category))
        viewer = request.user if request.user.is_authenticated else None
        best_per_farmer = {}
        for listing in score_listings(listings, parse_query(''), viewer):
            listing.final = listing.score + listing.bonus
            current = best_per_farmer.get(listing.owner_id)
            if listing.bonus > 0 and (current is None or listing.final > current.final):
                best_per_farmer[listing.owner_id] = listing
        ordered = sorted(best_per_farmer.values(), key=lambda l: (-l.final, -l.id))
        hour = int(now.timestamp() // 3600)
        if ordered:
            turn = hour % len(ordered)
            ordered = ordered[turn:] + ordered[:turn]
        for listing in ordered:
            listing.sponsored = True
        impressions.count_shown(request, [(listing, None) for listing in ordered[:limit]])  # Algorithm 4 (no place in a row)
        rotates_at = datetime.fromtimestamp((hour + 1) * 3600, tz=timezone.get_current_timezone())
        return Response({
            'results': ListingSerializer(ordered[:limit], many=True, context={'request': request}).data,
            'rotatesAt': rotates_at,
        })


class BoostPreviewView(APIView):
    """GET -> where your listing shows for buyers in its district who search its crop, without and with a boost,
    the Smart Boost factors, and tips that would make the boost stronger."""

    permission_classes = [IsFarmer]

    def get(self, request, pk):
        listing = owned_listing(request, pk)
        if listing.status != Listing.Status.ACTIVE:
            return error('listing_not_active', 'Only live listings can be boosted.')
        crop = item_key(listing.category, listing.variety)
        query = parse_query(crop)
        buyer = SimpleNamespace(state=listing.state, district=listing.district)  # a nearby buyer
        pool = filter_listings(with_details(boosted_first(Listing.objects.filter(status=Listing.Status.ACTIVE))), query)

        def place_of(ranked):
            return next((i + 1 for i, item in enumerate(ranked) if item.id == listing.id), None)

        without = rank(pool, query, buyer, boosted={listing.id: False})
        with_boost = rank(pool, query, buyer, boosted={listing.id: True})
        me = next((item for item in with_boost if item.id == listing.id), None)
        if me is None:
            return error('no_preview', 'Could not work out a preview for this listing.')

        per_unit = Listing.PER_QUINTAL[listing.unit]
        average = me.market['average']
        above = round((float(listing.price_per_quintal) / float(average) - 1) * 100) if average else None
        tips = []
        if me.factors['price'] == 0:
            tips.append({'code': 'price_too_high', 'percent': above})
        elif me.factors['price'] < 1:
            tips.append({'code': 'price_high', 'percent': above})
        if me.factors['quality'] < 1:
            tips.append({'code': 'add_details'})
        return Response({
            'search': crop,
            'district': listing.district,
            'state': listing.state,
            'total': len(without),
            'placeWithout': place_of(without),
            'placeWith': place_of(with_boost),
            'score': me.score,
            'bonus': me.bonus,
            'maxBonus': settings.BOOST_MAX_BONUS,
            'factors': me.factors,
            'market': {
                'average': int((Decimal(average) / per_unit).quantize(Decimal(1))) if average else None,
                'count': me.market['count'],
                'unit': listing.unit,
                'percentAbove': above,
            },
            'tips': tips,
        })


class BoostReportView(APIView):
    """GET -> Algorithm 4 report for your listing: the running boost (if any) and up to 10 past boosts, each with
    times shown, opened (click rate), average place on Best match pages, views and numbers unlocked, plus tips."""

    permission_classes = [IsFarmer]

    def get(self, request, pk):
        from buyers.models import ContactUnlock  # buyers imports listings, so import here

        listing = owned_listing(request, pk)
        runs = list(listing.boost_runs.order_by('-started_at', '-id')[:10])
        waiting = impressions.pending([run.id for run in runs])
        unlock_times = list(ContactUnlock.objects.filter(listing=listing).values_list('created_at', flat=True))
        now = timezone.now()
        items = []
        for run in runs:
            unlocks = sum(1 for at in unlock_times if run.started_at <= at <= run.ends_at)
            data = impressions.report(run, unlocks, waiting.get(run.id))
            data['running'] = run.started_at <= now < run.ends_at
            items.append(data)
        current = items[0] if items and items[0]['running'] else None
        return Response({
            'current': current,
            'history': [item for item in items if item is not current],
            'tips': impressions.tips(items[0]) if items else [],
        })
