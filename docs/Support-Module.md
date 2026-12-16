# KrushiSetu — Help & Support Module

**Status:** built and tested (15 December 2026).
**Covers:** help tickets. A farmer or buyer asks KrushiSetu a question in the app, staff answer in the admin panel, and both sides follow one conversation until the problem is solved. This document explains the ticket's life, the rules, the API, the screens, and the code logic.
**Code:** backend app `backend/support/` (`models.py`, `flow.py`, `views.py`, `serializers.py`, `urls.py`, `admin.py`, migration `0001_initial`). Staff URLs are in `adminpanel/urls.py`. Notifications are in `notifications/send.py` (5 new kinds, migration `notifications/0002`). Website: `lib/support.js`, `i18n/support.js`, `components/HelpParts.jsx`, `pages/help/HelpPage.jsx`, `pages/help/AskPage.jsx`, `pages/help/TicketPage.jsx`, plus links in `Header.jsx`, `ProfilePage.jsx` and `BuyerProfilePage.jsx`. Admin panel: `admin/lib/support.js`, `admin/pages/support/SupportList.jsx`, `admin/pages/support/TicketDetail.jsx`, and the sidebar badge in `admin/layout/AdminLayout.jsx`.

---

## 1. Summary

Before this module, "Help & support" on the website was only an email link (`mailto:support@krushisetu.com`). The admin Support pages kept tickets in the staff member's own browser, so no user could reach them.

Now:

| Who | Can |
|---|---|
| **Farmer or buyer** | ask a question (topic, subject, message) from **Help & support** in the profile page or the account menu |
| | read the answers, write back, and say "My problem is solved" |
| | get a notification when support answers, resolves or closes it |
| **Staff** | see every ticket in a queue: **Needs Reply**, **Open & In Progress**, **Assigned to Me**, **Resolved**, **Closed** |
| | reply (and resolve in one click), or leave an **internal note** the user never sees |
| | change status and priority, and assign a ticket to a colleague (who is notified) |
| | see a red badge on **Support** in the sidebar: tickets where the user wrote last |

Nothing has to be scheduled. A resolved ticket closes itself after 7 days without a reply; this happens the next time anyone opens a ticket list.

---

## 2. A ticket's life

| Status | Meaning | Set by |
|---|---|---|
| `open` | asked, nobody has answered yet | a new ticket; the user writing on a resolved ticket nobody holds |
| `in_progress` | staff have answered and are on it | the first staff reply; the user writing again on a resolved ticket that has an assignee |
| `resolved` | staff think it is solved | **Reply & Resolve**, **Mark Resolved**, or the Status box |
| `closed` | finished, no more messages from the user | the user ("My problem is solved"), staff, or 7 days after `resolved` |

A second field, `waiting_on`, says whose turn it is. It is `staff` when the user wrote last and `user` when staff answered. "Needs reply" means the ticket is `open` or `in_progress` **and** `waiting_on = staff`. That is what staff must act on, so the sidebar badge counts it. A plain count of open tickets would also include tickets that are waiting for the user.

Each status change is written into the conversation as a short **event line** (for example "Marked solved by support"), so the conversation is also the ticket's history.

---

## 3. The data

**`Ticket`**

| Field | Type | Notes |
|---|---|---|
| `user` | FK User, cascade | the farmer or buyer who asked |
| `topic` | choice | `listing`, `requirement`, `contacts`, `boost`, `payment`, `account`, `other` |
| `subject` | text ≤ 120 | at least 5 characters |
| `status` | choice | section 2 |
| `priority` | `high` / `medium` / `low` | `payment` starts **high**, everything else **medium**; staff can change it |
| `assignee` | FK User (staff), set null | who handles it; the first staff member to reply takes it |
| `waiting_on` | `staff` / `user` | whose turn it is |
| `created_at`, `updated_at` | time | `updated_at` = last message or change (lists are sorted by it) |
| `resolved_at`, `closed_at` | time, null | `resolved_at` drives the 7-day auto-close |

