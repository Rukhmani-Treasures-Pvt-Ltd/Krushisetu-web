# KrushiSetu — Analytics and Reports Module

**Status:** built and tested (16 December 2026).
**Covers:** the admin **Analytics** screens (Overview, Users, Crops, Requirements, Connections, Revenue, Packs & Boosts, Performance) and the admin **Reports** (seven built-in reports, a custom report builder and saved reports). This document explains what is counted, how each number is worked out, the API, the screens and the code logic.
**Code:** backend app `backend/analytics/` (`models.py`, `track.py`, `middleware.py`, `stats.py`, `reports.py`, `views.py`, `admin.py`, migration `0001_initial`). Staff URLs are in `adminpanel/urls.py`. The middleware is added in `config/settings.py`. Search and view counting is in `listings/views.py`. Admin panel: `admin/lib/analytics.js`, `admin/lib/reports.js`, `admin/pages/analytics/AnalyticsPage.jsx`, `admin/pages/reports/ReportsOverview.jsx`, `ReportPage.jsx`, `CustomReport.jsx`, `reportColumns.jsx`.

---

## 1. Summary

Before this module, the admin **Analytics** and **Reports** pages read an empty store kept in the staff member's own browser (IndexedDB). They showed made-up fields such as subscriptions, payment methods and connection stages that KrushiSetu does not have. A blue banner said "Not connected to the server yet".

Now:

| Who | Can |
|---|---|
| **Staff** | open 8 Analytics screens for the last **7, 30 or 90 days**. Each number is compared with the same number of days before ("+12% vs previous 30 days") |
| | open 7 reports (users, crop listings, requirements, connections, credit history, revenue, boosts) for **today, 7, 30 or 90 days, this month or all time**, group them, see a chart and a summary, and export CSV |
| | build a **custom report**: pick the data, the columns, a status and a grouping |
| | **save** a report. Saved reports are shared with all staff. Only the person who saved one, or a Super Admin, can change or delete it |
| **Farmers and buyers** | nothing changes for them. Their use of the app is counted (one row per person per day) and their searches and listing views are added to daily totals. No personal search history is kept by this module |

Every number comes from the live database. Most come from tables that already exist: users, listings, requirements, offers, unlocks, credit entries, boosts, tickets, articles and FAQs. Three things were not stored before, so this module starts counting them now: **active users per day**, **searches per day** (and how many found nothing), and **listing views per day**. Their screens say from which day they are counted ("tracking since").

The old **Subscriptions** screen became **Packs & Boosts**, because KrushiSetu sells contact packs and listing boosts, not subscriptions. **Transaction Reports** became **Credit History**, and **Subscription Reports** became **Boost Reports**.

---

## 2. What is counted, and how

| Number | Where it comes from |
|---|---|
| Users, new users, farmers, buyers, blocked | `accounts.User` (`date_joined`, `role`, `is_active`) |
| Active users | **new:** `analytics.ActiveDay`, one row per farmer or buyer per day they used the API |
| Listings, live listings, views of all time | `listings.Listing` (`created_at`, `status`, `views`) |
| Listing views per day | **new:** `analytics.DailyCount` (`listing_view`), counted together with `Listing.views` |
| Searches and searches that found nothing | **new:** `analytics.DailyCount` (`search`, `search_empty`) |
| Saved listings | `buyers.SavedListing` |
| Numbers unlocked (connections) | `buyers.ContactUnlock` (from a listing, or from an offer on a requirement) |
| Packs bought, credits, money paid | `buyers.CreditEntry` (`reason`, `change`, `amount_paid`, `test_mode`) |
| Boosts | `listings.BoostRun` (`hours_paid`, `shown`, `opened`, `views`) |
| Requirements and offers | `requirements.Requirement`, `requirements.Offer` |
| Searched, not listed | `listings.SearchGap` (Algorithm 8) |
| Help questions, first reply | `support.Ticket`, `support.TicketMessage` |
| Article views, FAQ votes | `content.Article.views`, `content.Faq.helpful_yes/no` |

### Active users — `ActiveDayMiddleware` and `track.mark_active()`

The API signs users in with a token inside each view (Django REST framework). The middleware therefore reads the user **after** the view has run, when DRF has put the signed-in user on the request.

