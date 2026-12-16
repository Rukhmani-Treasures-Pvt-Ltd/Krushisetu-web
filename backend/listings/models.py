"""Crop listings that farmers publish and buyers browse.

Choices match the React sell form (frontend/src/data/sellOptions.js).
"""
from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone

from accounts.validators import STATE_CHOICES


class Listing(models.Model):
    class Category(models.TextChoices):
        RICE = 'rice', 'Rice'
        WHEAT = 'wheat', 'Wheat'
        MAIZE = 'maize', 'Maize'
        VEGETABLES = 'vegetables', 'Vegetables'
        FRUITS = 'fruits', 'Fruits'
        PULSES = 'pulses', 'Pulses'
        OILSEEDS = 'oilseeds', 'Oilseeds'
        SPICES = 'spices', 'Spices'
        COTTON = 'cotton', 'Cotton'
        SUGARCANE = 'sugarcane', 'Sugarcane'
        FLOWERS = 'flowers', 'Flowers'
        OTHERS = 'others', 'Others'

    # The Explore category each sell category shows under ('' = only under "All listings").
    GROUPS = {
        'rice': 'grains', 'wheat': 'grains', 'maize': 'grains', 'vegetables': 'vegetables',
        'fruits': 'fruits', 'pulses': 'pulses', 'oilseeds': 'oilseeds', 'spices': 'spices',
        'cotton': '', 'sugarcane': '', 'flowers': 'flowers', 'others': '',
    }
    # For these the category is the crop itself, so the title is "<variety> <crop>" (e.g. "Raja Wheat").
    CROP_CATEGORIES = {'rice', 'wheat', 'maize', 'cotton', 'sugarcane'}

    class Grade(models.TextChoices):
        PREMIUM = 'Premium', 'Premium'
        A = 'A', 'A'
        B = 'B', 'B'
        C = 'C', 'C'

    class Unit(models.TextChoices):
        QUINTAL = 'quintal', 'Quintal'
        KG = 'kg', 'Kg'
        TON = 'ton', 'Ton'
        PIECE = 'piece', 'Piece'
        DOZEN = 'dozen', 'Dozen'

    # Weight units: how many of each make one quintal. Prices per weight are compared per quintal.
    PER_QUINTAL = {'quintal': Decimal(1), 'kg': Decimal(100), 'ton': Decimal('0.1')}
    # Count units: how many pieces each is. Prices per piece or dozen are compared per piece.
    PIECES = {'piece': Decimal(1), 'dozen': Decimal(12)}

    class Delivery(models.TextChoices):
        PICKUP = 'pickup', 'Pickup only'
        DELIVERY = 'delivery', 'Delivery available'
        BOTH = 'both', 'Pickup & delivery'

    class Status(models.TextChoices):
        ACTIVE = 'active', 'Active'          # visible to everyone
        INACTIVE = 'inactive', 'Hidden'      # hidden by staff
        SOLD = 'sold', 'Sold'
        REJECTED = 'rejected', 'Rejected'    # hidden by staff, with a reason
        DELETED = 'deleted', 'Deleted'       # deleted by the farmer; kept for history

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='listings')
    category = models.CharField(max_length=20, choices=Category.choices)
    group = models.CharField(max_length=20, blank=True, editable=False, db_index=True)
    variety = models.CharField(max_length=60)
    grade = models.CharField(max_length=10, choices=Grade.choices)
    quantity = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    unit = models.CharField('quantity unit', max_length=10, choices=Unit.choices, default=Unit.QUINTAL)
    price = models.DecimalField('price (₹ per price unit)', max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    # The farmer picks it on the price step, separately from the quantity unit (e.g. 50 quintal at ₹30 per kg).
    # Empty when saving means "same as the quantity unit".
    price_unit = models.CharField(max_length=10, choices=Unit.choices, blank=True)
    # Kept in step with price and price unit, so listings priced per kg and per quintal sort together.
    # Only one is set: per quintal for weight units, per piece for piece and dozen.
    price_per_quintal = models.DecimalField(max_digits=14, decimal_places=2, null=True, editable=False)
    price_per_piece = models.DecimalField(max_digits=14, decimal_places=4, null=True, editable=False)
    negotiable = models.BooleanField(default=True)
    # "Taluka, District, State" (place_text), shown to buyers. Never the village.
    location = models.CharField(max_length=120)
    # Chosen on the sell form (filled in from the farmer's profile), for filtering by place.
    state = models.CharField(max_length=50, choices=STATE_CHOICES, blank=True)
    district = models.CharField(max_length=60, blank=True)
    taluka = models.CharField(max_length=60, blank=True)
    delivery = models.CharField(max_length=10, choices=Delivery.choices)
    description = models.TextField(max_length=500, blank=True)

    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    reject_reason = models.CharField(max_length=200, blank=True)
    views = models.PositiveIntegerField(default=0)
    boost_plan = models.CharField(max_length=20, blank=True)
    # Ranking reads only this (fast); each boost's history and counts are in BoostRun.
    boosted_until = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['status', 'group', '-created_at'])]

    def __str__(self):
        return f'{self.title} ({self.owner.name or self.owner.phone})'

    def save(self, *args, **kwargs):
        self.group = self.GROUPS.get(self.category, '')
        self.price_unit = self.price_unit or self.unit
        price = Decimal(self.price)
        if self.price_unit in self.PER_QUINTAL:
            self.price_per_quintal, self.price_per_piece = (price * self.PER_QUINTAL[self.price_unit]).quantize(Decimal('0.01')), None
        else:
            self.price_per_quintal, self.price_per_piece = None, (price / self.PIECES[self.price_unit]).quantize(Decimal('0.0001'))
        if kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = {*kwargs['update_fields'], 'group', 'price_unit', 'price_per_quintal', 'price_per_piece', 'updated_at'}
        super().save(*args, **kwargs)

    @staticmethod
    def place_text(taluka, district, state):
        """What buyers see as the listing's place: taluka, district and state (never the village)."""
        return ', '.join(part.strip() for part in (taluka, district, state) if part and part.strip())

    @classmethod
    def basis(cls, unit):
        """'weight' (compared per quintal) or 'count' (compared per piece)."""
        return 'weight' if unit in cls.PER_QUINTAL else 'count'

    @classmethod
    def in_unit(cls, base, unit):
        """A price per quintal (weight units) or per piece (piece, dozen) as a price per `unit`."""
        return Decimal(base) / cls.PER_QUINTAL[unit] if unit in cls.PER_QUINTAL else Decimal(base) * cls.PIECES[unit]

    @property
    def base_price(self):
        """The price per quintal, or per piece for piece and dozen prices: comparable with other listings of the same basis."""
        return self.price_per_quintal if self.price_per_quintal is not None else self.price_per_piece

    @property
    def title(self):
        """Same as listingTitle() in the React app (English)."""
        name = self.variety.strip()
        if self.category not in self.CROP_CATEGORIES:
            return name
        crop = self.get_category_display()
        return name if crop.lower() in name.lower() else f'{name} {crop}'

    @property
    def is_boosted(self):
        return bool(self.boosted_until and self.boosted_until > timezone.now())