Indexes: `ticket_user_feed (user, -updated_at)` for the user's own list, and `ticket_queue (status, -updated_at)` for the staff queue and the auto-close check.

**`TicketMessage`**

| Field | Notes |
|---|---|
| `ticket` | FK, cascade (`ticket.messages`) |
| `kind` | `user` (the user wrote), `staff` (a reply), `note` (internal), `event` (a status line) |
| `author`, `author_name` | the name is copied, so old conversations still read well if an account is removed |
| `text` | ≤ 2000. For events it is a **code**, not a sentence (below) |
| `internal` | `true` for notes and for priority and assignment lines: staff only |
| `created_at` | messages are ordered by it |

Event codes, so the website can show them in English, Hindi or Marathi:

| Code | Shown to the user as | Staff only? |
|---|---|---|
| `status:in_progress`, `status:resolved`, `status:closed`, `status:open` | "Support is working on it", "Marked solved by support", … | no |
| `reopened` | "You wrote again, so the question is open again" | no |
| `closed_by_user` | "You closed this question" | no |
| `auto_closed` | "Closed automatically after 7 days" | no |
| `priority:<p>` | — | yes |
| `assigned:<name>`, `unassigned` | — | yes |

---

## 4. Asking and writing back (the user)

`flow.open_ticket(user, topic, subject, text)`:

1. If the user already has **5** tickets that are `open` or `in_progress` (`MAX_ACTIVE`), refuse with `409 too_many_open`. This stops one account from flooding the queue. Resolved tickets do not count, and closing one frees a place.
2. In one transaction: create the ticket (priority from the topic) and its first `user` message, both stamped with the same time.
3. Notify every active staff member (`new_ticket`).

`flow.user_writes(ticket, user, text)`:

1. A **closed** ticket takes no more messages: `409 ticket_closed`, and the page offers "Ask a question" instead. A closed ticket stays a finished record, and a new problem gets a new ticket.
2. A **resolved** ticket is reopened: it goes to `in_progress` if somebody holds it, or `open` if nobody does, with a `reopened` line.
3. Save the message, set `waiting_on = staff`, and move `updated_at`.
4. Notify the assignee only (`ticket_message`). If there is no assignee, or the assignee is blocked, notify all staff.

`flow.user_closes(ticket, user)` sets `closed` plus a `closed_by_user` line. Doing it twice does nothing.

Limits (`config/settings.py`): at most **10 new tickets a day** (`support_ticket`) and **60 messages an hour** (`support_message`) per user. Only `POST` is limited; reading is free.

---

## 5. Answering and changing (staff)

`flow.staff_writes(ticket, staff, text, resolve, note)`:

- **Note** (`note=true`): one `note` message, `internal = true`. Nothing else changes and nobody is notified. A note cannot also resolve: `400`.
- **Reply**:
  1. If nobody holds the ticket, the replier takes it (an internal `assigned:<name>` line). Two staff members do not answer the same person twice without knowing.
  2. Save the `staff` message.
  3. New status: `resolved` if **Reply & Resolve**, otherwise `in_progress`. Answering an `open` ticket moves it to `in_progress` **without** an extra line, because the reply says enough. Any other status change (for example re-opening a closed ticket by replying, or resolving) writes a visible `status:<new>` line.
  4. Set `waiting_on = user`, then notify the user (`ticket_reply`, with `resolved: true|false`).

`flow.staff_changes(ticket, staff, {status?, priority?, assignee?})`:

- **Status**: set the time fields (`resolved_at` when resolved, `closed_at` when closed; both are cleared when it opens again) and write a visible line. If the new status is `resolved` or `closed`, the user is told (`ticket_status`).
- **Priority**: an internal line.
- **Assignee**: must be an **active staff** account (`400` otherwise). Writes an internal line. The new assignee is notified (`ticket_assigned`) unless they assigned themselves.

