"""What can happen to a ticket. The views call these functions. Each one saves the change, adds a
line to the conversation where that helps, and sends the notification.

Status-change lines ("event" messages) store a short code, not a sentence, so the app can
show them in the reader's language:
    status:<status>     staff set the status (in_progress, resolved, closed, open)
    reopened            the user wrote again on a resolved ticket
    closed_by_user      the user said the problem is solved
    auto_closed         resolved, and the user did not write back within AUTO_CLOSE_DAYS
    priority:<p>        staff only
    assigned:<name>     staff only (unassigned: nobody)
"""
from datetime import timedelta

from django.db import transaction
from django.db.models import F
from django.utils import timezone

from notifications import send as alerts

from .models import Ticket, TicketMessage

Status, Kind, Turn = Ticket.Status, TicketMessage.Kind, Ticket.Turn

AUTO_CLOSE_DAYS = 7   # a resolved ticket closes itself if the user does not write back
MAX_ACTIVE = 5        # open or in-progress tickets one user may have at once
FIRST_PRIORITY = {Ticket.Topic.PAYMENT: Ticket.Priority.HIGH}  # money problems first; others start at medium


class TicketClosed(Exception):
    """A closed ticket takes no more messages from the user: they open a new one."""


class TooManyOpen(Exception):
    pass


def name_of(user):
    return (user.name or user.email or user.phone)[:80] if user else ''


def add(ticket, kind, text, author=None, internal=False, at=None):
    return TicketMessage.objects.create(
        ticket=ticket, kind=kind, text=text[:2000], author=author, author_name=name_of(author),
        internal=internal, created_at=at or timezone.now(),
    )


def set_status(ticket, new, now):
    """Changes the status fields only (the caller saves and writes the event line)."""
    ticket.status = new
    ticket.resolved_at = now if new == Status.RESOLVED else None if new in Ticket.ACTIVE else ticket.resolved_at
    ticket.closed_at = now if new == Status.CLOSED else None


def close_stale(now=None):
    """Closes tickets resolved more than AUTO_CLOSE_DAYS ago. Run when a ticket list is opened,
    so nothing has to be scheduled. Returns how many were closed."""
    now = now or timezone.now()
    after = timedelta(days=AUTO_CLOSE_DAYS)
    closed = 0
    for pk, resolved_at in Ticket.objects.filter(status=Status.RESOLVED, resolved_at__lt=now - after).values_list('pk', 'resolved_at'):
        with transaction.atomic():
            # The status check makes this safe when two requests close the same ticket at once.
            if Ticket.objects.filter(pk=pk, status=Status.RESOLVED).update(
                    status=Status.CLOSED, closed_at=F('resolved_at') + after, updated_at=F('resolved_at') + after):
                TicketMessage.objects.create(ticket_id=pk, kind=Kind.EVENT, text='auto_closed', created_at=resolved_at + after)
                closed += 1
    return closed


# ---------- the user (farmer or buyer) ----------

def open_ticket(user, topic, subject, text):
    if Ticket.objects.filter(user=user, status__in=Ticket.ACTIVE).count() >= MAX_ACTIVE:
        raise TooManyOpen
    now = timezone.now()
    with transaction.atomic():
        ticket = Ticket.objects.create(user=user, topic=topic, subject=subject, priority=FIRST_PRIORITY.get(topic, Ticket.Priority.MEDIUM),
                                       created_at=now, updated_at=now)
        add(ticket, Kind.USER, text, user, at=now)
    alerts.ticket_opened(ticket)
    return ticket


def user_writes(ticket, user, text):
    if ticket.status == Status.CLOSED:
        raise TicketClosed
    now = timezone.now()
    reopened = ticket.status == Status.RESOLVED
    with transaction.atomic():
        if reopened:
            set_status(ticket, Status.IN_PROGRESS if ticket.assignee_id else Status.OPEN, now)
            add(ticket, Kind.EVENT, 'reopened', user, at=now)
        add(ticket, Kind.USER, text, user, at=now)
        ticket.waiting_on, ticket.updated_at = Turn.STAFF, now
        ticket.save()
    alerts.ticket_user_wrote(ticket, reopened)


def user_closes(ticket, user):
    if ticket.status == Status.CLOSED:
        return
    now = timezone.now()
    with transaction.atomic():
        set_status(ticket, Status.CLOSED, now)
        ticket.updated_at = now
        ticket.save()
        add(ticket, Kind.EVENT, 'closed_by_user', user, at=now)


# ---------- staff ----------

def assign(ticket, staff, member, now):
    """Sets the assignee and writes the staff-only line. Returns True if it changed."""
    if ticket.assignee_id == (member.pk if member else None):
        return False
    ticket.assignee = member
    add(ticket, Kind.EVENT, f'assigned:{name_of(member)}' if member else 'unassigned', staff, internal=True, at=now)
    return True


def staff_writes(ticket, staff, text, resolve=False, note=False):
    """A reply to the user, or (note=True) an internal note only staff see."""
    now = timezone.now()
    if note:
        add(ticket, Kind.NOTE, text, staff, internal=True, at=now)
        return
    with transaction.atomic():
        if ticket.assignee_id is None:  # whoever answers first takes the ticket
            assign(ticket, staff, staff, now)
        add(ticket, Kind.STAFF, text, staff, at=now)
        new = Status.RESOLVED if resolve else Status.IN_PROGRESS
        if new != ticket.status:
            # Answering a new ticket moves it to "in progress" without an extra line; the reply says enough.
            if ticket.status != Status.OPEN or resolve:
                add(ticket, Kind.EVENT, f'status:{new}', staff, at=now)
            set_status(ticket, new, now)
        ticket.waiting_on, ticket.updated_at = Turn.USER, now
        ticket.save()
    alerts.ticket_replied(ticket, staff, resolved=resolve)


def staff_changes(ticket, staff, fields):
    """fields: any of status, priority, assignee (a staff User or None)."""
    now = timezone.now()
    told = None
    with transaction.atomic():
        if 'status' in fields and fields['status'] != ticket.status:
            set_status(ticket, fields['status'], now)
            add(ticket, Kind.EVENT, f"status:{fields['status']}", staff, at=now)
            if fields['status'] in (Status.RESOLVED, Status.CLOSED):
                told = 'status'
        if 'priority' in fields and fields['priority'] != ticket.priority:
            ticket.priority = fields['priority']
            add(ticket, Kind.EVENT, f"priority:{fields['priority']}", staff, internal=True, at=now)
        assigned = 'assignee' in fields and assign(ticket, staff, fields['assignee'], now)
        ticket.updated_at = now
        ticket.save()
    if told:
        alerts.ticket_status_changed(ticket)
    if assigned and ticket.assignee and ticket.assignee_id != staff.pk:
        alerts.ticket_assigned(ticket, staff)
