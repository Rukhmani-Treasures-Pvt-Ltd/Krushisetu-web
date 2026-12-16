"""In-app notifications for farmers, buyers and staff (docs/Notifications-Module.md).

A Notification belongs to one user. It stores a `kind` and the facts (`data`); the app writes the
sentence in the user's language, so one row reads well in English, Hindi and Marathi.
A Broadcast is a message staff send to many users. It is delivered when each user next opens
the app (one Notification row each then), not written for every user at once.
"""
from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class Notification(models.Model):
    class Kind(models.TextChoices):
        # Buyers
        OFFER = 'offer', 'A farmer offered on your requirement'
        REQUIREMENT_STATUS = 'requirement_status', 'Staff changed your requirement'
        REQUIREMENT_ENDING = 'requirement_ending', 'Your requirement ends tomorrow'
        CREDITS = 'credits', 'Staff changed your contact credits'
        # Farmers
        CONTACT_TAKEN = 'contact_taken', 'A buyer got your number'
        REQUIREMENT_MATCH = 'requirement_match', 'A buyer needs a crop you sell'
        LISTING_STATUS = 'listing_status', 'Staff changed your listing'
        BOOST_ENDING = 'boost_ending', 'Your boost ends soon'
        BOOST_ENDED = 'boost_ended', 'Your boost ended'
        # Buyers and farmers
        PAYMENT_REFUNDED = 'payment_refunded', 'Your payment was refunded'
        # Everyone
        BROADCAST = 'broadcast', 'Message from KrushiSetu'
        TICKET_REPLY = 'ticket_reply', 'Support answered your question'
        TICKET_STATUS = 'ticket_status', 'Support resolved or closed your question'
        # Staff
        NEW_USER = 'new_user', 'New farmer or buyer'
        NEW_LISTING = 'new_listing', 'New listing'
        NEW_REQUIREMENT = 'new_requirement', 'New buyer requirement'
        PACK_BOUGHT = 'pack_bought', 'Contact pack bought'
        BOOST_BOUGHT = 'boost_bought', 'Listing boosted'
        NEW_TICKET = 'new_ticket', 'New help ticket'
        TICKET_MESSAGE = 'ticket_message', 'A user wrote on a help ticket'
        TICKET_ASSIGNED = 'ticket_assigned', 'A help ticket was given to you'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications')
    kind = models.CharField(max_length=24, choices=Kind.choices)
    data = models.JSONField(default=dict, blank=True, help_text='The facts the message is written from.')
    link = models.CharField(max_length=200, blank=True, help_text='Where opening it goes, e.g. /requirements/12.')
    # Set for notifications that must not be sent twice (a boost reminder, a broadcast).
    key = models.CharField(max_length=80, blank=True)
    broadcast = models.ForeignKey('Broadcast', on_delete=models.SET_NULL, null=True, blank=True, related_name='deliveries')
    read_at = models.DateTimeField(null=True, blank=True)
    # Deleting only hides it: the key stays, so a reminder or broadcast is not delivered again.
    hidden = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['user', '-created_at'], name='notification_feed'),
            models.Index(fields=['user'], condition=Q(read_at__isnull=True), name='notification_unread'),
        ]
        constraints = [models.UniqueConstraint(fields=['user', 'key'], condition=~Q(key=''), name='notification_once_per_key')]

    def __str__(self):
        return f'{self.get_kind_display()} for {self.user}'


class Broadcast(models.Model):
    """A message from staff to all users, farmers or buyers, optionally in one state or district."""

    class Audience(models.TextChoices):
        ALL = 'all', 'Farmers and buyers'
        FARMER = 'farmer', 'Farmers'
        BUYER = 'buyer', 'Buyers'

    title = models.CharField(max_length=60)
    message = models.CharField(max_length=300)
    audience = models.CharField(max_length=10, choices=Audience.choices, default=Audience.ALL)
    state = models.CharField(max_length=60, blank=True)
    district = models.CharField(max_length=60, blank=True)
    sent_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='+')
    sent_by_name = models.CharField(max_length=80)
    reach = models.PositiveIntegerField(default=0, help_text='Active users it was meant for when it was sent.')
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return self.title
