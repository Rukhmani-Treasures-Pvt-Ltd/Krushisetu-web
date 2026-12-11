"""Requirement and offer shapes for the React app. Phone numbers are never included: a buyer
gets an offering farmer's number through an unlock, and farmers never see the buyer's."""
from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from accounts.serializers import TrimmedChar
from listings.models import Listing

from .models import Offer, Requirement

MAX_DAYS_AHEAD = 365


def photo_url(context, image):
    if not image:
        return None
    request = context.get('request')
    return request.build_absolute_uri(image.url) if request else image.url


def person(context, user):
    """Name, area and photo: what the other side may see."""
    return {'id': user.id, 'name': user.name, 'district': user.district, 'state': user.state, 'photo': photo_url(context, user.photo)}


def listing_summary(context, listing):
    if listing is None or listing.status != Listing.Status.ACTIVE:
        return None
    photos = list(listing.photos.all())
    return {'id': listing.id, 'title': listing.title, 'photo': photo_url(context, photos[0].image) if photos else None}


class OfferSerializer(serializers.ModelSerializer):
    price = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    farmer = serializers.SerializerMethodField()
    listing = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')

    class Meta:
        model = Offer
        fields = ['id', 'farmer', 'listing', 'price', 'quantity', 'message', 'status', 'createdAt', 'updatedAt']
        read_only_fields = fields

    def get_farmer(self, offer):
        return person(self.context, offer.farmer)

    def get_listing(self, offer):
        return listing_summary(self.context, offer.listing)


class RequirementSerializer(serializers.ModelSerializer):
    """`offers` (the active ones) only for the buyer who posted it; `myOffer` only for a farmer."""

    title = serializers.CharField(read_only=True)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    price = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False, allow_null=True)
    neededBy = serializers.DateField(source='needed_by')
    status = serializers.CharField(source='shown_status')
    hideReason = serializers.CharField(source='hide_reason')
    buyer = serializers.SerializerMethodField()
    offerCount = serializers.SerializerMethodField()
    offers = serializers.SerializerMethodField()
    myOffer = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')

    class Meta:
        model = Requirement
        fields = [
            'id', 'title', 'category', 'variety', 'quantity', 'unit', 'price', 'neededBy', 'state', 'district', 'note',
            'status', 'hideReason', 'buyer', 'offerCount', 'offers', 'myOffer', 'createdAt', 'updatedAt',
        ]
        read_only_fields = fields

    def viewer(self):
        request = self.context.get('request')
        return request.user if request else None

    def get_buyer(self, requirement):
        return person(self.context, requirement.buyer)

    def get_offerCount(self, requirement):
        count = getattr(requirement, 'offer_count', None)
        if count is None:
            count = requirement.offers.filter(status=Offer.Status.ACTIVE).count()
        return count

    def get_offers(self, requirement):
        if not self.context.get('with_offers') or self.viewer() is None or self.viewer().pk != requirement.buyer_id:
            return None
        offers = [o for o in requirement.offers.all() if o.status == Offer.Status.ACTIVE]
        return OfferSerializer(offers, many=True, context=self.context).data

    def get_myOffer(self, requirement):
        viewer = self.viewer()
        if viewer is None or viewer.role != 'farmer':
            return None
        mine = next((o for o in requirement.offers.all() if o.farmer_id == viewer.pk), None)
        return OfferSerializer(mine, context=self.context).data if mine else None


class RequirementWriteSerializer(serializers.ModelSerializer):
    variety = TrimmedChar(min_length=1, max_length=60)
    district = TrimmedChar(min_length=2, max_length=60)
    note = TrimmedChar(max_length=500, required=False, allow_blank=True)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'), required=False, allow_null=True)
    neededBy = serializers.DateField(source='needed_by')

    class Meta:
        model = Requirement
        fields = ['category', 'variety', 'quantity', 'unit', 'price', 'neededBy', 'state', 'district', 'note']

    def validate_neededBy(self, value):
        today = timezone.localdate()
        if value < today:
            raise serializers.ValidationError('Pick today or a later date.')
        if value > today + timedelta(days=MAX_DAYS_AHEAD):
            raise serializers.ValidationError('Pick a date within the next 12 months.')
        return value


class OfferWriteSerializer(serializers.Serializer):
    price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    message = TrimmedChar(max_length=300, required=False, allow_blank=True, default='')
    listingId = serializers.IntegerField(required=False, allow_null=True, default=None)

    def validate_listingId(self, value):
        if value is None:
            return None
        farmer = self.context['farmer']
        listing = Listing.objects.filter(pk=value, owner=farmer, status=Listing.Status.ACTIVE).first()
        if listing is None:
            raise serializers.ValidationError('Pick one of your live listings.')
        return listing


class StatusChangeSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=[Requirement.Status.OPEN, Requirement.Status.CLOSED])
