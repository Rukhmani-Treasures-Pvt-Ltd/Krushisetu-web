# KrushiSetu — When a Search Finds Nothing (No-Results Algorithm)

**Status:** Algorithm 8 is built and tested (15 December 2026).
**Covers:** what a buyer sees when their search matches no listing: the listings shown instead, the pre-filled "Post a requirement" button, and the "Searched, Not Listed" report that tells staff which crops buyers want but nobody sells.
**Code:** `backend/listings/nothing_found.py`, `listings/views.py` (`ListingListCreateView.get`), `listings/models.py` (`SearchGap`, migration `0004_searchgap`), `listings/admin.py`; `adminpanel/views.py` (`SearchGapListView`), `adminpanel/serializers.py`, `adminpanel/urls.py`; frontend `pages/ExplorePage.jsx` (`NothingFound`), `i18n/nothing.js`, `pages/buyer/RequirementFormPage.jsx`, `admin/pages/listings/SearchGapsList.jsx`, `admin/AdminApp.jsx`, `admin/layout/nav.js`.
**Builds on:** Algorithm 1 (crop names and the spelling fix in `listings/search.py`), Algorithm 2 (ranking), Algorithm 4 (`viewer_key`, one key per buyer or visitor) and Algorithm 5 (the crop → category map `ITEM_GROUP`). Design: `Boost-Search-Recommendation-Algorithm.md`, section 11.

---

## 1. Summary

An empty page is the worst answer a marketplace can give. When nothing matches every word, the search now does three things and records one fact:

| Step | When | What the buyer gets | Example |
|---|---|---|---|
| 0. Spelling fix | always first (Algorithm 1) | "Showing results for tomato" | `tamato` → tomato |
| 1. **Any word** | 2+ words and no listing has all of them | listings that match **some** of the words, best match first | `onion pune` → onions from Nashik and other crops in Pune |
| 2. **Related** | still nothing | other listings in the **same category**, nearest and freshest first | `lahsun` (garlic) → other vegetables near the buyer |
| 3. **Post a requirement** | every time nothing matched | a button that opens the requirement form already filled in | `lahsun` → Vegetables / Garlic |
| 4. **Record the gap** | nobody lists it at all | one row in `SearchGap`, shown to staff as "Searched, Not Listed" | `lahsun` searched 3 times, nobody selling |

What the buyer sees on Explore (the amber notice above the results):

```
 ┌───────────────────────────────────────────────────────────────────────────┐
 │ (⊗)  Nobody is selling "lahsun" right now                 [Post a requirement] │
 │      Showing other Vegetables near you instead.                                │
 │      Post a requirement and farmers who grow it can send you offers.           │
 └───────────────────────────────────────────────────────────────────────────┘
   [Tomato · Pune]  [Red Onion · Nashik]  …
```

The notice is written in English, Hindi and Marathi. The button opens `/requirements/new?category=vegetables&variety=Garlic`, so the buyer only has to add the quantity and price.

---

## 2. Where it runs

Everything happens inside the existing listing search, `GET /api/listings/`, and only after the normal search and the spelling fix have both found nothing. A search that finds something costs exactly what it did before.

```python
query = parse_query(params.get('q', ''))
found = filter_listings(listings, query)                       # Algorithm 1: every word must match
nothing, kind, related = False, None, []
if not query.empty and not found.exists():
    fixed = parse_query(params.get('q', ''), current_speller())
    if fixed.corrected:
        query, found = fixed, filter_listings(listings, fixed)  # "tamato" -> "tomato"
    if not found.exists():
        nothing = True                                          # Algorithm 8
        found, kind, related = nothing_found.fallback(listings, query, category)
        if params.get('page', '1') == '1':
            nothing_found.record_gap(request, query, Listing.objects.filter(status=Listing.Status.ACTIVE))
```

`listings` already has the buyer's other filters (category, "delivery available") applied, so the listings shown instead also respect them.

**Ranking.** With `sort=best`, any-word results are ranked by Algorithm 2 with the buyer's words, so a listing that matches more of them scores higher. Related results do **not** contain the words, so they are ranked as browsing (`parse_query('')`): nearness to the buyer, freshness, quality and popularity. That is why the buyer in Pune sees the tomato from Pune before the onion from Nashik. Smart Boost works as usual on both. The other sort orders (price, newest) are the buyer's choice and are kept.

---

## 3. Steps 1 and 2: what is shown instead — `fallback()`

