"""Algorithm 4: counting how often boosted listings are shown (docs/Smart-Boost-Algorithm.md section 20).

"Shown" is counted on the server when a response is sent: a boosted listing placed by its bonus on a
Best match page, or a listing in a Sponsored row. The same viewer (user, or IP for guests) counts once
per BOOST_SEEN_MINUTES, so refreshing a page does not add up. The owner seeing their own listing does
not count.

Counting happens on every page, so it must not write to Postgres each time. Each run has Redis counters

    boost:shown:<run id>   boost:place:<run id>   boost:placed:<run id>

increased with INCR (atomic, so two buyers at the same moment never lose a count). flush() moves them
into BoostRun in batches (manage.py flush_boost_counts, every 5 minutes from cron in production);
pending() lets a report add what is still waiting in Redis, so numbers are live even between flushes.
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import F
from django.utils import timezone

FIELDS = {'shown': 'shown', 'place': 'place_total', 'placed': 'place_count'}
log = logging.getLogger(__name__)


def _key(name, run_id):
    return f'boost:{name}:{run_id}'


def _add(name, run_id, amount):
    key = _key(name, run_id)
    cache.add(key, 0, timeout=None)  # creates the counter only if it is missing
    try:
        cache.incr(key, amount)
    except ValueError:  # flushed away between add and incr: start it again
        cache.add(key, 0, timeout=None)
        cache.incr(key, amount)


def viewer_key(request):
    if request.user.is_authenticated:
        return f'user:{request.user.id}'
    from accounts.throttles import IpScopedThrottle

    return f'ip:{IpScopedThrottle().get_ident(request)}'


def current_runs(listing_ids):
    """{listing id: id of its running BoostRun}. One query."""
    from .models import BoostRun

    now = timezone.now()
    runs = BoostRun.objects.filter(listing_id__in=listing_ids, started_at__lte=now, ends_at__gt=now).order_by('listing_id', '-started_at')
    found = {}
    for listing_id, run_id in runs.values_list('listing_id', 'id'):
        found.setdefault(listing_id, run_id)
    return found


def count_shown(request, shown):
    """shown: [(listing, place or None)] for the sponsored listings in this response.

    Returns how many impressions were counted (repeats within BOOST_SEEN_MINUTES are skipped).
    Counting is best effort: if Redis is down the page is still sent, just not counted."""
    try:
        return _count_shown(request, shown)
    except Exception:  # never fail a buyer's page because of a counter
        log.warning('Boost impressions were not counted', exc_info=True)
        return 0


def _count_shown(request, shown):
    viewer_id = request.user.id if request.user.is_authenticated else None
    shown = [(listing, place) for listing, place in shown if listing.owner_id != viewer_id]
    if not shown:
        return 0
    runs = current_runs([listing.id for listing, _ in shown])
    who = viewer_key(request)
    seconds = settings.BOOST_SEEN_MINUTES * 60
    counted = 0
    for listing, place in shown:
        run_id = runs.get(listing.id)
        if run_id is None:
            continue
        # add() only succeeds for the first sighting in the window: an atomic "seen recently?" check.
        if not cache.add(f'boost:seen:{run_id}:{who}', 1, seconds):
            continue
        _add('shown', run_id, 1)
        if place:
            _add('place', run_id, place)
            _add('placed', run_id, 1)
        counted += 1
    return counted


def pending(run_ids):
    """{run id: {'shown': n, 'place_total': n, 'place_count': n}} still in Redis (not flushed yet)."""
    if not run_ids:
        return {}
    keys = {_key(name, run_id): (run_id, field) for run_id in run_ids for name, field in FIELDS.items()}
    values = cache.get_many(list(keys))
    out = {run_id: dict.fromkeys(FIELDS.values(), 0) for run_id in run_ids}
    for key, value in values.items():
        run_id, field = keys[key]
        out[run_id][field] = int(value or 0)
    return out


def flush(days=None):
    """Moves the Redis counters of runs that ended less than `days` ago (default BOOST_FLUSH_DAYS) or are
    still running into BoostRun: one UPDATE per run with counts. Returns the number of runs updated.

    Each counter is lowered by exactly the amount written (DECR), so counts that arrive during the
    flush stay in Redis for the next one."""
    from .models import BoostRun

    days = settings.BOOST_FLUSH_DAYS if days is None else days
    since = timezone.now() - timedelta(days=days)
    run_ids = list(BoostRun.objects.filter(ends_at__gt=since).values_list('id', flat=True))
    updated = 0
    for run_id, counts in pending(run_ids).items():
        counts = {field: n for field, n in counts.items() if n}
        if not counts:
            continue
        with transaction.atomic():
            for name, field in FIELDS.items():
                if counts.get(field):
                    cache.decr(_key(name, run_id), counts[field])
            BoostRun.objects.filter(pk=run_id).update(**{field: F(field) + n for field, n in counts.items()})
        updated += 1
    return updated


def report(run, unlocks, pending_counts=None):
    """The numbers the farmer sees for one run (stored + still in Redis)."""
    extra = pending_counts if pending_counts is not None else pending([run.id]).get(run.id, {})
    shown = run.shown + extra.get('shown', 0)
    place_total = run.place_total + extra.get('place_total', 0)
    place_count = run.place_count + extra.get('place_count', 0)
    return {
        'startedAt': run.started_at,
        'endsAt': run.ends_at,
        'plan': run.plan,
        'hoursPaid': run.hours_paid,
        'shown': shown,
        'opened': run.opened,
        'clickRate': round(100 * run.opened / shown, 1) if shown else None,
        'averagePlace': round(place_total / place_count, 1) if place_count else None,
        'views': run.views,
        'unlocks': unlocks,
    }


def tips(data):
    """Advice when buyers see the boost but almost nobody opens it."""
    if data['shown'] >= settings.BOOST_LOW_CLICK_MIN_SHOWN and (data['clickRate'] or 0) < settings.BOOST_LOW_CLICK_RATE:
        return [{'code': 'low_clicks', 'clickRate': data['clickRate'] or 0}]
    return []
