# KrushiSetu — Buyer Interest Algorithm

**Status:** Algorithm 5 is built and tested (15 December 2026).
**Covers:** how KrushiSetu learns which crops a buyer is interested in, how old activity fades, how the buyer sees and controls it, and the code that does it.
**Code:** `backend/buyers/interests.py`, `buyers/models.py` (`BuyerInterest`), `buyers/views.py` (`InterestsView`, unlock and save hooks), `listings/views.py` (search and open hooks), `requirements/views.py` (requirement hook), `accounts/models.py` (`personalise`), `config/settings.py`; frontend `lib/interests.js`, `i18n/interests.js`, `pages/buyer/BuyerProfilePage.jsx` (`InterestsCard`).
**Builds on:** Algorithm 1 (query understanding, `listings/search.py`). **Used by:** Algorithm 6, "Recommended for you" (built, `Recommendation-Algorithm.md`), which reads `top_interests()`. Both are described in `Boost-Search-Recommendation-Algorithm.md`, sections 8 and 9.

---

## 1. Summary

A buyer who keeps searching for onions, opening onion listings and saving them is an onion buyer. Algorithm 5 writes that down as a small profile of **points per crop and per category**:

```
item:onion       7.0
cat:vegetables   3.5
item:wheat       1.0
cat:grains       0.5
```

Points come from five actions. Stronger actions give more points:

```
search 1 · open a listing 2 · save 4 · unlock a farmer's number 6 · post a requirement 8      (category: half)
```

Points **fade with time**: they halve every 14 days. A buyer who bought onions in October and now looks for wheat is a wheat buyer, and the profile follows them without any clean-up job.

```
value(t) = score × 0.5 ^ ((t − updated_at) / 14 days)
```

The buyer can see the profile in Profile → Settings → **Personalised for you**. From there they can clear it or turn learning off.

Four ideas run through the design:

| Idea | Where it shows |
|---|---|
| What you do counts more than what you type | a requirement (8) is worth eight searches (1); a save (4) is worth two opens |
| Recent beats old, smoothly | exponential decay with a 14-day half-life; no cut-off date where the past suddenly disappears |
| No background jobs | each row keeps only `(score, updated_at)`; the fading is worked out when the row is read or written ("lazy decay") |
| The buyer is in control | a switch to stop learning (off also deletes); a button to clear; nothing is learned about guests or farmers |

---

## 2. Where it runs

The profile is written from five places in the existing API. Nothing new is asked of the buyer:

| Buyer action | Endpoint | Hook | Points (item / category) |
|---|---|---|---|
| Searches or picks a category in Explore (page 1 only) | `GET /api/listings/?q=…&category=…` | `listings/views.py` `ListingListCreateView.get` | 1 / 0.5 |
| Opens a listing (counted once per 6 hours per buyer, like views) | `POST /api/listings/<id>/view/` | `listings/views.py` `ListingViewView.post` | 2 / 1 |
| Saves a listing (first time only) | `PUT /api/buyer/saved/<id>/` | `buyers/views.py` `SavedItemView.put` | 4 / 2 |
| Unlocks a farmer's number | `POST /api/listings/<id>/unlock/` | `buyers/views.py` `UnlockView.post` | 6 / 3 |
| Posts a requirement | `POST /api/requirements/` | `requirements/views.py` `RequirementListView.post` | 8 / 4 |

Every hook is one line:

```python
interests.record(request.user, 'save', category=listing.category, variety=listing.variety)  # Algorithm 5
```

`record()` decides whether to learn anything at all. It never raises: if anything goes wrong it logs a warning and the buyer's search, save or unlock goes ahead as normal.

The profile is read in two places:

- `GET /api/buyer/interests/`, which shows it to the buyer (section 9);
- `interests.top_interests(user)`, which Algorithm 6 will use to pick "Recommended for you" listings.

---

## 3. Points

| Action | Item | Category | Why this weight |
|---|---|---|---|
| Search | 1 | 0.5 | Cheap and noisy: people search to compare prices or out of curiosity. |
| Open a listing | 2 | 1 | They liked the card enough to look closer. |
| Save | 4 | 2 | A deliberate "I want to come back to this". |
| Unlock a number | 6 | 3 | They spent a contact credit: real money, real intent. |
| Post a requirement | 8 | 4 | They wrote down what they want to buy, how much and by when. The strongest signal. |

**Category points are always half the item points.** A category ("vegetables") is a broader guess than a crop ("onion"), so it should never outweigh the crop that caused it. Categories are still useful: they let Algorithm 6 suggest tomatoes to an onion buyer when no onions are listed.

