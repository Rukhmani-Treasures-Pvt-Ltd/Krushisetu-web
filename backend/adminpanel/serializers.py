"""Admin panel shapes. Unlike the public API these include phone numbers: staff only."""
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models.functions import Lower
from rest_framework import serializers

from accounts.models import User
from accounts.serializers import PhoneField, TrimmedChar
from buyers.models import ContactUnlock, CreditEntry
from listings.models import Listing, SearchGap
from requirements.models import Offer, Requirement

from .models import Activity


def file_url(context, field):
    if not field:
        return None
    request = context.get('request')
    return request.build_absolute_uri(field.url) if request else field.url


def person(user, fallback_name=''):
    """A small user reference for tables: {id, name, phone, role, blocked} (None if removed)."""
    if user is None:
        return {'id': None, 'name': fallback_name or 'Removed account', 'phone': '', 'role': '', 'blocked': False} if fallback_name else None
    return {'id': user.id, 'name': user.name, 'phone': user.phone, 'role': user.role, 'blocked': not user.is_active}


class AdminUserSerializer(serializers.ModelSerializer):
    status = serializers.SerializerMethodField()
    blockReason = serializers.CharField(source='block_reason')
    photo = serializers.SerializerMethodField()
    contactCredits = serializers.IntegerField(source='contact_credits')
    joinedAt = serializers.DateTimeField(source='date_joined')
    lastLogin = serializers.DateTimeField(source='last_login')
    listings = serializers.IntegerField(source='listing_count')
    unlocksMade = serializers.IntegerField(source='unlocks_made')
    unlocksReceived = serializers.IntegerField(source='unlocks_received')

    class Meta:
        model = User
        fields = [
            'id', 'name', 'phone', 'role', 'location', 'state', 'district', 'taluka', 'village', 'language', 'photo',
            'status', 'blockReason', 'contactCredits', 'joinedAt', 'lastLogin', 'listings', 'unlocksMade', 'unlocksReceived',
        ]
        read_only_fields = fields

    def get_status(self, user):
        return 'active' if user.is_active else 'blocked'

    def get_photo(self, user):
        return file_url(self.context, user.photo)


class AdminListingSerializer(serializers.ModelSerializer):
    title = serializers.CharField(read_only=True)
    pricePerQuintal = serializers.DecimalField(source='price_per_quintal', max_digits=14, decimal_places=2, coerce_to_string=False)
    pricePerPiece = serializers.DecimalField(source='price_per_piece', max_digits=14, decimal_places=4, coerce_to_string=False)
    priceUnit = serializers.CharField(source='price_unit')
    price = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    rejectReason = serializers.CharField(source='reject_reason')
    boostPlan = serializers.CharField(source='boost_plan')
    boostedUntil = serializers.DateTimeField(source='boosted_until')
    photos = serializers.SerializerMethodField()
    owner = serializers.SerializerMethodField()
    contacts = serializers.IntegerField(source='contact_count', default=0)
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')

    class Meta:
        model = Listing
        fields = [
            'id', 'title', 'category', 'group', 'variety', 'grade', 'quantity', 'unit', 'price', 'priceUnit', 'pricePerQuintal',
            'pricePerPiece', 'negotiable', 'location', 'state', 'district', 'taluka', 'delivery', 'description', 'status', 'rejectReason', 'views', 'boostPlan',
            'boostedUntil', 'photos', 'owner', 'contacts', 'createdAt', 'updatedAt',
        ]
        read_only_fields = fields

    def get_photos(self, listing):
        return [file_url(self.context, photo.image) for photo in listing.photos.all()]

    def get_owner(self, listing):
        return person(listing.owner)


