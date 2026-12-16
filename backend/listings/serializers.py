from decimal import Decimal

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from accounts.serializers import TrimmedChar
from accounts.validators import STATE_CHOICES

from . import impressions
from .models import Listing


class ListingSerializer(serializers.ModelSerializer):
    """A listing as the React app shows it. The farmer's phone number is never included."""

    ownerId = serializers.IntegerField(source='owner_id', read_only=True)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    price = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    priceUnit = serializers.CharField(source='price_unit')
    # Comparable prices: per quintal for weight price units, per piece for piece and dozen (the other is null).
    pricePerQuintal = serializers.DecimalField(source='price_per_quintal', max_digits=14, decimal_places=2, coerce_to_string=False)
    pricePerPiece = serializers.DecimalField(source='price_per_piece', max_digits=14, decimal_places=4, coerce_to_string=False)
    rejectReason = serializers.CharField(source='reject_reason')
    boost = serializers.SerializerMethodField()
    lastBoost = serializers.SerializerMethodField()
    sponsored = serializers.SerializerMethodField()
    photos = serializers.SerializerMethodField()
    seller = serializers.SerializerMethodField()
    contacts = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')

    class Meta:
        model = Listing
        fields = [
            'id', 'ownerId', 'category', 'group', 'variety', 'grade', 'quantity', 'unit', 'price', 'priceUnit', 'pricePerQuintal',
            'pricePerPiece', 'negotiable', 'location', 'state', 'district', 'taluka', 'delivery', 'description', 'status', 'rejectReason',
            'views', 'boost', 'lastBoost', 'sponsored', 'photos', 'seller', 'contacts', 'createdAt', 'updatedAt',
        ]
        read_only_fields = fields

    def _is_owner(self, listing):
        request = self.context.get('request')
        return request is not None and request.user.id == listing.owner_id

    def _latest_run(self, listing):
        """The listing's newest BoostRun (prefetched on My listings), or None."""
        if 'boost_runs' in getattr(listing, '_prefetched_objects_cache', {}):
            runs = list(listing.boost_runs.all())
            return runs[0] if runs else None
        return listing.boost_runs.order_by('-started_at', '-id').first()

    def _boost_report(self, listing, run):
        """Algorithm 4 numbers for one boost (owner only): shown, opened, click rate, average place, views, unlocks."""
        from buyers.models import ContactUnlock

        unlocks = ContactUnlock.objects.filter(listing=listing, created_at__gte=run.started_at, created_at__lte=run.ends_at).count()
        data = impressions.report(run, unlocks, self.context.get('pending', {}).get(run.id))
        data['tips'] = impressions.tips(data)
        return data

    def get_boost(self, listing):
        if not listing.is_boosted:
            return None
        data = {'plan': listing.boost_plan, 'until': listing.boosted_until}
        if self._is_owner(listing):
            run = self._latest_run(listing)
            if run and run.ends_at > timezone.now():
                data.update(self._boost_report(listing, run))
        return data

    def get_lastBoost(self, listing):
        """The boost that has ended (owner only), for the "Boost ended" note and Boost again."""
        if listing.is_boosted or not self._is_owner(listing):
            return None
        run = self._latest_run(listing)
        if run is None or run.ends_at > timezone.now():
            return None
        return {'endedAt': run.ends_at, **self._boost_report(listing, run)}

    def get_sponsored(self, listing):
        """True when a Smart Boost bonus placed this listing (best match / Sponsored rows): show the tag."""
        return bool(getattr(listing, 'sponsored', False))

    def get_photos(self, listing):
        request = self.context.get('request')
        url = request.build_absolute_uri if request else (lambda path: path)
        return [{'id': photo.id, 'url': url(photo.image.url)} for photo in listing.photos.all()]

    def _unlocked_listings(self):
        """Listings whose number the signed-in buyer can see now (an unlock covers one listing, not
        the farmer's others). Worked out once per response: the context dict is shared by every
        listing in a list, so a page of 20 costs one query, not 20."""
        context = self.context
        if 'unlocked_listings' not in context:
            from buyers.models import ContactUnlock

            request = context.get('request')
            user = request.user if request else None
            listings = set()
            if user is not None and user.is_authenticated and user.role == 'buyer':
                listings = set(ContactUnlock.objects.visible().filter(buyer=user, listing__isnull=False).values_list('listing_id', flat=True))
            context['unlocked_listings'] = listings
        return context['unlocked_listings']

    def get_seller(self, listing):
        """The farmer's name is private until a buyer gets the number. Shown to: the farmer who owns
        the listing, staff, and a buyer whose unlock of THIS listing is still visible (unlocking one
        crop does not show the name on the farmer's other crops). Everyone else gets null."""
        request = self.context.get('request')
        if request is None:  # used inside the server, not in a reply to someone
            return {'name': listing.owner.name}
        user = request.user
        shown = user.is_authenticated and (
            user.id == listing.owner_id or user.role == 'staff' or listing.id in self._unlocked_listings()
        )
        return {'name': listing.owner.name if shown else None}

    def get_contacts(self, listing):
        """How many buyers got the number from this listing. Only for the farmer who owns it."""
        request = self.context.get('request')
        if request is None or request.user.id != listing.owner_id:
            return None
        return getattr(listing, 'contact_count', None)


