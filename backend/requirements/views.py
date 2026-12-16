"""Buyer requirements API (/api/requirements/).

Buyers: post, edit, close and reopen their requirements, see the farmers' offers and get an
offering farmer's number (1 contact credit, visible 15 days, like a listing).
Farmers: browse open requirements (their district and crops first) and send one offer each.
"""
from django.conf import settings
from django.db import transaction
from django.db.models import Case, Count, IntegerField, Prefetch, Q, Value, When
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.views import error
from buyers import interests
from buyers.credits import NoCredits
from buyers.serializers import ContactSerializer
from buyers.views import IsAppUser, IsBuyer, no_credits, unlock_farmer
from listings.models import Listing, ListingPhoto
from listings.views import IsFarmer
from notifications import send as alerts

from .models import Offer, Requirement
from .serializers import OfferWriteSerializer, RequirementSerializer, RequirementWriteSerializer, StatusChangeSerializer

LIST_LIMIT = 200


def with_details(queryset):
    offers = Offer.objects.select_related('farmer', 'listing').prefetch_related(
        Prefetch('listing__photos', queryset=ListingPhoto.objects.order_by('position', 'id'))
    )
    return queryset.select_related('buyer').prefetch_related(Prefetch('offers', queryset=offers)).annotate(
        offer_count=Count('offers', filter=Q(offers__status=Offer.Status.ACTIVE), distinct=True)
    )


def show(requirement, request, **context):
    return RequirementSerializer(requirement, context={'request': request, **context}).data


class RequirementListView(APIView):
    """GET (farmer) ?category= &state= &district= &q= : open requirements, the farmer's district
    and crops first, then newest. POST (buyer): post a requirement."""

    throttle_scope = 'requirement_post'

    def get_permissions(self):
        return [IsBuyer()] if self.request.method == 'POST' else [IsFarmer()]

    def get_throttles(self):
        return [ScopedRateThrottle()] if self.request.method == 'POST' else []

    def get(self, request):
        farmer = request.user
        rows = with_details(Requirement.objects.live())
        params = request.query_params
        if params.get('category') in Listing.Category.values:
            rows = rows.filter(category=params['category'])
        for key in ('state', 'district'):
            if value := params.get(key, '').strip():
                rows = rows.filter(**{f'{key}__iexact': value})
        if q := params.get('q', '').strip():
            rows = rows.filter(Q(variety__icontains=q) | Q(district__icontains=q) | Q(note__icontains=q))
        crops = set(Listing.objects.filter(owner=farmer).exclude(status=Listing.Status.DELETED).values_list('category', flat=True))
        rows = rows.annotate(
            near=Case(When(district__iexact=farmer.district or '-', then=Value(1)), default=Value(0), output_field=IntegerField()),
            my_crop=Case(When(category__in=crops, then=Value(1)), default=Value(0), output_field=IntegerField()),
        ).order_by('-my_crop', '-near', '-created_at')
        return Response(RequirementSerializer(rows[:LIST_LIMIT], many=True, context={'request': request}).data)

    def post(self, request):
        data = RequirementWriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if Requirement.objects.live().filter(buyer=request.user).count() >= settings.MAX_OPEN_REQUIREMENTS:
            return error(
                'too_many_open', f'You can have {settings.MAX_OPEN_REQUIREMENTS} open requirements. Close one to post another.',
                status.HTTP_409_CONFLICT,
            )
        requirement = data.save(buyer=request.user)
        interests.record(request.user, 'requirement', category=requirement.category, variety=requirement.variety)  # Algorithm 5
        alerts.requirement_posted(requirement)  # farmers who sell the crop, and staff
        return Response(show(with_details(Requirement.objects).get(pk=requirement.pk), request, with_offers=True), status=status.HTTP_201_CREATED)


class MyRequirementsView(APIView):
    """GET (buyer): their requirements, newest first, with how many farmers offered."""

    permission_classes = [IsBuyer]

    def get(self, request):
        rows = with_details(Requirement.objects.filter(buyer=request.user))[:LIST_LIMIT]
        return Response(RequirementSerializer(rows, many=True, context={'request': request}).data)


class MyOffersView(APIView):
    """GET (farmer): requirements they sent an offer on (withdrawn ones too), newest offer first."""

    permission_classes = [IsFarmer]

    def get(self, request):
        ids = Offer.objects.filter(farmer=request.user).order_by('-updated_at').values_list('requirement_id', flat=True)[:LIST_LIMIT]
        ids = list(ids)
        order = {pk: i for i, pk in enumerate(ids)}
        rows = sorted(with_details(Requirement.objects.filter(pk__in=ids)), key=lambda r: order[r.pk])
        return Response(RequirementSerializer(rows, many=True, context={'request': request}).data)


