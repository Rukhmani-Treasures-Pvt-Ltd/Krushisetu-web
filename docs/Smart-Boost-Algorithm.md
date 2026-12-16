# KrushiSetu — Smart Boost Algorithm

**Status:** Stage 1 is built and tested (15 December 2026). Algorithm 4, counting how often each boost is shown and opened, is built too (section 20).
**Covers:** how a paid boost changes where a listing appears, the code that does it, and why each rule exists.
**Code:** `backend/listings/boost.py`, `impressions.py`, `ranking.py`, `views.py`, `serializers.py`, `models.py` (`BoostRun`), `config/settings.py`; frontend `lib/boost.js`, `lib/sponsored.js`, `pages/farmer/BoostPage.jsx`, `components/MyListingCard.jsx`, `components/BoostReportDialog.jsx`, `pages/farmer/DashboardPage.jsx`.
**Builds on:** Algorithm 1 (query understanding, `search.py`) and Algorithm 2 (score out of 100, `ranking.py`), described in `Boost-Search-Recommendation-Algorithm.md`.

---

## 1. Summary

Before Smart Boost, a boosted listing was simply sorted to the top of every list (`boosted first`). That had three problems:

- a boosted listing that did not match the search, or was badly overpriced, still came first;
- when many farmers boosted, the first page became all paid listings, and buyers stopped trusting it;
- the Sponsored row on the home page always showed the same four newest boosts.

Smart Boost replaces "first" with **bonus points**. While a boost runs, the listing gets extra points on top of its normal "best match" score:

```
bonus = 25 × relevance × price fairness × quality        (never more than 40)
final = score (0–100) + bonus
```

Then a greedy placement step puts the listings in order, with three limits per page of 12 results: at most 3 sponsored listings, at most 1 per farmer, never two sponsored listings next to each other.

Four ideas run through the whole design:

| Idea | Where it shows |
|---|---|
| Paying helps, but never beats a much better listing | the bonus is at most 25 points in Stage 1 (40 is the hard cap); a listing more than 25 points better stays above |
| Paying never helps a bad offer | relevance 0 for unrelated listings; price factor 0 for prices more than 50% above the market |
| Nothing is stored, so nothing has to be cleaned up | the bonus is worked out on every request from `boosted_until`; it stops by itself when the boost ends |
| The farmer sees what they are paying for | a preview before buying ("now #4 → with boost #1"), a reminder before the end, a report after it |

---

## 2. Where Smart Boost runs in a search

`GET /api/listings/?q=onion&sort=best` goes through these steps (`ListingListCreateView.get`):

1. **Filter** (Algorithm 1): active listings that match every search word, with local names and spelling fixes (`parse_query`, `filter_listings`).
2. **Score** (Algorithm 2): each listing gets `score` = MATCH 40 + NEAR 20 + FRESH 15 + QUALITY 15 + POPULAR 10 (`score_listings`).
3. **Bonus** (Smart Boost): each listing whose boost is still running gets `bonus` (`compute_bonus`); all others get 0.
4. **Place** (Smart Boost): `place()` builds the final order and marks each listing `sponsored` or not.
5. **Page and send**: the paginator cuts the requested page; the serializer adds `"sponsored": true/false` to each listing.

Only `sort=best` uses steps 2–4. **Newest first** and **price** sorts are orders the buyer chose, so a boost does not change them:

```python
if params.get('sort') == 'best':
    listings = rank(listings, query, request.user if request.user.is_authenticated else None)
else:
    # The buyer chose this order, so a boost does not change it.
    sort = {
        'price-low': ['price_per_quintal', '-created_at'],
        'price-high': ['-price_per_quintal', '-created_at'],
    }.get(params.get('sort'), ['-created_at'])
    listings = listings.order_by(*sort)
```

`rank()` in `ranking.py` is the whole of steps 2–4 in one line:

```python
def rank(listings, query, viewer=None, boosted=None):
    return boost.place(score_listings(listings, query, viewer, boosted))
```

"Is this listing boosted right now?" is answered by the database in the same query that loads the listings. `boosted_first()` adds a computed column:

```python
def boosted_first(queryset):
    now = timezone.now()
    return queryset.annotate(
        boosted=Case(When(boosted_until__gt=now, then=Value(True)), default=Value(False), output_field=BooleanField())
    )
```

(The name is historic: it no longer orders anything, it only adds `boosted`.)

---

## 3. The bonus formula

```
bonus = BOOST_BONUS × relevance × price × quality,  capped at BOOST_MAX_BONUS
      =     25      × (0 … 1)   × (0, 0.5, 1) × (0.6, 1)       ≤ 40
```

| Factor | Values | Question it answers |
|---|---|---|
| relevance | 0 to 1 | Did the buyer search for this crop? |
| price | 1, 0.5 or 0 | Is the price fair compared with the same crop? |
| quality | 1 or 0.6 | Can the buyer see what they are buying? |

The factors are **multiplied**, not added. With multiplication any single factor of 0 cancels the whole bonus: a perfect listing at double the market price gets nothing, which is the intent. Adding would let good photos make up for an unfair price.

Why 25 points: the normal score runs 0–100, and listings for the same search usually sit within 10–30 points of each other. 25 points lifts a fair boosted listing past most of its neighbours but not past a listing that is clearly better. The cap of 40 is a safety limit if more factors are added later (Stage 2 factors can go above 1).

The code (`boost.py`):

```python
def compute_bonus(listing, match, browsing, market):
    """Sets listing.bonus (points) and listing.factors; returns the bonus."""
    average, count = market.get(listing.id, (None, 0))
    factors = {
        'relevance': round(relevance_factor(match, browsing), 3),
        'price': price_factor(listing.price_per_quintal, average),
        'quality': quality_factor(listing),
    }
    points = settings.BOOST_BONUS * factors['relevance'] * factors['price'] * factors['quality']
    listing.bonus = round(min(settings.BOOST_MAX_BONUS, points), 2)
    listing.factors = factors
    listing.market = {'average': average, 'count': count}
    return listing.bonus
```

It is called from `score_listings()` once the normal scores are known:

```python
market = boost.market_averages([listing for listing in candidates if listing.boosted])
for listing in candidates:
    if listing.boosted:
        boost.compute_bonus(listing, listing.match, query.empty, market)
    else:
        listing.bonus = 0
```