Items and categories use the same words as search (Algorithm 1):

- **Item** comes from `item_key(category, variety)`: `('vegetables', 'Nashik Red Onion')` → `onion`, `('wheat', 'Lokwan')` → `wheat`. For a search, the items are the ones Algorithm 1 found in the query: `kanda`, `pyaz` and `प्याज़` all mean `onion`.
- **Category** is the Explore category (`Listing.GROUPS`): `wheat` → `grains`, `soybean` → `oilseeds`. Crops that are their own group (`cotton`, `sugarcane`) stay as they are. `group_of()` does this mapping.

The weights live in settings so they can be tuned without touching code:

```python
INTEREST_POINTS = {'search': 1, 'open': 2, 'save': 4, 'unlock': 6, 'requirement': 8}
```

---

## 4. Time decay, worked out lazily

### 4.1 The formula

```
Half-life H = 14 days (INTEREST_HALF_LIFE_DAYS)

value(t)      = score × 0.5 ^ ((t − updated_at) / H)
on an action  : score ← value(now) + points ;  updated_at ← now
```

### 4.2 Why exponential decay

| Option | Problem |
|---|---|
| Count everything forever | Last year's onion purchases outweigh this week's wheat searches. |
| Count only the last 30 days | On day 31 a strong interest vanishes at once. A row per event would also have to be stored and scanned. |
| **Exponential decay** | Smooth (nothing drops off a cliff). It needs only one number and one date per key, because decay composes: fading 7 days and then 7 more is the same as fading 14. |

That last property is what makes the lazy version exact. Since `0.5^(a/H) × 0.5^(b/H) = 0.5^((a+b)/H)`, folding the decay into the score each time the row is touched gives the same answer as recomputing from every event.

### 4.3 Lazy: no nightly job

A row is never updated just because time passes. The decay is applied only when the row is:

- **written** (`_add`): the old score is decayed to now, the new points are added, and `updated_at` becomes now;
- **read** (`top_interests`, `prune`): the value is decayed to now in memory. The row itself is not changed.

Both are O(1) per row. There is no cron entry and no batch to run.

### 4.4 Worked example

A buyer saves an onion listing on 1 December (onion = 4) and searches "kanda" on 15 December.

| Date | Event | Onion value | Vegetables value |
|---|---|---|---|
| 1 Dec | save (+4 / +2) | 4.00 | 2.00 |
| 15 Dec | (14 days later, before the search) | 2.00 | 1.00 |
| 15 Dec | search "kanda" (+1 / +0.5) | 3.00 | 1.50 |
| 29 Dec | nothing | 1.50 | 0.75 |
| 12 Jan | nothing | 0.75 | 0.38 |
| 26 Jan | nothing | 0.38 | 0.19 → no longer shown |
| 9 Feb | nothing | 0.19 → no longer shown | |

On 29 December a single new wheat requirement (8) would already be far ahead of onion (1.5).

### 4.5 The minimum

`top_interests()` ignores anything worth less than `INTEREST_MINIMUM = 0.25`. That is:

- one search's crop (1 point) for about 28 days (two half-lives);
- one search's category (0.5) for about 14 days.

The minimum was first set to 0.5. The browser test showed the problem: one search gives the category **exactly** 0.5, so a few seconds of decay pushed it under the line and it was never shown. Setting the minimum to 0.25 fixed that. A unit test (`test_one_search_shows_its_crop_and_category`) now covers it.

---

## 5. Recording one action

`record(user, action, *, query=None, category='', variety='')`:

1. **Is this someone we learn from?** `learns_from(user)` requires a signed-in user with `role == 'buyer'` and `personalise == True`. Guests, farmers, admins and buyers who switched learning off return at once. No query is made.
2. **Which keys?**
   - for search, see section 6;
   - for everything else: `item_key(category, variety)` and `group_of(category)`.
3. **Write.** In one transaction, for each key: `_add(buyer, key, points)` for items and `_add(buyer, key, points / 2)` for categories.
4. **Prune** to the 50 strongest keys (section 7).

`_add` locks the row so two requests at the same time cannot lose points:

```python
row, created = BuyerInterest.objects.select_for_update().get_or_create(
    buyer_id=buyer_id, key=key[:70], defaults={'score': points, 'updated_at': now}
)
if not created:
    row.score = decayed(row.score, row.updated_at, now) + points
    row.updated_at = now
    row.save(update_fields=['score', 'updated_at'])
```