All of this is in one transaction. Notifications are sent after it and can never undo the change (see the Notifications module: `save()` logs a failure and moves on).

---

## 6. Closing by itself — `close_stale()`

A resolved ticket the user never answers should not stay in the queue for ever. There is no scheduler, so the check runs when a ticket list or ticket is opened (the user's and the staff's views, and the summary behind the sidebar badge):

1. Find tickets `resolved` with `resolved_at` older than 7 days. The `status` part of the `ticket_queue` index narrows this to resolved tickets only, so it is cheap even when it finds nothing.
2. For each one, in its own transaction: `UPDATE … SET status='closed' WHERE pk=… AND status='resolved'`. Only if one row changed is the `auto_closed` line written. If two requests run this at the same moment, only one of them wins the update, so the line is never written twice.
3. `closed_at` and `updated_at` are set to `resolved_at + 7 days`, the moment it was due, not the moment somebody happened to look. The history then reads correctly.

---

## 7. Notifications

Five new kinds in `Notification.Kind` (migration `notifications/0002`), made in `notifications/send.py`:

| Kind | For | When | Opens |
|---|---|---|---|
| `ticket_reply` | the user | staff reply (`resolved` flag when it was Reply & Resolve) | `/help/<id>` |
| `ticket_status` | the user | staff set resolved or closed without a reply | `/help/<id>` |
| `new_ticket` | every active staff member | a ticket is opened (with name, role, topic, priority) | `/admin/support/<id>` |
| `ticket_message` | the assignee, or all staff if nobody holds it | the user wrote again (`reopened` flag) | `/admin/support/<id>` |
| `ticket_assigned` | the new assignee | a colleague gave them the ticket | `/admin/support/<id>` |

The website writes the two user kinds in English, Hindi and Marathi (`i18n/notifications.js`), with a life-buoy icon. The admin panel writes the three staff kinds in English (`admin/lib/notifications.js`). The text carries the ticket's subject only, never the message itself.

---

## 8. API

Farmers and buyers (staff get `403`, guests `401`):

| Endpoint | What |
|---|---|
| `GET /api/support/tickets/?show=active\|done&page=` | own tickets, latest activity first, 20 a page. `active` = open, in progress, resolved; `done` = closed |
| `POST /api/support/tickets/` | `{topic, subject (5–120), message (10–2000)}` → 201 with the conversation; `409 too_many_open` |
| `GET /api/support/tickets/<id>/` | one ticket with its messages (internal ones left out). Another user's ticket: `404` |
| `POST /api/support/tickets/<id>/messages/` | `{text (2–2000)}` → 201 with the conversation; `409 ticket_closed` |
| `POST /api/support/tickets/<id>/close/` | the problem is solved → the conversation |

```json
{"id": 3, "topic": "listing", "subject": "My listing is not showing", "status": "in_progress", "waitingOn": "user",
 "createdAt": "2026-12-15T12:23:10Z", "updatedAt": "2026-12-15T12:31:44Z", "closedAt": null,
 "messages": [
   {"id": 7, "kind": "user", "by": null, "text": "I posted onions yesterday…", "at": "2026-12-15T12:23:10Z"},
   {"id": 9, "kind": "staff", "by": "Sunil", "text": "We found it; it is visible again.", "at": "2026-12-15T12:31:44Z"}]}
```

List rows carry `last: {kind, text (160 chars), at}`, the newest reply or user message, for the preview line.

Staff (`/api/admin/…`):

| Endpoint | What |
|---|---|
| `GET /api/admin/support/tickets/?pageSize=` | every ticket: `user {id, name, phone, role, blocked}`, `assignee {id, name}`, `priority`, `waitingOn`, `replies`, times, `last` |
| `GET /api/admin/support/tickets/<id>/` | the same plus `otherTickets`, the user's district, state, join date and (buyers) credits, and **all** messages with `internal` and `byId` |
| `PATCH /api/admin/support/tickets/<id>/` | any of `{status, priority, assigneeId (null = nobody)}`; an empty body → 400 |
| `POST /api/admin/support/tickets/<id>/messages/` | `{text, note?, resolve?}` → 201 with the ticket |
| `GET /api/admin/support/summary/` | `{needsReply, open, inProgress, highOpen, unassigned, mine, resolved, closed}` |

