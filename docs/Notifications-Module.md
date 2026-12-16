# KrushiSetu — Notifications Module

**Status:** built and tested (15 December 2026).
**Covers:** the in-app notifications for farmers, buyers and staff: what each person is told and when, how reminders are made without a scheduler, messages staff send to many users, the API, and the bell and pages in the website and the admin panel.
**Code:** backend app `backend/notifications/` (`models.py`, `send.py`, `views.py`, `serializers.py`, `urls.py`, `admin.py`, migration `0001_initial`), and one line in each view that causes a notification (`requirements/views.py`, `buyers/views.py`, `listings/views.py`, `adminpanel/views.py`, `accounts/views.py`). Website: `lib/notifications.js`, `components/Notifications.jsx`, `pages/NotificationsPage.jsx`, `i18n/notifications.js`, `components/Header.jsx`, `pages/buyer/BuyerProfilePage.jsx`. Admin panel: `admin/lib/notifications.js`, `admin/pages/NotificationsPage.jsx`, `admin/layout/AdminLayout.jsx`.
**Channels:** in the app only. SMS and push are added at launch, with the SMS provider (the OTP is still on the demo code until then).

---

## 1. Summary

Before this module, the bell in the header always said "No notifications yet", the buyer profile row said "Coming soon", and the admin Notifications page only kept data in the staff member's own browser.

Now every account has its own feed on the server:

| Who | Is told when… | Opens |
|---|---|---|
| **Buyer** | a farmer sends or changes an offer on their requirement | the requirement |
| | their requirement's date is today or tomorrow | the requirement |
| | staff hide, close or reopen their requirement (with the reason) | the requirement |
| | staff add or remove contact credits | My contacts |
| **Farmer** | a buyer needs a crop they sell (new requirement) | the requirement, to send an offer |
| | a buyer takes their number | My listings, or the requirement it came from |
| | staff hide, reject, mark sold or put live their listing (with the reason) | My listings |
| | their boost ends within 2 hours, and when it has ended | the boost page for that listing |
| **Farmers and buyers** | staff send a message to them (all, farmers or buyers; a state or district) | — |
| **Staff** | a farmer or buyer signs up, a listing or requirement is posted, a contact pack is bought, a listing is boosted | that user, listing, requirement or page in the admin panel |

What a farmer sees under the bell:

```
 🔔4
 ┌──────────────────────────────────────────────┐
 │ Notifications                Mark all as read │
 │ 🚀 Your boost ends soon                     • │
 │    Red Onion: the boost ends at 6:16 pm.      │
 │ 📢 Rain alert                               • │
 │    Heavy rain on Friday. Cover your stock.    │
 │ 📞 A buyer took your number                 • │
 │    A buyer from Pune got your number for …    │
 │ 📋 A buyer needs Pomegranate                • │
 │    20 quintal in Pune by 25 Dec. Send an offer│
 │            See all notifications              │
 └──────────────────────────────────────────────┘
```

Each notification is stored as a **kind** plus its **facts** (`data`), not as a sentence. The app writes the sentence in the reader's language (English, Hindi or Marathi), so a farmer who switches language sees all their old notifications in the new one too.

---

## 2. How notifications are made

There are two ways, and neither needs a background worker or a cron job:

1. **On an event.** The view that does something calls one function in `notifications/send.py` (`offer_sent`, `contact_taken`, …) after its own work. The notification is written in the same request.
2. **When the user opens the app.** Reminders ("your boost ends soon") and broadcasts are made by `catch_up(user)`. The bell asks the server for the unread count once a minute while the app is open, and `catch_up` runs inside that request (at most once a minute per user). Each reminder has a `key` such as `boost-ending:127:202612151816`, so it is made only once however often `catch_up` runs.

Why not a scheduler? A reminder only matters when the user looks at the app, and the app already asks every minute. This keeps the deployment simple (no Celery, no cron). When SMS and push are added, a scheduled job will be needed for those, because they must reach people who are **not** in the app.

**Nothing may break the action that caused it.** Every write goes through `save()`, which uses its own savepoint (`transaction.atomic()`) and catches every error: a failure is written to the log as a warning and the offer, unlock or status change still succeeds. Inside a staff change (which runs in a transaction), the notification is rolled back together with the change if the change fails, so nobody is told about something that did not happen.

---

## 3. The data

