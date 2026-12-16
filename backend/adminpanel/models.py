"""What staff did in the admin panel (who, what, when), shown on each user and listing."""
from django.conf import settings
from django.db import models


class Activity(models.Model):
    class Action(models.TextChoices):
        LISTING_STATUS = 'listing_status', 'Changed a listing status'
        USER_BLOCKED = 'user_blocked', 'Blocked a user'
        USER_UNBLOCKED = 'user_unblocked', 'Unblocked a user'
        CREDITS = 'credits', 'Changed contact credits'
        STAFF_ADDED = 'staff_added', 'Added a staff member'
        STAFF_CHANGED = 'staff_changed', 'Changed a staff member'
        REQUIREMENT_STATUS = 'requirement_status', 'Changed a requirement status'
        PAYMENT_REFUNDED = 'payment_refunded', 'Refunded a payment'

    class Target(models.TextChoices):
        USER = 'user', 'User'
        LISTING = 'listing', 'Listing'
        REQUIREMENT = 'requirement', 'Buyer requirement'
        PAYMENT = 'payment', 'Payment'

    # The staff member's name is copied, so the entry still reads well if the account is removed.
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='+')
    actor_name = models.CharField(max_length=80)
    action = models.CharField(max_length=20, choices=Action.choices)
    target_type = models.CharField(max_length=20, choices=Target.choices)
    target_id = models.PositiveBigIntegerField()
    summary = models.CharField(max_length=300)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']
        verbose_name_plural = 'activity'
        indexes = [models.Index(fields=['target_type', 'target_id', '-created_at'])]

    def __str__(self):
        return f'{self.actor_name}: {self.summary}'


def log(actor, action, target, summary):
    """Records one staff action. `target` is a User, a Listing, a Requirement or a Payment."""
    kind = Activity.Target(target._meta.model_name)
    return Activity.objects.create(
        actor=actor, actor_name=actor.name or actor.email, action=action, target_type=kind, target_id=target.pk, summary=summary[:300]
    )
