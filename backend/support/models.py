"""Help and support tickets (docs/Support-Module.md).

A farmer or buyer opens a Ticket with a first message. Staff and the user then write
TicketMessages back and forth. Staff can also leave internal notes the user never sees.
Status changes are written into the conversation as short "event" lines, so the
conversation is also the ticket's history.

    open --staff reply--> in_progress --staff resolves--> resolved --7 days, no reply--> closed
      ^                                                       |
      +---------------- user writes again --------------------+
The user can close the ticket at any time ("my problem is solved").
"""
from django.conf import settings
from django.db import models
from django.utils import timezone


class Ticket(models.Model):
    class Topic(models.TextChoices):
        ACCOUNT = 'account', 'My account or sign-in'
        LISTING = 'listing', 'Crop listings'
        REQUIREMENT = 'requirement', 'Buyer requirements and offers'
        CONTACTS = 'contacts', 'Contact numbers and credits'
        BOOST = 'boost', 'Boost plans'
        PAYMENT = 'payment', 'Payments'
        OTHER = 'other', 'Something else'

    class Status(models.TextChoices):
        OPEN = 'open', 'Open'
        IN_PROGRESS = 'in_progress', 'In progress'
        RESOLVED = 'resolved', 'Resolved'
        CLOSED = 'closed', 'Closed'

    class Priority(models.TextChoices):
        HIGH = 'high', 'High'
        MEDIUM = 'medium', 'Medium'
        LOW = 'low', 'Low'

    class Turn(models.TextChoices):
        STAFF = 'staff', 'Staff'  # the user wrote last: staff should answer
        USER = 'user', 'User'     # staff answered: waiting for the user

    ACTIVE = (Status.OPEN, Status.IN_PROGRESS)

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='tickets')
    topic = models.CharField(max_length=16, choices=Topic.choices, default=Topic.OTHER)
    subject = models.CharField(max_length=120)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    priority = models.CharField(max_length=8, choices=Priority.choices, default=Priority.MEDIUM)
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+',
                                 limit_choices_to={'role': 'staff'})
    waiting_on = models.CharField(max_length=5, choices=Turn.choices, default=Turn.STAFF)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now, help_text='Last message or change.')
    resolved_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-updated_at', '-id']
        indexes = [
            models.Index(fields=['user', '-updated_at'], name='ticket_user_feed'),
            models.Index(fields=['status', '-updated_at'], name='ticket_queue'),
        ]

    def __str__(self):
        return f'#{self.pk} {self.subject}'

    @property
    def active(self):
        return self.status in self.ACTIVE


class TicketMessage(models.Model):
    class Kind(models.TextChoices):
        USER = 'user', 'From the user'
        STAFF = 'staff', 'Staff reply'
        NOTE = 'note', 'Internal note'      # staff only
        EVENT = 'event', 'Status change'    # a short line, e.g. "Marked resolved"

    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name='messages')
    kind = models.CharField(max_length=5, choices=Kind.choices)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    # Copied, so the conversation still reads well if the account is removed.
    author_name = models.CharField(max_length=80, blank=True)
    text = models.CharField(max_length=2000)
    # Staff-only lines: internal notes, and changes of priority or assignee.
    internal = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'{self.get_kind_display()} on ticket {self.ticket_id}'