1. Only `/api/` requests that succeeded (status below 400) count. A guest, a staff member or a failed request is not counted.
2. Only farmers and buyers count.
3. Each server process keeps a small in-memory set of the people already recorded today. The first request of the day writes a row. Later requests that day skip the database.
4. The row is written with `bulk_create(ignore_conflicts=True)` on a unique `(user, day)` constraint. A second server process, or two requests at the same moment, cannot make a duplicate.
5. If writing fails, the person is taken out of the in-memory set, so the next request tries again. The user's request never fails because of analytics.

The in-memory set is reset with the process, not kept in Redis. That way test runs, which share the developer's Redis, cannot touch the live server's record.

---

## 3. The data

```
ActiveDay                         DailyCount                      SavedReport
---------                         ----------                      -----------
user      FK User (cascade)       day    date                     name             text (80)
day       date                    name   search | search_empty    kind             report | custom
role      farmer | buyer                 | listing_view           source           users | crops | requirements |
                                  count  integer                                   connections | credits | revenue | boosts
unique (user, day)                unique (day, name)              config           JSON {range, group, columns, status}
index  (day, role)                                                created_by       FK User (set null)
                                                                  created_by_name  text (copied)
                                                                  created_at, updated_at
```

- **ActiveDay** stores the role on the row, so "active farmers per day" needs no join.
- **DailyCount** keeps one row per day and kind. It never grows with traffic: 3 rows a day.
- **SavedReport** copies the saver's name, so a saved report still says who made it after that staff account is deleted.

---

## 4. The window and "vs previous" — `stats.Window`

Every Analytics screen looks at the last **N days ending today** (N = 7, 30 or 90; anything else becomes 30) and at the **N days just before**.

| Days | Bucket size | Chart points |
|---|---|---|
| 7 | 1 day | 7 |
| 30 | 3 days | 10 |
| 90 | 7 days | 13 (the last one is 6 days long, ending today) |

The window starts at midnight (Asia/Kolkata) N − 1 days ago. Times are compared as aware datetimes, and days (`ActiveDay.day`, `DailyCount.day`) as dates.

| Method | What it returns | How |
|---|---|---|
| `period(qs, field, total=None)` | `{current, previous}`: rows (or the sum of `total`) in each window | **one** `aggregate()` with two filtered `Count` / `Sum` |
| `distinct(qs, field, key)` | distinct people in each window (active users, buyers who unlocked) | one `aggregate()` with `Count(distinct=True)` |
| `series(qs, field, total=None)` | a value per bucket | one grouped query per day (`TruncDate` → `GROUP BY`); Python only adds each day into its bucket: `(day − start) // step` |
| `cumulative(qs, field)` | running total per bucket (growth lines) | one count before the window + `series()` |
| `daily_average(values)` | bucket total ÷ days in the bucket (active users per day) | the last bucket may be shorter |

The page shows the change as `(current − previous) ÷ previous`. When the previous window had nothing, no percentage is shown. When both windows are 0, nothing is shown either.

---

## 5. Counting searches and views — `listings/views.py`

**Searches.** In the listing list view (`GET /api/listings/?q=`), after the search has run (Algorithm 1, spelling fixes, then the Algorithm 8 fallbacks):

- It is counted only when there is search text, only on **page 1** (scrolling to page 2 is the same search), and not for staff accounts (`role == 'staff'`).
- `search` is increased by 1. If nothing matched at all (the "nothing found" fallback was used), `search_empty` is increased too.

**Listing views.** In `POST /api/listings/<id>/view/`, `listing_view` is increased exactly when `Listing.views` is: the owner's own views and repeat views by the same person within 6 hours are not counted.

**`track.count(name)`** does an atomic `UPDATE … SET count = count + 1` on today's row. If there is no row yet, it creates one inside a savepoint. If another request created it first (`IntegrityError`), it updates again. Any other error is logged and ignored, so a search never fails because of analytics.

---

## 6. The screens

All screens: a period picker (7 / 30 / 90 days), stat cards with the change against the previous period, and charts with hover values and a hidden data table for screen readers. The Overview, Users, Crops, Connections and Performance screens show a blue note when the period starts before tracking started.

