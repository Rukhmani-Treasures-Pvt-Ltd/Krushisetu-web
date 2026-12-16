"""Creating notifications (docs/Notifications-Module.md).

Two ways a notification is made:

1. On an event, by the view that caused it (an offer, an unlock, a staff change...): the
   functions in the "events" part below. They run inside the same request.
2. On a schedule nobody has to run: reminders and broadcasts are made by catch_up() when the
   user next opens the app (the bell asks for the unread count). Each has a `key`, so it is
   made once however often catch_up() runs.

Nothing here may break the action that caused it: failures are logged and swallowed.
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .models import Broadcast, Notification

log = logging.getLogger(__name__)

KEEP_DAYS = 90             # older notifications are deleted
BROADCAST_DAYS = 30        # a broadcast reaches users who open the app within this many days
BOOST_ENDED_DAYS = 3       # "your boost ended" is still worth telling this long after
CATCH_UP_SECONDS = 60      # catch_up() runs at most once a minute per user
MATCH_LIMIT = 50           # farmers told about one new requirement


def num(value):
    """Decimal -> int or float (JSON)."""
    value = float(value)
    return int(value) if value.is_integer() else value


def save(rows):
    """Insert notifications; a row whose (user, key) exists already is skipped. Never raises."""
    if not rows:
        return 0
    try:
        with transaction.atomic():
            Notification.objects.bulk_create(rows, ignore_conflicts=True)
        return len(rows)
    except Exception:
        log.warning('Notifications were not saved', exc_info=True)
        return 0


def notify(user, kind, data=None, link='', key=''):
    if user is None or not user.is_active:
        return 0
    return save([Notification(user=user, kind=kind, data=data or {}, link=link, key=key)])


def notify_staff(kind, data, link=''):
    """The same alert for every active staff member (each has their own read state)."""
    from accounts.models import User

    try:
        staff = list(User.objects.filter(role=User.Role.STAFF, is_active=True).values_list('pk', flat=True))
    except Exception:
        log.warning('Staff were not notified', exc_info=True)
        return 0
    return save([Notification(user_id=pk, kind=kind, data=data, link=link) for pk in staff])


# ---------- events ----------

def offer_sent(offer, created):
    """Buyer: a farmer sent (or changed) an offer on their requirement."""
    requirement = offer.requirement
    notify(requirement.buyer, Notification.Kind.OFFER, {
        'requirementId': requirement.pk, 'crop': requirement.title, 'price': num(offer.price),
        'quantity': num(offer.quantity), 'unit': requirement.unit, 'district': offer.farmer.district,
        'changed': not created,
    }, link=f'/requirements/{requirement.pk}')


def contact_taken(unlock, buyer):
    """Farmer: a buyer got their number (only a new, paid unlock; not a still-visible one)."""
    from requirements.models import crop_title

    link = f'/requirements/{unlock.requirement_id}' if unlock.requirement_id else '/my-listings'
    notify(unlock.farmer, Notification.Kind.CONTACT_TAKEN, {
        'crop': crop_title(unlock.crop_category, unlock.crop_variety), 'district': buyer.district, 'state': buyer.state,
        'fromRequirement': unlock.requirement_id is not None,
    }, link=link)


def listing_status_changed(listing, reason=''):
    """Farmer: staff made their listing live, hid it, marked it sold or rejected it."""
    notify(listing.owner, Notification.Kind.LISTING_STATUS, {
        'listingId': listing.pk, 'crop': listing.title, 'status': listing.status, 'reason': reason,
    }, link='/my-listings')


def requirement_status_changed(requirement, reason=''):
    """Buyer: staff reopened, closed or hid their requirement."""
    notify(requirement.buyer, Notification.Kind.REQUIREMENT_STATUS, {
        'requirementId': requirement.pk, 'crop': requirement.title, 'status': requirement.status, 'reason': reason,
    }, link=f'/requirements/{requirement.pk}')


def credits_changed(user, change, balance, note):
    """Buyer: staff added or removed contact credits."""
    notify(user, Notification.Kind.CREDITS, {'change': change, 'balance': balance, 'note': note}, link='/contacts')


def matching_farmers(requirement):
    """Up to MATCH_LIMIT farmers to tell about a new requirement, nearest first:
    farmers with a live listing of the same crop; if there are none, farmers in the buyer's
    district who sell in the same category (they may grow it too)."""
    from listings.models import Listing
    from listings.search import item_key

    item = item_key(requirement.category, requirement.variety)
    wanted = requirement.variety.strip().lower()
    rows = (Listing.objects.filter(status=Listing.Status.ACTIVE, category=requirement.category, owner__is_active=True)
            .exclude(owner_id=requirement.buyer_id)
            .values_list('owner_id', 'variety', 'state', 'district'))
    def sells_it(variety):
        if item:  # a known crop: every spelling counts (kanda = onion)
            return item_key(requirement.category, variety) == item
        return bool(wanted) and (wanted in variety.lower() or variety.lower() in wanted)

    same_crop, nearby = {}, {}
    for owner, variety, state, district in rows.iterator():
        near = 0 if district.lower() == requirement.district.lower() else 1 if state == requirement.state else 2
        if sells_it(variety):
            same_crop[owner] = min(near, same_crop.get(owner, 3))
        elif near == 0:
            nearby[owner] = 0
    chosen = same_crop or nearby
    return [owner for owner, _ in sorted(chosen.items(), key=lambda pair: (pair[1], pair[0]))][:MATCH_LIMIT], bool(same_crop)


def requirement_posted(requirement):
    """Farmers who sell the crop: a buyer needs it. Staff: a new requirement."""
    data = {
        'requirementId': requirement.pk, 'crop': requirement.title, 'quantity': num(requirement.quantity),
        'unit': requirement.unit, 'district': requirement.district, 'neededBy': requirement.needed_by.isoformat(),
    }
    try:
        farmers, same_crop = matching_farmers(requirement)
    except Exception:
        log.warning('Matching farmers were not found', exc_info=True)
        farmers, same_crop = [], False
    save([
        Notification(user_id=pk, kind=Notification.Kind.REQUIREMENT_MATCH, data={**data, 'sameCrop': same_crop},
                     link=f'/requirements/{requirement.pk}', key=f'requirement:{requirement.pk}')
        for pk in farmers
    ])
    notify_staff(Notification.Kind.NEW_REQUIREMENT, {**data, 'buyer': requirement.buyer.name, 'farmersTold': len(farmers)},
                 link=f'/admin/requirements/{requirement.pk}')


def user_joined(user):
    notify_staff(Notification.Kind.NEW_USER, {'name': user.name, 'role': user.role, 'district': user.district, 'state': user.state},
                 link=f'/admin/{user.role}s/{user.pk}')


def listing_posted(listing):
    notify_staff(Notification.Kind.NEW_LISTING, {
        'crop': listing.title, 'farmer': listing.owner.name, 'district': listing.district,
        'quantity': num(listing.quantity), 'unit': listing.unit,
    }, link=f'/admin/listings/{listing.pk}')


def pack_bought(user, pack_id, contacts, test_mode):
    notify_staff(Notification.Kind.PACK_BOUGHT, {'buyer': user.name, 'pack': pack_id, 'contacts': contacts, 'testMode': test_mode},
                 link='/admin/transactions')


def boost_bought(listing, plan, until, test_mode):
    notify_staff(Notification.Kind.BOOST_BOUGHT, {
        'crop': listing.title, 'farmer': listing.owner.name, 'plan': plan, 'until': until.isoformat(), 'testMode': test_mode,
    }, link=f'/admin/listings/{listing.pk}')


def payment_refunded(payment):
    """The buyer or farmer: their payment was refunded (by staff, or automatically)."""
    notify(payment.user, Notification.Kind.PAYMENT_REFUNDED, {
        'kind': payment.kind, 'item': payment.item, 'amount': payment.amount, 'crop': payment.listing_title,
        'credits': payment.refund_result.get('credits'), 'hours': payment.refund_result.get('hours'), 'test': payment.test,
    }, link='/payments')


# ---------- help tickets (support/flow.py) ----------

def ticket_facts(ticket):
    return {'ticketId': ticket.pk, 'subject': ticket.subject}


def ticket_opened(ticket):
    """Staff: a farmer or buyer asked for help."""
    user = ticket.user
    notify_staff(Notification.Kind.NEW_TICKET, {
        **ticket_facts(ticket), 'topic': ticket.topic, 'priority': ticket.priority, 'name': user.name, 'role': user.role,
    }, link=f'/admin/support/{ticket.pk}')


def ticket_user_wrote(ticket, reopened):
    """The staff member handling the ticket (everyone if nobody is): the user wrote again."""
    data = {**ticket_facts(ticket), 'name': ticket.user.name, 'reopened': reopened}
    link = f'/admin/support/{ticket.pk}'
    if ticket.assignee and ticket.assignee.is_active:
        notify(ticket.assignee, Notification.Kind.TICKET_MESSAGE, data, link=link)
    else:
        notify_staff(Notification.Kind.TICKET_MESSAGE, data, link=link)


def ticket_replied(ticket, staff, resolved):
    """User: support answered (and maybe resolved it)."""
    notify(ticket.user, Notification.Kind.TICKET_REPLY, {**ticket_facts(ticket), 'resolved': resolved},
           link=f'/help/{ticket.pk}')


def ticket_status_changed(ticket):
    """User: staff marked their question resolved or closed without a reply."""
    notify(ticket.user, Notification.Kind.TICKET_STATUS, {**ticket_facts(ticket), 'status': ticket.status},
           link=f'/help/{ticket.pk}')


def ticket_assigned(ticket, by):
    """Staff member: a colleague gave them a ticket."""
    notify(ticket.assignee, Notification.Kind.TICKET_ASSIGNED, {
        **ticket_facts(ticket), 'by': by.name or by.email, 'name': ticket.user.name, 'priority': ticket.priority,
    }, link=f'/admin/support/{ticket.pk}')


# ---------- catch-up: reminders and broadcasts, made when the user opens the app ----------

def audience(kind, state='', district=''):
    """Active farmers/buyers a broadcast is for."""
    from accounts.models import User

    roles = [User.Role.FARMER, User.Role.BUYER] if kind == Broadcast.Audience.ALL else [kind]
    users = User.objects.filter(is_active=True, role__in=roles)
    if state:
        users = users.filter(state=state)
    if district:
        users = users.filter(district__iexact=district)
    return users


def due_broadcasts(user, now):
    since = max(user.date_joined, now - timedelta(days=BROADCAST_DAYS))
    rows = Broadcast.objects.filter(created_at__gte=since, audience__in=[Broadcast.Audience.ALL, user.role])
    rows = rows.filter(Q(state='') | Q(state=user.state)).filter(Q(district='') | Q(district__iexact=user.district))
    return [
        Notification(user=user, kind=Notification.Kind.BROADCAST, broadcast=b, key=f'broadcast:{b.pk}', created_at=b.created_at,
                     data={'title': b.title, 'message': b.message})
        for b in rows
    ]


def due_boost_reminders(user, now):
    from listings.models import Listing

    remind = timedelta(hours=settings.BOOST_REMIND_HOURS)
    listings = Listing.objects.filter(
        owner=user, boosted_until__gt=now - timedelta(days=BOOST_ENDED_DAYS), boosted_until__lte=now + remind,
    ).exclude(status=Listing.Status.DELETED)
    rows = []
    for listing in listings:
        until = listing.boosted_until
        data = {'listingId': listing.pk, 'crop': listing.title, 'until': until.isoformat()}
        stamp = until.strftime('%Y%m%d%H%M')
        if until > now:
            if listing.status == Listing.Status.ACTIVE:
                rows.append(Notification(user=user, kind=Notification.Kind.BOOST_ENDING, data=data, link=f'/boost?for={listing.pk}',
                                         key=f'boost-ending:{listing.pk}:{stamp}'))
        else:
            rows.append(Notification(user=user, kind=Notification.Kind.BOOST_ENDED, data=data, link=f'/boost?for={listing.pk}',
                                     key=f'boost-ended:{listing.pk}:{stamp}', created_at=until))
    return rows


def due_requirement_reminders(user, now):
    from requirements.models import Requirement

    today = timezone.localdate(now)
    ending = Requirement.objects.filter(buyer=user, status=Requirement.Status.OPEN, needed_by__range=(today, today + timedelta(days=1)))
    return [
        Notification(user=user, kind=Notification.Kind.REQUIREMENT_ENDING, link=f'/requirements/{r.pk}',
                     key=f'requirement-ending:{r.pk}:{r.needed_by.isoformat()}',
                     data={'requirementId': r.pk, 'crop': r.title, 'neededBy': r.needed_by.isoformat()})
        for r in ending
    ]


def catch_up(user, force=False):
    """Make the reminders and broadcasts that are due for this user, and delete old notifications.
    At most once a minute per user (force=True skips that, for tests). Never raises."""
    if not force and not cache.add(f'notification-catch-up:{user.pk}', 1, CATCH_UP_SECONDS):
        return
    now = timezone.now()
    try:
        rows = []
        if user.role in ('farmer', 'buyer'):
            rows += due_broadcasts(user, now)
        if user.role == 'farmer':
            rows += due_boost_reminders(user, now)
        if user.role == 'buyer':
            rows += due_requirement_reminders(user, now)
        if rows:
            known = set(Notification.objects.filter(user=user, key__in=[row.key for row in rows]).values_list('key', flat=True))
            save([row for row in rows if row.key not in known])
        Notification.objects.filter(user=user, created_at__lt=now - timedelta(days=KEEP_DAYS)).delete()
    except Exception:
        log.warning('Notification catch-up failed', exc_info=True)