```python
class Notification(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notifications')
    kind = models.CharField(max_length=24, choices=Kind.choices)   # offer, contact_taken, broadcast, new_user, ...
    data = models.JSONField(default=dict)        # the facts: {"crop": "Red Onion", "price": 1900, ...}
    link = models.CharField(max_length=200)      # where opening it goes: /requirements/12
    key = models.CharField(max_length=80, blank=True)   # set when it must not be made twice
    broadcast = models.ForeignKey('Broadcast', null=True, on_delete=models.SET_NULL)
    read_at = models.DateTimeField(null=True)
    hidden = models.BooleanField(default=False)  # "deleted" by the user
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['user', '-created_at'], name='notification_feed'),                    # the list
            models.Index(fields=['user'], condition=Q(read_at__isnull=True), name='notification_unread'),  # the count
        ]
        constraints = [models.UniqueConstraint(fields=['user', 'key'], condition=~Q(key=''), name='notification_once_per_key')]


class Broadcast(models.Model):
    title = models.CharField(max_length=60)
    message = models.CharField(max_length=300)
    audience = models.CharField(choices=[('all', ...), ('farmer', ...), ('buyer', ...)])
    state = models.CharField(max_length=60, blank=True)
    district = models.CharField(max_length=60, blank=True)
    sent_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    sent_by_name = models.CharField(max_length=80)
    reach = models.PositiveIntegerField()        # active users it was for, when it was sent
    created_at = models.DateTimeField(db_index=True)
```

- **The two indexes** match the two questions asked most: "this user's newest notifications" and "how many unread". The unread index is partial (only unread rows), so it stays small however many old notifications a user has.
- **`key` is unique per user**, but only where it is set (a partial unique index). Event notifications have no key and can repeat (two offers are two notifications); reminders and broadcasts have one.
- **Deleting only hides.** If a deleted reminder were really removed, the next `catch_up` would make it again (its key would be free). Hidden rows are not listed or counted.
- **Old notifications are deleted after 90 days**, by `catch_up` for that user.
- **Facts, not sentences.** `data` holds numbers and names, for example `{"crop": "Red Onion", "quantity": 40, "unit": "quintal", "price": 1900, "district": "Nashik", "changed": false}`. Decimal amounts are stored as numbers (`num()`).

---

## 4. Events: who is told what