---

## 9. Frontend

### 9.1 Website

- **Where it is:** "Help & support" in the farmer's profile options and the buyer's Settings tab (these used to be email links), and a new item in the account menu. The email address is still shown under the list as another way to reach the team.
- **`/help`** (`HelpPage.jsx`): tabs **Open** / **Closed** (`?show=done`), one row per question: subject, a blue **New answer** badge when support answered and the user has not written back, number, topic, "2 hours ago", the last line ("KrushiSetu Support: …"), and the status pill. **Show more** loads the next 20.
- **`/help/new`** (`AskPage.jsx`): topic, subject, message. It checks the same minimums as the server before sending, and the server's refusal codes are shown as sentences in the reader's language. `?topic=boost` picks the topic, for links from other pages later. After sending, it goes straight to the conversation.
- **`/help/:id`** (`TicketPage.jsx`): the conversation as chat bubbles (the user's own on the right in green, support on the left with the staff member's name), event lines between them, a green note when the ticket is resolved ("write below if not; it closes by itself in 7 days"), a reply box, and **My problem is solved**. A closed ticket shows "Ask a question" instead of the box.
- `lib/support.js`: the calls and `useTickets(show)`. That hook pages through the list, starts again at page 1 when the tab changes (state adjusted during render, no extra effect), and ignores answers that arrive after the tab changed.
- When a reply is sent, the box is cleared **only if it still holds what was sent**, so anything typed while the request was on its way is kept. Both the website and the admin panel do this.

### 9.2 Admin panel

- **Support Tickets** (`SupportList.jsx`) now reads `/api/admin/support/tickets/`. It shows stat cards (Needs Reply, Open, In Progress, High Priority, Assigned to Me) and the six tabs. Quick filters are priority, topic and assignee (including "Unassigned"); more filters are user type and status. Search covers the number, subject, name, phone and last message, and there is a CSV export. A red **Needs reply** pill marks the rows to answer first.
- **Ticket page** (`TicketDetail.jsx`): the conversation, with notes in yellow and a lock on staff-only lines. Below it, a **Reply / Internal note** switch, four ready replies, **Reply & Resolve** and **Send Reply**. On the right, a Ticket card (status, priority, assignee from the staff list, **Assign to Me**, times) and a Raised By card (profile link, phone to call, place, join date, credits, other tickets).
- **Sidebar badge** = `needsReply` from the summary. It is fetched again on every page change and whenever the staff alert count changes, so a new ticket shows up within the bell's one-minute poll.
- Support is no longer marked as "local data". The old browser-store `tickets` collection and its dashboard line were removed.

---

## 10. Data structures, algorithms and cost

| Part | Technique | Cost |
|---|---|---|
| User list | index `(user, -updated_at)`; last line by **correlated subquery** (newest visible user or staff message) | 1 page query + 1 count |
| Staff queue | `select_related(user, assignee)` + `Count(messages where kind=staff)` + the same subqueries | 1 query for up to 500 rows (no N+1) |
| Summary | one `aggregate()` with 8 filtered `COUNT`s | 1 query |
| Auto-close | `ticket_queue` index on status, then `resolved_at` → per row a guarded `UPDATE … WHERE status='resolved'` (compare-and-set) | usually 1 query that finds nothing |
| Status flow | a small state machine in `flow.py`; every change and its event line in one transaction | 2–5 writes |
| Whose turn | one field (`waiting_on`) instead of looking at the last message | the badge is a plain filtered count |
| Event lines | codes, not sentences: translated on the client | — |
| Abuse | `MAX_ACTIVE` open tickets per user + scoped rate limits per user | 1 count on create |

---

## 11. Edge cases

