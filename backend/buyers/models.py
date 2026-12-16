"""Buyer data: contact credits, unlocked farmer numbers and saved listings."""
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


class CreditEntry(models.Model):
    """One change to a buyer's contact credits. The balance is User.contact_credits (see credits.py)."""

    class Reason(models.TextChoices):
        PACK = 'pack', 'Contact pack bought'
        UNLOCK = 'unlock', 'Farmer number unlocked'
        STAFF = 'staff', 'Changed by staff'
        REFUND = 'refund', 'Pack refunded'

    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='credit_entries')
    change = models.IntegerField(help_text='Credits added (positive) or used (negative).')
    balance_after = models.PositiveIntegerField(editable=False)
    reason = models.CharField(max_length=10, choices=Reason.choices)
    pack = models.CharField(max_length=20, blank=True)
    amount_paid = models.PositiveIntegerField('amount paid (₹)', default=0)
    test_mode = models.BooleanField(default=False, help_text='Bought while payments were in test mode (nothing was paid).')
    # The payment a pack was bought (or refunded) with. Empty for unlocks, staff changes and packs bought
    # before the payments module.
    payment = models.ForeignKey('payments.Payment', on_delete=models.SET_NULL, null=True, blank=True, related_name='credit_entries')
    note = models.CharField(max_length=200, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', editable=False
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        verbose_name = 'credit history entry'
        verbose_name_plural = 'credit history'

    def __str__(self):
        return f'{self.change:+d} for {self.buyer} ({self.get_reason_display()})'


def contact_expiry():
    return timezone.now() + timedelta(days=settings.CONTACT_VISIBLE_DAYS)


class ContactUnlockQuerySet(models.QuerySet):
    def visible(self):
        """Unlocks whose number the buyer can still see."""
        return self.filter(expires_at__gt=timezone.now())


class ContactUnlock(models.Model):
    """A buyer got a farmer's number for one listing (or one offer on a requirement). It covers only
    that listing, not the farmer's other listings, and stays visible for CONTACT_VISIBLE_DAYS; after
    that the buyer has to unlock it again (a new row, so every paid unlock is kept). At most one
    visible unlock per buyer and listing or offer (checked in buyers.views.unlock_farmer).

    The farmer's name, number and crop are copied, so the contact stays even if the listing
    or the account is removed later.
    """

    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='unlocked_contacts')
    farmer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='contact_unlocks')
    listing = models.ForeignKey('listings.Listing', on_delete=models.SET_NULL, null=True, blank=True, related_name='unlocks')
    # Set when the number was unlocked from a farmer's offer on this buyer requirement.
    requirement = models.ForeignKey(
        'requirements.Requirement', on_delete=models.SET_NULL, null=True, blank=True, related_name='unlocks'
    )
    farmer_name = models.CharField(max_length=80)
    phone = models.CharField(max_length=13)
    crop_category = models.CharField(max_length=20)
    crop_variety = models.CharField(max_length=60)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(default=contact_expiry, help_text='The number is hidden from the buyer after this.')

    objects = ContactUnlockQuerySet.as_manager()

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['buyer', 'expires_at'], name='unlock_buyer_expiry')]

    def __str__(self):
        return f'{self.buyer} unlocked {self.farmer_name}'

    @property
    def is_visible(self):
        return self.expires_at > timezone.now()


class SavedListing(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='saved_listings')
    listing = models.ForeignKey('listings.Listing', on_delete=models.CASCADE, related_name='saves')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['user', 'listing'], name='save_listing_once')]


class BuyerInterest(models.Model):
    """How much a buyer is into one crop or category (Algorithm 5, buyers/interests.py).

    key is "item:onion" or "cat:vegetables". The score fades by half every INTEREST_HALF_LIFE_DAYS; it is
    stored as (score, updated_at) and the fading is worked out when the row is read or changed, so no
    nightly job is needed.
    """

    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='interests')
    key = models.CharField(max_length=70)
    score = models.FloatField(default=0)
    updated_at = models.DateTimeField()

    class Meta:
        ordering = ['buyer', 'key']
        constraints = [models.UniqueConstraint(fields=['buyer', 'key'], name='one_interest_per_key')]

    def __str__(self):
        return f'{self.buyer_id} {self.key} {self.score:.2f}'