| Screen | Cards | Charts and tables |
|---|---|---|
| **Overview** | total users (new vs previous), live listings, numbers unlocked, buyer requirements | farmers and buyers growth line, key insights, new listings vs requirements, numbers unlocked trend, users by type |
| **Users** | total (farmers · buyers), new, active, blocked | registrations per bucket (farmers, buyers), users by type, daily active users (average per day), users by district, app language, users by state (when there is more than one) |
| **Crops** | total listings (new), live, listing views in the period (and of all time), top category | new listings, listing views, performance by category (listings, live, views, saved, unlocked, average ₹/quintal), listings by status, most listed crops, live listings by district |
| **Requirements** | total (new), open now, offers from farmers, share of new requirements that got an offer | requirements and offers, by status (open, expired, closed, hidden), most asked categories, top districts, insights, **waiting for an offer** (open, no active offer, oldest first) |
| **Connections** | numbers unlocked (and of all time), buyers who unlocked, farmers contacted, repeat buyers (2 or more unlocks) | unlocks trend, from a listing vs from an offer, unlocks by category, **view → save → unlock** funnel, most contacted farmers |
| **Revenue** | revenue (and of all time), packs bought, paying buyers, credits sold or, in test mode, the test value | revenue trend (paid and test value), packs bought, per pack (bought, credits, revenue, test value), packs bought of all time |
| **Packs & Boosts** | credits sold (staff added), used, unused (held by buyers), boosts started (hours, running now) | credits sold vs used, boosts started, boosts by plan, boost results (shown, opened, click rate, views), contact packs, best boosts |
| **Performance** | searches, searches that found nothing (% of searches), listing views, active users | searches vs found nothing, daily active users, top **searched, not listed** crops, help & support (asked, resolved, waiting, median first reply), blog & FAQs (article views, % helpful), recent activity (20 newest events) |

**Test mode.** While `PAYMENTS_TEST_MODE` is on, packs and boosts are free and `amount_paid` is 0. Revenue therefore shows ₹0, and a separate **test value** shows what the test packs would have cost at the list price in `CONTACT_PACKS`. The list price is worked out in SQL with a `CASE WHEN pack = … THEN price` expression. Boosts have no price in the backend, so the Packs & Boosts screen shows their hours and counts, not money.

**Places.** Districts are typed in by users, so "Pune", "pune " and "PUNE" are counted as one place (`top_places()` groups by the lower-case, trimmed name).

---

## 7. Reports — `reports.py`

| Report | One row per | Main columns | Grouped by |
|---|---|---|---|
| **Users** | farmer or buyer | name, type, mobile, state, district, language, listings (farmers), numbers unlocked and credits left (buyers), joined, last login, status | type, district, state, language, status, month joined |
| **Crops** | listing | crop, category, farmer, district, quantity, price per unit and per quintal, grade, views, saved, unlocked, boosted now, listed on, status | category, crop, district, state, status, grade, month |
| **Requirements** | requirement | crop, category, buyer, quantity, expected price, district, needed by, offers, posted, status | category, crop, district, status, month |
| **Connections** | number unlocked | buyer, farmer, farmer district, crop, category, from a listing or an offer, unlocked on, visible until, status | category, crop, farmer district, source, buyer, status, month |
| **Credit History** | credit entry | buyer, reason, change, balance after, pack, amount paid, test, changed by, note, date | reason, buyer, pack, month |
| **Revenue** | pack bought | buyer, district, pack, credits, amount paid, list price, date, status (paid / test) | pack, district, status, month |
| **Boosts** | boost | listing, category, farmer, district, plan, hours, shown, opened, click rate, views, started, ends, status | plan, category, district, status, month |

- **Periods:** today, last 7 / 30 / 90 days, this month, all time. They are counted from midnight, like the screens.
- **Rows are flat:** names, not ids, so the browser can group, chart and export them as they are. Each source uses `select_related` and annotated counts, so a report is 1 query however many rows it has.
- **Row limit:** at most **5,000 rows**, newest first. `truncated: true` tells the page to say "Showing the newest 5,000 rows. Pick a shorter period."
- **Overview counts:** `GET reports/summary/` returns how many rows each report has in the last 30 days (7 `COUNT` queries), so the overview does not download every report.
- **In the browser:** the report page groups the rows, adds up the report's measure (views, offers, net credits, amount paid or hours), draws a bar list (or a line for months), and exports either every column or the summary to CSV (UTF-8 with a BOM, so Excel shows ₹ and Hindi names).

