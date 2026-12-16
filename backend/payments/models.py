"""Payments for contact packs (buyers) and boosts (farmers). See docs/Payments-Module.md.

One Payment row per checkout. It starts as "created" when the gateway order is made, becomes "paid"
when the gateway confirms the money (checked signature, or the webhook), and "refunded" when staff
give the money back. The buyer's credits or the farmer's boost are given exactly once, inside the
same database transaction that marks the payment paid (`fulfilled_at`).
"""
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone

# A checkout nobody finished within this time shows as "not completed" (it can still be paid later).
ABANDONED_AFTER = timedelta(minutes=30)


class Payment(models.Model):
    class Kind(models.TextChoices):
        PACK = 'pack', 'Contact pack'
        BOOST = 'boost', 'Listing boost'

    class Status(models.TextChoices):
        CREATED = 'created', 'Waiting for payment'
        PAID = 'paid', 'Paid'
        FAILED = 'failed', 'Failed or cancelled'
        REFUNDED = 'refunded', 'Refunded'

    # The account is kept as a name and number too, so the record stays readable for the accounts
    # after the user is deleted.
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='payments')
    user_name = models.CharField(max_length=80, blank=True)
    user_phone = models.CharField(max_length=13, blank=True)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    item = models.CharField(max_length=20, help_text='The contact pack or boost plan.')
    listing = models.ForeignKey('listings.Listing', on_delete=models.SET_NULL, null=True, blank=True, related_name='payments')
    listing_title = models.CharField(max_length=120, blank=True)
    amount = models.PositiveIntegerField('amount (₹)')
    gateway = models.CharField(max_length=20, help_text='razorpay, or simulator for test payments.')
    test = models.BooleanField(default=False, help_text='A test payment: no money was taken.')
    order_id = models.CharField(max_length=40, unique=True)
    payment_id = models.CharField(max_length=40, blank=True, db_index=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.CREATED)
    failure_reason = models.CharField(max_length=200, blank=True)
    confirmed_by = models.CharField(max_length=10, blank=True, help_text='checkout, webhook or check: how the payment was confirmed.')
    # What the payment bought, once given: {"credits": 20, "balance": 23} or {"until": "...", "hours": 30}.
    result = models.JSONField(default=dict, blank=True)
    fulfilled_at = models.DateTimeField(null=True, blank=True)
    refund_id = models.CharField(max_length=40, blank=True)
    refund_note = models.CharField(max_length=200, blank=True)
    # What the refund took back: {"credits": 18} or {"hours": 30}.
    refund_result = models.JSONField(default=dict, blank=True)
    refunded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    refunded_by_name = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    refunded_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['user', '-created_at'], name='payment_user_recent'),
            models.Index(fields=['status', '-created_at'], name='payment_status_recent'),
        ]

    def __str__(self):
        return f'{self.get_kind_display()} {self.item} ₹{self.amount} ({self.status}) {self.order_id}'

    @property
    def shown_status(self):
        """created -> "abandoned" when nobody finished the checkout within ABANDONED_AFTER."""
        if self.status == self.Status.CREATED and timezone.now() - self.created_at > ABANDONED_AFTER:
            return 'abandoned'
        return self.status

    @property
    def amount_paise(self):
        return self.amount * 100