The whole thing is wrapped so that recording can never break the buyer's request:

```python
try:
    return _record(user, action, query, category, variety)
except Exception:  # never fail a search, a save or an unlock because of the profile
    log.warning('Buyer interest was not recorded', exc_info=True)
    return False
```

---

## 6. Searches

Searches are the most frequent and the noisiest action, so they get three extra rules.

### 6.1 Only the first page

The hook runs only when `page` is 1 and the buyer typed something or chose a category. Scrolling to page 2 or 3 of the same results is not a new search.

```python
if (not query.empty or category) and params.get('page', '1') == '1':
    interests.record(request.user, 'search', query=query, category=category)
```

### 6.2 The same search counts once per 10 minutes

Search-as-you-type, going back, refreshing and changing the sort all repeat the same request. Each search therefore gets a key in Redis, written with `cache.add`, which is an atomic "set if not exists" (`SET NX`) with a 10-minute expiry:

```python
text = f"{' '.join(words)}|{category}"
seen = f'interest:search:{user.id}:{hashlib.sha1(text.encode()).hexdigest()}'
if not cache.add(seen, 1, settings.INTEREST_SEARCH_REPEAT_MINUTES * 60):
    return False
```

- The key uses the **normalised words**, so `Onion`, `onion` and ` onion ` count once.
- The text is **hashed (SHA-1)** because the raw query can contain spaces and Devanagari, which are poor characters for cache keys. Every key has the same short length.
- `SET NX` is atomic, so two identical requests at the same moment still count once.

### 6.3 Which keys a search adds

| Source | Example | Adds |
|---|---|---|
| Crops Algorithm 1 found in the query | `kanda`, `pyaz`, `प्याज़`, `onian` (spelling fixed) | `item:onion` |
| The category of each crop (`ITEM_GROUP`) | onion | `cat:vegetables` |
| A category typed as a word (`categories_for`, exact match) | `vegetables`, `सब्ज़ियाँ` | `cat:vegetables` |
| The Explore category filter | `?category=wheat` | `cat:grains` (via `group_of`) |

When Algorithm 1 corrects the spelling (`onian` → `onion`), the corrected query is the one recorded, because the view replaces `query` before the hook runs.