`listing.factors` and `listing.market` are kept on the object so the boost preview (section 11) can explain the bonus to the farmer.

---

## 4. Factor 1: relevance

```python
def relevance_factor(match, browsing):
    if browsing:
        return 1.0
    if match < 20:  # only the place name matched: paying must not push an unrelated crop up
        return 0.0
    return min(1.0, match / 40)
```

`match` is Algorithm 2's MATCH part (0–40): for each search word, 40 if it names the listing's item, 30 if it is in the variety, 20 if it is the category, 10 if it only matched the place; averaged over the words.

| Buyer searched | Listing | MATCH | relevance |
|---|---|---|---|
| nothing (browsing Explore) | any | 40 | 1.0 |
| "onion" | Red onion | 40 | 1.0 |
| "nashik" (a variety word) | Nashik Red onion | 30 | 0.75 |
| "vegetables" | Red onion | 20 | 0.5 |
| "pune" | any listing in Pune | 10 | **0** |

The last row is the important one. A buyer who types a town wants crops from that town, not whichever farmer there paid. Without the 0, a boosted tomato listing would jump above the onions a buyer in Pune was really looking for.

---

## 5. Factor 2: price fairness and the market average

```python
def price_factor(price_per_quintal, average):
    """Compare with the average price of the same crop. Unknown market (too few listings): 1.0."""
    if average is None or average <= 0:
        return 1.0
    above = float(price_per_quintal) / float(average) - 1
    if above <= settings.BOOST_PRICE_FAIR:     # 0.20
        return 1.0
    if above <= settings.BOOST_PRICE_HIGH:     # 0.50
        return 0.5
    return 0.0
```

| Price compared with the market | factor | Bonus (with relevance 1, quality 1) |
|---|---|---|
| below the average, or up to 20% above | 1.0 | 25 |
| 20% to 50% above | 0.5 | 12.5 |
| more than 50% above | 0 | 0 — and the listing is left out of the Sponsored rows |
| fewer than 3 other listings of the crop | 1.0 | 25 (the market is unknown, so the farmer gets the benefit of the doubt) |

All prices are compared on one basis: weight prices **per quintal** (`price_per_quintal`), piece and dozen prices **per piece** (`price_per_piece`), both kept in step with the price and its unit on every save. A listing priced per kg and one priced per quintal compare correctly, and a per-piece price is only compared with other per-piece prices (the market average is kept per crop and per basis). A listing with no comparable price gets the price factor 1.0.

### How the market average is found

"The same crop" means the same `(category, item_key)` pair. `item_key()` from Algorithm 1 turns a listing into one crop name: the category for crops that are their own category (wheat, rice …), otherwise the first known crop name in the variety ("Nashik Red Onion" → `onion`), using the same synonym table as search, so "कांदा" and "kanda" listings are the same crop as "onion".

```python
def market_averages(listings):
    """{listing id: (average price per quintal of the OTHER active listings of the same crop, how many)}.
    One query for all the given (boosted) listings; the average is None with fewer than BOOST_MARKET_MIN."""
    if not listings:
        return {}
    crop_of = {listing.id: (listing.category, item_key(listing.category, listing.variety)) for listing in listings}
    prices = defaultdict(list)  # (category, item) -> [(id, price per quintal)]
    rows = Listing.objects.filter(status=Listing.Status.ACTIVE, category__in={crop[0] for crop in crop_of.values()})
    for pk, category, variety, price in rows.values_list('id', 'category', 'variety', 'price_per_quintal').iterator():
        prices[(category, item_key(category, variety))].append((pk, price))
    averages = {}
    for listing in listings:
        others = [price for pk, price in prices.get(crop_of[listing.id], []) if pk != listing.id]
        enough = len(others) >= settings.BOOST_MARKET_MIN
        averages[listing.id] = (sum(others) / len(others) if enough else None, len(others))
    return averages
```

How it works, step by step:

1. Only boosted listings need an average, so the function is called with those (B listings, usually a handful).
2. **One database query** loads `id, category, variety, price_per_quintal` for every active listing in the categories involved. `values_list` returns plain tuples, not model objects, and `.iterator()` streams them, so memory stays small.
3. A **hash map** (`defaultdict(list)`) groups the rows by `(category, item_key)`: one pass, O(M) for M rows.
4. For each boosted listing, its own group is looked up in O(1), and its own row is skipped. **The listing is not part of its own average**; otherwise a very high price would raise the average it is compared with.
5. With fewer than 3 other listings (`BOOST_MARKET_MIN`), the average is `None`: the market is unknown.

Total: one query, O(M + B·k) time, where k is the size of a crop group.

---

## 6. Factor 3: quality

```python
def quality_factor(listing):
    photos = len(listing.photos.all())  # prefetched by with_details()
    return 1.0 if photos >= 2 or len(listing.description.strip()) >= 20 else 0.6
```

Every listing has at least one photo (the sell form requires 1–5). The bare minimum, one photo and no description, gets 60% of the bonus; a second photo **or** a short description (20+ characters) gets the full bonus. The aim is not to punish but to nudge: the boost preview tells the farmer exactly this ("Add a photo or a short description").

`listing.photos.all()` costs no query: `with_details()` already loaded all photos for all listings with one `prefetch_related` query.

---

## 7. Placement: the greedy algorithm

Bonus points alone are not enough. If six farmers boost onions, plain sorting by `score + bonus` could fill the first page with paid listings, or show three listings of the same farmer in a row. `place()` builds the final order one position at a time with three limits:

| Limit | Setting | Why |
|---|---|---|
| at most 3 sponsored listings in each block of 12 results | `BOOST_PER_BLOCK`, `BOOST_BLOCK` | at least 9 of every 12 results are there on merit |
| at most 1 sponsored listing per farmer in each block | — | one farmer cannot buy a whole page |
| never two sponsored listings next to each other | — | paid listings are spread out, and each one is noticed |

A boosted listing that may **not** use its bonus at a position is not removed: it competes with its normal score, like any other listing. Nobody is lost, and a boost can never place a listing lower than it would be without the boost.