```python
def fallback(listings, query, category):
    found = any_word(listings, query)
    if found.exists():
        return found, 'any', []
    groups = related_groups(query, category)
    if groups:
        found = listings.filter(Q(group__in=groups) | Q(category__in=groups))
        if found.exists():
            return found, 'related', groups
    return listings.none(), None, groups
```

### 3.1 Any word: AND becomes OR

Algorithm 1 builds one filter per word and joins them with AND. `any_word` joins the same filters with OR, using the same `term_filter`, so every spelling of a crop still counts (`kanda pune` finds onions):

```python
match = Q()
for typed, term in zip(query.words, query.terms):
    match |= term_filter(typed, term)
return listings.filter(match)
```

It is used only for 2 or more words. With one word, OR is the same as AND, so the step is skipped and no query is spent on it.

### 3.2 Related: the same category

| The search has… | Related category | Example |
|---|---|---|
| a category filter turned on | that category | `garlic` with Fruits on → other fruits |
| known crops | each crop's category (`ITEM_GROUP`, else `group_of`) | `lahsun` → vegetables; `jowar` → grains |
| neither | none: no listings, only the requirement button | `zzqx` |

A listing belongs to a related category when its Explore `group` **or** its own `category` is in the list, so `grains` finds wheat, rice and maize listings.

---

## 4. Step 3: the requirement draft — `requirement_draft()`

Buyer requirements (Module 6) have a **sell category** (`Listing.Category`) and a free-text **variety**. The draft fills both:

| Crop found in the words | Requirement category | Variety | Example |
|---|---|---|---|
| a vegetable, fruit, oilseed, pulse or spice | its category | the crop's English name | `lahsun` → `vegetables` / `Garlic` |
| a crop that is itself a category (rice, wheat, maize, cotton, sugarcane) | the crop | empty | `rice` → `rice` / `` |
| jowar, bajra (no own category) | `others` | the crop | `jowar` → `others` / `Jowar` |
| no known crop | empty (the buyer picks one) | the typed text, spaces tidied, max 60 characters | `  Xyzzy   seeds ` → `` / `Xyzzy seeds` |

The map is `REQUIREMENT_CATEGORY` in `nothing_found.py`. When the words contain several crops, the first in alphabetical order is used, so the answer is always the same for the same words.

The form (`RequirementFormPage`) reads `?category=&variety=` only for a **new** requirement. It keeps the category only if it is a real sell category and cuts the variety to 60 characters, so a hand-made link cannot put anything else into the form.

**Who sees the button.** Buyers, and visitors who are not signed in. A visitor's click saves the form address (`rememberReturnTo`), so after signing in they land on the same filled-in form. Farmers never reach Explore (they are sent to their own home page), and the button is hidden for any account that is not a buyer.

---

## 5. Step 4: recording the gap — `record_gap()`

A **gap** is a search that no active listing matches **at all**: a crop buyers want and nobody is selling. One row per search text:

```python
class SearchGap(models.Model):
    text = models.CharField(max_length=100, unique=True)   # the words searched, after spelling fixes
    items = models.CharField(max_length=120, blank=True)   # crops recognised in it: "garlic"
    searches = models.PositiveIntegerField(default=1)
    first_searched_at = models.DateTimeField()
    last_searched_at = models.DateTimeField(db_index=True)  # ordering: newest first
```

Rules, in the order they are checked:

| Rule | Why |
|---|---|
| Only buyers and visitors; not farmers, not staff | the report is about what **buyers** want |
| Only page 1 | turning pages is not a new search |
| Not when the crop is listed but hidden by the buyer's filters | `onion` with "delivery only" is a filter choice, not a missing crop; the check runs on **all** active listings |
| The same viewer and the same words once per 10 minutes | pressing Enter again or reloading should not inflate the count; `cache.add('search-gap:<viewer>:<sha1 of text>', 600 s)` is atomic, so two quick requests cannot both count |
| The fixed spelling is stored | `garlik` and `garlic` are one row |
| Never breaks the search | any error is logged as a warning and the buyer still gets results |

Writing the row is one `UPDATE … SET searches = searches + 1` (an `F()` expression, safe when two buyers search at the same moment). Only when no row exists yet is one created; if another request created it a moment earlier, the unique `text` raises `IntegrityError` and the code falls back to the update.

`viewer_key` is the one from Algorithm 4: the user id for a signed-in buyer, otherwise a hash of the IP address and browser.

---

## 6. The admin report — "Searched, Not Listed"

`GET /api/admin/search-gaps/` (staff only, paged like the other admin lists):

