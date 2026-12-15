# KrushiSetu — "Recommended for you" Algorithm

**Status:** Algorithm 6 is built and tested (15 December 2026).
**Covers:** how the buyer's home page picks the listings in "Recommended for you" (or "Popular near you"), the ranking formula, the diversity rules, and the code that does it.
**Code:** `backend/buyers/recommend.py`, `buyers/views.py` (`RecommendationsView`), `buyers/urls.py`, `config/settings.py`; frontend `lib/recommend.js`, `i18n/interests.js` (`rec`), `pages/buyer/BuyerHomePage.jsx`.
**Builds on:** Algorithm 5, the buyer interest profile (`Buyer-Interest-Algorithm.md`), and Algorithm 2, the score out of 100 (`Boost-Search-Recommendation-Algorithm.md`, section 5). Design: the same document, section 9.

---

## 1. Summary

The buyer's home page has a new row of 8 listings, between Sponsored and Recent Listings.

- **A buyer we know something about** sees **"Recommended for you"**, with a subtitle such as *"Because you looked at Onion and Vegetables"*. The row shows listings of the crops and categories they showed interest in (Algorithm 5), best first.
- **A new buyer**, or one who turned learning off, sees **"Popular near you"**: the best listings near them by Algorithm 2's score.

The method is **content-based filtering** ("more of what this buyer showed interest in") plus a **greedy diversity pass**. It needs no machine learning and no training data, and it works from the first search.

```
affinity = items[crop] + 0.5 × categories[category]        then ÷ the best affinity  →  0..1
rec      = 0.6 × affinity + 0.4 × score ÷ 100               (score: Algorithm 2)
```

Then, walking down the list: at most **2 cards per farmer** and **3 per crop**. If every card is the same category, the last one makes room for another category. If there are too few cards, the row is **topped up** with popular listings near the buyer.

Four ideas run through the design:

| Idea | Where it shows |
|---|---|
| Interest decides *what*, quality and distance decide *which* | 60% affinity, 40% Algorithm 2 score: an onion buyer sees onions first, and the nearest, freshest, best-described onions first among them |
| One farmer or one crop must not take over the row | at most 2 cards per farmer, 3 per crop, plus a second category when there is one |
| The row is never empty while anything is listed | cold start and top-up use Algorithm 2 alone ("Popular near you") |
| Recommendations are not for sale | no Smart Boost bonus and no sponsored card in this row; paid listings already have the Sponsored row right above it |

---

## 2. Where it runs

```
Buyer home page  →  GET /api/buyer/recommendations/?limit=8          (signed-in buyers only)
                     │
                     ├─ top_interests(buyer)                           Algorithm 5: 3 crops, 2 categories
                     ├─ by_interest(): pool, affinity, rec, sort        sections 3–4
                     ├─ diversify() + mix_categories()                  section 5
                     ├─ popular() top-up / cold start                   section 6
                     └─ serialize each listing + "because"
```

The response:

```json
{
  "results": [
    { "id": 117, "category": "vegetables", "variety": "Red Onion", "...": "...", "sponsored": false, "because": "item:onion" },
    { "id": 119, "category": "vegetables", "variety": "Tomato",    "...": "...", "sponsored": false, "because": "cat:vegetables" },
    { "id": 120, "category": "wheat",      "variety": "Lokwan",    "...": "...", "sponsored": false, "because": "popular" }
  ],
  "basedOn": { "items": ["onion"], "categories": ["vegetables"] }
}
```

- Each result is the normal listing (`ListingSerializer`) plus **`because`**: why it is in the row. That is `item:<crop>` (one of the buyer's crops), `cat:<category>` (one of the buyer's categories) or `popular` (top-up / cold start).
- **`basedOn`** lists the interests that actually produced cards, in order. The page uses it for the subtitle. When it is empty, the row is titled "Popular near you".
- `limit` is 1–24 (default 8). A value that is not a number falls back to 8.
- Guests get `401` and farmers `403`.

---

## 3. The candidate pool

```python
def candidates(buyer):
    unlocked = ContactUnlock.objects.filter(buyer=buyer, listing__isnull=False).values('listing_id')
    listings = Listing.objects.filter(status=Listing.Status.ACTIVE).exclude(owner=buyer).exclude(id__in=unlocked)
    return with_details(boosted_first(listings))
```

