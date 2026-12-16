"""Boosting a listing: the rules and the change itself (docs/Smart-Boost-Algorithm.md section 20).

Used by payments/flow.py after a boost is paid for, and by the test-mode BoostView. A new plan adds
its hours after the running boost, so the bonus never stops in between, and extends the same BoostRun
(one report for the whole continuous boost); after a boost ended, a new run starts.
"""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import BoostRun, Listing
from .search import item_key


class BoostError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code, self.message = code, message


def check(listing, plan, now=None):
    """Returns when the boost would end. Raises BoostError when the plan cannot be bought now."""
    if plan not in settings.BOOST_PLANS:
        raise BoostError('unknown_plan', 'This boost plan does not exist.')
    if listing.status != Listing.Status.ACTIVE:
        raise BoostError('listing_not_active', 'Only live listings can be boosted.')
    now = now or timezone.now()
    running = bool(listing.boosted_until and listing.boosted_until > now)
    until = (listing.boosted_until if running else now) + timedelta(hours=settings.BOOST_PLANS[plan])
    if until - now > timedelta(days=settings.BOOST_MAX_DAYS_AHEAD):
        raise BoostError('boost_too_long', f'A listing can be boosted at most {settings.BOOST_MAX_DAYS_AHEAD} days ahead.')
    crop = item_key(listing.category, listing.variety)
    others = Listing.objects.filter(owner_id=listing.owner_id, status=Listing.Status.ACTIVE, boosted_until__gt=now).exclude(pk=listing.pk)
    if any(item_key(other.category, other.variety) == crop for other in others):
        raise BoostError('boost_same_crop', 'You already have a boosted listing of this crop. Boost one listing per crop at a time.')
    return until


@transaction.atomic
def apply(listing_id, plan):
    """Boosts the listing (row locked, rules checked again). Returns (listing, until). Raises BoostError."""
    listing = Listing.objects.select_for_update().get(pk=listing_id)
    now = timezone.now()
    until = check(listing, plan, now)
    hours = settings.BOOST_PLANS[plan]
    running = bool(listing.boosted_until and listing.boosted_until > now)
    run = BoostRun.objects.select_for_update().filter(listing=listing, ends_at__gt=now).first() if running else None
    if run:
        run.ends_at, run.plan, run.hours_paid = until, plan, run.hours_paid + hours
        run.save(update_fields=['ends_at', 'plan', 'hours_paid'])
    else:
        BoostRun.objects.create(listing=listing, plan=plan, hours_paid=hours, started_at=now, ends_at=until)
    listing.boosted_until = until
    listing.boost_plan = plan
    listing.save(update_fields=['boosted_until', 'boost_plan'])
    return listing, until


@transaction.atomic
def take_back(listing_id, hours):
    """A refunded boost: shortens the boost by `hours` (never before now). Returns the hours taken back."""
    listing = Listing.objects.select_for_update().filter(pk=listing_id).first()
    now = timezone.now()
    if listing is None or not (listing.boosted_until and listing.boosted_until > now):
        return 0
    until = max(now, listing.boosted_until - timedelta(hours=hours))
    taken = round((listing.boosted_until - until).total_seconds() / 3600, 1)
    run = BoostRun.objects.select_for_update().filter(listing=listing, ends_at__gt=now).first()
    if run:
        run.ends_at = until
        run.hours_paid = max(0, run.hours_paid - hours)
        run.save(update_fields=['ends_at', 'hours_paid'])
    listing.boosted_until = until
    listing.save(update_fields=['boosted_until'])
    return taken