```json
{
  "count": 2,
  "results": [
    {"id": 7, "text": "lahsun", "items": ["garlic"], "searches": 3, "nowListed": 0,
     "firstSearchedAt": "2026-12-15T10:55:02Z", "lastSearchedAt": "2026-12-15T10:56:40Z"},
    {"id": 8, "text": "zzqx", "items": [], "searches": 1, "nowListed": null, "…": "…"}
  ]
}
```

`nowListed` tells staff whether the gap has closed since: how many active listings there are **now** for the crops in the search. It is computed once per request: one query reads the category and variety of every active listing, `item_key` turns each into its crop, and a `Counter` counts them. Each row then sums its crops from that counter, with no query per row. It is `null` when no crop was recognised in the words.

Admin screen (`/admin/search-gaps`, sidebar "Searched, Not Listed"):

- Cards: different searches, times searched, searched in the last 7 days, still not listed.
- Table: searched for, crop, times searched (sorted by default), **Now** (red "Not listed yet", green "N listed now", or —), last and first searched.
- Quick filter "Now": still not listed / listed now / crop not recognised. Text search, date range and CSV export as on the other lists.

Staff can use it to ask farmers in the area to list the crops buyers are looking for. The Django admin also shows the table, read-only.

---

## 7. API: what the search response adds

Only when nothing matched exactly (and there were words), the `search` object of `GET /api/listings/` gets four more fields. For an exact match the response is unchanged.

| Field | Values | Meaning |
|---|---|---|
| `noExactMatch` | `true` | no listing matches every word |
| `fallback` | `"any"`, `"related"` or `null` | what `results` contains instead (`null` = nothing) |
| `relatedTo` | e.g. `["vegetables"]` | the categories shown, for `"related"` (otherwise `[]`, or the categories that had no listings either) |
| `requirement` | `{"category": "vegetables", "variety": "Garlic"}` | the draft for "Post a requirement" |

```json
"search": {"correctedTo": null, "items": ["garlic"], "noExactMatch": true,
           "fallback": "related", "relatedTo": ["vegetables"],
           "requirement": {"category": "vegetables", "variety": "Garlic"}}
```

---

## 8. Frontend

`NothingFound` in `ExplorePage.jsx` is shown when `search.noExactMatch` is true, right under the "Showing results for…" line:

| `fallback` | Title | Text |
|---|---|---|
| `any` | No listing has all of "onion pune" | Showing listings that match some of your words. |
| `related` | Nobody is selling "lahsun" right now | Showing other Vegetables near you instead. |
| `null` | Nobody is selling "zzqx" right now | — (the usual "Show all" button is under it) |

Then "Post a requirement and farmers who grow it can send you offers." and the button. The title uses the fixed spelling when there was one. The category names come from the Explore category labels, in the buyer's language. The old "No listing matches" line is hidden while the notice is shown, so the page does not say it twice.

Layout: a `<section>` labelled by its heading, with an icon, the text and the button. On a phone (360 px) the button moves under the text, and the page has no sideways scroll.

---

## 9. Data structures, algorithms and cost

| Part | Technique | Cost |
|---|---|---|
| Exact search, spelling fix | unchanged (Algorithm 1) | — |
| Any word | OR of the same per-word `Q` filters | 1 `EXISTS` + the page query; only for 2+ words |
| Related | crop → category hash map (`ITEM_GROUP`); `group IN … OR category IN …` | 1 `EXISTS` + the page query |
| Requirement draft | hash map lookup per crop | no query |
| Gap: is it listed at all? | the same filter on all active listings | 1 `EXISTS` |
| Gap: once per viewer | `cache.add` with a SHA-1 of the text (Redis, 10 minutes) | 1 cache call |
| Gap: count | `UPDATE … F('searches') + 1`, else `INSERT` | 1–2 queries |
| Admin `nowListed` | one pass over active listings into a `Counter`, then a dictionary lookup per row | 1 query per page, O(L + rows) |

All this runs only on searches that found nothing; those are a small share of searches and the extra work is a few indexed queries.

---

## 10. Edge cases