class RequirementDetailView(APIView):
    """GET: the buyer who posted it (with offers), or a farmer (if it is open, or they offered on it).
    PATCH (that buyer): edit it while open, or {status: open|closed} to reopen or close it."""

    permission_classes = [IsAppUser]

    def get(self, request, pk):
        requirement = get_object_or_404(with_details(Requirement.objects), pk=pk)
        user = request.user
        if user.role == 'buyer':
            if requirement.buyer_id != user.pk:
                raise Http404
            return Response(show(requirement, request, with_offers=True))
        offered = any(o.farmer_id == user.pk for o in requirement.offers.all())
        if not (requirement.is_live or offered) or requirement.status == Requirement.Status.HIDDEN:
            raise Http404
        return Response(show(requirement, request))

    def patch(self, request, pk):
        requirement = get_object_or_404(Requirement, pk=pk, buyer_id=request.user.pk)
        if requirement.status == Requirement.Status.HIDDEN:
            return error('hidden', 'Krushisetu hid this requirement, so it cannot be changed.', status.HTTP_409_CONFLICT)
        if 'status' in request.data:
            data = StatusChangeSerializer(data=request.data)
            data.is_valid(raise_exception=True)
            new_status = data.validated_data['status']
            if new_status == Requirement.Status.OPEN:
                if requirement.needed_by < timezone.localdate():
                    return error('date_passed', 'The needed-by date has passed. Change the date to open it again.', status.HTTP_409_CONFLICT)
                if requirement.status != Requirement.Status.OPEN and (
                    Requirement.objects.live().filter(buyer=request.user).count() >= settings.MAX_OPEN_REQUIREMENTS
                ):
                    return error('too_many_open', f'You can have {settings.MAX_OPEN_REQUIREMENTS} open requirements.', status.HTTP_409_CONFLICT)
            requirement.status = new_status
            requirement.closed_at = timezone.now() if new_status == Requirement.Status.CLOSED else None
            requirement.save(update_fields=['status', 'closed_at', 'updated_at'])
        else:
            data = RequirementWriteSerializer(requirement, data=request.data, partial=True)
            data.is_valid(raise_exception=True)
            data.save()
        return Response(show(with_details(Requirement.objects).get(pk=pk), request, with_offers=True))


class OfferView(APIView):
    """PUT (farmer) {price, quantity, message, listingId?}: send or change their offer on an open
    requirement. DELETE: withdraw it."""

    permission_classes = [IsFarmer]

    def put(self, request, pk):
        requirement = get_object_or_404(Requirement.objects.live(), pk=pk)
        data = OfferWriteSerializer(data=request.data, context={'farmer': request.user})
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        was_active = Offer.objects.filter(requirement=requirement, farmer=request.user, status=Offer.Status.ACTIVE).exists()
        offer, _ = Offer.objects.update_or_create(
            requirement=requirement, farmer=request.user,
            defaults={
                'price': fields['price'], 'quantity': fields['quantity'], 'message': fields['message'],
                'listing': fields['listingId'], 'status': Offer.Status.ACTIVE,
            },
        )
        alerts.offer_sent(offer, created=not was_active)  # the buyer
        return Response(show(with_details(Requirement.objects).get(pk=pk), request))

    def delete(self, request, pk):
        offer = get_object_or_404(Offer, requirement_id=pk, farmer=request.user)
        offer.status = Offer.Status.WITHDRAWN
        offer.save(update_fields=['status', 'updated_at'])
        return Response(show(with_details(Requirement.objects).get(pk=pk), request))


class OfferUnlockView(APIView):
    """POST (the buyer who posted the requirement): get the offering farmer's number."""

    permission_classes = [IsBuyer]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'contact_unlock'

    def post(self, request, pk, offer_id):
        offer = get_object_or_404(
            Offer.objects.select_related('requirement', 'farmer', 'listing'),
            pk=offer_id, requirement_id=pk, requirement__buyer_id=request.user.pk,
        )
        if offer.status != Offer.Status.ACTIVE:
            return error('offer_withdrawn', 'The farmer withdrew this offer.', status.HTTP_409_CONFLICT)
        if not offer.farmer.is_active:
            return error('farmer_unavailable', 'This farmer is not available any more.', status.HTTP_409_CONFLICT)
        requirement = offer.requirement
        listing = offer.listing if offer.listing and offer.listing.status == Listing.Status.ACTIVE else None
        try:
            with transaction.atomic():
                unlock, credits, charged = unlock_farmer(
                    request.user.pk, offer.farmer, category=requirement.category, variety=requirement.variety,
                    listing=listing, requirement=requirement,
                )
        except NoCredits:
            return no_credits()
        if charged:
            alerts.contact_taken(unlock, request.user)  # the farmer
        return Response({'contact': ContactSerializer(unlock).data, 'credits': credits, 'charged': charged})