```python
def _key(listing, value):
    return (value, listing.created_at.timestamp(), listing.id)


def place(listings):
    block = settings.BOOST_BLOCK
    organic = sorted((l for l in listings if not l.bonus), key=lambda l: _key(l, l.score), reverse=True)
    boosted = [l for l in listings if l.bonus]
    out, next_organic = [], 0
    while next_organic < len(organic) or boosted:
        start = len(out) - len(out) % block
        sponsored_here = [l for l in out[start:] if l.sponsored]
        farmers_here = {l.owner_id for l in sponsored_here}
        room = len(sponsored_here) < settings.BOOST_PER_BLOCK and not (out and out[-1].sponsored)

        best, best_key, best_sponsored = None, None, False
        for listing in boosted:
            allowed = room and listing.owner_id not in farmers_here
            key = _key(listing, listing.score + listing.bonus if allowed else listing.score)
            if best_key is None or key > best_key:
                best, best_key, best_sponsored = listing, key, allowed
        if next_organic < len(organic):
            candidate = organic[next_organic]
            if best_key is None or _key(candidate, candidate.score) > best_key:
                candidate.sponsored = False
                candidate.final = candidate.score
                out.append(candidate)
                next_organic += 1
                continue
        boosted.remove(best)
        best.sponsored = best_sponsored
        best.final = round(best.score + (best.bonus if best_sponsored else 0), 2)
        out.append(best)
    return out
```

How it works:

1. **Two queues.** Listings with no bonus (not boosted, or bonus 0) are sorted once by score, best first: the *organic* queue. Listings with a bonus go into a small list, `boosted`.
2. **Each position**, the code works out the current block of 12 (`start = len(out) - len(out) % 12`), which sponsored listings are already in it, and which farmers they belong to. `room` is true if the block has fewer than 3 sponsored listings and the previous result is not sponsored.
3. **Each boosted listing** is valued at `score + bonus` if it may be sponsored here (`room` and its farmer not yet sponsored in this block), otherwise at just `score`. The best one is picked.
4. **The best organic listing** is simply the head of the sorted queue.
5. **The higher value wins the position.** If a boosted listing wins with its bonus, it is marked `sponsored = True`.
6. **Ties** are broken by `_key`: newer listing first, then higher id. The order is deterministic: the same data always gives the same order, so moving between pages does not shuffle listings.

### Worked trace

Five organic listings (scores 80, 75, 70, 65, 60) and four boosts. Output of the real `place()`:

| Boosted listing | Farmer | score | bonus |
|---|---|---|---|
| B1 | Ramesh | 62 | 25 |
| B2 | Ramesh | 58 | 25 |
| B3 | Sita | 55 | 20 |
| B4 | Anil | 50 | 25 |

| Place | Listing | Shown at | Sponsored | What decided it |
|---|---|---|---|---|
| 1 | B1 | 62 + 25 = **87** | yes | 87 beats O1's 80 |
| 2 | O1 | 80 | no | previous is sponsored, so the boosts compete with their scores only (best: B2 58) |
| 3 | O2 | 75 | no | B3 55 + 20 = 75 ties O2's 75; the tie goes to the newer listing, O2 |
| 4 | B3 | 55 + 20 = **75** | yes | 75 beats O3's 70 |
| 5 | O3 | 70 | no | previous is sponsored |
| 6 | B4 | 50 + 25 = **75** | yes | third and last sponsored place in this block |
| 7 | O4 | 65 | no | block already has 3 sponsored |
| 8 | O5 | 60 | no | B2 may not be sponsored: Ramesh already has one in this block, and the block is full |
| 9 | B2 | **58** | no | competes with its normal score; still shown, not lost |

### Complexity and correctness

- Sorting the organic queue: O(n log n). Each position scans the B boosted listings and up to 12 results of the current block: O(B + 12) per position. Total **O(n log n + n·B)** for n ≤ 500 candidates. B is the number of running boosts that match the search, usually under 20, so this is effectively O(n log n).
- Every listing is placed exactly once: each step removes one listing from one of the two queues, and the loop runs until both are empty.
- The three limits hold by construction: `sponsored = True` is only ever set when `allowed` was true at that position.
- A boost never lowers a listing: without its bonus a boosted listing competes exactly like an organic one with the same score.

Why greedy rather than an optimal solver: the limits are local (one block, the previous result), and the buyer reads results top to bottom, so taking the best allowed listing at each position is exactly the order a buyer expects. An integer-programming solver would cost far more for no visible difference.

---

## 8. When a boost ends

The farmer's question was: *after the boost plan finishes, do the listing's points drop automatically?* Yes, automatically, and only back to normal.

- The bonus is **never saved**. Each request checks `boosted_until > now` in the database query (`boosted_first`). The first search after the end time gives a bonus of 0, with no scheduled job and nothing to clean up.
- There is **no penalty**: the listing returns to its normal score, not lower. It may look slightly lower than before the boost only because FRESH keeps dropping as the listing ages, boosted or not.
- What the boost **earned** stays: saves and number unlocks during the boost count in POPULAR for 30 days.
- The **Sponsored tag** disappears at the same moment, because `sponsored` is only set by `place()` for a listing with a bonus.
- A boost bought while another is running **starts where the old one ends** (section 10), so the bonus never stops in between.

Example: the Day plan (30 hours), bought Monday 10:00.

| Time | Normal score | Bonus | Final |
|---|---|---|---|
| Mon 09:00, before | 63 | 0 | 63 |
| Mon 10:00, boost starts | 63 | +25 | 88 |
| Tue 15:59, last minute | 62 | +25 | 87 |
| Tue 16:00, boost ended | 62 | 0 | 62 |

Two additions help the farmer around the end (section 12): a **reminder 2 hours before** ("Your onion boost ends at 4:00 PM. Extend it to keep the bonus.") and a **"Boost ended" note** with the results and a *Boost again* link.

---

## 9. The Sponsored rows

The landing page (12 cards) and the buyer home page (4 cards) have a Sponsored row. They used to show the four newest boosts, so a farmer who boosted early was never shown. `GET /api/listings/sponsored/` now picks them:

```python
listings = with_details(boosted_first(Listing.objects.filter(status=Listing.Status.ACTIVE, boosted_until__gt=now)))
...
best_per_farmer = {}
for listing in score_listings(listings, parse_query(''), viewer):
    listing.final = listing.score + listing.bonus
    current = best_per_farmer.get(listing.owner_id)
    if listing.bonus > 0 and (current is None or listing.final > current.final):
        best_per_farmer[listing.owner_id] = listing
ordered = sorted(best_per_farmer.values(), key=lambda l: (-l.final, -l.id))
hour = int(now.timestamp() // 3600)
if ordered:
    turn = hour % len(ordered)
    ordered = ordered[turn:] + ordered[:turn]
```