| Case | What happens |
|---|---|
| A typo (`tamato`) | fixed first; if the fixed word finds listings, Algorithm 8 does not run |
| One unknown word (`zzqx`) | no listings, the notice with the requirement button (variety `zzqx`), a gap with no crop |
| Crop listed, but not with these filters (`onion` + delivery) | related or any-word results as usual; **no gap** is recorded |
| Category filter on, crop not in it (`garlic` in Fruits) | other fruits are shown |
| No words, only a category with no listings | not a search: the usual empty state |
| Page 2 of the shown results | not counted again |
| The same buyer searches again within 10 minutes | shown again, counted once |
| A farmer or staff searches through the API | results as usual, not counted |
| Redis or the database fails while recording | a warning in the log; the buyer still gets the results |
| A visitor clicks "Post a requirement" | sign-in first, then the filled-in form |
| A hand-made link `?category=bad&variety=<long text>` | category ignored, variety cut to 60 characters |
| Very long search text | stored cut to 100 characters |
| The crop is listed later | the row stays; the admin "Now" column turns green with the number of listings |

---

## 11. Tests

`backend/listings/tests/test_nothing_found.py`, 13 tests (local-memory cache, a Nashik onion, a Pune tomato and an Indore wheat):

| Test | Checks |
|---|---|
| `test_an_exact_match_has_no_fallback` | `onion` → the onion, no `noExactMatch` |
| `test_no_listing_has_every_word_so_any_word_is_shown` | `onion pune` → onion and tomato, `fallback = any`, draft Vegetables / Onion |
| `test_a_crop_nobody_sells_shows_its_category_nearest_first` | a Pune buyer, `lahsun` → tomato (Pune) before onion (Nashik), related to vegetables, draft Garlic |
| `test_a_grain_falls_back_to_grains_and_a_crop_category_has_no_variety` | `jowar` → the wheat, draft `others` / Jowar; `rice` → `rice` / empty |
| `test_the_category_filter_that_is_on_is_the_related_category` | `garlic` in Fruits → the mango |
| `test_unknown_words_show_nothing_but_still_offer_a_requirement` | `  Xyzzy   seeds ` → nothing, draft variety `Xyzzy seeds` |
| `test_a_typo_is_fixed_first` | `tamato` → the tomato, no `noExactMatch` |
| `test_a_search_nobody_sells_is_counted_once_per_viewer` | guest twice = 1, page 2 not counted, a buyer = 2; `garlic` is its own row |
| `test_what_is_listed_but_hidden_by_a_filter_is_not_a_gap` | `onion` + delivery → no row |
| `test_the_fixed_spelling_is_recorded` | `garlik` → row `garlic` |
| `test_farmers_searches_are_not_gaps` | |
| `test_recording_never_breaks_the_search` | a failing write → results still returned |
| `test_admin_report` | buyer 403; staff: `nowListed` 0, then 1 after a garlic listing; `null` for unknown words |

**Browser check** (Playwright, real backend and Postgres; temporary accounts, listings and gap rows deleted afterwards), 19/19 passing plus a 4-step visitor check:

- Buyer, `lahsun`: notice "Nobody is selling "lahsun" right now", "Showing other Vegetables near you instead.", vegetable listings shown; the button opens the form filled with Vegetables / Garlic.
- `nftemp indore` (two words, no listing has both): the any-word notice and both listings.
- `zzqx`: no cards, the notice, the "Show all" button, a draft with `variety=zzqx`.
- A farmer is sent away from Explore; a visitor sees the button. The visitor's click leads to sign-in with the draft saved, and after signing in the form is filled in.
- Hindi: "अभी कोई "lahsun" नहीं बेच रहा".
- At 360 px there is no sideways scroll, and the button sits under the text.
- Admin: the rows "lahsun | Garlic | 3 | Not listed yet" and "zzqx | — | 1 | —", plus the sidebar link.
- There are no page errors.

---

## 12. Differences from the design (section 11)

| Design | Built |
|---|---|
| "same category as the query's items" | the same, but when the buyer has a category filter on, that category is used: it is what they are browsing |
| a `SearchLog` row for every search with 0 results | one `SearchGap` row per search **text** with a counter. The report needs "what, how often, how recently", not every single search, so the table stays small |
| every zero-result search is logged | only buyers and visitors; once per viewer per 10 minutes; not page 2; **not** when the crop is listed but hidden by filters (that is not a missing crop) |
| report "Searches with no results" | admin screen "Searched, Not Listed" with a live **Now** column (whether the crop has been listed since) and filters |
| "Post a Requirement" pre-filled with category + variety | the same, with a map from crop to requirement category (rice is its own category, jowar goes to Others), the typed text for unknown words, and the draft kept through sign-in for visitors |

---

## 13. Source — `backend/listings/nothing_found.py`