| Case | What happens |
|---|---|
| The user writes on a resolved ticket | reopened (`in_progress` if held, else `open`); the assignee is told it was reopened |
| The user writes on a closed ticket | `409 ticket_closed`; the page offers a new question |
| Staff reply to a closed ticket | allowed; it opens again as `in_progress` with a visible line |
| Note and resolve together | `400` |
| Assigning a farmer, a buyer or a blocked staff member | `400 Pick an active staff member.` |
| The assignee was blocked later | a user's message goes to all staff instead |
| Two requests auto-close the same ticket | the guarded update lets one win; one `auto_closed` line |
| A buyer opens a farmer's ticket number | `404` (the page says "This question was not found.") |
| Staff try to open a ticket on the website | `403`: staff answer, they do not ask |
| Sixth open question | `409 too_many_open`, in the user's language |
| Typing while a send is in progress | the new text is kept |
| A notification fails | logged; the reply or change is already saved |
| A user account is deleted | its tickets and messages go with it (cascade) |
| A staff account is deleted | messages keep the copied name; `assignee` becomes empty |

---

## 12. Tests

`backend/support/tests/test_support.py`: **12 tests**, all passing.

1. Opening a ticket saves the first message, starts a payment ticket at high priority, and tells every staff member.
2. Bad input (short subject or message, unknown topic), staff and guests are turned away; nothing is saved.
3. At most 5 open tickets; closing one makes room.
4. Users see only their own tickets (list, detail, writing).
5. A staff reply takes the ticket, moves it to in progress, and tells the user; the user does not see the assignment line.
6. An internal note is hidden from the user, changes nothing and tells nobody; note + resolve → 400.
7. Reply & Resolve, then the user writes again: reopened, and only the assignee is told.
8. A message on an unassigned ticket reaches all staff.
9. Closing stops the user's messages (409); staff can still reply and reopen.
10. A resolved ticket closes itself after a week, at the right time, once only.
11. Staff change priority, assignee and status: internal lines, the assignee is notified, the user is told about closing, bad assignee and empty body → 400, unassign works.
12. Staff list, summary counts and detail; a farmer gets 403 on the staff API.

Full backend suite: **230 tests**. The only failures are the 4 known ones in `adminpanel/tests/test_admin_api.py` (2) and `listings/tests/test_impressions.py` (2), which have nothing to do with this module. `manage.py check` and `makemigrations --check` are clean. Frontend: `oxlint` clean, `vite build` OK.

**Browser check** (production build on a temporary server, three temporary accounts, all removed afterwards): **26/26 checks passed**, with no page errors. The run covered: profile → Help & support → empty list; a too-short question is stopped; ask → conversation; the account menu link; the staff queue with the sidebar badge at 1 and **Needs reply**; an internal note; a reply (staff took the ticket, in progress); the farmer's bell (1 unread) → the ticket, with the reply and the staff name shown and the note hidden; the farmer writes back; the staff alert "New message on ticket"; **Reply & Resolve**; Hindi status and note; 360 px with no sideways scroll; "My problem is solved" → closed, listed under Closed; the buyer's profile row links to `/help` and the buyer cannot open the farmer's ticket; final state closed with 8 lines and a summary `needsReply` of 0.

---

## 13. Limits and next steps

- **No attachments yet.** Screenshots would help with listing and payment problems. They need upload limits and storage rules first (the listing photo code can be reused).
- **In-app only.** SMS and WhatsApp replies come with the SMS provider at launch (MSG91, after DLT registration).
- **Response-time figures** (first reply time, time to resolve) can be computed from `created_at`, the first `staff` message and `resolved_at`. That belongs in the Analytics module.
- **Help articles (FAQ)**: done in the Content module (`docs/Content-Module.md`). `/help` shows common questions, and "Ask a question" shows matching answers while the user types.
- Guests (not signed in) still use the email address in the footer.

---

## 14. Source — `backend/support/flow.py`

```python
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
```