1. Only running boosts, scored as "browsing" (no search words), so relevance is 1 and NEAR still uses the signed-in buyer's district.
2. **One listing per farmer**: a hash map `owner_id → best listing` keeps each farmer's listing with the highest `score + bonus`. Boosts with bonus 0 (overpriced) are left out.
3. Sorted by `score + bonus`, best first.
4. **Hourly rotation**: the list is turned by `hour mod n` places. With 5 boosted farmers, each one is first in the row for one hour out of every five, and every farmer is visible in turn even if only 4 cards fit.
5. The response has `rotatesAt` (the next full hour). The frontend hook `useSponsoredListings` sets a timer for that moment plus 2 seconds and reloads the row, so a page left open keeps rotating.

The rotation is **stateless**: the turn is computed from the clock, so all servers and all buyers see the same row in the same hour, without saving anything.

---

## 10. Buying or extending a boost: the rules

`POST /api/listings/<id>/boost/ {plan}` (`BoostView`), in order:

| Check | Result if it fails |
|---|---|
| the farmer owns the listing | 404 |
| the plan is quick, day or weekend | 400 (validation error) |
| payments are in test mode (no payment gateway yet) | `403 test_mode_off` |
| the listing is live | `400 listing_not_active` |
| the new end is at most 7 days from now | `400 boost_too_long` |
| the farmer has no other running boost on the same crop | `400 boost_same_crop` |

```python
running = listing.is_boosted
# A new plan adds its hours after the running boost, so the bonus never stops in between.
until = (listing.boosted_until if running else now) + timedelta(hours=settings.BOOST_PLANS[plan])
if until - now > timedelta(days=settings.BOOST_MAX_DAYS_AHEAD):
    return error('boost_too_long', ...)
crop = item_key(listing.category, listing.variety)
others = Listing.objects.filter(owner=request.user, status=Listing.Status.ACTIVE, boosted_until__gt=now).exclude(pk=listing.pk)
if any(item_key(other.category, other.variety) == crop for other in others):
    return error('boost_same_crop', ...)
hours = settings.BOOST_PLANS[plan]
with transaction.atomic():
    # Extending keeps the same run (one report for the whole continuous boost); otherwise a new run.
    run = BoostRun.objects.select_for_update().filter(listing=listing, ends_at__gt=now).first() if running else None
    if run:
        run.ends_at, run.plan, run.hours_paid = until, plan, run.hours_paid + hours
        run.save(update_fields=['ends_at', 'plan', 'hours_paid'])
    else:
        BoostRun.objects.create(listing=listing, plan=plan, hours_paid=hours, started_at=now, ends_at=until)
    listing.boosted_until = until
    listing.boost_plan = plan
    listing.save(update_fields=['boosted_until', 'boost_plan'])
```

`listing.boosted_until` stays the one field ranking reads (fast, no join). The history and the counts live in `BoostRun` (section 20). `select_for_update()` locks the run row, so two taps on "Boost" at the same moment cannot both extend from the same old end time.

Why the two anti-gaming rules:

- **At most 7 days ahead.** Without it a farmer could stack plans for months and hold a sponsored place indefinitely. Plans are 15, 30 and 72 hours; extending is allowed while the total stays within 7 days.
- **One boosted listing per crop.** Without it a farmer could list the same onions three times and boost all three. The per-block limit already stops them appearing together, but they would still take the Sponsored row turns of other farmers. "Same crop" uses `item_key`, so "Red onion" and "कांदा" count as one.

Extending a running boost keeps the same `BoostRun`, so the report covers the whole continuous boost; a boost bought after the last one ended starts a new run with its own report. Deleting a listing ends its running `BoostRun` at that moment.

---

## 11. The boost preview

Before paying, the farmer sees where the listing would appear:

> Where buyers will see it — for buyers in Pune searching "onion" (Best match)
> **Now #4 of 6 → With boost #1 of 6**
> Boost bonus: +25 points (max 40) · Fair price, market average ₹1,800/quintal · Photos and description: full bonus

`GET /api/listings/<id>/boost-preview/` (`BoostPreviewView`) **simulates** a typical buyer instead of guessing:

```python
crop = item_key(listing.category, listing.variety)
query = parse_query(crop)
buyer = SimpleNamespace(state=listing.state, district=listing.district)  # a nearby buyer
pool = filter_listings(with_details(boosted_first(Listing.objects.filter(status=Listing.Status.ACTIVE))), query)

without = rank(pool, query, buyer, boosted={listing.id: False})
with_boost = rank(pool, query, buyer, boosted={listing.id: True})
```

1. The search is the listing's own crop name; the viewer is a buyer in the listing's own district (`SimpleNamespace` stands in for a user: `near_points` only reads `.state` and `.district`).
2. The same ranking code runs twice. `boosted={id: False}` pretends the listing is not boosted (even if it is), and `{id: True}` pretends it is. Everything else, including other farmers' boosts and the page limits, is real.
3. The response gives both places, the bonus and its factors, the market average converted to the listing's own unit, how far above the average the price is, and tips: `price_too_high` (factor 0), `price_high` (factor 0.5), `add_details` (quality 0.6).

Reusing `rank()` instead of writing a separate estimate means the preview can never disagree with what buyers actually see. The page shows it as an estimate, because places change as farmers list crops and buyers search.

---

## 12. Report, reminder and "Boost ended" note

### What is counted

Each boost is a `BoostRun` row with its own counts: times **shown**, times **opened** from a sponsored card, the **average place** on Best match pages, and all **views** while it ran. How they are counted is Algorithm 4, in section 20. (Stage 1 first kept two fields on `Listing`, `boost_started_at` and `boost_views`; migration `0003_boostrun` moved them into `BoostRun` without losing any history.)

Number unlocks during the boost are not stored separately: they are counted from `ContactUnlock` rows between the run's `started_at` and `ends_at` when the owner asks.

### What the owner gets (`serializers.py`)