---

## 8. Saved reports

A built-in report saves its **period and grouping**. A custom report saves its **data source, period, status, grouping and columns**. `config` may only have the keys `range`, `group`, `columns` and `status`. The period must be a known one, and `columns` must be a list of up to 40 names. Anything else is refused with `400`.

| Who | List and open | Change (`PATCH`) or delete |
|---|---|---|
| The staff member who saved it | yes | yes |
| A Super Admin | yes | yes |
| Other staff | yes | `403` |
| Farmers, buyers | `403` | `403` |

Opening a saved custom report shows "Saved by …". The saver (or a Super Admin) gets **Update Saved**, and others get **Save as New**. A saved report whose column or grouping no longer exists opens with that part left out.

---

## 9. API

All under `/api/admin/` and for staff only (`401` without a token, `403` for farmers and buyers).

| Method and path | Does |
|---|---|
| `GET analytics/<screen>/?days=7\|30\|90` | one screen: `overview`, `users`, `crops`, `requirements`, `connections`, `revenue`, `plans`, `performance`. The reply starts with `window: {days, step, start, buckets[]}`. An unknown screen gives `404` |
| `GET reports/<source>/?range=today\|7d\|30d\|90d\|month\|all` | `{range, rows[], truncated, testMode}`. An unknown source gives `404`. An unknown range becomes `30d` |
| `GET reports/summary/?range=…` | rows per report in the period (default 30 days) |
| `GET reports/saved/` | saved reports, newest first (up to 200) |
| `POST reports/saved/` | `{name, kind, source, config}` → `201` with `createdBy`, `createdById` |
| `PATCH reports/saved/<id>/` | change name or config (the saver or a Super Admin) |
| `DELETE reports/saved/<id>/` | `204` (the saver or a Super Admin) |

Example, `GET /api/admin/analytics/overview/?days=7`:

```json
{
  "window": {"days": 7, "step": 1, "start": "2026-12-10", "buckets": ["2026-12-10", "…", "2026-12-16"]},
  "users": {"total": 14, "current": 9, "previous": 3},
  "activeUsers": {"current": 4, "previous": 0},
  "growth": {"farmers": [3, 3, 4, 6, 6, 7, 8], "buyers": [2, 2, 3, 4, 4, 5, 6]},
  "topCategory": {"id": "fruits", "label": "Fruits", "count": 4, "share": 0.36},
  "trackingSince": "2026-12-16"
}
```

---

## 10. Admin panel

- **`lib/analytics.js`:** the API path, the period options, chart labels (the last day of each bucket), the change helper, and the "tracking since" test.
- **`pages/analytics/AnalyticsPage.jsx`:** one component per screen, fed by `useServer('/admin/analytics/<screen>/?days=N')`. The period is kept in the address (`?days=7`), so a screen can be linked to.
- **`lib/reports.js`:** the column and grouping definitions of the 7 reports, `groupRows()`, and saving, updating and deleting saved reports.
- **`pages/reports/`:** the overview (report cards with 30-day counts and saved reports with who saved them), one page per report (period and grouping in the address), and the custom builder (`?report=<id>` opens a saved one).
- **Sidebar:** Analytics → **Packs & Boosts** (`/admin/analytics/plans`). Reports → User, Crop, Requirement, Connection, **Credit History**, Revenue, **Boost** and Custom reports. The "Not connected to the server yet" banner is gone.
- **Removed:** the local browser store and its helpers (`lib/db.js`, `seed.js`, `metrics.js`, `derive.js`, `reference.js`, `connectionActions.js`) and the unused table cells. On first load the panel deletes the old `krushisetu-admin` IndexedDB database from the browser.

---

## 11. Data structures, algorithms and cost