| Kind | Made by | For | `data` |
|---|---|---|---|
| `offer` | `OfferView.put` (send or change an offer) | the requirement's buyer | requirementId, crop, price, quantity, unit, district (the farmer's), changed |
| `contact_taken` | `UnlockView`, `OfferUnlockView`, only when a credit was used | the farmer | crop, district and state (the buyer's), fromRequirement |
| `requirement_match` | a buyer posts a requirement (section 5) | up to 50 farmers | requirementId, crop, quantity, unit, district, neededBy, sameCrop |
| `listing_status` | staff change a listing's status | the farmer | listingId, crop, status, reason |
| `requirement_status` | staff change a requirement's status | the buyer | requirementId, crop, status, reason |
| `credits` | staff add or remove credits | the buyer | change, balance, note |
| `new_user`, `new_listing`, `new_requirement`, `pack_bought`, `boost_bought` | sign-up, new listing, new requirement, pack bought, boost bought | every active staff member | names, crop, place, amounts, `testMode` |
| `ticket_reply`, `ticket_status` / `new_ticket`, `ticket_message`, `ticket_assigned` | help tickets (added with the Help & Support module, `docs/Support-Module.md`) | the user / staff | ticketId, subject, and who or what changed |

Rules worth knowing:

- **An offer:** "new" the first time, and again if the farmer had withdrawn it and sends it again. A change to an active offer says "Offer changed". Withdrawing says nothing.
- **A number taken:** only a new, paid unlock tells the farmer. Seeing a number that is still visible (free, within 15 days) does not tell them again. The farmer learns the buyer's **district only**, never the buyer's name or number, which keeps the rule "farmers never see the buyer's number".
- **Staff alerts** go to each active staff member separately, so each has their own read and unread state. There are only a few staff accounts, so this is a handful of rows per event.

---

## 5. Telling farmers about a new requirement — `matching_farmers()`

A buyer who posts "20 quintal pomegranate in Pune" wants offers. Farmers see open requirements on their Requirements page, but only if they look. This tells the right farmers at once:

```python
item = item_key(requirement.category, requirement.variety)       # 'Bhagwa Pomegranate' -> 'pomegranate'
for owner, variety, state, district in active listings of the same category (not the buyer's):
    near = 0 if same district else 1 if same state else 2
    if item_key(category, variety) == item:   same_crop[owner] = min(near, same_crop.get(owner, 3))
    elif near == 0:                           nearby[owner] = 0
chosen = same_crop or nearby
return sorted(chosen, by (near, owner id))[:50]
```

1. **Farmers who sell the crop**, in any spelling (Algorithm 1's crop names: a farmer selling "Kanda" is told about a requirement for "Red Onion"). Nearest first: the buyer's district, then the buyer's state, then the rest of India.
2. **Nobody sells it?** Then farmers in the **buyer's district** who sell something in the same category (vegetable growers for a garlic requirement): they may grow it too. This is the promise Algorithm 8 makes on the "nothing found" notice: "Post a requirement and farmers who grow it can send you offers."
3. **At most 50 farmers**, so a requirement for onion in a big onion district does not become a mass message.

Each farmer gets one notification per requirement (key `requirement:<id>`). Staff get `new_requirement` with `farmersTold`, so they can see requirements that reached nobody.

Cost: one query over the active listings of that category, and one insert of up to 50 rows.

---

## 6. Catch-up: reminders and broadcasts — `catch_up(user)`

Runs when the user's app asks for the unread count or the list, at most once a minute per user (`cache.add('notification-catch-up:<id>', 60 s)`, atomic, so two tabs do not both run it):

| Step | For | Makes | Key |
|---|---|---|---|
| Broadcasts | farmers, buyers | each broadcast for them from the last 30 days and not before they joined | `broadcast:<id>` |
| Boost ending | farmers | a live boosted listing whose boost ends within `BOOST_REMIND_HOURS` (2) | `boost-ending:<listing>:<end time>` |
| Boost ended | farmers | a boost that ended in the last 3 days; dated when it ended | `boost-ended:<listing>:<end time>` |
| Requirement ending | buyers | an open requirement whose needed-by date is today or tomorrow | `requirement-ending:<id>:<date>` |
| Clean-up | everyone | deletes the user's notifications older than 90 days | — |

Before inserting, it reads which of these keys the user already has (one query) and inserts only the new ones. The unique key also protects against two requests racing (`bulk_create(..., ignore_conflicts=True)`).

**The end time is part of the boost keys.** If the farmer extends the boost, its end time changes, so they are reminded again before the new end.

---

## 7. Broadcasts: messages from staff

Staff write a title (60 characters) and a message (300), and choose who it is for: farmers and buyers, farmers only or buyers only, optionally in one state or one district. The admin screen shows how many active users that is while they choose (`GET /api/admin/broadcasts/reach/`).

**Delivered when each user next opens the app, not written for everyone at once.** Writing one row for every farmer and buyer at the moment staff press Send could be hundreds of thousands of rows in one request. Instead the `Broadcast` is saved once, and `catch_up` gives each matching user their own copy the next time they open the app. Staff see two numbers in the "Sent" list: **Reach** (who it was for) and **Received** (how many have opened the app since).

- Users who joined after the message was sent do not get it (it was not for them).
- A message older than 30 days is not delivered any more.
- The message is shown as staff typed it, in one language.

---

## 8. API

Any signed-in account (farmer, buyer or staff, each with their own token):

| Endpoint | What |
|---|---|
| `GET /api/notifications/?unread=1&page=&pageSize=` | the user's notifications, newest first (20 per page, up to 100), plus `unread` |
| `GET /api/notifications/unread/` | `{unread}`. The bell asks this every minute; reminders and broadcasts are made here |
| `PATCH /api/notifications/<id>/` | `{read: true\|false}` → the notification and the new `unread` |
| `DELETE /api/notifications/<id>/` | hides it → `{unread}` |
| `POST /api/notifications/read-all/` | marks all read → `{unread: 0}` |

```json
{"count": 4, "unread": 3, "next": null, "previous": null,
 "results": [{"id": 31, "kind": "offer", "link": "/requirements/6", "read": false, "createdAt": "2026-12-15T11:56:02Z",
              "data": {"requirementId": 6, "crop": "Red Onion", "price": 1900, "quantity": 40,
                       "unit": "quintal", "district": "Nashik", "changed": false}}]}
```

Another user's notification is `404`. Without a token: `401`.

Staff only:

| Endpoint | What |
|---|---|
| `GET /api/admin/broadcasts/` | messages sent, newest first: `{id, title, message, audience, state, district, reach, delivered, sentBy, sentAt}` |
| `POST /api/admin/broadcasts/` | `{title, message, audience: all\|farmer\|buyer, state?, district?}` → 201. A district needs its state |
| `GET /api/admin/broadcasts/reach/?audience=&state=&district=` | `{reach}` |

---

## 9. Frontend

### 9.1 One store per sign-in — `lib/notifications.js`

`createNotifications(request)` makes a small store around an API client. The website makes one with its token (`notifications`), and the admin panel makes its own with the staff token (`staffNotifications`), because the two sign-ins are kept apart.

- `useUnreadCount()`: the number for the bell and badges. While at least one component uses it, the store asks the server every 60 seconds (only while the tab is visible) and at once when the tab comes back into view. All components share one timer and one number.
- `list()`, `markRead(id, read)`, `markAllRead()`, `remove(id)`: each returns the new unread count from the server, so the badge is right at once.
- `useNotificationList({unreadOnly, pageSize}, store)`: loads a list and loads it again when anything changes (a version number bumps on every read, delete or new count), so the bell and the page always agree.
- `describe(notification, t)`: the title and text in the reader's language, from `i18n/notifications.js`. Numbers, amounts (₹1,900), dates (25 Dec) and times (6:16 pm) are formatted for the language. An unknown kind shows "Update from KrushiSetu" instead of breaking the page.

### 9.2 Website

- **Header bell:** a red count (9+ above nine); the panel lists the 6 newest, with "Mark all as read" and "See all notifications". Opening one marks it read and goes to its link. On a phone the panel spans the screen width under the header.
- **`/notifications`** (signed-in farmers and buyers): All / Unread tabs, "Mark all as read", and per item mark read/unread and delete; "Show more" loads up to 100.
- **Buyer profile:** the "Notifications — Coming soon" row is now a link to `/notifications` with the unread count.

### 9.3 Admin panel

- **Header bell and sidebar badge** use the server's count for the staff member.
- **Notifications page:** All and Unread (staff alerts from the server, with links to the user, listing or requirement), **Send to Users** (audience, state and district from the places list, live reach, preview, Send) and **Sent** (reach and received). The channel shows "In the app"; "SMS and push: after launch".
- The page is no longer marked as a local (browser-only) section, and the local store no longer has a notifications collection.

---

## 10. Data structures, algorithms and cost

| Part | Technique | Cost per request |
|---|---|---|
| Unread count | partial index on unread rows | 1 count query (+ catch-up at most once a minute) |
| List | index `(user, -created_at)`, page of 20 | 2 queries (page + count) + unread count |
| Catch-up | 3 small queries (broadcasts, boosts or requirements), 1 key lookup, 1 bulk insert, 1 delete | at most once a minute per user |
| Once only | unique `(user, key)` + `ignore_conflicts` | — |
| Requirement match | one pass over the category's active listings, hash maps by farmer, sort ≤ farmers | O(L log F), 1 query + 1 insert |
| Staff alert | one insert per staff member | 2 queries |
| Broadcast | fan-out **on read** (one row per user when they open the app) | send: 1 count + 1 insert; delivery: part of catch-up |
| Polling | one timer per tab, paused when hidden | 1 request a minute per open tab |

---

## 11. Edge cases

| Case | What happens |
|---|---|
| Saving a notification fails | warning in the log; the action still succeeds |
| A staff change is rolled back | its notification is rolled back with it |
| The same buyer unlocks the same listing (or the same offer) again within 15 days | free, and the farmer is not told again. Another listing of the same farmer is a new unlock: 1 credit, and the farmer is told |
| A farmer withdraws an offer | the buyer is not told; sending it again counts as a new offer |
| A user deletes a reminder | it stays deleted (hidden; its key stays taken) |
| A boost is extended | a new reminder before the new end time |
| The farmer opens the app 2 days after the boost ended | only "Your boost ended", dated when it ended |
| A boost ended more than 3 days ago | not mentioned |
| A user joined after a broadcast | does not get it |
| A broadcast is older than 30 days | not delivered any more |
| A blocked (inactive) user | nothing is made for them; staff alerts skip inactive staff |
| Nobody sells the crop of a new requirement | farmers in the buyer's district with the same category are told; staff see "no farmer sells it yet" |
| An unknown kind reaches an old app | "Update from KrushiSetu" |
| More than 100 notifications | the newest 100 can be shown; older ones are deleted after 90 days anyway |
| Two tabs open | both poll, but catch-up runs once a minute per user |

---

## 12. Tests

`backend/notifications/tests/test_notifications.py`, 15 tests (local-memory cache):

| Test | Checks |
|---|---|
| `test_a_new_requirement_tells_the_farmers_who_sell_the_crop_nearest_first` | onion requirement in Pune: Pune "Kanda" farmer, then Nashik, then Indore; not the buyer; staff get `farmersTold` 3 |
| `test_nobody_sells_it_so_farmers_in_the_buyers_district_are_told` | garlic: only the Pune vegetable farmer, `sameCrop` false |
| `test_offers_tell_the_buyer` | new, changed, withdrawn (nothing), sent again → `changed` false, true, false |
| `test_a_farmer_hears_when_a_buyer_takes_their_number_once` | second unlock within 15 days: no new notification; buyer's district |
| `test_staff_changes_tell_the_owner` | rejected listing with reason, hidden requirement, credits +3 |
| `test_staff_hear_about_sign_ups_listings_packs_and_boosts` | sign-up through the API, pack, boost; farmers get no staff alerts |
| `test_a_failure_never_breaks_the_action` | a failing insert: the offer still returns 200 |
| `test_boost_reminders_are_made_once` | ending once; ended dated at the end; deleted stays deleted |
| `test_a_long_ended_boost_is_not_mentioned` | ended 4 days ago: nothing |
| `test_a_requirement_ending_tomorrow_is_reminded_once` | only the one ending tomorrow, once |
| `test_old_notifications_are_deleted` | older than 90 days: deleted on catch-up |
| `test_staff_send_a_message_to_farmers_in_a_district` | buyer 403; reach; district needs state; delivered only to the farmer in that district; `delivered` 1 |
| `test_a_broadcast_does_not_reach_users_who_joined_later_or_too_late` | 31-day-old message and a newer user |
| `test_list_read_unread_delete` | 401 without a token; newest first; read, unread, delete, read all; another user's is 404 |
| `test_staff_use_the_same_api_for_their_alerts` | |

The full backend suite: 218 tests; the only errors are 4 earlier tests unrelated to this module (`test_listing_status`, `test_listing_status_2`, and two in `test_impressions.py`).

**Browser check** (Playwright, real backend and Postgres; temporary accounts, listings, requirement, broadcast and every notification made during the check were deleted afterwards, including staff alerts that reached other staff accounts), 27/27 passing:

- API set-up: a buyer posts a requirement, the farmer sends an offer, and the buyer takes the farmer's number.
- Staff: the bell shows 1 unread; the alert reads "New requirement: … · 1 farmer told". On Send to Users, choosing Farmers, Maharashtra and Nashik gives a reach of 1. Sending shows "Sent to 1 user…", and the message appears in Sent.
- Farmer: the bell says "4 unread" and lists the requirement match, the number taken ("A buyer from Pune got your number for …"), the boost ending and the staff message. Opening the requirement goes to `/requirements/<id>` and leaves 3 unread.
- The farmer's `/notifications` page shows 4 items and the Unread tab 3. "Mark all as read" clears the bell, and deleting the message leaves 3.
- Hindi: "एक खरीदार को … चाहिए".
- At 360 px the panel stays inside the screen and the page has no sideways scroll.
- Buyer: the profile row shows "1 unread" and opens the page, which says "New offer: … A farmer from Nashik offers 40 quintal at ₹1,900 per quintal."
- Staff "Sent" list: "Farmers · Nashik", reach 1, received 1.
- There are no page errors.

---

## 13. Limits and next steps

- **SMS and push** are not sent yet. They need the SMS provider (planned for launch, with DLT-registered templates) and a push service, and a scheduled job for reminders to people who are not in the app.
- **Choosing what to be told about** (per kind on/off) is not built; everyone gets every kind that applies to them.
- **Not instant:** the bell updates within a minute (polling). WebSockets would make it instant but need a different server setup; a minute is enough for offers and reminders.
- **Broadcasts are in one language,** as staff type them.
- **Staff alerts for every sign-up and listing** suit the current size. With many sign-ups a day they should become a daily summary.

---

## 14. Source — `backend/notifications/send.py`

```python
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
```