class AdminSearchGapSerializer(serializers.ModelSerializer):
    """A search nobody's listing matched (Algorithm 8). nowListed: active listings of its crops now
    (context['crop_counts']), or None when no crop was recognised in it."""

    items = serializers.SerializerMethodField()
    nowListed = serializers.SerializerMethodField()
    firstSearchedAt = serializers.DateTimeField(source='first_searched_at')
    lastSearchedAt = serializers.DateTimeField(source='last_searched_at')

    class Meta:
        model = SearchGap
        fields = ['id', 'text', 'items', 'searches', 'nowListed', 'firstSearchedAt', 'lastSearchedAt']
        read_only_fields = fields

    def get_items(self, gap):
        return [item for item in gap.items.split(',') if item]

    def get_nowListed(self, gap):
        items = self.get_items(gap)
        counts = self.context.get('crop_counts', {})
        return sum(counts.get(item, 0) for item in items) if items else None


class AdminUnlockSerializer(serializers.ModelSerializer):
    buyer = serializers.SerializerMethodField()
    farmer = serializers.SerializerMethodField()
    listing = serializers.SerializerMethodField()
    category = serializers.CharField(source='crop_category')
    variety = serializers.CharField(source='crop_variety')
    createdAt = serializers.DateTimeField(source='created_at')
    expiresAt = serializers.DateTimeField(source='expires_at')
    visible = serializers.BooleanField(source='is_visible')
    requirementId = serializers.IntegerField(source='requirement_id')

    class Meta:
        model = ContactUnlock
        fields = ['id', 'buyer', 'farmer', 'listing', 'category', 'variety', 'createdAt', 'expiresAt', 'visible', 'requirementId']
        read_only_fields = fields

    def get_buyer(self, unlock):
        return person(unlock.buyer)

    def get_farmer(self, unlock):
        return person(unlock.farmer, unlock.farmer_name)

    def get_listing(self, unlock):
        listing = unlock.listing
        return {'id': listing.id, 'title': listing.title, 'status': listing.status} if listing else None


class AdminCreditSerializer(serializers.ModelSerializer):
    buyer = serializers.SerializerMethodField()
    balanceAfter = serializers.IntegerField(source='balance_after')
    amountPaid = serializers.IntegerField(source='amount_paid')
    testMode = serializers.BooleanField(source='test_mode')
    createdBy = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source='created_at')

    class Meta:
        model = CreditEntry
        fields = ['id', 'buyer', 'change', 'balanceAfter', 'reason', 'pack', 'amountPaid', 'testMode', 'note', 'createdBy', 'createdAt']
        read_only_fields = fields

    def get_buyer(self, entry):
        return person(entry.buyer)

    def get_createdBy(self, entry):
        return entry.created_by.name if entry.created_by else None


class ActivitySerializer(serializers.ModelSerializer):
    actor = serializers.CharField(source='actor_name')
    targetType = serializers.CharField(source='target_type')
    targetId = serializers.IntegerField(source='target_id')
    createdAt = serializers.DateTimeField(source='created_at')

    class Meta:
        model = Activity
        fields = ['id', 'actor', 'action', 'targetType', 'targetId', 'summary', 'createdAt']
        read_only_fields = fields


class StaffMemberSerializer(serializers.ModelSerializer):
    isSuperuser = serializers.BooleanField(source='is_superuser')
    isActive = serializers.BooleanField(source='is_active')
    lastLogin = serializers.DateTimeField(source='last_login')
    joinedAt = serializers.DateTimeField(source='date_joined')

    class Meta:
        model = User
        fields = ['id', 'name', 'email', 'phone', 'isSuperuser', 'isActive', 'lastLogin', 'joinedAt']
        read_only_fields = fields


class AdminOfferSerializer(serializers.ModelSerializer):
    requirement = serializers.SerializerMethodField()
    farmer = serializers.SerializerMethodField()
    listing = serializers.SerializerMethodField()
    price = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')

    class Meta:
        model = Offer
        fields = ['id', 'requirement', 'farmer', 'listing', 'price', 'quantity', 'message', 'status', 'createdAt', 'updatedAt']
        read_only_fields = fields

    def get_requirement(self, offer):
        r = offer.requirement
        return {'id': r.id, 'title': r.title, 'category': r.category, 'unit': r.unit, 'status': r.shown_status}

    def get_farmer(self, offer):
        return person(offer.farmer)

    def get_listing(self, offer):
        listing = offer.listing
        return {'id': listing.id, 'title': listing.title, 'status': listing.status} if listing else None


