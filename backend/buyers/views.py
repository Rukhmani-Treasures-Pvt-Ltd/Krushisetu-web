"""Buyer API: contact packs (paid through the payments app), unlocking farmer numbers, unlocked
contacts, saved listings and the interest profile (Algorithm 5).
"""
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import User
from accounts.views import error
from listings.models import Listing
from listings.serializers import ListingSerializer
from listings.views import with_details
from notifications import send as alerts

from . import interests, recommend
from .credits import NoCredits, change_credits, locked_user
from .models import ContactUnlock, CreditEntry, SavedListing
from .serializers import ContactSerializer


class IsBuyer(IsAuthenticated):
    message = 'Only buyer accounts can do this.'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.BUYER


class IsAppUser(IsAuthenticated):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in (User.Role.FARMER, User.Role.BUYER)


def pack_list():
    return [{'id': pack_id, 'popular': False, **pack} for pack_id, pack in settings.CONTACT_PACKS.items()]


class PacksView(APIView):
    """GET: contact packs and prices, and whether purchases are in test mode."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'packs': pack_list(), 'testMode': settings.PAYMENTS_TEST_MODE})


class BuyPackView(APIView):
    """POST: test mode only. Buys a pack with a test payment in one step (the simulator), for
    development and tests. The website pays through /api/payments/ (orders, checkout, verify)."""

    permission_classes = [IsBuyer]

    def post(self, request, pack_id):
        from payments import flow  # payments imports buyers

        if settings.CONTACT_PACKS.get(pack_id) is None:
            return error('unknown_pack', 'This pack does not exist.', status.HTTP_404_NOT_FOUND)
        if not settings.PAYMENTS_TEST_MODE:
            return error('test_mode_off', 'Pay through the checkout.', status.HTTP_403_FORBIDDEN)
        try:
            payment = flow.quick_buy(request.user, 'pack', pack_id)
        except flow.PaymentProblem as problem:
            return error(problem.code, problem.message, problem.status)
        return Response({'credits': payment.result['balance'], 'added': payment.result['credits']})


def unlock_farmer(buyer_id, farmer, *, category, variety, listing=None, requirement=None):
    """Gets a farmer's number for a buyer, for ONE crop post (or one offer on a requirement).
    Costs 1 credit, unless a visible unlock (CONTACT_VISIBLE_DAYS) already covers it: an unlock of
    the same listing, or of the same farmer's offer on the same requirement. The farmer's other
    listings stay locked: each needs its own unlock. Returns (unlock, credits_left, charged).
    Raises NoCredits. Call inside transaction.atomic(): the buyer row is locked."""
    buyer = locked_user(buyer_id)  # one unlock at a time per buyer
    covers = Q(listing=listing) if listing is not None else Q(pk__in=[])
    if requirement is not None:
        covers |= Q(requirement=requirement)
    unlock = ContactUnlock.objects.visible().filter(covers, buyer=buyer, farmer=farmer).first()
    if unlock is not None:
        return unlock, buyer.contact_credits, False
    if buyer.contact_credits < 1:
        raise NoCredits
    note = f'Requirement {requirement.pk}' if requirement else f'Listing {listing.pk}'
    entry = change_credits(buyer.pk, -1, CreditEntry.Reason.UNLOCK, note=note)
    unlock = ContactUnlock.objects.create(
        buyer=buyer, farmer=farmer, listing=listing, requirement=requirement, farmer_name=farmer.name, phone=farmer.phone,
        crop_category=category, crop_variety=variety,
    )
    return unlock, entry.balance_after, True


def no_credits():
    return error('no_credits', 'Buy a contact pack to see this number.', status.HTTP_402_PAYMENT_REQUIRED)


class UnlockView(APIView):
    """POST: get the farmer's number for an active listing. Costs 1 credit; for the next
    CONTACT_VISIBLE_DAYS this listing shows the number (and the farmer's name) for free. The
    farmer's other listings are unlocked separately. After that the number is hidden and
    unlocking it again costs another credit."""

    permission_classes = [IsBuyer]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'contact_unlock'

    def post(self, request, pk):
        listing = get_object_or_404(Listing.objects.select_related('owner'), pk=pk)
        if listing.status != Listing.Status.ACTIVE:
            return error('listing_not_active', 'This listing is no longer available.')

        try:
            with transaction.atomic():
                unlock, credits, charged = unlock_farmer(
                    request.user.pk, listing.owner, category=listing.category, variety=listing.variety, listing=listing
                )
        except NoCredits:
            return no_credits()
        interests.record(request.user, 'unlock', category=listing.category, variety=listing.variety)  # Algorithm 5
        if charged:
            alerts.contact_taken(unlock, request.user)  # the farmer
        return Response({'contact': ContactSerializer(unlock).data, 'credits': credits, 'charged': charged})


class ContactsView(APIView):
    """GET: the buyer's farmer numbers that are still visible, newest first."""

    permission_classes = [IsBuyer]

    def get(self, request):
        unlocks = ContactUnlock.objects.visible().filter(buyer=request.user)
        return Response(ContactSerializer(unlocks, many=True).data)


class SavedView(APIView):
    """GET: saved listing ids (newest first) and the saved listings that are still available."""

    permission_classes = [IsAppUser]

    def get(self, request):
        saves = SavedListing.objects.filter(user=request.user).values_list('listing_id', flat=True)
        ids = list(saves)
        visible = with_details(Listing.objects.filter(pk__in=ids, status=Listing.Status.ACTIVE))
        order = {listing_id: i for i, listing_id in enumerate(ids)}
        listings = sorted(visible, key=lambda listing: order[listing.pk])
        return Response({'ids': ids, 'listings': ListingSerializer(listings, many=True, context={'request': request}).data})


class SavedItemView(APIView):
    """PUT: save a listing. DELETE: unsave it."""

    permission_classes = [IsAppUser]

    def put(self, request, pk):
        listing = get_object_or_404(Listing.objects.filter(status=Listing.Status.ACTIVE), pk=pk)
        _, created = SavedListing.objects.get_or_create(user=request.user, listing=listing)
        if created:
            interests.record(request.user, 'save', category=listing.category, variety=listing.variety)  # Algorithm 5
        return Response({'saved': True})

    def delete(self, request, pk):
        SavedListing.objects.filter(user=request.user, listing_id=pk).delete()
        return Response({'saved': False})


class InterestsView(APIView):
    """Algorithm 5, the buyer's own interest profile.

    GET: {personalise, items: [{key, score}], categories: [{key, score}]}, strongest first.
    PATCH {personalise: true|false}: turn learning on or off; off also deletes what was learned.
    DELETE: forget what was learned (learning stays on)."""

    permission_classes = [IsBuyer]

    def payload(self, user):
        items, groups = interests.top_interests(user, items=6, categories=4)
        return {
            'personalise': user.personalise,
            'items': [{'key': key, 'score': score} for key, score in items.items()],
            'categories': [{'key': key, 'score': score} for key, score in groups.items()],
        }

    def get(self, request):
        return Response(self.payload(request.user))

    def patch(self, request):
        value = request.data.get('personalise')
        if not isinstance(value, bool):
            return error('invalid', 'Send {"personalise": true} or {"personalise": false}.')
        user = request.user
        user.personalise = value
        user.save(update_fields=['personalise'])
        if not value:
            interests.clear(user)
        return Response(self.payload(user))

    def delete(self, request):
        interests.clear(request.user)
        return Response(self.payload(request.user))


class RecommendationsView(APIView):
    """Algorithm 6. GET ?limit= -> {results, basedOn: {items, categories}}.

    results: listings for "Recommended for you", best first, each with `because`: 'item:onion',
    'cat:vegetables' or 'popular'. basedOn is empty when nothing was learned (the row is then
    "Popular near you")."""

    permission_classes = [IsBuyer]

    def get(self, request):
        try:
            limit = min(max(int(request.query_params.get('limit', settings.RECOMMEND_SIZE)), 1), 24)
        except ValueError:
            limit = settings.RECOMMEND_SIZE
        picks = recommend.recommend(request.user, limit)
        context = {'request': request}
        results = [{**ListingSerializer(pick.listing, context=context).data, 'because': pick.because} for pick in picks]
        return Response({'results': results, 'basedOn': recommend.based_on(picks)})