A search for something that is not a known crop or category (`Nashik`, a farmer's name) adds nothing.

---

## 7. Storage and pruning

### 7.1 The table

```python
class BuyerInterest(models.Model):
    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='interests')
    key = models.CharField(max_length=70)      # "item:onion" or "cat:vegetables"
    score = models.FloatField(default=0)
    updated_at = models.DateTimeField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=['buyer', 'key'], name='one_interest_per_key')]
```

- One row per buyer and key. The unique constraint doubles as the index for `(buyer, key)` lookups.
- Deleting a buyer deletes their interests (`CASCADE`).
- Migrations: `buyers/migrations/0004_buyerinterest.py`; `accounts/migrations/0004_personalise.py` adds `User.personalise` (default on).

### 7.2 At most 50 keys per buyer

After every write, `prune()` keeps the `INTEREST_MAX_KEYS = 50` strongest keys and deletes the rest. To find the weakest `k` of `n` rows it uses a heap:

```python
weakest = heapq.nsmallest(extra, rows, key=lambda row: decayed(row.score, row.updated_at, now))
BuyerInterest.objects.filter(pk__in=[row.pk for row in weakest]).delete()
```

`heapq.nsmallest` is O(n log k). Here n ≤ 51 and k is almost always 1, so it is effectively one pass. It compares the **decayed** values, so an old strong interest can be dropped before a fresh weak one.

The table therefore grows by at most 50 rows per buyer, whatever they do.

---

## 8. Reading: `top_interests`

```python
top_interests(user, items=3, categories=2, minimum=None) -> ({item: value}, {category: value})
```

1. Load the buyer's rows (at most 50) and decay each to now.
2. Drop values under the minimum (0.25).
3. Take the top K items and top K categories with `heapq.nlargest`, which is O(n log K).
4. Return two dicts, best first, values rounded to 2 places.

Guests, farmers and buyers with learning off get `({}, {})`.

Example output for the buyer in section 1:

```python
>>> interests.top_interests(buyer)
({'onion': 7.0, 'wheat': 1.0}, {'vegetables': 3.5, 'grains': 0.5})
```

Algorithm 6 will call it with the defaults (3 crops, 2 categories). The Settings card asks for 6 and 4.

---

## 9. The buyer's control: `GET / PATCH / DELETE /api/buyer/interests/`

Buyers only (`IsBuyer`).

| Request | Does | Returns |
|---|---|---|
| `GET` | nothing | `{personalise, items: [{key, score}], categories: [{key, score}]}`, the top 6 crops and top 4 categories, strongest first |
| `PATCH {"personalise": false}` | turns learning off **and deletes everything learned** | the same shape (empty lists) |
| `PATCH {"personalise": true}` | turns learning back on (starts from empty) | the same shape |
| `PATCH` with anything but a boolean | nothing | `400 {"code": "invalid"}` |
| `DELETE` | deletes everything learned; learning stays on | the same shape (empty lists) |

```json
{
  "personalise": true,
  "items": [{ "key": "onion", "score": 7.0 }],
  "categories": [{ "key": "vegetables", "score": 3.5 }]
}
```

**Defaults chosen:**

- **Learning is on by default** for buyers (`personalise=True`). The feature is visible and easy to turn off, it only uses activity inside KrushiSetu, and recommendations need data to be useful.
- **Off also deletes.** "Stop learning about me" should not leave old data behind that would come back when switched on again.

The search de-duplication keys in Redis (section 6.2) are not deleted by Clear. They hold no crop names (only a hash), and they expire on their own within 10 minutes. The one visible effect: repeating the exact same search within 10 minutes of clearing is not counted again.

---

## 10. Frontend

**Profile → Settings → "Personalised for you"** (`InterestsCard` in `pages/buyer/BuyerProfilePage.jsx`):

- a short explanation of what is learned and that older activity counts less each week;
- a switch, **Learn from my activity** (`<input type="checkbox" role="switch">`, keyboard and screen-reader friendly);
- **Your crops** and **Your categories** as chips, in the buyer's language (`प्याज़`, `कांदा`; `सब्ज़ियाँ`, `भाजीपाला`);
- **Clear what was learned**, then "Cleared.";
- when off: "Off: nothing is recorded and what we learned was deleted.";
- loading, error (with Retry) and save-error messages.

`lib/interests.js` provides the data hook:

```js
const { status, data, setPersonalise, clear, retry } = useInterests(account)
```

Both actions replace the card's data with the server's reply, so what is shown is always what is stored. Text is in `i18n/interests.js` (English, Hindi, Marathi), including the names of the 27 crops that search understands.

Nothing else in the frontend changed. Recording happens on the server from requests the app already makes.

---

## 11. Settings

All in `backend/config/settings.py`:

| Setting | Value | Meaning |
|---|---|---|
| `INTEREST_HALF_LIFE_DAYS` | 14 | points halve every 14 days |
| `INTEREST_POINTS` | `{'search': 1, 'open': 2, 'save': 4, 'unlock': 6, 'requirement': 8}` | item points per action (category: half) |
| `INTEREST_SEARCH_REPEAT_MINUTES` | 10 | the same search counts once in this time |
| `INTEREST_MAX_KEYS` | 50 | the strongest keys kept per buyer |
| `INTEREST_MINIMUM` | 0.25 | weaker interests are not shown or used |

---

## 12. Data structures, algorithms and cost

| Part | Technique | Cost |
|---|---|---|
| Decay | exponential decay, applied lazily on read/write | O(1) per row; no background job |
| One action | `select_for_update` + `get_or_create` per key, in one transaction | O(keys) writes, usually 2 |
| Search repeat check | Redis `SET NX` with expiry, SHA-1 key | O(1), one round trip |
| Crop / category words | hash maps from Algorithm 1 (`ALIAS`, `ITEM_GROUP`, `CATEGORY_LABELS`) | O(words) |
| Prune | `heapq.nsmallest` over ≤ 51 rows | O(n log k) |
| Top interests | `heapq.nlargest` over ≤ 50 rows | O(n log K) |
| Storage | one row per buyer and key, unique `(buyer, key)` | ≤ 50 rows per buyer |

Per search, a buyer with learning on costs one Redis call and, for a new search, about 2–3 small row writes plus one read of at most 51 rows for pruning. A repeated search costs one Redis call.

---

## 13. Edge cases and failure handling

| Case | What happens |
|---|---|
| Guest, farmer or admin | nothing is recorded (`learns_from` is false) |
| Buyer switched learning off | nothing is recorded; earlier data was deleted when they switched off |
| Same search again within 10 minutes, or page 2 | not counted |
| Spelling mistake that search fixes (`onian`) | counted as the fixed crop |
| Hindi/Marathi word (`प्याज़`, `कांदा`) | counted as the same crop |
| Search for a place or a name | nothing added |
| Listing opened again within 6 hours | not counted (it is not counted as a view either) |
| Same listing saved again | not counted (only a new save counts) |
| Redis or the database fails while recording | warning in the log; the search/save/unlock still succeeds |
| Two requests at the same moment | the row lock in `_add` keeps both sets of points |
| A buyer touches hundreds of crops | only the 50 strongest are kept |
| Buyer account deleted | interests deleted with it (`CASCADE`) |

---

## 14. Tests

`backend/buyers/tests/test_interests.py`, 14 tests:

| Test | Checks |
|---|---|
| `DecayTests` (2) | 8 points → 4 after 14 days, 2 after 28, 8/√2 after 7; `group_of('wheat') == 'grains'`, cotton stays cotton |
| `test_each_action_adds_its_points` | through the real API: search 1, open 2, save 4 (saving again adds nothing), unlock 6, requirement 8; categories half |
| `test_same_search_counts_once_in_10_minutes_and_paging_does_not_count` | `onion`, `Onion` and page 2 count once |
| `test_category_browsing_and_category_words` | `?category=grains` → `cat:grains`; the search `सब्ज़ियाँ` → `cat:vegetables` |
| corrected search | `onian` → `item:onion` |
| not recorded for farmers, guests, or with learning off | |
| failure never breaks the request | a broken `_add` still returns 200 |
| decay lets a new interest overtake an old one | |
| `test_one_search_shows_its_crop_and_category` | one search shows its category for ~14 days, then not |
| `test_very_weak_interests_are_ignored` | |
| `test_keeps_only_the_strongest_keys` | pruning uses decayed values |
| the endpoint | GET shape; PATCH off deletes; 400 for a non-boolean; DELETE clears; 403 for farmers |
| `parse_query` items feed search points | `pyaz aur gehu` → onion and wheat |

**Browser check** (Playwright, real backend, Redis and Postgres, temporary accounts deleted afterwards), 17/17 passing:

- searching "kanda" gives onion 1 / vegetables 0.5;
- saving takes onion to 5, and opening to 7;
- the same search again is not counted;
- Settings shows the Onion and Vegetables chips with the switch on;
- Clear empties the card and the table;
- switching off shows the off text and deletes rows; searching while off records nothing; off survives a reload;
- switching back on works;
- the Hindi and Marathi chips and titles are correct;
- at 360 px wide there is no sideways scroll;
- there are no page errors.

The browser check found two bugs, both fixed:

- the frontend called `/api/buyers/interests/` instead of `/api/buyer/interests/`;
- the minimum was 0.5 (section 4.5).

---

## 15. Used by Algorithm 6, "Recommended for you"

> **Built** after this document was written: see `Recommendation-Algorithm.md`. The row is on the buyer's home page only, has no sponsored card, and the cold start reuses Algorithm 2. The plan as it was:

Algorithm 6 turns this profile into a row of listings on the buyer's home and Explore pages:

1. `top_interests(buyer)` → the top 3 crops and top 2 categories.
2. Find active listings of those crops (falling back to the categories), not the buyer's own, not already unlocked.
3. Rank them with Algorithm 2's score (nearness, freshness, quality), add a small bonus per interest strength, and keep one or two per farmer.
4. **Cold start**: a new buyer with no profile gets popular listings near them instead.

Design and code sketch: `Boost-Search-Recommendation-Algorithm.md`, section 9.

---

## 16. Source — `backend/buyers/interests.py`

```python
"""Algorithm 5: what each buyer is interested in, fading with time (docs/Buyer-Interest-Algorithm.md)."""
import hashlib
import heapq
import logging

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from listings.models import Listing
from listings.search import categories_for, item_key

log = logging.getLogger(__name__)

# Crop -> Explore category, for the category points of a search ("kanda" -> onion -> vegetables).
ITEM_GROUP = {
    **dict.fromkeys(['onion', 'potato', 'tomato', 'garlic', 'ginger', 'chilli', 'brinjal', 'cabbage', 'cauliflower', 'okra'], 'vegetables'),
    **dict.fromkeys(['wheat', 'rice', 'maize', 'jowar', 'bajra'], 'grains'),
    **dict.fromkeys(['soybean', 'groundnut'], 'oilseeds'),
    **dict.fromkeys(['gram', 'tur'], 'pulses'),
    **dict.fromkeys(['pomegranate', 'grapes', 'banana', 'mango', 'orange'], 'fruits'),
    'turmeric': 'spices', 'cotton': 'cotton', 'sugarcane': 'sugarcane',
}


def group_of(category):
    """A sell category -> its Explore category ('wheat' -> 'grains'; cotton has no group, so 'cotton')."""
    return Listing.GROUPS.get(category) or category


def decayed(score, since, now):
    """The value of `score` saved at `since`, as of `now`: halves every half-life."""
    seconds = max(0.0, (now - since).total_seconds())
    return score * 0.5 ** (seconds / (settings.INTEREST_HALF_LIFE_DAYS * 86400))


def _add(buyer_id, key, points, now):
    """score <- value(now) + points; updated_at <- now. One locked row: O(1)."""
    from .models import BuyerInterest

    row, created = BuyerInterest.objects.select_for_update().get_or_create(
        buyer_id=buyer_id, key=key[:70], defaults={'score': points, 'updated_at': now}
    )
    if not created:
        row.score = decayed(row.score, row.updated_at, now) + points
        row.updated_at = now
        row.save(update_fields=['score', 'updated_at'])


def learns_from(user):
    return bool(user and user.is_authenticated and user.role == 'buyer' and user.personalise)


def record(user, action, *, query=None, category='', variety=''):
    """Adds interest points for one action. action: search | open | save | unlock | requirement."""
    if not learns_from(user):
        return False
    try:
        return _record(user, action, query, category, variety)
    except Exception:  # never fail a search, a save or an unlock because of the profile
        log.warning('Buyer interest was not recorded', exc_info=True)
        return False


def _record(user, action, query, category, variety):
    now = timezone.now()
    points = settings.INTEREST_POINTS[action]
    if action == 'search':
        words = query.words if query is not None else []
        # The same search (and filter) counts once per INTEREST_SEARCH_REPEAT_MINUTES: atomic SET NX.
        text = f"{' '.join(words)}|{category}"
        seen = f'interest:search:{user.id}:{hashlib.sha1(text.encode()).hexdigest()}'
        if not cache.add(seen, 1, settings.INTEREST_SEARCH_REPEAT_MINUTES * 60):
            return False
        items = set(query.items) if query is not None else set()
        groups = {ITEM_GROUP[item] for item in items if item in ITEM_GROUP}
        for word in words:
            groups |= {group_of(name) for name in categories_for(word, partial=False)}
        if category:
            groups.add(group_of(category))
    else:
        items = {item_key(category, variety)}
        groups = {group_of(category)}
    items.discard('')
    groups.discard('')
    if not items and not groups:
        return False
    with transaction.atomic():
        for item in items:
            _add(user.id, f'item:{item}', points, now)
        for group in groups:
            _add(user.id, f'cat:{group}', points / 2, now)
    prune(user.id, now)
    return True


def prune(buyer_id, now=None):
    """Keeps the INTEREST_MAX_KEYS strongest interests. heapq.nsmallest picks the ones to drop."""
    from .models import BuyerInterest

    now = now or timezone.now()
    rows = list(BuyerInterest.objects.filter(buyer_id=buyer_id).only('id', 'score', 'updated_at'))
    extra = len(rows) - settings.INTEREST_MAX_KEYS
    if extra <= 0:
        return 0
    weakest = heapq.nsmallest(extra, rows, key=lambda row: decayed(row.score, row.updated_at, now))
    BuyerInterest.objects.filter(pk__in=[row.pk for row in weakest]).delete()
    return extra


def top_interests(user, items=3, categories=2, minimum=None):
    """({item: value}, {category: value}): the strongest interests right now, best first."""
    from .models import BuyerInterest

    if not learns_from(user):
        return {}, {}
    minimum = settings.INTEREST_MINIMUM if minimum is None else minimum
    now = timezone.now()
    values = [(decayed(score, at, now), key) for key, score, at in BuyerInterest.objects.filter(buyer=user).values_list('key', 'score', 'updated_at')]
    values = [(value, key) for value, key in values if value >= minimum]
    top_items = heapq.nlargest(items, [(value, key[5:]) for value, key in values if key.startswith('item:')])
    top_groups = heapq.nlargest(categories, [(value, key[4:]) for value, key in values if key.startswith('cat:')])
    return {key: round(value, 2) for value, key in top_items}, {key: round(value, 2) for value, key in top_groups}


def clear(user):
    """Forget everything learned about this buyer."""
    from .models import BuyerInterest

    return BuyerInterest.objects.filter(buyer=user).delete()[0]
```