| Part | Technique | Cost |
|---|---|---|
| Current vs previous | two filtered aggregates in one `SELECT` | 1 query per number |
| Chart series | `GROUP BY` day in SQL, then bucketing with integer division | 1 query per series; Python work is O(days) |
| Growth lines | one count before the window + the series as a running sum | 2 queries |
| Top lists | `GROUP BY … ORDER BY count DESC LIMIT n`; places grouped by `LOWER(TRIM(district))` | 1 query |
| Active users | an in-memory **set** per process per day (O(1) check) + a unique constraint; `ignore_conflicts` insert | at most 1 insert per person per day per process |
| Daily totals | atomic `UPDATE … count + 1`, with a savepoint insert for the first event of the day | 1 query per event |
| Median first reply | the first staff message per ticket (`MIN` grouped), then `statistics.median` | 2 queries |
| Recent activity | the 20 newest of 6 kinds, merged and sorted | 6 small queries, sorting 120 items |
| A whole screen | 12–22 queries, whatever the size of the data (measured on the dev database) | — |
| Reports | 1 query with `select_related` and annotated counts, capped at 5,000 rows | O(rows) to send |
| Grouping and CSV | a **hash map** from group to count and total, in the browser | O(rows) |

---

## 12. Edge cases

| Case | What happens |
|---|---|
| A period that starts before tracking started | a blue note gives the day counting began; earlier days show 0 for searches, views and active users |
| Both periods are 0 | no change percentage is shown |
| The previous period was 0 | no percentage (it would be infinite) |
| `?days=45` or `?days=abc` | treated as 30 |
| A user makes 100 requests a day | one ActiveDay row |
| Two server processes | the unique constraint keeps one row; `ignore_conflicts` hides the clash |
| Staff search or browse | not counted as searches or active users |
| A failed request (404, 400) | not counted as activity |
| Paging through search results | counted once (page 1 only) |
| The owner opens their own listing, or a buyer reopens it within 6 hours | no view counted (same rule as the listing's view counter) |
| Payments on the test checkout | revenue ₹0, the test value is shown separately, and a yellow note explains it (since the payments module, revenue comes from `payments.Payment`: see `docs/Payments-Module.md`) |
| "Pune" and "pune " | one district |
| A report with more than 5,000 rows | the newest 5,000 and a note |
| Saving a report with unknown keys or an unknown period | `400` |
| Another staff member tries to change a saved report | `403` |
| The staff member who saved a report is deleted | the report stays, with the copied name |
| A saved custom report is deleted while open elsewhere | "This saved report was deleted." |
| A deleted farmer in a connection | the copied farmer name is still shown |

---

## 13. Tests

`backend/analytics/tests/test_analytics.py`: **24 tests**, all passing. They use an in-memory cache and reset the in-memory active-user set.

1. Window sizes and buckets for 7, 30, 90 and an unknown value.
2. `period`, `series` and `cumulative` with listings from this week, last week and earlier.
3. `daily_average` divides by the real length of each bucket.
4. Only staff can open analytics, reports and saved reports (401 guest, 403 farmer and buyer); unknown screen and report give 404.
5. Every screen builds for 7, 30 and 90 days, after a pack, an unlock, a boost and a requirement, and its reply is plain JSON.
6. Overview numbers: totals, new vs previous, active users and "tracking since".
7. Revenue in test mode: ₹0 paid, the test value at list price, per-pack rows.
8. Packs & Boosts: credits sold, used and unused; boosts, hours, click rate, by plan, best boosts.
9. Connections: buyers, farmers, from a listing vs an offer, most contacted farmer.
10. Districts typed differently count as one.
11. Searches: counted once per search (not page 2), found-nothing counted, browsing and staff searches not counted.
12. Listing views: counted like the view counter (no repeat, no owner).
13. `track.count` adds to today's row.
14. Active days: one row per user per day, also after a process restart; failed requests, staff and guests not counted.
15. Every report builds with the right number of rows, and every row has `id`, `date` and `status`.
16. Report rows are flat and readable (names, labels, counts).
17. Report periods: today, 7, 30, 90 days and all time; an unknown period becomes 30 days; "this month" starts on the 1st.
18. The report summary counts every report.
19. The row limit sets `truncated`.
20. Saving and listing reports (shared with all staff, with the saver's name).
21. Saved report checks: empty name, unknown source, unknown config key, unknown period, bad columns, config not an object.
22. Only the saver or a Super Admin changes or deletes a saved report.
23. A saved report outlives the staff member who made it.
24. The unlock and credit fields analytics reads still exist.

Full backend suite: **264 tests**. The only failures are the 4 known ones in `adminpanel/tests/test_admin_api.py` (2) and `listings/tests/test_impressions.py` (2), which have nothing to do with this module. `manage.py check` is clean. Frontend: `oxlint` clean, `vite build` OK.

**Browser check** (production build on a temporary server, with a temporary staff member, 2 farmers, 2 buyers, 3 listings, 2 requirements, an offer, 3 unlocks, 2 packs, a boost, 3 searches and 3 views, all removed afterwards): **43/43 checks passed**, with no page errors.

- **Analytics:** all 8 screens for 7, 30 and 90 days show their cards and the temporary records (the most contacted farmer, the requirement waiting for an offer, the test-mode note, the best boost, the search that found nothing). There is no "not connected" banner, and the sidebar has Packs & Boosts.
- **Reports:** all 7 reports show the temporary records. The crop report for 7 days leaves out the 20-day-old listing and counts it for 90 days. Grouping by district works.
- **Saved reports:** a connection report grouped by category is saved, listed with the saver's name, opened with its grouping, and deleted. A custom report (crops, 90 days, by category) is run, saved, and reopened by its id.

---

## 14. Limits and next steps

- **Counting starts now.** Active users, searches and listing views before 16 December 2026 were never stored, so they cannot be shown. Everything else covers the full history.
- **Active users per process.** With several server processes, each writes its own first row of the day. The unique constraint keeps one, so the only cost is a few extra inserts.
- **Boost money (done by the payments module).** Revenue now counts real payments for packs and boosts, less refunds, from `payments.Payment` (`docs/Payments-Module.md`, section 12). Test value stays for test payments.
- **Reports are capped at 5,000 rows** per download, to keep the page fast. A server-side CSV export for very large periods would be the next step if that is ever reached.
- **Saved reports are not scheduled.** Emailing a report every week would need a scheduled job, which comes with deployment.
- **No per-page web analytics.** Page visits on the website (which pages, from where) are not tracked. A privacy-friendly tool could be added at deployment if needed.

---

## 15. Source — `backend/analytics/stats.py` (the window)

```python
class Window:
    """The last `days` days (today included), the same length before it, and the chart buckets."""

    def __init__(self, days):
        self.days = days if days in STEP else 30
        self.step = STEP[self.days]
        self.today = timezone.localdate()
        self.start = self.today - timedelta(days=self.days - 1)
        self.prev_start = self.start - timedelta(days=self.days)
        self.buckets = [self.start + timedelta(days=i * self.step) for i in range(math.ceil(self.days / self.step))]
        tz = timezone.get_current_timezone()
        self.start_at = timezone.make_aware(datetime.combine(self.start, time.min), tz)
        self.prev_start_at = timezone.make_aware(datetime.combine(self.prev_start, time.min), tz)

    def period(self, queryset, field, total=None, dates=False):
        """{current, previous}: rows (or the sum of `total`) in this window and the one before."""
        now, before = (self.day_now_q(field), self.day_before_q(field)) if dates else (self.now_q(field), self.before_q(field))
        make = (lambda q: Coalesce(Sum(total, filter=q), 0)) if total else (lambda q: Count('pk', filter=q))
        row = queryset.aggregate(current=make(now), previous=make(before))
        return {'current': row['current'], 'previous': row['previous']}

    def series(self, queryset, field, total=None, dates=False):
        """Per bucket: rows (or the sum of `total`) whose `field` falls in it."""
        day = F(field) if dates else TruncDate(field)
        rows = (
            queryset.filter(self.day_now_q(field) if dates else self.now_q(field))
            .annotate(d=day).values('d')
            .annotate(v=Sum(total) if total else Count('pk'))
            .order_by()
        )
        out = [0] * len(self.buckets)
        for row in rows:
            i = (row['d'] - self.start).days // self.step
            if 0 <= i < len(out):
                out[i] += row['v'] or 0
        return out
```

### Recording an active day — `backend/analytics/track.py`

```python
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
```

### Adding to a daily total — `backend/analytics/track.py`

```python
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
```