- `boost` (while running): `plan`, `until`, and for the owner only the report of the running `BoostRun`: `startedAt`, `endsAt`, `hoursPaid`, `shown`, `opened`, `clickRate`, `averagePlace`, `views`, `unlocks`, `tips`.
- `lastBoost` (after it ended, owner only): `endedAt` and the same report for the last run.
- `GET /api/listings/<id>/boost-report/` (owner): the running boost and up to 10 past boosts, for the **Full report** dialog.
- `sponsored`: `true` when the bonus placed this listing. Cards show the Sponsored tag from this flag, not from `boost`, so a boosted listing that got no bonus (overpriced, unrelated search) is not tagged as sponsored.

Other people never see the report fields.

### What the farmer sees (frontend)

| Where | When | Text |
|---|---|---|
| listing card (My listings) | boost running | "This boost: Shown 2 times · opened 1 (50%)" and "Average place 1 · 0 numbers unlocked", with a **Full report** link |
| listing card | ends within 2 hours | "Boost ends at 11:56 am" with an **Extend** link |
| dashboard | ends within 2 hours | a banner per listing: "Your Fresh onion boost ends at 11:56 am. Extend it to keep the bonus." |
| listing card | ended in the last 7 days | "Boost ended Tue, 15 Dec, 6:45 am", "Shown 150 times · opened 1 (0.7%)", "Average place 3 · 0 numbers unlocked", with **Full report** and **Boost again** links |
| listing card and report | 100+ impressions, under 1% opened | "Few buyers open it (0.7%). Better photos or a fairer price help." |

`lib/boost.js` decides these with two small functions, using the server's times:

```js
export const REMIND_HOURS = 2

export function endsSoon(listing, now = Date.now()) {
  const ends = boostEnds(listing, now)
  return ends > 0 && ends - now <= REMIND_HOURS * HOUR
}

export function recentlyEnded(listing, now = Date.now()) {
  const ended = listing.lastBoost ? Date.parse(listing.lastBoost.endedAt) : 0
  return ended && now - ended < 7 * 24 * HOUR ? listing.lastBoost : null
}
```

*Extend* and *Boost again* open the Boost page with `?for=<listing id>`, so the right listing is already chosen. All text is in English, Hindi and Marathi (`i18n/boost.js`).

---

## 13. Frontend changes

| File | Change |
|---|---|
| `pages/ExplorePage.jsx` | default sort is Best match (since Algorithm 2), so buyers see Smart Boost placement |
| `components/CropCard.jsx` | Sponsored tag when `listing.sponsored` (was: when boosted) |
| `lib/sponsored.js` (new) | `useSponsoredListings(limit)`: loads the Sponsored row, reloads at `rotatesAt` |
| `components/SponsoredCrops.jsx`, `pages/buyer/BuyerHomePage.jsx` | Sponsored rows use the new endpoint (12 and 4 cards) |
| `pages/farmer/BoostPage.jsx` | `BoostPreview` (now → with boost, bonus, price and quality checks); server error codes shown as messages |
| `components/MyListingCard.jsx` | running stats, ends-soon note with Extend, ended note with report and Boost again |
| `pages/farmer/DashboardPage.jsx` | ends-soon banner |
| `lib/boost.js` | `endsSoon`, `recentlyEnded`, `boostClock`, `boostDay` |
| `lib/cropListings.js` | `sponsored` on card listings; `fetchBoostPreview(id)` |
| `i18n/boost.js` | benefits rewritten (no promise of "top"), preview, errors, reminder and report text in 3 languages |

The preview reloads when the chosen listing, its boost end or its price changes (it is keyed on `id|boost.until|price`), so after boosting or editing the price the farmer sees the new place at once.

---

## 14. Settings

All numbers are settings in `config/settings.py` and can be tuned without code changes:

| Setting | Value | Meaning |
|---|---|---|
| `BOOST_PLANS` | quick 15, day 30, weekend 72 | plan lengths in hours |
| `BOOST_BONUS` | 25 | base bonus points |
| `BOOST_MAX_BONUS` | 40 | the bonus never goes above this |
| `BOOST_PRICE_FAIR` | 0.20 | up to 20% above the market average: full bonus |
| `BOOST_PRICE_HIGH` | 0.50 | 20–50% above: half; more than 50% above: none |
| `BOOST_MARKET_MIN` | 3 | other listings of the crop needed to judge the price |
| `BOOST_BLOCK` | 12 | results per block for the limits |
| `BOOST_PER_BLOCK` | 3 | sponsored listings per block |
| `BOOST_MAX_DAYS_AHEAD` | 7 | a boost may end at most this far ahead |
| `BOOST_REMIND_HOURS` | 2 | reminder window (the frontend mirrors it as `REMIND_HOURS`) |
| `BOOST_SEEN_MINUTES` | 30 | Algorithm 4: the same viewer counts once per boost in this time |
| `BOOST_FLUSH_DAYS` | 7 | `flush_boost_counts` moves counts of runs that ended this recently |
| `BOOST_LOW_CLICK_MIN_SHOWN` | 100 | judge the click rate only after this many impressions |
| `BOOST_LOW_CLICK_RATE` | 1.0 | below this % opened: the low-click tip |

---

## 15. API reference

| Endpoint | Who | What |
|---|---|---|
| `GET /api/listings/?sort=best` | anyone | score + Smart Boost placement; each listing has `sponsored` |
| `GET /api/listings/?sort=newest\|price-low\|price-high` | anyone | boosts ignored |
| `GET /api/listings/sponsored/?category=&limit=` | anyone | `{results, rotatesAt}`; one per farmer, hourly turns; limit 1–24, default 8 |
| `POST /api/listings/<id>/boost/` | owner | `{plan}`; errors `listing_not_active`, `boost_too_long`, `boost_same_crop`, `test_mode_off` |
| `GET /api/listings/<id>/boost-preview/` | owner | `search, district, state, total, placeWithout, placeWith, score, bonus, maxBonus, factors, market {average, count, unit, percentAbove}, tips`; errors `listing_not_active`, `no_preview` |
| `GET /api/listings/mine/` | owner | each listing's `boost` (with report) and `lastBoost` |
| `GET /api/listings/<id>/boost-report/` | owner | `{current, history (up to 10), tips}`; each run: `startedAt, endsAt, plan, hoursPaid, shown, opened, clickRate, averagePlace, views, unlocks, running` |
| `POST /api/listings/<id>/view/` | anyone | `{from: "sponsored"}` when opened from a sponsored card (counted as a click on the boost) |