class ListingBuyerSerializer(serializers.Serializer):
    """A buyer who got the number from the farmer's listing (from a ContactUnlock). No phone number."""

    id = serializers.IntegerField(source='buyer_id')
    name = serializers.CharField(source='buyer.name')
    district = serializers.CharField(source='buyer.district')
    state = serializers.CharField(source='buyer.state')
    photo = serializers.SerializerMethodField()
    contactedAt = serializers.DateTimeField(source='created_at')

    def get_photo(self, unlock):
        photo = unlock.buyer.photo
        if not photo:
            return None
        request = self.context.get('request')
        return request.build_absolute_uri(photo.url) if request else photo.url


class ListingWriteSerializer(serializers.ModelSerializer):
    """The sell form's fields. Photos are handled by the view.

    priceUnit: what the price is for (kg, quintal, ton, piece, dozen); without it, the quantity unit.
    state, district, taluka: where the crop is. Missing ones come from the farmer's profile (new listing)
    or stay as they are (edit). The shown `location` is made from them; the village is never included.
    """

    variety = TrimmedChar(min_length=1, max_length=60)
    description = TrimmedChar(max_length=500, required=False, allow_blank=True)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    priceUnit = serializers.ChoiceField(source='price_unit', choices=Listing.Unit.choices, required=False)
    state = serializers.ChoiceField(choices=STATE_CHOICES, required=False)
    district = TrimmedChar(min_length=2, max_length=60, required=False)
    taluka = TrimmedChar(max_length=60, required=False, allow_blank=True)

    class Meta:
        model = Listing
        fields = ['category', 'variety', 'grade', 'quantity', 'unit', 'price', 'priceUnit', 'negotiable',
                  'state', 'district', 'taluka', 'delivery', 'description']

    def place(self, base):
        """state, district, taluka and location to save: the sent ones, the rest from `base`
        (the farmer for a new listing, the listing itself when editing). A new district without
        a taluka clears the old taluka."""
        sent = self.validated_data
        district = sent.get('district', base.district)
        changed_district = 'district' in sent and district.strip().lower() != (base.district or '').strip().lower()
        taluka = sent.get('taluka', '' if changed_district else base.taluka)
        state = sent.get('state', base.state)
        return {'state': state, 'district': district, 'taluka': taluka, 'location': Listing.place_text(taluka, district, state)}


class PriceHintSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=Listing.Category.choices)
    variety = serializers.CharField(required=False, allow_blank=True, max_length=60)
    unit = serializers.ChoiceField(choices=Listing.Unit.choices, default=Listing.Unit.QUINTAL)
    exclude = serializers.IntegerField(required=False)


class BoostSerializer(serializers.Serializer):
    plan = serializers.ChoiceField(choices=[])

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['plan'].choices = list(settings.BOOST_PLANS)