class AdminRequirementSerializer(serializers.ModelSerializer):
    title = serializers.CharField(read_only=True)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False)
    price = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False, allow_null=True)
    neededBy = serializers.DateField(source='needed_by')
    status = serializers.CharField(source='shown_status')
    hideReason = serializers.CharField(source='hide_reason')
    buyer = serializers.SerializerMethodField()
    offers = serializers.IntegerField(source='offer_count', default=0)
    contacts = serializers.IntegerField(source='unlock_count', default=0)
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')
    closedAt = serializers.DateTimeField(source='closed_at')

    class Meta:
        model = Requirement
        fields = [
            'id', 'title', 'category', 'variety', 'quantity', 'unit', 'price', 'neededBy', 'state', 'district', 'note',
            'status', 'hideReason', 'buyer', 'offers', 'contacts', 'createdAt', 'updatedAt', 'closedAt',
        ]
        read_only_fields = fields

    def get_buyer(self, requirement):
        return person(requirement.buyer)


# ---------- input ----------

class ReasonSerializer(serializers.Serializer):
    reason = TrimmedChar(min_length=3, max_length=200)


class ListingStatusSerializer(serializers.Serializer):
    STAFF_STATUSES = [Listing.Status.ACTIVE, Listing.Status.INACTIVE, Listing.Status.SOLD, Listing.Status.REJECTED, Listing.Status.DELETED]

    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=200)
    status = serializers.ChoiceField(choices=[(s.value, s.label) for s in STAFF_STATUSES])
    reason = TrimmedChar(max_length=200, required=False, allow_blank=True, default='')

    def validate(self, data):
        if data['status'] == Listing.Status.REJECTED and len(data['reason']) < 3:
            raise serializers.ValidationError({'reason': 'Tell the farmer why the listing is rejected.'})
        return data


class RequirementStatusSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=200)
    status = serializers.ChoiceField(choices=Requirement.Status.choices)
    reason = TrimmedChar(max_length=200, required=False, allow_blank=True, default='')

    def validate(self, data):
        if data['status'] == Requirement.Status.HIDDEN and len(data['reason']) < 3:
            raise serializers.ValidationError({'reason': 'Tell the buyer why the requirement is hidden.'})
        return data


class CreditChangeSerializer(serializers.Serializer):
    change = serializers.IntegerField(min_value=-1000, max_value=1000)
    note = TrimmedChar(min_length=3, max_length=200)

    def validate_change(self, value):
        if value == 0:
            raise serializers.ValidationError('Enter how many credits to add or remove.')
        return value


def email_taken(email, exclude=None):
    users = User.objects.annotate(lower_email=Lower('email')).filter(lower_email=email.lower())
    return users.exclude(pk=exclude).exists() if exclude else users.exists()


class StaffCreateSerializer(serializers.Serializer):
    name = TrimmedChar(min_length=2, max_length=80)
    email = serializers.EmailField()
    phone = PhoneField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    isSuperuser = serializers.BooleanField(default=False)

    def validate_email(self, value):
        if email_taken(value):
            raise serializers.ValidationError('This email is already used by another account.')
        return value.lower()

    def validate_phone(self, value):
        if User.objects.filter(phone=value).exists():
            raise serializers.ValidationError('This mobile number is already used by another account.')
        return value

    def validate(self, data):
        validate_staff_password(data['password'], name=data['name'], email=data['email'])
        return data


class StaffUpdateSerializer(serializers.Serializer):
    name = TrimmedChar(min_length=2, max_length=80, required=False)
    isSuperuser = serializers.BooleanField(required=False)
    isActive = serializers.BooleanField(required=False)
    password = serializers.CharField(write_only=True, trim_whitespace=False, required=False)

    def validate(self, data):
        if 'password' in data:
            member = self.context['member']
            validate_staff_password(data['password'], name=data.get('name', member.name), email=member.email)
        return data


def validate_staff_password(password, name, email):
    try:
        validate_password(password, User(name=name, email=email))
    except DjangoValidationError as e:
        raise serializers.ValidationError({'password': list(e.messages)}) from None