---

## 16. Data structures and complexity

| Step | Data structure / technique | Cost |
|---|---|---|
| boosted or not | SQL `CASE WHEN boosted_until > now` in the listing query | no extra query |
| photos for quality | `prefetch_related` | 1 query for all listings |
| market averages | hash map `(category, item) → [(id, price)]`, streamed rows | 1 query, O(M + B·k) |
| popularity (Algorithm 2) | two grouped `COUNT` queries → dicts | 2 queries |
| placement | sorted list (organic) + small list (boosted), greedy scan | O(n log n + n·B) |
| per-block limits | list slice of the current block + set of farmer ids | O(12) per position |
| one per farmer (Sponsored rows) | hash map `owner → best listing` | O(n) |
| hourly rotation | `hour mod n` list rotation, computed from the clock | O(n), stateless |
| view and open counting | atomic `UPDATE … SET x = x + 1` (`F()` expressions) | 1–2 queries, safe with concurrent views |
| impressions (Algorithm 4) | Redis `INCR` counters per run; `SET NX` with expiry for "seen in the last 30 minutes" | 1 query (current runs) + a few Redis calls per page |
| flush (Algorithm 4) | `GET` many → `DECR` by the amount → `UPDATE … + n` | 1 query + 1 `UPDATE` per run with counts |

A best-match search costs a fixed number of queries whatever the number of listings: the listing query, photos, 2 popularity queries and at most 1 market query. Ranking is limited to the 500 newest matches (`MAX_CANDIDATES`).

---

## 17. Worked example from the test data

Six "Smbonion" (a made-up crop name, used for the browser test) listings, all ₹1,500/quintal except one:

| Listing | Farmer district | Age | Photos | Extra | Boost |
|---|---|---|---|---|---|
| Nashik Smbonion | Nashik | 0 days | 3 | Premium, description | — |
| Satara Smbonion | Satara | 1 day | 2 | description | — |
| Plain Smbonion | Satara | 2 days | 1 | — | — |
| Small Smbonion | Pune | 3 days | 1 | — | — |
| Fresh Smbonion | Pune | 20 days | 2 | description | **running** |
| Costly Smbonion (₹3,000) | Pune | 20 days | 2 | description | **running** |

**A guest searches "smbonion" (Best match).** NEAR is 0 for guests; POPULAR is 0 for all.

| Listing | MATCH | FRESH | QUALITY | score | bonus | final |
|---|---|---|---|---|---|---|
| Fresh | 40 | 5.0 | 2 + 1 + 0 + 3 = 6 | 51 | **25** | **76** |
| Nashik | 40 | 15.0 | 5 + 4 + 0 + 3 = 12 | 67 | — | 67 |
| Satara | 40 | 14.5 | 2 + 1 + 0 + 3 = 6 | 60.5 | — | 60.5 |
| Plain | 40 | 14.0 | 2 + 1 = 3 | 57 | — | 57 |
| Small | 40 | 13.5 | 2 + 1 = 3 | 56.5 | — | 56.5 |
| Costly | 40 | 5.0 | 6 | 51 | **0** | 51 |

- Fresh: relevance 40 / 40 = 1. Market = the 5 others, average (4 × 1,500 + 3,000) / 5 = ₹1,800, so ₹1,500 is 17% below: price 1. Two photos: quality 1. Bonus 25 × 1 × 1 × 1 = **25**.
- Costly: market = the 5 others at ₹1,500, so ₹3,000 is 100% above: price 0, bonus **0**. It is ranked as a normal listing, gets no Sponsored tag, and is left out of the Sponsored rows.

Order: **Fresh (Sponsored)**, Nashik, Satara, Plain, Small, Costly. With *Newest first* the order is Nashik, Satara, Plain, Small, Fresh, Costly, with no tags.

**The Fresh farmer opens the Boost page.** The preview ranks for a buyer in Pune: Pune listings get NEAR 20, the others (same state) 10.

| Listing | without the boost | with the boost |
|---|---|---|
| Nashik | 67 + 10 = 77 | 77 |
| Small | 56.5 + 20 = 76.5 | 76.5 |
| Costly | 51 + 20 = 71 | 71 |
| Fresh | 51 + 20 = 71 | 71 + 25 = **96** |
| Satara | 60.5 + 10 = 70.5 | 70.5 |
| Plain | 57 + 10 = 67 | 67 |

Without the boost Fresh ties with Costly at 71 and the tie goes to the higher id, so Fresh is **#4 of 6**. With the boost it is **#1 of 6**. This is exactly what the browser test showed on the Boost page.

---

## 18. Tests and checks

**Backend** (`listings/tests/test_boost.py`, 15 tests):

| Group | Tests |
|---|---|
| Factors | relevance (browsing, 40/30/20, place only = 0); price (unknown, 10%, 20%, 30%, 60%); quality (1 photo, 2 photos, description) |
| Placement | a bonus moves a listing up; 3 per block, 1 per farmer, never two in a row, nobody lost; a boost that cannot use its bonus competes with its score; bonus 0 = normal listing |
| API | boosted listing moves up and is `sponsored`; overpriced boost gets no bonus; place-only match gets no bonus; newest and price sorts ignore boosts; bonus stops by itself at the end time; Sponsored rows one per farmer with hourly turns (clock mocked); Sponsored rows leave out overpriced; boost rules (7 days, same crop, extend) and report; preview places and tips |

**Algorithm 4** (`listings/tests/test_impressions.py`, 10 tests): the sponsored listing is counted once per viewer, never for its owner; not counted when the boost did not place it or in Newest first; the place across pages (page 2, place 4); Sponsored rows count without a place; a Redis failure never breaks the page; opened from a sponsored card and the click rate; the flush moves counts without changing totals and counting carries on after it; extending keeps one run and a new boost starts another; deleting a listing ends its run; the report endpoint with the running boost, history, unlocks per run and the low-click tip.

Two older tests that expected "boosted first" were changed to the new rules (`test_ranking.py`, `test_listings_api.py`). All **68 listing tests pass**. The whole backend suite runs 151 tests; the only 2 errors are in `adminpanel/tests/test_admin_api.py` (`test_listing_status`, `test_listing_status_2`), which contain an unfinished `self.assertEqual()` with no arguments and are not related to Smart Boost.

