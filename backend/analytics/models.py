"""Analytics: the little the platform has to record for itself (docs/Analytics-Module.md).

Most numbers are counted from the records that already exist (users, listings, unlocks, requirements,
credit history, boost runs, tickets). Two things leave no record of their own, so they are kept here:

- ActiveDay: a farmer or buyer used the app on a day (one row per person per day).
- DailyCount: per-day totals of events with no table: searches, searches that found nothing, and
  listing views (Listing.views is only a running total).

Both start counting from the day this module was installed.
"""
from django.conf import settings
from django.db import models


class ActiveDay(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='+')
    day = models.DateField()
    role = models.CharField(max_length=10, help_text='farmer or buyer, copied so counts need no join.')

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'day'], name='one_active_day_per_user')]
        indexes = [models.Index(fields=['day', 'role'], name='active_day_role')]
        verbose_name = 'active day'

    def __str__(self):
        return f'{self.user_id} on {self.day}'


class DailyCount(models.Model):
    class Name(models.TextChoices):
        SEARCH = 'search', 'Searches'
        SEARCH_EMPTY = 'search_empty', 'Searches that found nothing'
        LISTING_VIEW = 'listing_view', 'Listing views'

    day = models.DateField()
    name = models.CharField(max_length=30, choices=Name.choices)
    count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['day', 'name'], name='one_count_per_day_and_name')]
        ordering = ['-day', 'name']

    def __str__(self):
        return f'{self.name} on {self.day}: {self.count}'


class SavedReport(models.Model):
    """A report a staff member saved to open again (shared with all staff)."""

    class Kind(models.TextChoices):
        REPORT = 'report', 'Built-in report'
        CUSTOM = 'custom', 'Custom report'

    name = models.CharField(max_length=80)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    source = models.CharField(max_length=20, help_text='users, crops, requirements, connections, credits, revenue or boosts.')
    config = models.JSONField(default=dict, blank=True, help_text='range, group, columns, status.')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='+')
    created_by_name = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return self.name
