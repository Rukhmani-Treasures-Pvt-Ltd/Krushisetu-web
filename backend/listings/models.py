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

    # How many of each unit make one quintal.
    PER_QUINTAL = {'quintal': Decimal(1), 'kg': Decimal(100), 'ton': Decimal('0.1')}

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
    unit = models.CharField(max_length=10, choices=Unit.choices, default=Unit.QUINTAL)
    price = models.DecimalField('price (₹ per unit)', max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    # Kept in step with price and unit, so listings sold per kg and per quintal sort together.
    price_per_quintal = models.DecimalField(max_digits=14, decimal_places=2, editable=False)
    negotiable = models.BooleanField(default=True)
    location = models.CharField(max_length=120)
    # Copied from the farmer's profile when the listing is made, for filtering by place.
    state = models.CharField(max_length=50, choices=STATE_CHOICES, blank=True)
    district = models.CharField(max_length=60, blank=True)
    delivery = models.CharField(max_length=10, choices=Delivery.choices)
    description = models.TextField(max_length=500, blank=True)

    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    reject_reason = models.CharField(max_length=200, blank=True)
    views = models.PositiveIntegerField(default=0)
    boost_plan = models.CharField(max_length=20, blank=True)
    boosted_until = models.DateTimeField(null=True, blank=True)
    # When the current (or last) boost started, and how many views it got (for the farmer's boost report).
    boost_started_at = models.DateTimeField(null=True, blank=True)
    boost_views = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['status', 'group', '-created_at'])]

    def __str__(self):
        return f'{self.title} ({self.owner.name or self.owner.phone})'

    def save(self, *args, **kwargs):
        self.group = self.GROUPS.get(self.category, '')
        self.price_per_quintal = (Decimal(self.price) * self.PER_QUINTAL[self.unit]).quantize(Decimal('0.01'))
        if kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = {*kwargs['update_fields'], 'group', 'price_per_quintal', 'updated_at'}
        super().save(*args, **kwargs)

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