**Browser** (temporary accounts and listings, deleted afterwards), 23 checks, all passed:

- Explore Best match: boosted listing first with the Sponsored tag; overpriced boost and normal listings without it; Newest first ignores the boost.
- Landing page and buyer home Sponsored rows show the fair boost and leave out the overpriced one.
- Dashboard banner for a boost ending within 2 hours.
- My listings: running stats, "Boost ends at" with Extend, "Boost ended" with the report and Boost again.
- Boost page: preview "Now #4 of 6 → With boost #1 of 6", bonus and price check; the same-crop and 7-day errors shown as messages.
- Hindi and Marathi text, phone width with no sideways scroll, no page errors.

**Algorithm 4 browser check**, against real Redis, 18 checks, all passed: a buyer's Best match page counts the sponsored listing at place 1; opening the sponsored card sends `from: "sponsored"` and the click rate updates; the same buyer again within 30 minutes is not counted twice; the farmer's card shows shown · opened (rate) and average place · unlocks; the ended card shows its report and the low-click tip; the Full report dialog lists the running boost and past boosts; `flush_boost_counts` moves the counts into the database and the numbers stay the same; Hindi text, phone width, no page errors.

Lint (oxlint) and the production build pass.

---

## 19. Changes from the proposal, limits and next stages

**Built differently from the proposal:**

- Quality: the proposal had "no photo × 0.5". Every listing must have a photo, so the built rule is "one photo and no description × 0.6, otherwise × 1".
- "Hidden or reported listings can't be boosted" is built as "only live listings": hidden, sold, rejected and deleted listings cannot be boosted. There is no separate "reported" state yet.

**Limits of Stage 1:**

- The reminder is shown in the app only (dashboard and card). There is no SMS or push message yet; SMS waits for the SMS provider at deployment.
- `BOOST_REMIND_HOURS` is read by the frontend as a copy (`REMIND_HOURS = 2`); changing the setting also needs the frontend constant changed.
- Best match ranks the 500 newest matches (`MAX_CANDIDATES`). Older matches are only reachable with the other sorts.
- The market average is worked out on every best-match request that has boosted results. It is one light query; if listings grow to many thousands it can be cached per crop for a few minutes.
- Payments are in test mode: boosting is free until the payment module is connected.

**Next stages (from the proposal):**

| Stage | Adds | Needs |
|---|---|---|
| 2 | fair turns (a boost shown more than its share gets × 0.6, less × 1.2), click quality (× 0.7 to × 1.1 after 200 views), buyer interest (× 1.2 for crops the buyer looks at) | shown per hour paid and click rate: **ready** (Algorithm 4, section 20); buyer interests (Algorithm 5) |
| 3 | area (district / state / all India, priced by area), plan levels | real payments |

Each new factor is one more multiplier in `compute_bonus()`; `place()`, the Sponsored rows, the preview and the report do not change.

---

## 20. Algorithm 4: counting how often a boost is shown and opened

Smart Boost decides **where** a boosted listing appears. Algorithm 4 answers **what the farmer got for it**: how many buyers saw it with the boost, how many opened it, at what place, and how many took the number. These numbers feed the farmer's report now and Smart Boost Stage 2 later (fair turns need "shown per hour paid", click quality needs "opened ÷ shown").

### 20.1 What is counted

| Count | Counted when | Stored |
|---|---|---|
| **shown** | the boost placed the listing on a Best match page (`sponsored: true`), or it was in a Sponsored row sent to a viewer | Redis counter, flushed to `BoostRun.shown` |
| **place** | its position on a Best match page (1, 4, 6 …): the total and how many times | Redis counters, flushed to `place_total`, `place_count` |
| **opened** | a buyer opened it from a sponsored card | `BoostRun.opened`, written at once |
| **views** | anyone opened it while the boost ran | `BoostRun.views`, written at once |
| **unlocks** | a buyer took the farmer's number from it during the boost | counted from `ContactUnlock` when the report is read |

Rules that keep the numbers honest:

- **Counted on the server when the page is sent** (the option chosen). The browser cannot fake an impression, and every farmer is counted the same way. The cost: a card below the fold that the buyer never scrolled to still counts.
- **The same viewer counts once per 30 minutes** (`BOOST_SEEN_MINUTES`): a signed-in buyer by account, a guest by IP address. Refreshing or paging back and forth does not inflate it.
- **The owner never counts** for their own listing.
- **Only when the boost did the work.** A boosted listing that got no bonus (overpriced, place-only search) or shown in Newest first is not "shown with the boost", so it is not counted.
- Opens are counted with the existing view rule: one per person per 6 hours.

### 20.2 Where counting happens

Best match pages, after the paginator has cut the page (`ListingListCreateView.get`). The place is absolute, so the 2nd card on page 2 of 24 is place 26:

```python
if params.get('sort') == 'best' and page:
    # Algorithm 4: each listing the boost placed on this page counts as shown, at its place.
    first = paginator.page.start_index()
    impressions.count_shown(request, [(item, first + i) for i, item in enumerate(page) if getattr(item, 'sponsored', False)])
```

Sponsored rows (`SponsoredListingsView`): only the cards actually sent (`limit`), with no place, because a row position is a rotation turn, not a rank:

```python
impressions.count_shown(request, [(listing, None) for listing in ordered[:limit]])
```

Opens (`ListingViewView`): the frontend marks a click on a sponsored card (`{from: "sponsored"}`), and the view counter adds to the running `BoostRun`:

```python
if listing.is_boosted:
    changes = {'views': F('views') + 1}
    if request.data.get('from') == 'sponsored':
        changes['opened'] = F('opened') + 1
    now = timezone.now()
    BoostRun.objects.filter(listing=listing, started_at__lte=now, ends_at__gt=now).update(**changes)
```

### 20.3 Redis counters and the "seen recently" check (`listings/impressions.py`)

Impressions happen on every page a buyer loads, many times more often than opens. Writing a database row for each would make search slower and load Postgres for a number nobody needs to the second. So each run has three counters in Redis:

```
boost:shown:<run id>     boost:place:<run id>     boost:placed:<run id>
```

```python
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
```

