"""Buyer API: contact packs (test mode until payments are connected), unlocking farmer
numbers, unlocked contacts and saved listings.
"""
from django.conf import settings
from django.db import transaction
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

from .credits import change_credits, locked_user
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
    """POST: add a pack's credits. Test mode only, until a payment gateway is connected."""

    permission_classes = [IsBuyer]

    def post(self, request, pack_id):
        pack = settings.CONTACT_PACKS.get(pack_id)
        if pack is None:
            return error('unknown_pack', 'This pack does not exist.', status.HTTP_404_NOT_FOUND)
        if not settings.PAYMENTS_TEST_MODE:
            return error('test_mode_off', 'Online payment is not available yet.', status.HTTP_403_FORBIDDEN)
        entry = change_credits(request.user.pk, pack['contacts'], CreditEntry.Reason.PACK, pack=pack_id, test_mode=True)
        return Response({'credits': entry.balance_after, 'added': pack['contacts']})


class UnlockView(APIView):
    """POST: get the farmer's number for an active listing. Costs 1 credit; for the next
    CONTACT_VISIBLE_DAYS every listing by the same farmer shows the number for free. After
    that the number is hidden and unlocking it again costs another credit."""

    permission_classes = [IsBuyer]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'contact_unlock'

    def post(self, request, pk):
        listing = get_object_or_404(Listing.objects.select_related('owner'), pk=pk)
        if listing.status != Listing.Status.ACTIVE:
            return error('listing_not_active', 'This listing is no longer available.')

        with transaction.atomic():
            buyer = locked_user(request.user.pk)  # one unlock at a time per buyer
            unlock = ContactUnlock.objects.visible().filter(buyer=buyer, farmer_id=listing.owner_id).first()
            charged = unlock is None
            credits = buyer.contact_credits
            if charged:
                if credits < 1:
                    return error('no_credits', 'Buy a contact pack to see this number.', status.HTTP_402_PAYMENT_REQUIRED)
                entry = change_credits(buyer.pk, -1, CreditEntry.Reason.UNLOCK, note=f'Listing {listing.pk}')
                credits = entry.balance_after
                farmer = listing.owner
                unlock = ContactUnlock.objects.create(
                    buyer=buyer, farmer=farmer, listing=listing, farmer_name=farmer.name, phone=farmer.phone,
                    crop_category=listing.category, crop_variety=listing.variety,
                )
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
        SavedListing.objects.get_or_create(user=request.user, listing=listing)
        return Response({'saved': True})

    def delete(self, request, pk):
        SavedListing.objects.filter(user=request.user, listing_id=pk).delete()
        return Response({'saved': False})
