# KrushiSetu — Boost, Search & Recommendation Algorithm

**Status:** design document. **Algorithms 1 and 2 are built** (see sections 4.4 and 5.3). **Algorithm 3 was replaced by Smart Boost**, stage 1 built (see section 6 and `Smart-Boost-Algorithm.md`). **Algorithm 4 is built** (section 7). **Algorithm 5 is built** (section 8 and `Buyer-Interest-Algorithm.md`). **Algorithm 6 is built** (section 9 and `Recommendation-Algorithm.md`). **Algorithm 7 is built** (section 10 and `Search-Suggestions-Algorithm.md`). **Algorithm 8 is built** (section 11 and `No-Results-Algorithm.md`). All eight algorithms are now built.
**Covers:** how listings are ranked, how paid boosts are shown fairly, how search understands
local names and spelling mistakes, and how buyers get "Recommended for you".
**Stack:** Django 6 + DRF + PostgreSQL + Redis (backend), React 19 (frontend).

---

## Contents

1. [How it works today](#1-how-it-works-today)
2. [The whole pipeline in one picture](#2-the-whole-pipeline-in-one-picture)
3. [Data structures & algorithms used (DSA summary)](#3-data-structures--algorithms-used-dsa-summary)
4. [Algorithm 1 — Query understanding (normalise, synonyms, spelling)](#4-algorithm-1--query-understanding)
5. [Algorithm 2 — Ranking score out of 100](#5-algorithm-2--ranking-score-out-of-100)
6. [Algorithm 3 — Sponsored slots with fair rotation](#6-algorithm-3--sponsored-slots-with-fair-rotation)
7. [Algorithm 4 — Counting impressions and clicks (boost report)](#7-algorithm-4--counting-impressions-and-clicks)
8. [Algorithm 5 — Buyer interest profile with time decay](#8-algorithm-5--buyer-interest-profile-with-time-decay)
9. [Algorithm 6 — "Recommended for you"](#9-algorithm-6--recommended-for-you)
10. [Algorithm 7 — Search suggestions (autocomplete trie)](#10-algorithm-7--search-suggestions-autocomplete-trie)
11. [Algorithm 8 — When a search finds nothing](#11-algorithm-8--when-a-search-finds-nothing)
12. [Database changes](#12-database-changes)
13. [API changes](#13-api-changes)
14. [Frontend changes](#14-frontend-changes)
15. [Complexity (speed) table](#15-complexity-speed-table)
16. [Edge cases & tests](#16-edge-cases--tests)
17. [Build phases](#17-build-phases)

---

## 1. How it works today

Code: `backend/listings/views.py` (`boosted_first`, `ListingListCreateView.get`),
`frontend/src/pages/ExplorePage.jsx` (`matchesQuery`), `frontend/src/pages/buyer/BuyerHomePage.jsx`.

```text
GET /api/listings/?pageSize=100
  → active listings
  → ORDER BY boosted DESC, created_at DESC     (boosted = boosted_until > now)
Browser:
  → keep listings where EVERY typed word is a substring of name/variety/location/category
  → sort: boosted first, then the chosen sort (newest / price)
Buyer home: first 4 boosted listings → "Sponsored" row
```

| # | Problem | Effect |
|---|---|---|
| P1 | Boosted = always on top, newest boosted first | Farmers who boosted earlier are pushed down by later ones although both paid |
| P2 | Home row takes `.slice(0, 4)` of boosted | The 5th boosted farmer never appears on the home page |
| P3 | Distance ignored | A boosted listing from another state is placed above a local farmer |
| P4 | Only the first 100 listings are downloaded | Listing number 101+ can never be found by search |
| P5 | Exact substring match | `tamato`, `kanda`, `pyaj`, `कांदा` do not find tomato / onion |
| P6 | No measurement | The farmer cannot see what the boost gave them |
| P7 | No personalisation | Every buyer sees the same order |

---

## 2. The whole pipeline in one picture

```text
                 ┌──────────────── Buyer types "kanda nashik" ────────────────┐
                 ▼                                                            │
   [A1] Query understanding                                                    │
        normalise → tokens ["kanda","nashik"]                                  │
        spelling fix (trigram index + edit distance)                           │
        synonyms  kanda → {onion, kanda, pyaj, प्याज, कांदा}                    │
                 │                                                             │
                 ▼                                                             │
   DB filter (cheap): status=active AND each token matches some field          │
        → up to 500 candidates                                                 │
                 │                                                             │
                 ▼                                                             │
   [A2] Score each candidate out of 100                                        │
        match 40 + nearness 20 + freshness 15 + quality 15 + popularity 10     │
        sort  → organic list                                                   │
                 │                                                             │
                 ▼                                                             │
   [A3] Interleave sponsored slots (positions 1, 2, 8, 14, 20, …)              │
        min-heap keyed by (distance tier, shown ÷ hours_paid)                  │
                 │                                                             │
                 ▼                                                             │
   Cache merged list 5 min (Redis) → paginate 24 per page                      │
                 │                                                             │
                 ├──► [A4] count impressions of sponsored cards (Redis INCR)   │
                 └──► [A5] add interest points to buyer profile  ◄─────────────┘
                                   │
                                   ▼
                [A6] "Recommended for you" on buyer home
                [A7] autocomplete while typing   [A8] zero-result fallback
```

---

## 3. Data structures & algorithms used (DSA summary)

| Where | Data structure / algorithm | Why this one |
|---|---|---|
| Synonyms | **Hash map** (`dict` alias → canonical item) | O(1) lookup per word |
| Spelling fix | **Inverted index of character trigrams** + **Levenshtein edit distance (dynamic programming)** | Trigrams find a few likely words fast; edit distance checks them exactly |
| Ranking | **Weighted linear scoring** + **log scaling** + **linear decay** + **sort (Timsort, O(n log n))** | Simple, explainable, tunable without ML |
| Top results | **`heapq.nlargest` (binary heap, top-K)** | O(n log K) instead of sorting everything |
| Sponsored slots | **Min-heap priority queue** keyed by `(tier, shown/hours, tiebreak)` | Always gives the next slot to the least-served boost |
| Slot rotation tie-break | **Hashing** (`crc32(listing_id, hour)`) | Changes who wins ties every hour, deterministic within the hour |
| Merge organic + sponsored | **Two-stream merge** with a **hash set** for de-duplication | O(n) |
| One sponsored per farmer per page | **Hash set + deferred queue** | O(1) check per slot |
| Impressions | **Atomic counters in Redis** (`INCR`), batch flush to Postgres | Fast, no DB write on every page view |
| Interest profile | **Exponentially decaying counter** (lazy decay, O(1) update) | Old interest fades without a nightly job |
| Recommendations | **Content-based filtering** + **greedy diversity re-rank** | Works from day one, no training data needed |
| New buyers (cold start) | **Trending = weighted count in a sliding 7-day window** | Something useful before there is any history |
| Autocomplete | **Trie (prefix tree) with top-K cached per node** | O(length of prefix) per keystroke |
| Typing in the box | **Debounce** (300 ms) + **request cancel** (`AbortController`) | Fewer requests, no stale results |
| Result list | **Cache-aside** (Redis, 5 min TTL) | Same search by many buyers is computed once |

---

## 4. Algorithm 1 — Query understanding

### 4.1 Steps

```text
INPUT: raw text from the search box, e.g. "Tamato  Nashik!"
1. Unicode-normalise (NFKC), lower-case.
2. Replace anything that is not a letter, digit or Devanagari character with a space.
3. Split on spaces → tokens. Drop generic words (fresh, organic, best…). Keep max 8 tokens.
4. For each token:
     a. if token is a known alias → canonical item       (kanda → onion)
     b. else if not a known word → spelling fix           (tamato → tomato)
     c. expand to the set of all spellings of that item   {tomato, tamatar, टमाटर, …}
5. OUTPUT: list of "terms"; each term is a SET of alternative spellings.
   A listing matches a term if ANY alternative matches.
   A listing matches the query if it matches EVERY term (AND), like today.
```

### 4.2 Source — `listings/search.py`

```python
"""Turns what the buyer typed into search terms the ranking can use."""
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field

# Canonical item -> other ways people write it (English spellings, Hindi, Marathi).
SYNONYMS = {
    'onion': ['kanda', 'pyaj', 'pyaz', 'pyaaz', 'प्याज', 'कांदा'],
    'potato': ['aloo', 'alu', 'batata', 'आलू', 'बटाटा'],
    'tomato': ['tamatar', 'टमाटर', 'टोमॅटो', 'टोमाटो'],
    'wheat': ['gehu', 'gehun', 'gahu', 'गेहूं', 'गहू'],
    'rice': ['chawal', 'tandul', 'dhan', 'paddy', 'चावल', 'तांदूळ', 'धान'],
    'chilli': ['chili', 'mirchi', 'mirch', 'मिर्च', 'मिरची'],
    'soybean': ['soya', 'soyabean', 'सोयाबीन'],
    'cotton': ['kapas', 'kapus', 'कपास', 'कापूस'],
    'sugarcane': ['ganna', 'गन्ना', 'ऊस'],
    'turmeric': ['haldi', 'halad', 'हल्दी', 'हळद'],
    'pomegranate': ['anar', 'dalimb', 'अनार', 'डाळिंब'],
    'grapes': ['grape', 'angur', 'draksha', 'अंगूर', 'द्राक्ष'],
}
# Item -> listing category (used for category interest and zero-result fallback).
ITEM_CATEGORY = {
    'onion': 'vegetables', 'potato': 'vegetables', 'tomato': 'vegetables',
    'wheat': 'wheat', 'rice': 'rice', 'chilli': 'spices', 'turmeric': 'spices',
    'soybean': 'oilseeds', 'cotton': 'cotton', 'sugarcane': 'sugarcane',
    'pomegranate': 'fruits', 'grapes': 'fruits',
}
GENERIC_WORDS = {'fresh', 'organic', 'hybrid', 'premium', 'grade', 'seed', 'local', 'desi', 'new', 'best'}

# Hash map: every spelling -> its canonical item. O(1) lookup.
ALIAS = {alias: item for item, aliases in SYNONYMS.items() for alias in [item, *aliases]}
SPELLINGS = defaultdict(set)
for alias, item in ALIAS.items():
    SPELLINGS[item].add(alias)

NON_WORD = re.compile(r'[^0-9a-zऀ-ॿ]+')


def normalise(text):
    text = unicodedata.normalize('NFKC', text or '').lower()
    return [word for word in NON_WORD.sub(' ', text).split() if word not in GENERIC_WORDS][:8]


@dataclass
class Query:
    raw: str
    terms: list = field(default_factory=list)   # list[set[str]]
    items: set = field(default_factory=set)     # canonical items found, e.g. {'onion'}
    corrected: bool = False                     # True if a spelling fix was applied

    @property
    def empty(self):
        return not self.terms


def parse_query(raw, speller=None):
    query = Query(raw=raw)
    for token in normalise(raw):
        if token not in ALIAS and speller is not None:
            fixed = speller.fix(token)
            query.corrected |= fixed != token
            token = fixed
        item = ALIAS.get(token)
        if item:
            query.items.add(item)
            query.terms.append(SPELLINGS[item])
        else:
            query.terms.append({token})
    return query


def item_key(listing):
    """Which item a listing is, e.g. 'Nashik Red Onion' -> 'onion'. Used by interests."""
    if listing.category in ('rice', 'wheat', 'maize', 'cotton', 'sugarcane'):
        return listing.category
    words = normalise(listing.variety)
    for word in words:
        if word in ALIAS:
            return ALIAS[word]
    return words[-1] if words else listing.category   # last word is usually the crop: "Red Nashik Onion"
```

### 4.3 Spelling fix — trigram inverted index + edit distance

**Idea.** `tamato` is not a known word. Break every known word into 3-letter pieces (trigrams).
Words that share many trigrams with `tamato` are candidates. Then compute the exact edit distance
(number of single-letter changes) and accept the closest one if it is small enough.

```text
trigrams("tamato") = {"  t", " ta", "tam", "ama", "mat", "ato", "to "}
trigrams("tomato") = {"  t", " to", "tom", "oma", "mat", "ato", "to "}
shared = 4  →  candidate.   levenshtein("tamato","tomato") = 1  →  accept.
```

```python
def trigrams(word):
    padded = f'  {word} '
    return {padded[i:i + 3] for i in range(len(padded) - 2)}


def levenshtein(a, b, limit):
    """Edit distance with two DP rows. Stops early once every value in a row exceeds `limit`.
    Time O(len(a) * len(b)), memory O(len(b))."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    previous = list(range(len(b) + 1))
    for i, char_a in enumerate(a, 1):
        current = [i]
        for j, char_b in enumerate(b, 1):
            current.append(min(
                previous[j] + 1,                      # delete
                current[j - 1] + 1,                   # insert
                previous[j - 1] + (char_a != char_b), # replace (0 if same letter)
            ))
        if min(current) > limit:
            return limit + 1
        previous = current
    return previous[-1]


def allowed_edits(word):
    return 0 if len(word) < 4 else 1 if len(word) < 8 else 2


class Speller:
    """Vocabulary = all aliases + words used in active listings' varieties and places."""

    def __init__(self, vocabulary):
        self.vocabulary = set(vocabulary)
        self.index = defaultdict(set)              # inverted index: trigram -> words
        for word in self.vocabulary:
            for gram in trigrams(word):
                self.index[gram].add(word)

    def fix(self, token):
        limit = allowed_edits(token)
        if token in self.vocabulary or limit == 0:
            return token
        shared = Counter()
        for gram in trigrams(token):
            for word in self.index.get(gram, ()):
                shared[word] += 1
        best = None
        for word, common in shared.most_common(20):   # only check the 20 most similar
            distance = levenshtein(token, word, limit)
            if distance <= limit:
                rank = (distance, -common, word)
                best = min(best, rank) if best else rank
        return best[2] if best else token
```

The `Speller` is built once per worker and rebuilt every 10 minutes (vocabulary is a few
thousand words, build takes milliseconds).

> Alternative: PostgreSQL `pg_trgm` extension (`TrigramSimilarity`). It needs
> `CREATE EXTENSION pg_trgm` (superuser). The in-app speller above needs nothing extra,
> so it is the first choice.


### 4.4 What was built (differences from the plan above)

Code: `backend/listings/search.py`, used by `GET /api/listings/?q=`; Explore now searches on the server
(`frontend/src/lib/listingSearch.js`: 300 ms typing delay, older request cancelled, 48 per page + "Show more").

- **Generic words are kept** (`organic`, `red`…), so searching "organic" still filters as before.
- **Short spellings match whole words only.** The word the buyer typed matches anywhere (`toma` finds tomato),
  but expanded short spellings of 4 letters or fewer must be whole words, so rice's `dhan` does not find "Dhaniya".
- **Category names in Hindi/Marathi** (`भाजीपाला`, `गहू`, `अनाज`…) match the category, same words as the React app.
- **Spelling fix runs only when the search as typed finds nothing**, so a new variety name is never "corrected".
  The answer then carries `"search": {"correctedTo": "tomato", "items": ["tomato"]}` and Explore shows
  "Showing results for “tomato”".
- More local names than listed above (garlic, ginger, okra, brinjal, jowar, bajra, gram, tur, banana, mango…).
- Tests: `backend/listings/tests/test_search.py` (13 tests).

---

## 5. Algorithm 2 — Ranking score out of 100

### 5.1 Formula

```text
score(listing, query, buyer) = MATCH (0–40) + NEAR (0–20) + FRESH (0–15) + QUALITY (0–15) + POPULAR (0–10)

MATCH   (average over query terms of the best field that matched)
          item name (item_key) matches   40
          word in variety                30
          category / group               20
          location / district / state    10
        no query (just browsing)  → 40 for everyone (does not change the order)

NEAR    same district as buyer 20 · same state 10 · else 0 · guest with no place 0

FRESH   15 × max(0, 1 − age_days / 30)               (linear decay over 30 days)

QUALITY photos ≥3 → 5, 1–2 → 2
        grade Premium 4 · A 3 · B 1 · C 0
        delivery available 3
        description ≥ 40 characters 3

POPULAR min(10, 3 × log2(1 + saves_30d + 2 × unlocks_30d))
        log scale: the first saves count a lot, the 100th adds little → no "rich get richer"
```

Sort order: **score desc → newest first → id** (the last two make the order stable).
When the buyer chooses **price low/high**, price is the main key and score breaks ties.

### 5.2 Source — `listings/ranking.py`

```python
import math
from datetime import timedelta

from django.db.models import Count, Q
from django.utils import timezone

from .models import Listing
from .search import ITEM_CATEGORY, item_key, normalise

MAX_CANDIDATES = 500
GRADE_POINTS = {'Premium': 4, 'A': 3, 'B': 1, 'C': 0}


def candidates(query, category='', delivery=False):
    """Cheap database filter. Every term must match some text field (AND of ORs)."""
    since = timezone.now() - timedelta(days=30)
    listings = Listing.objects.filter(status=Listing.Status.ACTIVE)
    if category:
        listings = listings.filter(Q(group=category) | Q(category=category))
    if delivery:
        listings = listings.exclude(delivery=Listing.Delivery.PICKUP)
    for term in query.terms:
        any_spelling = Q()
        for word in term:
            any_spelling |= (Q(variety__icontains=word) | Q(category__icontains=word) | Q(group__icontains=word)
                             | Q(location__icontains=word) | Q(district__icontains=word) | Q(state__icontains=word))
        listings = listings.filter(any_spelling)
    # Not sliced here, so callers can still add filters. Callers slice with [:MAX_CANDIDATES].
    return (listings
            .select_related('owner')
            .annotate(photo_count=Count('photos', distinct=True),
                      saves_30d=Count('saves', filter=Q(saves__created_at__gte=since), distinct=True),
                      unlocks_30d=Count('unlocks', filter=Q(unlocks__created_at__gte=since), distinct=True))
            .order_by('-created_at'))


def match_points(listing, query):
    if query.empty:
        return 40
    variety_words = set(normalise(listing.variety))
    places = ' '.join([listing.location, listing.district, listing.state]).lower()
    item = item_key(listing)
    total = 0
    for term in query.terms:
        if item in term:
            best = 40
        elif term & variety_words or any(word in listing.variety.lower() for word in term):
            best = 30
        elif listing.category in term or listing.group in term or any(ITEM_CATEGORY.get(w) == listing.category for w in term):
            best = 20
        elif any(word in places for word in term):
            best = 10
        else:
            best = 0
        total += best
    return total / len(query.terms)


def near_points(listing, buyer):
    if not buyer or not getattr(buyer, 'state', ''):
        return 0
    if buyer.district and listing.district.lower() == buyer.district.lower() and listing.state == buyer.state:
        return 20
    return 10 if listing.state == buyer.state else 0


def fresh_points(listing, now):
    age_days = (now - listing.created_at).total_seconds() / 86400
    return 15 * max(0.0, 1 - age_days / 30)


def quality_points(listing):
    photos = 5 if listing.photo_count >= 3 else 2 if listing.photo_count else 0
    delivery = 3 if listing.delivery != Listing.Delivery.PICKUP else 0
    described = 3 if len(listing.description.strip()) >= 40 else 0
    return photos + GRADE_POINTS.get(listing.grade, 0) + delivery + described


def popular_points(listing):
    return min(10.0, 3 * math.log2(1 + listing.saves_30d + 2 * listing.unlocks_30d))


def score(listing, query, buyer, now):
    return (match_points(listing, query) + near_points(listing, buyer) + fresh_points(listing, now)
            + quality_points(listing) + popular_points(listing))


SORTS = {
    'best': lambda pair: (-pair[0], -pair[1].created_at.timestamp(), pair[1].id),
    'newest': lambda pair: (-pair[1].created_at.timestamp(), pair[1].id),
    'price-low': lambda pair: (pair[1].price_per_quintal, -pair[0], pair[1].id),
    'price-high': lambda pair: (-pair[1].price_per_quintal, -pair[0], pair[1].id),
}


def rank(listings, query, buyer, sort='best'):
    """Returns [(score, listing), ...] in display order. O(n log n), n ≤ 500.
    Usage: rank(candidates(query, category, delivery)[:MAX_CANDIDATES], query, request.user, sort)"""
    now = timezone.now()
    scored = [(score(listing, query, buyer, now), listing) for listing in listings]
    scored.sort(key=SORTS.get(sort, SORTS['best']))
    return scored
```


### 5.3 What was built (differences from the plan above)

Code: `backend/listings/ranking.py`, used by `GET /api/listings/?sort=best`. Explore's sort box now starts on
**Best match** (Hindi "सबसे सही", Marathi "सर्वोत्तम जुळणारे"); Newest / price sorts work as before.

- **Only for `sort=best`.** Newest and price sorts stay plain database sorts (no 500 limit there).
- **Boosted listings no longer come first.** Smart Boost (section 6) gives them bonus points on top of this score instead.
- **Popularity uses two grouped queries** (saves, and distinct buyers who unlocked, in the last 30 days) for all
  candidates at once, instead of extra joins; photo counts come from the photos already loaded for the cards.
- **MATCH uses the same word rules as the search filter** (short expanded spellings must be whole words).
- Nearness uses the signed-in viewer's state and district (buyers and farmers); guests get 0.
- Tests: `backend/listings/tests/test_ranking.py` (13 tests: each part of the score + ordering through the API).

---

## 6. Algorithm 3 — Sponsored slots with fair rotation

> **Replaced by Smart Boost (built, stage 1).** Instead of fixed slots, a boosted listing gets bonus points: 25 × relevance × price fairness × quality, at most 40. A greedy placement allows at most 3 sponsored listings per 12 results, 1 per farmer, never two in a row. The Sponsored rows show one listing per farmer, turned every hour. Full description, code and flow charts: `docs/Smart-Boost-Algorithm.md` (PDF: `KrushiSetu-Smart-Boost-Algorithm.pdf`). The slot design below is kept for reference.

### 6.1 Rules

```text
Slots (1-based):  1, 2, 8, 14, 20, 26, …     (two at the top, then every 6th place)
A boosted listing can fill a slot only if:
  • it is still boosted (boosted_until > now)
  • it passes the same search / category filter as the organic results
  • for a text search, its MATCH points ≥ 20 (at least the category matches)
Who gets the next slot → the boosted listing with the smallest key:
  key = (distance tier, shown_this_boost / hours_paid, tiebreak)
     distance tier: 0 = buyer's district, 1 = buyer's state, 2 = elsewhere
     shown/hours  : impressions so far ÷ hours bought  → fair share, longer plans get more
     tiebreak     : crc32(listing_id, current hour)   → rotates ties every hour
At most 1 sponsored card per farmer per page.
Each boosted listing appears in at most one sponsored slot of the list;
the same listing is removed from the organic part (no duplicates).
Empty slot (no eligible boost) → filled by the next organic listing.
```

**Why a min-heap?** Each time a slot is filled we need "the least-served boost right now".
A binary heap gives that in O(log B) (B = number of eligible boosts) instead of scanning all.

### 6.2 Source — `listings/sponsored.py`

```python
import heapq
import zlib

from django.utils import timezone

PAGE_SIZE = 24
FIRST_SLOTS = (0, 1)   # 0-based positions 0 and 1 = places 1 and 2
EVERY = 6              # then 7, 13, 19, … (0-based) = places 8, 14, 20, …


def is_slot(position):
    return position in FIRST_SLOTS or (position >= 7 and (position - 7) % EVERY == 0)


def tier(listing, buyer):
    if buyer and buyer.district and listing.district.lower() == buyer.district.lower():
        return 0
    if buyer and listing.state == buyer.state:
        return 1
    return 2


def fairness(listing, shown, hours_paid):
    hour = int(timezone.now().timestamp() // 3600)
    tiebreak = zlib.crc32(f'{listing.id}:{hour}'.encode())
    return shown.get(listing.id, 0) / max(hours_paid.get(listing.id, 1), 1), tiebreak


def interleave(organic, boosted, buyer, shown, hours_paid):
    """organic: [listing] in ranked order.  boosted: eligible boosted [listing].
    shown / hours_paid: {listing_id: number}.  Returns [(listing, is_sponsored)].
    Time O(n + B log B)."""
    heap = [(tier(l, buyer), *fairness(l, shown, hours_paid), l.id, l) for l in boosted]
    heapq.heapify(heap)                                   # O(B)
    placed = set()                                        # ids already in the merged list
    merged, organic_iter = [], iter(organic)
    page, farmers_on_page, deferred = 0, set(), []

    def next_boost():
        while heap:
            item = heapq.heappop(heap)                    # O(log B)
            if item[-1].id in placed:                     # already shown organically higher up
                continue
            if item[-1].owner_id in farmers_on_page:
                deferred.append(item)                     # try again on the next page
                continue
            return item[-1]
        return None

    position = 0
    while True:
        if position // PAGE_SIZE != page:                 # new page: farmers may appear again
            page, farmers_on_page = position // PAGE_SIZE, set()
            for item in deferred:
                heapq.heappush(heap, item)
            deferred.clear()
        listing = next_boost() if is_slot(position) else None
        if listing:
            farmers_on_page.add(listing.owner_id)
            merged.append((listing, True))
        else:
            listing = next((l for l in organic_iter if l.id not in placed), None)
            if listing is None:
                break
            merged.append((listing, False))
        placed.add(listing.id)
        position += 1
    return merged
```

The merged list (ids + sponsored flags) is cached in Redis for 5 minutes under
`rank:<sha1(q|category|delivery|sort|buyer district|buyer state)>` and then paginated, so page 2
always continues page 1 without repeats.

### 6.3 Worked example

```text
Buyer: Nashik, Maharashtra.  Search "kanda".
Eligible boosts:
  A  Niphad (Nashik)   Weekend 72 h   shown 300  → key (0, 4.17)
  B  Lasalgaon (Nashik) Quick  15 h   shown  90  → key (0, 6.00)
  C  Pune              Day    30 h   shown  20  → key (1, 0.67)
Heap pops: A (slot 1), B (slot 2), C (slot 8).
Next refresh: A has been shown more, so B may come first — every payer gets turns.
```

---

## 7. Algorithm 4 — Counting impressions and clicks

> **Built** (counted on the server). Each boost is a `BoostRun` row; impressions are Redis `INCR` counters (the same viewer once per 30 minutes), flushed by `manage.py flush_boost_counts`, and reports add the counts still in Redis so they are always live. Opens from sponsored cards give the click rate; the report also has the average place and unlocks. Full description and code: `docs/Smart-Boost-Algorithm.md`, section 20. The plan below is kept for reference.

```text
On every listing page response:   for each sponsored card on THIS page → Redis INCR boost:shown:<id>
When a buyer opens a card that came from a sponsored slot (?from=sponsored) → INCR boost:opened:<id>
When a buyer unlocks the farmer's number during a boost → BoostRun.unlocks += 1 (DB, rare event)
Every 5 minutes (management command / celery beat / cron):
   for each key: GETDEL → add to BoostRun.shown / BoostRun.opened in one UPDATE
```

```python
from datetime import timedelta

from django.core.cache import cache
from django.db.models import F
from django.utils import timezone


def count_shown(listing_ids):
    for listing_id in listing_ids:
        key = f'boost:shown:{listing_id}'
        cache.add(key, 0, timeout=None)              # creates the counter only if it is missing
        cache.incr(key)                              # atomic in Redis


def flush_counts():
    """Moves Redis counters into the current BoostRun rows."""
    from .models import BoostRun
    now = timezone.now()
    for run in BoostRun.objects.filter(ends_at__gt=now - timedelta(hours=1)):
        for field in ('shown', 'opened'):
            key = f'boost:{field}:{run.listing_id}'
            value = cache.get(key) or 0
            if value:
                cache.decr(key, value)
                BoostRun.objects.filter(pk=run.pk).update(**{field: F(field) + value})
```

**Boost report for the farmer** (`GET /api/listings/<id>/boost-report/`):

```json
{ "plan": "weekend", "startedAt": "…", "endsAt": "…",
  "shown": 1240, "opened": 85, "clickRate": 6.9, "unlocks": 6 }
```

---

## 8. Algorithm 5 — Buyer interest profile with time decay

> **Built.** Points, decay and pruning are as planned below. Differences: learning is controlled by a new `User.personalise` flag (on by default; turning it off also deletes what was learned) instead of `keep_search_history`; the search repeat key is SHA-1 hashed; categories are the Explore categories (`wheat` → `grains`); the minimum is 0.25, not 0.5, so one search's category is shown; and buyers see and control their profile at `/api/buyer/interests/` (Profile → Settings). Full description and code: `docs/Buyer-Interest-Algorithm.md`. The plan below is kept for reference.

### 8.1 Points

| Action | Item points | Category points |
|---|---|---|
| Searched (same query counted once per 10 min) | +1 | +0.5 |
| Opened a listing | +2 | +1 |
| Saved a listing | +4 | +2 |
| Unlocked a farmer's number | +6 | +3 |
| Posted a requirement | +8 | +4 |

### 8.2 Exponential decay, computed lazily

```text
Half-life H = 14 days.   value(t) = score × 0.5 ^ ((t − updated_at) / H)
On a new action at time t:   score ← value(t) + points ;  updated_at ← t
```

There is **no nightly job**: each row stores `(score, updated_at)` and the decay is applied
only when the row is read or written. Update and read are both O(1).

```text
Example: onion score 6 on 1 Dec. On 15 Dec (14 days later) it is worth 3.
         On 29 Dec it is worth 1.5. A tomato search on 29 Dec (+1) is now close to onion.
```

### 8.3 Source — `buyers/interests.py`

```python
import heapq
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from listings.search import ITEM_CATEGORY, item_key, parse_query
from .models import BuyerInterest

HALF_LIFE_SECONDS = 14 * 86400
MAX_KEYS_PER_BUYER = 50
POINTS = {'search': 1, 'open': 2, 'save': 4, 'unlock': 6, 'requirement': 8}


def decayed(score, since, now):
    return score * 0.5 ** ((now - since).total_seconds() / HALF_LIFE_SECONDS)


def add(buyer, key, points, now):
    with transaction.atomic():
        row, _ = BuyerInterest.objects.select_for_update().get_or_create(
            buyer=buyer, key=key, defaults={'score': 0, 'updated_at': now})
        row.score = decayed(row.score, row.updated_at, now) + points
        row.updated_at = now
        row.save(update_fields=['score', 'updated_at'])


def record(buyer, action, listing=None, query_text='', category=''):
    """Called from the views. Only for signed-in buyers who have not turned history off."""
    if not buyer.is_authenticated or buyer.role != 'buyer' or not buyer.keep_search_history:
        return
    now, points = timezone.now(), POINTS[action]
    if action == 'search':
        if not cache.add(f'interest:q:{buyer.id}:{query_text.lower()}', 1, timeout=600):
            return                                        # same search in the last 10 min
        items = parse_query(query_text).items
        categories = {ITEM_CATEGORY[i] for i in items} | ({category} if category else set())
    else:
        items, categories = {item_key(listing)}, {listing.category}
    for item in items:
        add(buyer, f'item:{item}', points, now)
    for cat in categories:
        add(buyer, f'cat:{cat}', points / 2, now)
    prune(buyer, now)


def prune(buyer, now):
    """Keeps the 50 strongest keys so the table stays small."""
    rows = list(BuyerInterest.objects.filter(buyer=buyer))
    if len(rows) > MAX_KEYS_PER_BUYER:
        weakest = heapq.nsmallest(len(rows) - MAX_KEYS_PER_BUYER, rows,
                                  key=lambda r: decayed(r.score, r.updated_at, now))
        BuyerInterest.objects.filter(pk__in=[r.pk for r in weakest]).delete()


def top_interests(buyer, items=3, categories=2, minimum=0.5):
    """Top-K with a heap: O(n log K)."""
    now = timezone.now()
    values = [(decayed(r.score, r.updated_at, now), r.key) for r in BuyerInterest.objects.filter(buyer=buyer)]
    values = [(v, k) for v, k in values if v >= minimum]
    top_items = heapq.nlargest(items, [(v, k[5:]) for v, k in values if k.startswith('item:')])
    top_cats = heapq.nlargest(categories, [(v, k[4:]) for v, k in values if k.startswith('cat:')])
    return dict((k, v) for v, k in top_items), dict((k, v) for v, k in top_cats)
```

---

## 9. Algorithm 6 — "Recommended for you"

> **Built** (`buyers/recommend.py`, `GET /api/buyer/recommendations/`, a row on the buyer's home page). Affinity, the 60/40 formula and the greedy diversity pass are as planned below. Differences: no sponsored card in the row (the Sponsored row is right above it, so recommendations stay unpaid); cold start and top-up reuse Algorithm 2's score (near district 20 / state 10, fresh, quality, popular) instead of a separate 7-day trending query; the requirement rule is covered by Algorithm 5 (a requirement adds 8 points); each card carries `because` (`item:onion`, `cat:vegetables` or `popular`). Full description and code: `docs/Recommendation-Algorithm.md`. The plan below is kept for reference.

**Type:** content-based filtering (recommend more of what the buyer showed interest in)
+ greedy diversity re-rank. No machine learning, no training data.

### 9.1 Steps

```text
1. items, cats ← top_interests(buyer)                 (Algorithm 5)
2. If both empty → COLD START (9.3).
3. Candidates ← active listings whose item_key ∈ items OR category ∈ cats,
                not the buyer's already-unlocked listings, max 300.
4. For each candidate:
       affinity = items.get(item_key) + 0.5 × cats.get(category)      (then ÷ max affinity → 0..1)
       rec      = 0.6 × affinity + 0.4 × (ranking score ÷ 100)       (Algorithm 2, empty query)
5. Sort by rec desc.
6. Diversity re-rank (greedy): walk the sorted list and take a listing only if
       that farmer has < 2 cards and that item has < 3 cards; stop at 8.
       If all 8 are one category, swap the last one for the best card of another category.
7. One sponsored card at place 3: the least-served boosted listing whose item ∈ items
   (same heap rule as Algorithm 3).
```

### 9.2 Source — `buyers/recommend.py`

```python
from collections import Counter
from datetime import timedelta

from django.db.models import Count, Q
from django.utils import timezone

from buyers.models import ContactUnlock
from listings import ranking
from listings.models import Listing
from listings.search import ITEM_CATEGORY, Query, item_key
from .interests import top_interests

WANT = 8


def recommendations(buyer):
    items, cats = top_interests(buyer)
    if not items and not cats:
        return cold_start(buyer)

    unlocked = ContactUnlock.objects.filter(buyer=buyer).values_list('listing_id', flat=True)
    wanted_categories = set(cats) | {ITEM_CATEGORY.get(item, item) for item in items}
    pool = (ranking.candidates(Query(raw=''))
            .filter(category__in=wanted_categories)
            .exclude(id__in=unlocked)
            .exclude(owner=buyer)[:300])

    now, empty = timezone.now(), Query(raw='')
    scored = []
    for listing in pool:
        affinity = items.get(item_key(listing), 0) + 0.5 * cats.get(listing.category, 0)
        if affinity:
            scored.append([affinity, listing])
    top = max((a for a, _ in scored), default=1)
    scored = [(0.6 * a / top + 0.4 * ranking.score(l, empty, buyer, now) / 100, l) for a, l in scored]
    scored.sort(key=lambda pair: (-pair[0], pair[1].id))
    return diversify(scored)


def diversify(scored, want=WANT, per_farmer=2, per_item=3):
    """Greedy re-rank. O(n)."""
    picked, farmers, items = [], Counter(), Counter()
    for _, listing in scored:
        key = item_key(listing)
        if farmers[listing.owner_id] >= per_farmer or items[key] >= per_item:
            continue
        picked.append(listing)
        farmers[listing.owner_id] += 1
        items[key] += 1
        if len(picked) == want:
            break
    categories = {l.category for l in picked}
    if len(categories) == 1 and len(picked) >= 3:
        other = next((l for _, l in scored if l.category not in categories), None)
        if other:
            picked[-1] = other
    return picked
```

### 9.3 Cold start (new buyer, no history)

```text
trending(listing) = 3 × unlocks_7d + 2 × saves_7d       (sliding 7-day window)
Try buyer's district → if < 8 results, add buyer's state → if still < 8, add all India.
If the buyer posted a requirement, its category gets the first 3 places.
```

```python
def cold_start(buyer):
    since = timezone.now() - timedelta(days=7)
    base = (Listing.objects.filter(status=Listing.Status.ACTIVE)
            .annotate(trend=3 * Count('unlocks', filter=Q(unlocks__created_at__gte=since), distinct=True)
                          + 2 * Count('saves', filter=Q(saves__created_at__gte=since), distinct=True))
            .order_by('-trend', '-created_at'))
    picked, seen = [], set()
    for area in (Q(district__iexact=buyer.district, state=buyer.state), Q(state=buyer.state), Q()):
        for listing in base.filter(area).exclude(id__in=seen)[:WANT]:
            picked.append(listing)
            seen.add(listing.id)
        if len(picked) >= WANT:
            break
    return picked[:WANT]
```

---

## 10. Algorithm 7 — Search suggestions (autocomplete trie)

> **Built** (`listings/suggest.py`, `GET /api/listings/suggest/?q=`, a suggestion list under the Explore and header search boxes). The trie with a stored top-K per node is as planned below. Differences: Explore categories (three languages) and states are suggested too; one line per crop under each prefix (`pya` → one Onion line); 10 kept per node and 6 shown; the whole text is tried first, then only the last word (`onion nas` → "onion Nashik"); a buyer's interests (Algorithm 5) come first instead of recent searches on the device; the counts come from one pass over the active listings, not a query per crop; each suggestion carries `kind`, `count` and the ready `query` (a category becomes the Explore filter). Full description and code: `docs/Search-Suggestions-Algorithm.md`. The plan below is kept for reference.

**Trie** = a tree where each edge is one letter. Every node keeps the **top 8 suggestions**
for that prefix, so answering is just "walk the letters of the prefix, return the stored list".

```text
            (root)
           /   |   \
          o    t    k
          |    |    |
          n    o    a
          |    |    |
          i    m    n → top: ["Onion (kanda)"]
          |    a
          o    t
          n    o → top: ["Tomato"]
```

Words inserted: every item + alias (pointing to the item label), varieties of active listings,
districts. **Weight** = number of active listings for it (+ buyer's own recent searches shown first
on the client).

```python
class TrieNode:
    __slots__ = ('children', 'top')

    def __init__(self):
        self.children = {}
        self.top = []            # [(weight, label)] sorted desc, max K


class Autocomplete:
    K = 8

    def __init__(self):
        self.root = TrieNode()

    def insert(self, word, label, weight):
        """O(len(word) × K)."""
        node = self.root
        for char in word:
            node = node.children.setdefault(char, TrieNode())
            entries = [e for e in node.top if e[1] != label] + [(weight, label)]
            entries.sort(key=lambda e: (-e[0], e[1]))
            node.top = entries[:self.K]

    def suggest(self, prefix):
        """O(len(prefix))."""
        node = self.root
        for char in prefix.lower():
            node = node.children.get(char)
            if node is None:
                return []
        return [label for _, label in node.top]


def build_autocomplete():
    """Rebuilt every 10 minutes per worker (a few thousand words → milliseconds)."""
    from django.db.models import Count
    from .models import Listing
    from .search import ALIAS, normalise
    tree = Autocomplete()
    active = Listing.objects.filter(status=Listing.Status.ACTIVE)
    for row in active.values('variety').annotate(n=Count('id')):
        for word in normalise(row['variety']):
            item = ALIAS.get(word)
            tree.insert(word, item.title() if item else row['variety'], row['n'])
    for alias, item in ALIAS.items():
        tree.insert(alias, item.title(), active.filter(variety__icontains=item).count())
    for row in active.values('district').annotate(n=Count('id')):
        if row['district']:
            tree.insert(row['district'].lower(), row['district'], row['n'])
    return tree
```

> Simpler alternative with the same speed class: keep a **sorted list** of words and use
> `bisect` (binary search) to find the prefix range in O(log n + k).
> The trie is chosen because it stores the top-K per prefix, so the answer is ready-made.

---

## 11. Algorithm 8 — When a search finds nothing

> **Built** (`listings/nothing_found.py`, inside `GET /api/listings/`; a notice on Explore; admin screen "Searched, Not Listed" at `GET /api/admin/search-gaps/`). Steps 1–4 are as planned below. Differences: when a category filter is on, that category is the related one; related listings are ranked as browsing (nearest first) because they do not contain the words; the requirement draft maps each crop to a requirement category (rice is its own, jowar goes to Others; unknown words become the variety) and a visitor keeps it through sign-in; instead of a `SearchLog` row per search, one `SearchGap` row per search text is counted, only for buyers and visitors, once per viewer per 10 minutes, not on page 2, and not when the crop is listed but hidden by filters; the report shows whether each crop has been listed since. Full description and code: `docs/No-Results-Algorithm.md`. The plan below is kept for reference.

```text
1. Spelling fix already applied (Algorithm 1). If the fixed query finds results → show
   "Showing results for tomato" (with "Search instead for tamato").
2. Still nothing → relax AND to OR: listings that match ANY term, ranked by Algorithm 2.
3. Still nothing → same category as the query's items (onion → vegetables), nearest first.
4. Always show the button "Post a Requirement" pre-filled with category + variety (Module 6),
   so farmers can come to the buyer.
5. Write a SearchLog row with results = 0 → admin report "Searches with no results"
   (= crops buyers want that nobody is selling).
```

---

## 12. Database changes

```python
# listings/models.py
class BoostRun(models.Model):
    """One purchased boost. Today only Listing.boosted_until exists, so history is lost."""
    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name='boost_runs')
    plan = models.CharField(max_length=20)
    hours = models.PositiveSmallIntegerField()
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField(db_index=True)
    shown = models.PositiveIntegerField(default=0)
    opened = models.PositiveIntegerField(default=0)
    unlocks = models.PositiveIntegerField(default=0)
    amount_paid = models.PositiveIntegerField(default=0)
    test_mode = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)


class SearchLog(models.Model):
    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    text = models.CharField(max_length=100)
    normalised = models.CharField(max_length=100, db_index=True)
    category = models.CharField(max_length=20, blank=True)
    district = models.CharField(max_length=60, blank=True)
    results = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)


# buyers/models.py
class BuyerInterest(models.Model):
    buyer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='interests')
    key = models.CharField(max_length=60)          # "item:onion" or "cat:vegetables"
    score = models.FloatField(default=0)
    updated_at = models.DateTimeField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=['buyer', 'key'], name='one_interest_per_key')]
```

`User` gets `keep_search_history = BooleanField(default=True)` for the "Clear / stop my history" setting.
SearchLog rows older than 90 days are deleted by a scheduled command.

---

## 13. API changes

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/api/listings/?q=&category=&delivery=&sort=best\|newest\|price-low\|price-high&page=` | anyone | Server search + ranking + sponsored slots. Each item gets `"sponsored": true/false`. Response adds `"correctedTo": "tomato"` when spelling was fixed and `"fallback": "or"\|"category"` when relaxed |
| GET | `/api/listings/suggest/?q=ka` | anyone | Up to 8 suggestions from the trie |
| GET | `/api/listings/sponsored/?category=` | anyone | Home "Sponsored" row, fair rotation (fixes P2) |
| POST | `/api/listings/<id>/view/?from=sponsored` | anyone | Existing view count + sponsored click count |
| GET | `/api/listings/<id>/boost-report/` | owner farmer | shown / opened / click rate / unlocks per boost |
| GET | `/api/buyers/recommendations/` | buyer | "Recommended for you" (8 cards, 1 sponsored) |
| DELETE | `/api/buyers/interests/` | buyer | Clear my history |
| GET | `/api/admin/search/top/` · `/api/admin/search/no-results/` | staff | Search reports |

---

## 14. Frontend changes

- `ExplorePage.jsx`: stop filtering in the browser; call `/api/listings/?q=…` (fixes P4).
  Typing uses **debounce 300 ms** and cancels the previous request with `AbortController`.
- Search box: suggestion dropdown (`/suggest/`), plus the buyer's last 5 searches from `localStorage`.
- "Showing results for **tomato** · Search instead for *tamato*" line.
- Zero results: similar listings + **Post a Requirement** button.
- `CropCard`: "Sponsored" label from `sponsored: true` (not from `boosted`).
- Buyer home: "Recommended for you" row; Sponsored row from `/sponsored/` (fixes P2).
- Farmer `MyListingCard` / Boost page: boost report numbers.
- Buyer settings: "Clear my search history" + on/off switch.

---

## 15. Complexity (speed) table

n = candidate listings (≤ 500), B = eligible boosts, L = word length, V = vocabulary size.

| Step | Time | Notes |
|---|---|---|
| Normalise + synonyms | O(tokens) | hash-map lookups |
| Spelling fix | O(trigrams × postings + 20 × L²) | only for unknown words |
| DB candidate filter | index scan on `(status, group, -created_at)` | capped at 500 |
| Scoring | O(n) | |
| Sorting | O(n log n) | ≈ 4,500 comparisons for 500 |
| Sponsored merge | O(n + B log B) | min-heap |
| Cached page | O(1) Redis GET | for 5 min per query/area |
| Interest update | O(1) | lazy decay |
| Top interests | O(k log K), k ≤ 50 | `heapq.nlargest` |
| Recommendations | O(m log m), m ≤ 300 | + O(m) diversity |
| Autocomplete | O(len(prefix)) | top-K stored in node |

Expected response time: under 50 ms uncached for 500 candidates, a few ms cached.

---

## 16. Edge cases & tests

| Case | Expected |
|---|---|
| No boosted listings | Slots filled by organic; no empty gaps |
| 1 farmer boosts 5 listings | Max 1 of them sponsored per page |
| Boost expires while list is cached | Next cache refresh (≤ 5 min) drops it; report counts stop |
| Boosted listing that does not match the search | Never shown in a sponsored slot |
| Guest buyer (no district) | Nearness = 0, tier = 2 for all; still fair rotation |
| `kanda`, `KANDA`, `कांदा`, `pyaj` | All return onion listings |
| `tamato` | Tomato results + "Showing results for tomato" |
| 3-letter typo `alo` | Not corrected (too short) → falls back to OR / category |
| Buyer clears history | `BuyerInterest` rows deleted → cold-start recommendations |
| Buyer turned history off | No `record()` calls, no SearchLog with buyer id |
| Page 2 after page 1 | No duplicates, no missing listings (merged list cached once) |
| Price sort | Price order kept; sponsored slots still present and labelled |
| 600 active matching listings | Top 500 newest are ranked; rest reachable by narrower search |

Unit tests: `levenshtein`, `Speller.fix`, `parse_query`, each points function, `interleave`
(fairness over 1,000 simulated page views: share of impressions ≈ share of hours paid),
`decayed`, `diversify`, `Autocomplete.suggest`. API tests for every endpoint in section 13.

---

## 17. Build phases

| Phase | Contents | Fixes |
|---|---|---|
| 1 | Server-side search, ranking (A2), sponsored slots (A3), `/sponsored/` home row, `BoostRun` | P1 P2 P3 P4 |
| 2 | Impression / click counting (A4), farmer boost report | P6 |
| 3 | `BuyerInterest` (A5), recommendations (A6), cold start, clear-history setting | P7 |
| 4 | Synonyms + speller (A1), autocomplete (A7), zero-result fallback (A8), `SearchLog` + admin reports | P5 |