- **Active listings only.** Sold, hidden, rejected and deleted listings never appear.
- **Not already unlocked by this buyer.** They already have that farmer's number for that listing, so recommending it again wastes a place.
- **Not the buyer's own.** Buyers do not list crops today, but the rule keeps it safe.
- `with_details` loads the seller and photos in the same few queries as Explore, so the cards are complete.

For interest-based results the pool is narrowed further to the buyer's categories:

```python
wanted = set(groups) | {ITEM_GROUP[item] for item in items if item in ITEM_GROUP}
pool = candidates(buyer).filter(Q(group__in=wanted) | Q(category__in=wanted))
```

`group` is the Explore category stored on each listing (`wheat` → `grains`). `category__in` catches cotton and sugarcane, which are their own category. Narrowing in the database means the 500-listing cap of Algorithm 2 is spent on relevant listings.

---

## 4. Ranking: affinity + score

### 4.1 Affinity: how much the buyer wants this crop

```python
item = item_key(listing.category, listing.variety)          # ('vegetables', 'Nashik Red Onion') -> 'onion'
group = group_of(listing.category)                           # 'vegetables'
affinity = items.get(item, 0) + 0.5 * groups.get(group, 0)
```

`items` and `groups` are the buyer's current (decayed) interest values from `top_interests()`. A listing of one of their crops gets that crop's value plus half its category's value. A listing that only shares the category gets the half. Listings with affinity 0 are dropped.

Affinity is then divided by the best affinity in the pool, so the favourite crop is 1.0 and everything else is a fraction of it. That keeps the formula the same for a buyer with 3 points and one with 300.

### 4.2 Score: which listing of that crop

`score` is Algorithm 2's score out of 100 with an empty query: MATCH is 40 for everyone; NEAR is 20 for the same district and 10 for the same state; FRESH, QUALITY and POPULAR are as in Explore. It answers "which onion listing is best *for this buyer*": the near, fresh, well-photographed one that other buyers saved.

### 4.3 Combining them

```python
rec = 0.6 * affinity / best + 0.4 * listing.score / 100       # RECOMMEND_INTEREST_WEIGHT = 0.6
```

Sorted by `rec` (highest first), with the newer listing first on a tie.

**Worked example.** Buyer: onion 8, vegetables 4. Listings:

| Listing | Affinity | ÷ best (10) | Score | rec |
|---|---|---|---|---|
| Red Onion, far away (Indore) | 8 + 0.5 × 4 = 10 | 1.00 | 60 | 0.6 + 0.24 = **0.84** |
| Tomato, same state | 0 + 0.5 × 4 = 2 | 0.20 | 70 | 0.12 + 0.28 = **0.40** |
| Lokwan Wheat, same district | 0 (not an interest) | — | 80 | not in this list; may come back as a `popular` top-up |

The far-away onion still beats a near tomato. Interest decides the crop. Among onions, the nearer and better listing wins (`test_among_the_same_crop_the_better_listing_wins`).

**Why 60/40.** With 0.6 on interest, a listing of the favourite crop (affinity 1.0) beats a category-only listing (typically 0.2) even when that listing has a perfect score: 0.6 > 0.12 + 0.4. Within one crop, the affinity is the same, so the score alone orders them.

---

## 5. Diversity: a greedy re-rank

A pure ranking would often fill the row with 8 listings from the one big onion farmer. Two passes stop that.

### 5.1 Per farmer and per crop

```python
for pick in ranked:
    if len(picked) >= want:
        break
    if farmers[pick.listing.owner_id] >= 2 or crops[pick.item] >= 3:
        continue
    picked.append(pick); farmers[...] += 1; crops[...] += 1
```

- A walk down the ranked list, O(n), with two counters (`collections.Counter`).
- A card is skipped when its farmer already has **2** cards (`RECOMMEND_PER_FARMER`) or its crop already has **3** (`RECOMMEND_PER_ITEM`).
- Greedy is enough here: the list is already sorted best-first, so each place gets the best card that still keeps the row varied.

### 5.2 A second category

```python
if len(picked) >= 3 and all cards are one category:
    replace the last card with the best-ranked card of another category (within the farmer limit)
```

A buyer interested in vegetables and, a little, in grains would otherwise see 8 vegetables. The last place goes to their best grains listing instead (`test_one_long_category_makes_room_for_another`). This only happens when the buyer has an interest in another category: the pool contains only their categories, so nothing unrelated is pushed in.