How it works:

1. Drop the viewer's own listings.
2. `current_runs()` finds the running `BoostRun` of each listing in **one query** (at most 3 per Best match page, at most 24 in a row).
3. **Repeat check:** `cache.add(key, 1, 30 minutes)` is Redis `SET NX EX`. It succeeds only if the key does not exist yet, and Redis does it as one atomic step, so two requests from the same buyer at the same moment cannot both count. The key expires by itself: no clean-up.
4. **Counting:** `_add()` uses `INCR` (`cache.incr`), which is atomic in Redis: a thousand buyers at the same second give exactly a thousand. `cache.add(key, 0, timeout=None)` creates a missing counter first.
5. **Never break a page:** `count_shown()` wraps all of this in `try/except` and logs a warning. If Redis is down, the buyer still gets results; only that impression is lost.

### 20.4 Live numbers and the flush

Counts wait in Redis until `manage.py flush_boost_counts` moves them into `BoostRun` (in production every 5 minutes from cron: `*/5 * * * * python manage.py flush_boost_counts`).

```python
def flush(days=None):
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
```

- `pending()` reads all counters of all recent runs in **one Redis round trip** (`get_many`).
- Each counter is lowered by **exactly the amount written** (`DECR n`), not reset to 0. An impression that arrives between the read and the write stays in Redis for the next flush, so nothing is lost or counted twice.
- The database gets one `UPDATE … SET shown = shown + n` per run with counts, so it is safe even if two flushes overlap.

**The farmer always sees live numbers**, flushed or not: every report adds what is still in Redis.

```python
def report(run, unlocks, pending_counts=None):
    extra = pending_counts if pending_counts is not None else pending([run.id]).get(run.id, {})
    shown = run.shown + extra.get('shown', 0)
    place_total = run.place_total + extra.get('place_total', 0)
    place_count = run.place_count + extra.get('place_count', 0)
    return {
        ...
        'shown': shown,
        'opened': run.opened,
        'clickRate': round(100 * run.opened / shown, 1) if shown else None,
        'averagePlace': round(place_total / place_count, 1) if place_count else None,
        ...
    }
```

So the system works correctly even before cron is set up; the flush only moves the numbers to permanent storage. *My listings* reads the waiting counts for all the farmer's listings in one `get_many` and passes them to the serializer, instead of one Redis call per card.

### 20.5 The `BoostRun` table

| Field | Meaning |
|---|---|
| `listing` | the boosted listing (deleted with it) |
| `plan` | the last plan bought for this run |
| `hours_paid` | all hours bought for this run (15 + 30 when a quick boost was extended with a day plan) |
| `started_at`, `ends_at` | the continuous boost; extending moves `ends_at`, deleting the listing ends it now |
| `shown`, `place_total`, `place_count` | impressions and places (from Redis, by the flush) |
| `opened`, `views` | opens from sponsored cards and all opens while the boost ran |

Indexes: `(listing, -started_at)` for "the newest run of this listing" and `(ends_at)` for "runs to flush". Ranking never touches this table: it keeps reading `Listing.boosted_until`, so searches stay as fast as before.

### 20.6 The report and the tip

`GET /api/listings/<id>/boost-report/` (owner only) returns the running boost (`current`), up to 10 past boosts (`history`) and `tips`. Unlocks for every run are counted from one query: the listing's unlock times are loaded once and each run counts those between its start and end.

```python
def tips(data):
    if data['shown'] >= settings.BOOST_LOW_CLICK_MIN_SHOWN and (data['clickRate'] or 0) < settings.BOOST_LOW_CLICK_RATE:
        return [{'code': 'low_clicks', 'clickRate': data['clickRate'] or 0}]
    return []
```

The tip waits for 100 impressions: with fewer, one click more or less swings the rate too much to judge.

### 20.7 Frontend

- `lib/listingLink.js`: `open(id, { from })` puts `from` in the router state of the link; `CropCard` passes `from: 'sponsored'` when the card is in a Sponsored row or has `sponsored: true`.
- `ListingDialog` reads it and calls `countView(listing, from)`, which sends `{from: "sponsored"}` with the view. (A shared link has no router state, so it counts as a normal view, which is correct.)
- `MyListingCard`: the running and ended notes show "Shown … · opened … (rate)" and "Average place … · … numbers unlocked", the low-click tip, and a **Full report** link.
- `BoostReportDialog` (new): the running boost and past boosts with dates, plan and hours paid, the numbers and total views.
- Text in English, Hindi and Marathi (`i18n/boost.js`).

### 20.8 Worked example from the browser check

| Step | shown | place total / count | opened | click rate | average place |
|---|---|---|---|---|---|
| a guest loads the Sponsored row | 1 | 0 / 0 | 0 | — | — |
| a buyer searches; the boost puts it 1st | 2 | 1 / 1 | 0 | 0% | 1 |
| the buyer opens the sponsored card | 2 | 1 / 1 | 1 | 50% | 1 |
| the same buyer searches again within 30 minutes | 2 (not counted) | 1 / 1 | 1 | 50% | 1 |
| `flush_boost_counts` | database 2, Redis 0 | 1 / 1 | 1 | 50% | 1 |

The ended boost in the same check had been shown 150 times and opened once: click rate 0.7%, under 1% after 100+ impressions, so the card showed "Few buyers open it (0.7%). Better photos or a fairer price help."

### 20.9 Complexity and limits

| Step | Cost |
|---|---|
| counting on a page | 1 query (current runs) + up to 7 small Redis calls per sponsored card: the 30-minute check, then create-if-missing and `INCR` for each counter (at most 3 cards on a Best match page, `limit` in a row) |
| a report | 1–2 queries + 1 Redis `get_many` |
| flush | 1 query + 1 Redis `get_many` + 1 `UPDATE` per run with counts: O(R) for R recent runs |

Limits:

- Counts waiting in Redis are lost if Redis loses its data before a flush. With the flush every 5 minutes that is at most 5 minutes of impressions; opens and views are written straight to the database and are never lost.
- Guests are told apart by IP address, so several guests behind one IP (an office, a mobile network) in the same 30 minutes count once: slightly under-counted, never over-counted.
- A card below the fold counts as shown (the choice of server-side counting).
- Production needs the cron line above; without it the numbers stay correct but live only in Redis.
