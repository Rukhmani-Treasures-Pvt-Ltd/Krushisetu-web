"""Recording the events analytics needs (models.py). Never fails the request that triggers it."""
import logging
import threading

from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone

from .models import ActiveDay, DailyCount

log = logging.getLogger(__name__)
APP_ROLES = ('farmer', 'buyer')


def count(name, amount=1):
    """Adds to today's total for `name` (DailyCount.Name)."""
    day = timezone.localdate()
    try:
        if DailyCount.objects.filter(day=day, name=name).update(count=F('count') + amount):
            return
        try:
            with transaction.atomic():
                DailyCount.objects.create(day=day, name=name, count=amount)
        except IntegrityError:  # another request created today's row first
            DailyCount.objects.filter(day=day, name=name).update(count=F('count') + amount)
    except Exception:
        log.warning('Daily count %s was not recorded', name, exc_info=True)


# Who was already recorded today, per server process. It saves a database write on every request
# after the first; the unique constraint still stops duplicates across processes. Kept in memory,
# not Redis, so it resets with the process and test runs cannot touch the live server's record.
_seen = {'day': None, 'users': set()}
_lock = threading.Lock()


def mark_active(user):
    """Records that a farmer or buyer used the app today (once per person per day)."""
    if getattr(user, 'role', None) not in APP_ROLES:
        return
    day = timezone.localdate()
    with _lock:
        if _seen['day'] != day:
            _seen['day'], _seen['users'] = day, set()
        if user.pk in _seen['users']:
            return
        _seen['users'].add(user.pk)
    try:
        ActiveDay.objects.bulk_create([ActiveDay(user_id=user.pk, day=day, role=user.role)], ignore_conflicts=True)
    except Exception:
        with _lock:
            _seen['users'].discard(user.pk)  # try again on the next request
        log.warning('Active day was not recorded', exc_info=True)


def forget_active():
    """Tests: start the in-memory record again."""
    with _lock:
        _seen['day'], _seen['users'] = None, set()