---

## 6. Cold start and top-up: "Popular near you"

```python
def popular(buyer, exclude=()):
    pool = candidates(buyer).exclude(id__in=list(exclude))
    return sorted by Algorithm 2 score (empty query), best first, each marked 'popular'
```

This is used in two cases:

- **Cold start:** `top_interests()` is empty, because the buyer is new, everything has faded below the minimum, or learning is off. The whole row is popular listings.
- **Top-up:** there were fewer than 8 interest-based cards (few listings of their crops, or the diversity limits). The rest of the row is filled from popular listings, skipping those already shown and keeping the same farmer/crop limits.

Algorithm 2's NEAR points give the buyer's district first, then their state, then the rest of India (`test_cold_start_prefers_the_buyers_district_then_state`). FRESH, QUALITY and POPULAR (saves and unlocks in the last 30 days) order listings within each area.

**Different from the design (section 9.3).** The plan used a separate 7-day "trending" query and tried district, then state, then India in three steps. The built version reuses Algorithm 2: one scoring pass gives the same preference (district 20 > state 10 > elsewhere 0) and also rewards fresh and complete listings. The plan's "requirement category first" rule is not needed either: a posted requirement already adds 8 points to the buyer's interests (Algorithm 5), so it shows up through the normal path.

---

## 7. Other design decisions

| Decision | Why |
|---|---|
| **No Smart Boost in this row** (the design had one sponsored card at place 3) | The home page already shows the Sponsored row right above. Keeping recommendations unpaid makes them trustworthy, and boosted listings are not counted as "shown" here (Algorithm 4 counts only sponsored cards). `sponsored` is always `false` in this row (`test_boosted_listings_get_no_bonus_and_are_not_marked_sponsored`). |
| **Row placed after Sponsored, before Recent** | Farmers who paid for the Sponsored row keep their place near the top. |
| **Computed on each request, no cache** | It costs 5 small queries for cold start (interests, pool, saves count, unlocks count, photos) and 9 with interests and a top-up (a second pool), measured on the dev database. Interests change with every search, so a cached row would lag behind the buyer. |
| **Opening a recommended card is an ordinary open** | It sends no `from: 'sponsored'`. It still adds 2 interest points through Algorithm 5, so the row keeps learning. |
| **Feedback loop kept in check** | Opening recommendations strengthens the same interests. The diversity limits, the second-category rule, the popular top-up and the 14-day decay keep the row from narrowing to one crop forever. |

---

## 8. Frontend

`BuyerHomePage.jsx` shows the row when there is at least one card:

- **Title:** "Recommended for you" when `basedOn` has anything, otherwise "Popular near you".
- **Subtitle:** "Because you looked at Onion and Vegetables" (up to 3 names, in the buyer's language), or "Fresh, well-rated listings near you."
- **Cards:** the normal `CropCard`s (save, call, WhatsApp, open), 4 per line on desktop, 2 on tablets, 1 on phones.

`lib/recommend.js`:

```js
const { cards, basedOn, ready } = useRecommendations(account, 8)
```

The data loads again when the account changes, and the request is cancelled when the page is left. On an error the row is simply hidden. The text is in `i18n/interests.js` under `rec`, in English, Hindi and Marathi:

| | English | Hindi | Marathi |
|---|---|---|---|
| title | Recommended for you | आपके लिए सुझाव | तुमच्यासाठी सुचवलेले |
| subtitle | Because you looked at Onion and Vegetables | क्योंकि आपने प्याज़ और सब्ज़ियाँ देखे | कारण तुम्ही कांदा आणि भाजीपाला पाहिले |
| cold start | Popular near you | आपके पास लोकप्रिय | तुमच्या जवळ लोकप्रिय |

---

## 9. Settings

In `backend/config/settings.py`:

| Setting | Value | Meaning |
|---|---|---|
| `RECOMMEND_SIZE` | 8 | cards in the row (the endpoint's default `limit`) |
| `RECOMMEND_PER_FARMER` | 2 | at most this many cards from one farmer |
| `RECOMMEND_PER_ITEM` | 3 | at most this many cards of one crop |
| `RECOMMEND_INTEREST_WEIGHT` | 0.6 | rec = 0.6 × affinity + 0.4 × score |

The interest settings (half-life, points, minimum) are those of Algorithm 5.

---

## 10. Data structures, algorithms and cost

| Step | Technique | Cost |
|---|---|---|
| Interests | `top_interests`: decay + `heapq.nlargest` over ≤ 50 rows | O(50 log 3) |
| Pool | one indexed query (`status`, `group`), excludes by subquery | 1 query, ≤ 500 rows |
| Score | Algorithm 2 (`score_listings`): grouped counts for saves and unlocks | 2 queries + photo prefetch, O(n) |
| Affinity and crop | hash-map lookups (`items`, `groups`, `ALIAS` in `item_key`) | O(1) per listing |
| Sort | Python `sorted` (Timsort) | O(n log n) |
| Diversity | greedy walk with two `Counter`s | O(n) |
| Second category | one scan for the first card of another category | O(n) |
| Top-up | the same scoring pass on the rest of the active listings | O(m log m), m ≤ 500 |

Here n ≤ 500, so a whole request takes a few milliseconds of Python plus 5 database queries (cold start) or 9 (interests, then a top-up), measured on the dev database.

---

## 11. Edge cases

| Case | What happens |
|---|---|
| New buyer, or learning off | "Popular near you" |
| Interests, but none of those crops are listed | top-up fills the whole row with popular listings; the title is "Popular near you" because `basedOn` is empty |
| Only 2 matching listings | 2 interest cards, then 6 popular ones |
| One farmer lists 10 onions | at most 2 of them in the row |
| All matches are onions | at most 3 onions; the rest is other vegetables or popular listings |
| Listing already unlocked by this buyer | not recommended |
| Sold / hidden / deleted listing | not recommended |
| Boosted listing | can appear (on its own merits), without the bonus and without the Sponsored badge |
| Nothing listed at all | empty `results`; the row is hidden |
| Guest / farmer | `401` / `403`; the row exists only on the buyer's home page |

---

## 12. Tests

`backend/buyers/tests/test_recommend.py`, 10 tests:

| Test | Checks |
|---|---|
| `test_interest_crop_first_then_its_category_then_popular` | a far-away onion beats a nearer tomato, which beats the not-interesting wheat; `because` and `basedOn` |
| `test_among_the_same_crop_the_better_listing_wins` | near, well-described onion before far onion |
| `test_at_most_two_per_farmer_and_three_per_crop` | 7 onions from 2 farmers + 3 potatoes → 3 onions, 3 potatoes, ≤ 2 per farmer |
| `test_one_long_category_makes_room_for_another` | 4 vegetables → the last place goes to the grains listing |
| `test_boosted_listings_get_no_bonus_and_are_not_marked_sponsored` | a near plain onion beats a far boosted one; `sponsored` is false |
| `test_skips_unlocked_and_inactive_listings` | unlocked and sold listings are left out |
| `test_cold_start_prefers_the_buyers_district_then_state` | district, then state, then another state; all `popular` |
| `test_personalisation_off_gives_only_popular_listings` | |
| `test_nothing_listed_gives_an_empty_row` | |
| `test_endpoint` | 401 for guests, 403 for farmers, `limit`, `because`, `basedOn`, bad `limit` |

**Browser check** (Playwright, real backend, Postgres and Redis; temporary accounts and listings deleted afterwards), 15/15 passing:

- A new buyer sees "Popular near you", with the cards in the API order.
- After searching "kanda" and opening an onion, the buyer sees "Recommended for you — Because you looked at Onion and Vegetables". Both onions come first, then vegetables, then popular listings.
- The row has at most 2 cards per farmer and 3 onions, and nothing is marked sponsored.
- Opening a recommended card sends no `from=sponsored`.
- The Hindi and Marathi titles and subtitles are correct.
- At 360 px wide there is no sideways scroll.
- With learning off, the row is back to "Popular near you".
- There are no page errors.

---

## 13. Source — `backend/buyers/recommend.py`

```python
from collections import Counter
from dataclasses import dataclass

from django.conf import settings
from django.db.models import Q

from listings.models import Listing
from listings.ranking import score_listings
from listings.search import item_key, parse_query

from .interests import ITEM_GROUP, group_of, top_interests
from .models import ContactUnlock


@dataclass
class Pick:
    rec: float
    listing: Listing
    item: str
    because: str  # 'item:onion' | 'cat:vegetables' | 'popular'


def candidates(buyer):
    """Active listings the buyer may still want to contact: not their own, not already unlocked."""
    from listings.views import boosted_first, with_details  # listings.views imports buyers.interests

    unlocked = ContactUnlock.objects.filter(buyer=buyer, listing__isnull=False).values('listing_id')
    listings = Listing.objects.filter(status=Listing.Status.ACTIVE).exclude(owner=buyer).exclude(id__in=unlocked)
    return with_details(boosted_first(listings))


def by_interest(buyer, items, groups):
    """Listings of the buyer's crops and categories, best recommendation first. O(n log n), n <= 500."""
    wanted = set(groups) | {ITEM_GROUP[item] for item in items if item in ITEM_GROUP}
    pool = candidates(buyer).filter(Q(group__in=wanted) | Q(category__in=wanted))
    found = []
    for listing in score_listings(pool, parse_query(''), buyer):
        item = item_key(listing.category, listing.variety)
        group = group_of(listing.category)
        affinity = items.get(item, 0) + 0.5 * groups.get(group, 0)
        if affinity > 0:
            because = f'item:{item}' if item in items else f'cat:{group}'
            found.append((affinity, listing, item, because))
    best = max((affinity for affinity, *_ in found), default=1)
    weight = settings.RECOMMEND_INTEREST_WEIGHT
    picks = [Pick(weight * affinity / best + (1 - weight) * listing.score / 100, listing, item, because)
             for affinity, listing, item, because in found]
    return sorted(picks, key=lambda pick: (-pick.rec, -pick.listing.id))


def popular(buyer, exclude=()):
    """The best listings for this buyer without any interests: Algorithm 2 alone (near, fresh, quality, popular)."""
    pool = candidates(buyer).exclude(id__in=list(exclude))
    picks = [Pick(listing.score / 100, listing, item_key(listing.category, listing.variety), 'popular')
             for listing in score_listings(pool, parse_query(''), buyer)]
    return sorted(picks, key=lambda pick: (-pick.rec, -pick.listing.id))


def diversify(ranked, want, picked=None):
    """Greedy re-rank, O(n): take a card only while its farmer has fewer than RECOMMEND_PER_FARMER
    cards and its crop fewer than RECOMMEND_PER_ITEM. Appends to `picked`."""
    picked = list(picked or [])
    farmers = Counter(pick.listing.owner_id for pick in picked)
    crops = Counter(pick.item for pick in picked)
    for pick in ranked:
        if len(picked) >= want:
            break
        if farmers[pick.listing.owner_id] >= settings.RECOMMEND_PER_FARMER or crops[pick.item] >= settings.RECOMMEND_PER_ITEM:
            continue
        picked.append(pick)
        farmers[pick.listing.owner_id] += 1
        crops[pick.item] += 1
    return picked


def mix_categories(picked, ranked):
    """If 3+ cards are all one category, the last card makes room for the best card of another category."""
    if len(picked) < 3 or len({group_of(pick.listing.category) for pick in picked}) > 1:
        return picked
    only = group_of(picked[0].listing.category)
    farmers = Counter(pick.listing.owner_id for pick in picked[:-1])
    other = next((pick for pick in ranked if group_of(pick.listing.category) != only
                  and farmers[pick.listing.owner_id] < settings.RECOMMEND_PER_FARMER), None)
    return picked[:-1] + [other] if other else picked


def recommend(buyer, want=None):
    """[Pick] for the buyer's home page, best first: interest-based, then topped up with popular listings."""
    want = want or settings.RECOMMEND_SIZE
    items, groups = top_interests(buyer)
    picked = []
    if items or groups:
        ranked = by_interest(buyer, items, groups)
        picked = mix_categories(diversify(ranked, want), ranked)
    if len(picked) < want:
        picked = diversify(popular(buyer, exclude=[pick.listing.id for pick in picked]), want, picked)
    return picked


def based_on(picks):
    """The interests that actually produced cards, for the row's subtitle."""
    reasons = [pick.because for pick in picks]
    keys = lambda prefix: list(dict.fromkeys(reason.split(':', 1)[1] for reason in reasons if reason.startswith(prefix)))
    return {'items': keys('item:'), 'categories': keys('cat:')}
```
