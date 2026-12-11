"""Buyer requirements ("I need 50 quintal onion in Pune by 20 Dec") and farmers' offers on them.

A requirement is open until the buyer closes it, staff hide it, or its needed-by date passes
(then it shows as expired; nothing has to run to close it). Farmers send one offer each; the
buyer gets an offering farmer's number the usual way (1 contact credit, visible 15 days).
"""
from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone

from accounts.validators import STATE_CHOICES
from listings.models import Listing


def crop_title(category, variety):
    """Same as Listing.title: "<variety> <crop>" for crop categories (e.g. "Sharbati Wheat")."""
    name = variety.strip()
    if category not in Listing.CROP_CATEGORIES:
        return name
    crop = Listing.Category(category).label
    return name if crop.lower() in name.lower() else f'{name} {crop}'


class RequirementQuerySet(models.QuerySet):
    def live(self):
        """Open and not past the needed-by date: the ones farmers can see and answer."""
        return self.filter(status=Requirement.Status.OPEN, needed_by__gte=timezone.localdate())


class Requirement(models.Model):
    class Status(models.TextChoices):
        OPEN = 'open', 'Open'
        CLOSED = 'closed', 'Closed'    # by the buyer (or staff)
        HIDDEN = 'hidden', 'Hidden'    # by staff, with a reason

    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='requirements')
    category = models.CharField(max_length=20, choices=Listing.Category.choices)
    variety = models.CharField(max_length=60)
    quantity = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    unit = models.CharField(max_length=10, choices=Listing.Unit.choices, default=Listing.Unit.QUINTAL)
    price = models.DecimalField(
        'expected price (₹ per unit)', max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal('0.01'))],
    )
    needed_by = models.DateField()
    state = models.CharField(max_length=50, choices=STATE_CHOICES)
    district = models.CharField(max_length=60)
    note = models.TextField(max_length=500, blank=True)

    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN, db_index=True)
    hide_reason = models.CharField(max_length=200, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = RequirementQuerySet.as_manager()

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['status', 'needed_by'])]

    def __str__(self):
        return f'{self.title} for {self.buyer.name or self.buyer.phone}'

    @property
    def title(self):
        return crop_title(self.category, self.variety)

    @property
    def is_expired(self):
        return self.status == self.Status.OPEN and self.needed_by < timezone.localdate()

    @property
    def is_live(self):
        return self.status == self.Status.OPEN and not self.is_expired

    @property
    def shown_status(self):
        """open, expired, closed or hidden."""
        return 'expired' if self.is_expired else self.status


class Offer(models.Model):
    """A farmer's answer to a requirement. One per farmer; withdrawing keeps the row."""

    class Status(models.TextChoices):
        ACTIVE = 'active', 'Active'
        WITHDRAWN = 'withdrawn', 'Withdrawn'

    requirement = models.ForeignKey(Requirement, on_delete=models.CASCADE, related_name='offers')
    farmer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='requirement_offers')
    listing = models.ForeignKey(Listing, on_delete=models.SET_NULL, null=True, blank=True, related_name='offers')
    price = models.DecimalField('price (₹ per unit)', max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    quantity = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    message = models.TextField(max_length=300, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['requirement', 'farmer'], name='one_offer_per_farmer')]

    def __str__(self):
        return f'{self.farmer} on {self.requirement}'