def photo_path(photo, filename):
    return f'listings/{photo.listing_id}/{filename}'


class ListingPhoto(models.Model):
    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name='photos')
    image = models.ImageField(upload_to=photo_path)
    position = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['position', 'id']

    def __str__(self):
        return f'Photo {self.position + 1} of listing {self.listing_id}'


class BoostRun(models.Model):
    """One continuous boost of a listing (Algorithm 4, docs/Smart-Boost-Algorithm.md section 20).

    Buying a plan while a boost runs extends the same run; buying after it ended starts a new run.
    `shown` and the place totals arrive in batches from Redis (listings/impressions.py); add
    impressions.pending() to them for live numbers.
    """

    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name='boost_runs')
    plan = models.CharField(max_length=20, help_text='The last plan bought for this run.')
    hours_paid = models.PositiveIntegerField(default=0)
    started_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    # Times a buyer was shown it with its bonus (Best match page or Sponsored row); same buyer once per 30 minutes.
    shown = models.PositiveIntegerField(default=0)
    # Sum and count of its places on Best match pages, for the average place (Sponsored rows have no place).
    place_total = models.PositiveIntegerField(default=0)
    place_count = models.PositiveIntegerField(default=0)
    # Times it was opened from a sponsored card, and opened at all, while the boost ran.
    opened = models.PositiveIntegerField(default=0)
    views = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['-started_at', '-id']
        indexes = [models.Index(fields=['listing', '-started_at'], name='boostrun_listing_start'), models.Index(fields=['ends_at'], name='boostrun_ends')]

    def __str__(self):
        return f'{self.plan} boost of listing {self.listing_id} from {self.started_at:%Y-%m-%d %H:%M}'


class SearchGap(models.Model):
    """A search that no active listing matched (Algorithm 8, listings/nothing_found.py): crops buyers
    want that nobody is selling. One row per search text, counted again each time (the same viewer
    once per 10 minutes). Shown in the admin panel as "Searched, not listed"."""

    text = models.CharField(max_length=100, unique=True, help_text='The words searched, after spelling fixes.')
    items = models.CharField(max_length=120, blank=True, help_text='Crops recognised in it, comma-separated.')
    searches = models.PositiveIntegerField(default=1)
    first_searched_at = models.DateTimeField()
    last_searched_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ['-last_searched_at']

    def __str__(self):
        return f'{self.text} ({self.searches})'