```python
"""Algorithm 8: when a search finds nothing (docs/No-Results-Algorithm.md).

Run only when the search, after Algorithm 1's spelling fix, finds no listing:

    1. ANY instead of ALL: with 2+ words, listings that match at least one of them
       ("onion nashik" -> onions elsewhere and other crops in Nashik), best match first
    2. Related: still nothing -> other listings in the same category (onion -> vegetables, or the
       category filter that is on), nearest and freshest first
    3. Always: a pre-filled "Post a requirement" (onion -> Vegetables / Onion), so farmers can come
       to the buyer
    4. Record the gap: a search nobody's listing matches is counted in SearchGap, which the admin
       panel shows as "Searched, not listed" (crops buyers want that nobody is selling)
"""
import hashlib
import logging

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models import F, Q
from django.utils import timezone

from .search import filter_listings, term_filter

log = logging.getLogger(__name__)

GAP_REPEAT_SECONDS = 10 * 60  # the same viewer searching the same thing again counts once
GAP_TEXT = 100

# A crop -> the sell category of a requirement for it (Listing.Category).
REQUIREMENT_CATEGORY = {
    **dict.fromkeys(['onion', 'potato', 'tomato', 'garlic', 'ginger', 'chilli', 'brinjal', 'cabbage', 'cauliflower', 'okra'], 'vegetables'),
    **dict.fromkeys(['rice', 'wheat', 'maize', 'cotton', 'sugarcane'], None),  # the category is the crop itself
    **dict.fromkeys(['jowar', 'bajra'], 'others'),
    **dict.fromkeys(['soybean', 'groundnut'], 'oilseeds'),
    **dict.fromkeys(['gram', 'tur'], 'pulses'),
    **dict.fromkeys(['pomegranate', 'grapes', 'banana', 'mango', 'orange'], 'fruits'),
    'turmeric': 'spices',
}


def any_word(listings, query):
    """Step 1: listings that match at least one word (OR) - only for 2+ words, else nothing new."""
    if len(query.terms) < 2:
        return listings.none()
    match = Q()
    for typed, term in zip(query.words, query.terms):
        match |= term_filter(typed, term)
    return listings.filter(match)


def related_groups(query, category):
    """Step 2: the categories to fall back to - the filter that is on, else the query's crops' categories."""
    from buyers.interests import ITEM_GROUP, group_of

    if category:
        return [category]
    return sorted({ITEM_GROUP.get(item) or group_of(item) for item in query.items})


def fallback(listings, query, category):
    """(listings, kind, related): kind is 'any', 'related' or None (nothing to show).
    `listings` already has the other filters (category, delivery) applied."""
    found = any_word(listings, query)
    if found.exists():
        return found, 'any', []
    groups = related_groups(query, category)
    if groups:
        found = listings.filter(Q(group__in=groups) | Q(category__in=groups))
        if found.exists():
            return found, 'related', groups
    return listings.none(), None, groups


def requirement_draft(query, raw):
    """Step 3: what the "Post a requirement" form starts with: {category, variety}."""
    for item in sorted(query.items):
        if item in REQUIREMENT_CATEGORY:
            category = REQUIREMENT_CATEGORY[item]
            return {'category': category or item, 'variety': '' if category is None else item.title()}
    text = ' '.join(raw.split())[:60]
    return {'category': '', 'variety': text}


def record_gap(request, query, active):
    """Step 4: count a search that no active listing matches at all (whatever the filters).
    Buyers and guests only; the same viewer and words once per 10 minutes. Never fails the search."""
    from .impressions import viewer_key

    user = request.user
    if user.is_authenticated and (user.role != 'buyer' or user.is_staff):
        return False
    text = query.text[:GAP_TEXT]
    if not text:
        return False
    try:
        if filter_listings(active, query).exists():
            return False  # it is listed, just not with these filters
        seen = f'search-gap:{viewer_key(request)}:{hashlib.sha1(text.encode()).hexdigest()}'
        if not cache.add(seen, 1, GAP_REPEAT_SECONDS):
            return False
        add_gap(text, sorted(query.items))
        return True
    except Exception:
        log.warning('Search gap was not recorded', exc_info=True)
        return False


def add_gap(text, items):
    from .models import SearchGap

    now = timezone.now()
    if SearchGap.objects.filter(text=text).update(searches=F('searches') + 1, last_searched_at=now):
        return
    try:
        with transaction.atomic():
            SearchGap.objects.create(text=text, items=','.join(items), searches=1, first_searched_at=now, last_searched_at=now)
    except IntegrityError:  # created by another request a moment ago
        SearchGap.objects.filter(text=text).update(searches=F('searches') + 1, last_searched_at=now)
```
