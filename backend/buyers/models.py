"""Buyer data: contact credits, unlocked farmer numbers and saved listings."""
from django.conf import settings
from django.db import models


class CreditEntry(models.Model):
    """One change to a buyer's contact credits. The balance is User.contact_credits (see credits.py)."""

    class Reason(models.TextChoices):
        PACK = 'pack', 'Contact pack bought'
        UNLOCK = 'unlock', 'Farmer number unlocked'
        STAFF = 'staff', 'Changed by staff'

    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='credit_entries')
    change = models.IntegerField(help_text='Credits added (positive) or used (negative).')
    balance_after = models.PositiveIntegerField(editable=False)
    reason = models.CharField(max_length=10, choices=Reason.choices)
    pack = models.CharField(max_length=20, blank=True)
    amount_paid = models.PositiveIntegerField('amount paid (₹)', default=0)
    test_mode = models.BooleanField(default=False, help_text='Bought while payments were in test mode (nothing was paid).')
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


class ContactUnlock(models.Model):
    """A buyer got a farmer's number. One per buyer and farmer: it covers all that farmer's listings.

    The farmer's name, number and crop are copied, so the contact stays even if the listing
    or the account is removed later.
    """

    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='unlocked_contacts')
    farmer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='contact_unlocks')
    listing = models.ForeignKey('listings.Listing', on_delete=models.SET_NULL, null=True, blank=True, related_name='unlocks')
    farmer_name = models.CharField(max_length=80)
    phone = models.CharField(max_length=13)
    crop_category = models.CharField(max_length=20)
    crop_variety = models.CharField(max_length=60)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['buyer', 'farmer'], name='one_unlock_per_buyer_and_farmer')]

    def __str__(self):
        return f'{self.buyer} unlocked {self.farmer_name}'


class SavedListing(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='saved_listings')
    listing = models.ForeignKey('listings.Listing', on_delete=models.CASCADE, related_name='saves')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['user', 'listing'], name='save_listing_once')]
