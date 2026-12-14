"""Crop listings API.

Public:  browse active listings (search, sort by best match / newest / price), open one, count a view.
Farmers: create (multipart: fields + photos), edit, delete, list their own, price hint, test-mode boost.
Errors the app shows come back as {"code": "...", "detail": "..."} like the accounts API.
"""
import json
import re
from datetime import timedelta
from decimal import Decimal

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

from .models import Listing, ListingPhoto
from core.photos import PhotoError, process_photo
from .ranking import rank
from .search import current_speller, filter_listings, parse_query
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
    """GET: active listings, boosted first. POST (farmer, multipart): publish a listing."""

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
        if not query.empty and not found.exists():
            fixed = parse_query(params.get('q', ''), current_speller())
            if fixed.corrected:
                query, found = fixed, filter_listings(listings, fixed)
        listings = found
        if params.get('sort') == 'best':
            # Algorithm 2: score out of 100 (match, nearness to the viewer, freshness, quality, popularity).
            listings = rank(listings, query, request.user if request.user.is_authenticated else None)
        else:
            sort = {
                'price-low': ['price_per_quintal', '-created_at'],
                'price-high': ['-price_per_quintal', '-created_at'],
            }.get(params.get('sort'), ['-created_at'])
            listings = listings.order_by('-boosted', *sort)

        paginator = ListingPagination()
        page = paginator.paginate_queryset(listings, request, view=self)
        response = paginator.get_paginated_response(ListingSerializer(page, many=True, context={'request': request}).data)
        if not query.empty:
            # correctedTo: the words actually searched when a typo was fixed ("tamato" -> "tomato").
            response.data['search'] = {'correctedTo': query.text if query.corrected else None, 'items': sorted(query.items)}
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
        listing.status = Listing.Status.DELETED
        listing.boosted_until = None
        listing.save(update_fields=['status', 'boosted_until'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyListingsView(APIView):
    """The signed-in farmer's listings (every status except deleted), newest first."""

    permission_classes = [IsFarmer]

    def get(self, request):
        listings = with_details(Listing.objects.filter(owner=request.user).exclude(status=Listing.Status.DELETED))[:200]
        return Response(ListingSerializer(listings, many=True, context={'request': request}).data)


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
        start = max(timezone.now(), listing.boosted_until or timezone.now())
        listing.boosted_until = start + timedelta(hours=settings.BOOST_PLANS[plan])
        listing.boost_plan = plan
        listing.save(update_fields=['boosted_until', 'boost_plan'])
        return Response(serialize(reload(listing), request))
