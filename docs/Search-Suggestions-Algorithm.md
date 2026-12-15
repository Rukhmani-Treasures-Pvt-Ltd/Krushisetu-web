# KrushiSetu — Search Suggestions Algorithm

**Status:** Algorithm 7 is built and tested (15 December 2026).
**Covers:** the suggestions that appear under the search boxes while a buyer types: the trie that answers them, what is in it, how they are ordered, and how the boxes use them.
**Code:** `backend/listings/suggest.py`, `listings/views.py` (`SuggestView`), `listings/urls.py`, `config/settings.py` (throttle); frontend `lib/suggest.js`, `components/SuggestInput.jsx`, `i18n/suggest.js`, `pages/ExplorePage.jsx`, `components/Header.jsx`.
**Builds on:** Algorithm 1 (the crop names, categories and word normalising in `listings/search.py`) and Algorithm 5 (the buyer's interests). Design: `Boost-Search-Recommendation-Algorithm.md`, section 10.

---

## 1. Summary

When a buyer types in the Explore search box or the search box in the header, a list opens under it:

```
 🔍 kan
 ┌──────────────────────────────────────────────┐
 │ 🌱 Kanda                    Onion · 12 listings │
 │ 🌱 Kapas                    Cotton · 3 listings │
 └──────────────────────────────────────────────┘
```

It suggests every word the search understands:

| Kind | Examples | Picking it |
|---|---|---|
| **Crop**, in any spelling | `kanda`, `pyaj`, `प्याज`, `कांदा`, `onion`, `lady finger` | searches for that word (all spellings of the crop are found, Algorithm 1) |
| **Category** | `vegetables`, `सब्ज़ियाँ`, `भाजीपाला`, `grains` | opens that Explore category |
| **Place** | `Nashik`, `Pune`, `Maharashtra` (from active listings) | searches for it (listings in that place) |
| **Variety word** | `lokwan`, `sharbati` (from active listings) | searches for it |

Each suggestion shows how many active listings it finds, so a buyer does not search for something nobody sells. The crop's name is shown in the buyer's language next to the local spelling ("Kanda — Onion", "प्याज — प्याज़").

**The data structure is a trie** (prefix tree). Every node stores its best 10 suggestions, so answering is a walk of `len(prefix)` steps, about **4 µs**, however many words there are.

Four ideas run through the design:

| Idea | Where it shows |
|---|---|
| Suggest only what search understands | the words come from Algorithm 1's own lists and from active listings |
| Most useful first | ordered by the number of active listings; crops with none still appear, last |
| One line per thing | `pya` → one Onion line, not pyaj, pyaz and pyaaz |
| Fast enough for every key press | answers are pre-computed per prefix; the trie lives in memory and is rebuilt every 10 minutes |

---

## 2. Where it runs

```
key press ──(150 ms pause)──►  GET /api/listings/suggest/?q=<what is in the box>
                                    │
                                    ├─ normalise the text (Algorithm 1)
                                    ├─ current_trie()          built once per worker, rebuilt every 10 min
                                    ├─ trie.find(whole text), or the last word only
                                    ├─ buyer's interests first (Algorithm 5, signed-in buyers)
                                    └─ up to 6 suggestions
```

Response:

```json
{
  "suggestions": [
    { "kind": "crop",     "key": "onion",      "text": "kanda",      "count": 12, "query": "kanda" },
    { "kind": "category", "key": "vegetables", "text": "vegetables", "count": 40, "query": "", "category": "vegetables" },
    { "kind": "place",    "key": "nashik",     "text": "Nashik",     "count": 7,  "query": "onion Nashik" }
  ]
}
```

| Field | Meaning |
|---|---|
| `kind` | `crop`, `category`, `place` or `word` |
| `key` | the crop (`onion`), Explore category (`vegetables`), place or word |
| `text` | the completed word, as it goes into the box |
| `count` | active listings it finds |
| `query` | the whole new search text (earlier words + the completed word); for a category, the words that stay in the box |
| `category` | only for categories: the Explore filter to turn on |

Anyone can call it, guests included. It is limited to **1200 requests per hour per IP** (`listing_suggest`), which is plenty for typing. When the limit is reached, the list just doesn't open and search still works. The text is cut to 60 characters.

---

## 3. The trie

### 3.1 Structure

```
                    (root)
              ┌───────┼────────┐
              k       o        p
              │       │        │
              a       n        y
          ┌───┴───┐   │        │
          n       p   i        a  → top: [Onion "pyaj"]
          │       │   │      ┌─┴─┐
          d       a   o      j   z ...
          │       │   │
          a       s   n  → top: [Onion "onion"]
   top: [Onion "kanda"]   top at "ka": [Onion "kanda", Cotton "kapas"]
```

```python
class TrieNode:
    __slots__ = ('children', 'top')

    def __init__(self):
        self.children = {}   # next character -> node
        self.top = []        # best KEEP (10) suggestions for this prefix, best first
```

`__slots__` keeps each node small. The dev database has 195 words and 789 nodes.

### 3.2 Insert: O(len(word) × K)

```python
def insert(self, word, suggestion):
    node = self.root
    for char in word:
        node = node.children.get(char) or new node
        self._offer(node, suggestion)

def _offer(self, node, suggestion):
    if (suggestion.kind, suggestion.key) already in node.top:
        return                                    # one line per crop / category / place
    node.top.append(suggestion)
    node.top.sort(key=rank)
    del node.top[KEEP:]
```

The suggestion is offered to **every prefix** of the word, so each node already holds the answer for that prefix. The sort is over at most 11 items.

### 3.3 Find: O(len(prefix))

```python
def find(self, prefix):
    node = self.root
    for char in prefix:
        node = node.children.get(char)
        if node is None:
            return []
    return node.top
```

One dictionary lookup per character, then the ready-made list. Measured: **4 µs** per call.

### 3.4 Why a trie

| Option | Cost per key press | Problem |
|---|---|---|
| `LIKE 'kan%'` in the database | a query per key press | load on the database; no Hindi/Marathi spellings unless stored |
| Sorted list + binary search (`bisect`) | O(log n + matches) | finds the matching words, but must then count and sort them on every key press |
| **Trie with top-K per node** | O(len(prefix)) | uses more memory (one small list per node). With a few thousand words that is well under a megabyte |

The trie was chosen because the answer, with its order, is ready-made at the node.

### 3.5 Characters and languages

Words are normalised exactly as search normalises them (`normalise()`: NFKC, lower case, punctuation → space). A Devanagari word is a sequence of code points, so `प्या` is a prefix of `प्याज` just as `kan` is of `kanda`. Hindi, Marathi and English share one trie.

---

## 4. What is in the trie

`build()` makes one pass over the active listings to count, then inserts:

| Source | Words | Suggestion |
|---|---|---|
| `SYNONYMS` (Algorithm 1) | every crop and every spelling: `onion`, `kanda`, `pyaj`, `प्याज`, `कांदा`, `lady finger`… | `crop`, key = the crop, count = active listings of that crop (`item_key`) |
| `CATEGORY_LABELS` | the Explore categories' names in English, Hindi, Marathi: `vegetables`, `सब्ज़ियाँ`, `भाजीपाला`… | `category`, count = active listings in it |
| active listings | `district` and `state` | `place`, shown with a capital (`pune` → `Pune`), count = listings there |
| active listings | other words in `variety` (3+ letters, not numbers, not already a crop/category/place word) | `word`, count = listings with that word |

Notes:

- **Only Explore categories** (grains, vegetables, fruits, pulses, oilseeds, spices, flowers) are category suggestions, because picking one turns on that filter. Rice, wheat, maize, cotton and sugarcane are crops, so they are suggested as crops.
- **Crops with no listings are still suggested** (count 0, shown as "No listings yet"). The buyer learns the word and can post a requirement. They come after everything that has listings.
- Sold, hidden and deleted listings are not counted.

### 4.1 Ordering

```python
rank = (-count, kind order, length, text)       # kind order: crop, category, place, word
```

More listings first. On a tie, crops come before categories, places and other words, then the shorter word, then alphabetical.

### 4.2 One line per thing

The first spelling inserted for a crop stays at each node, and later spellings of the same crop are skipped there. Crops are inserted with their English name first, then the list order of `SYNONYMS`:

| Typed | Node holds | Shown |
|---|---|---|
| `o` | onion, onions… | **Onion** ("onion") |
| `pya` | pyaj, pyaz, pyaaz | **Pyaj** (Onion) |
| `pyaa` | pyaaz | **Pyaaz** (Onion) |
| `onions` | onions | **Onions** (Onion) |

### 4.3 Rebuilding

```python
def current_trie():
    if no trie yet, or it is older than 10 minutes:
        build a new one
    return it
```

This is the same pattern as Algorithm 1's spelling index. Each worker process keeps its own trie and rebuilds it on the first request after 10 minutes. A build takes about **13 ms** on the dev database (one query plus inserting the words). A new listing's words and counts therefore appear within 10 minutes. The search itself is always current.

---

## 5. Answering: `suggest(typed, interests)`

```python
words = normalise(typed)[:8]
found = trie.find(' '.join(words))                  # 1. the whole text: "lady f" -> lady finger
if not found and len(words) > 1:
    before, found = words[:-1], trie.find(words[-1])  # 2. only the last word: "onion nas" -> "onion nashik"
if interests:
    move the buyer's crops and categories to the top (stable sort)
return the first 6, each with its `query`
```

1. **The whole text first**, so two-word names complete: `lady f` → `lady finger`, `patta g` → `patta gobi`.
2. **Then the last word.** The earlier words stay: `onion nas` → `onion Nashik`, `red veg` → category Vegetables with `red` left in the box.
3. **The buyer's interests** (Algorithm 5, signed-in buyers with personalisation on): suggestions for crops and categories they are interested in move to the top, strongest first, and the rest keep their order. A buyer who buys pomegranates sees *Pomegranate* before *Potato* after typing `po`. This re-orders only the 10 stored at that node, which costs one small query (their ≤ 50 interest rows) per request.

Nothing typed, or only punctuation, gives an empty list. Text the trie does not know gives an empty list too, and the box closes it.

---

## 6. Frontend

### 6.1 `SuggestInput` (combobox)

The Explore box and the header box both use `components/SuggestInput.jsx`, an `<input>` plus a list under the whole search bar. It follows the WAI-ARIA combobox pattern:

| | |
|---|---|
| input | `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, `aria-activedescendant` |
| list | `role="listbox"`, labelled "Suggestions"; each line `role="option"` with `aria-selected` |
| ↓ / ↑ | move through the suggestions; past the last one goes back to the typed text |
| Enter | picks the marked suggestion; with none marked, the form submits as before |
| Escape | closes the list |
| mouse | `mousedown` picks, so the box does not lose focus (and close the list) first |
| leaving the box | closes the list |

Each line shows an icon by kind, the suggestion with the typed part in **bold**, and a hint: the crop's name in the buyer's language when it differs from the spelling, "Category" or "Place", and "12 listings" or "No listings yet". Text is in `i18n/suggest.js` (English, Hindi, Marathi).

### 6.2 `useSuggestions(text)`

```js
const suggestions = useSuggestions(open ? typed : '')
```

- It waits **150 ms** after the last key press, and a newer key press cancels the older request (`AbortController`).
- While the next answer loads, the previous list stays, so the list does not flicker on every key.
- Errors (including the rate limit) mean no list. Search still works.
- It is signed in when the user is, so a buyer's interests count.

### 6.3 What picking does

| Box | Crop / place / word | Category |
|---|---|---|
| Explore | the box and `?q=` become `query`; results update at once | `?category=` is set, `?q=` keeps the other words (or is removed) |
| Header | goes to `/explore?q=<query>` | goes to `/explore?category=<key>` |

---

## 7. Data structures, algorithms and cost

| Part | Technique | Cost |
|---|---|---|
| Lookup | trie walk, top-K stored per node | O(len(prefix)); 4 µs measured |
| Insert | offer to each prefix node, sort ≤ 11 | O(len(word) × K) |
| Build | one DB query over active listings + all inserts | O(L + W × len × K); 13 ms on dev data |
| Counts | `collections.Counter` per crop/category/place/word | O(L) |
| Crop of a listing | `item_key` (hash map `ALIAS`) | O(words in variety) |
| One line per thing | identity check in a ≤ 10 list | O(K) |
| Interests first | stable sort of ≤ 10 by interest value | O(K log K) + 1 small query |
| Requests | 150 ms pause + cancel on the client; 1200/hour per IP on the server | |

Memory: one node per distinct prefix, each with a list of at most 10 small frozen dataclasses. The suggestion objects are shared between nodes, not copied.

---

## 8. Edge cases

| Case | What happens |
|---|---|
| Nothing typed / only spaces or punctuation | no request is sent; empty list |
| Unknown text (`zzqq`) | empty list; the box closes it |
| Typo (`tamto`) | no suggestion (a prefix tree completes, it does not correct). The search itself still fixes the spelling (Algorithm 1) |
| `onion nas` | the whole text matches nothing, so `nas` is completed: "Onion Nashik" |
| Category typed after other words (`red veg`) | filter Vegetables, `red` stays in the box |
| Crop with no listings | suggested last, "No listings yet" |
| Same crop in many spellings | one line per prefix (section 4.2) |
| New listing | its words and counts appear within 10 minutes (next rebuild) |
| Guest | suggestions without the interest re-order |
| Learning turned off | suggestions without the interest re-order |
| Rate limit reached | `429`; the list stays closed; searching still works |
| Very long text | cut to 60 characters, at most 8 words |

---

## 9. Tests

`backend/listings/tests/test_suggest.py`, 13 tests:

| Test | Checks |
|---|---|
| `TrieTests` (3) | every prefix finds the word and unknown prefixes find nothing; more listings first and only the best K are kept; one line per crop (first spelling stays) |
| `test_local_and_hindi_names_suggest_the_crop_with_its_listings` | `kan` → kanda (3, the sold onion not counted), `प्या` → प्याज, `geh` → gehu |
| `test_crops_with_listings_come_before_crops_without` | `o` → onion before okra |
| `test_two_word_names_and_completing_the_last_word` | `lady f` → lady finger; `onion nas` → "onion Nashik" |
| `test_places_are_shown_with_a_capital_and_counted` | Nashik 4, Maharashtra 5 |
| `test_a_category_becomes_the_explore_filter` | `veg`, `सब्ज़ि` → vegetables; `red veg` keeps `red` |
| `test_variety_words_are_suggested_but_not_short_words_or_numbers` | `lok` → lokwan (2); `147` → nothing |
| `test_nothing_typed_or_nothing_known` | |
| `test_a_buyers_own_crops_come_first` | `po`: potato, but pomegranate first for a pomegranate buyer |
| `test_the_trie_is_kept_until_it_is_rebuilt` | counts change only after a rebuild |
| `test_endpoint` | shape, empty `q`, very long `q`, a signed-in buyer's interests |

**Browser check** (Playwright, real backend and Postgres; temporary accounts and listings deleted afterwards), 17/17 passing:

- `kan` → "Kanda — Onion · 1 listing", with "Kan" in bold.
- `aria-expanded` and the list label are correct.
- ↓ marks the first option and Enter picks it, so the box and URL say `kanda`, the onion is found and the list closes.
- `veg` → "Vegetables — Category"; clicking it turns on the category filter.
- `onion nas` → "Onion Nashik — Place".
- Escape closes the list; unknown text shows no list.
- A guest in Hindi gets `प्या` → "प्याज — प्याज़ · 1 लिस्टिंग".
- In the header box, `sugt` → the variety word, which opens Explore with both listings.
- At 360 px the list fits inside the screen.
- There are no page errors.

---

## 10. Differences from the design (section 10)

| Design | Built |
|---|---|
| Words: items + aliases, varieties, districts | the same, plus Explore categories in three languages and states; variety words that are already crop/category/place words are not repeated |
| Labels like "Onion (kanda)" | each suggestion carries `kind`, `key`, `count` and the ready `query`; the app writes the label in the buyer's language |
| Top 8 per node | 10 kept per node, 6 shown, so the interest re-order has a few spare to choose from |
| Only the whole text as prefix | whole text first, then the last word (multi-word searches) |
| "buyer's own recent searches first, on the client" | the buyer's **interests** (Algorithm 5) come first, on the server. A recent-searches list on the device was left out for now |
| `active.filter(variety__icontains=item).count()` per alias (a query per crop) | one pass over the active listings counts everything (`Counter`), so a build is a single query |

---

## 11. Source — `backend/listings/suggest.py`

```python
import time
from collections import Counter
from dataclasses import dataclass

from .search import CATEGORY_LABELS, MAX_WORDS, SYNONYMS, _norm, item_key, normalise

KEEP = 10  # suggestions stored per trie node
SHOW = 6   # suggestions returned
KINDS = ('crop', 'category', 'place', 'word')  # tie-break order
MIN_WORD = 3  # shorter variety words are not suggested


@dataclass(frozen=True)
class Suggestion:
    kind: str   # crop | category | place | word
    key: str    # 'onion', 'vegetables', 'nashik', 'lokwan'
    text: str   # what goes in the search box: 'kanda', 'vegetables', 'Nashik', 'lokwan'
    count: int  # active listings it finds

    @property
    def rank(self):
        """Most listings first; then crops before categories, places and other words; then shorter."""
        return (-self.count, KINDS.index(self.kind), len(self.text), self.text)


class TrieNode:
    __slots__ = ('children', 'top')

    def __init__(self):
        self.children = {}
        self.top = []  # best KEEP suggestions for this prefix, best first


class Trie:
    def __init__(self, keep=KEEP):
        self.root = TrieNode()
        self.keep = keep
        self.words = 0
        self.nodes = 1

    def insert(self, word, suggestion):
        """Adds `suggestion` to every prefix of `word`. O(len(word) x KEEP)."""
        node = self.root
        for char in word:
            child = node.children.get(char)
            if child is None:
                child = node.children[char] = TrieNode()
                self.nodes += 1
            node = child
            self._offer(node, suggestion)
        self.words += 1

    def _offer(self, node, suggestion):
        identity = (suggestion.kind, suggestion.key)
        if any((s.kind, s.key) == identity for s in node.top):
            return  # one suggestion per crop/category/place: the first spelling inserted stays
        node.top.append(suggestion)
        node.top.sort(key=lambda s: s.rank)
        del node.top[self.keep:]

    def find(self, prefix):
        """The stored suggestions for `prefix`, best first. O(len(prefix))."""
        node = self.root
        for char in prefix:
            node = node.children.get(char)
            if node is None:
                return []
        return node.top


def explore_groups():
    from .models import Listing

    return {group for group in Listing.GROUPS.values() if group}


def build():
    """One pass over the active listings for the counts, then every word into the trie."""
    from .models import Listing

    crops, groups, places, words = Counter(), Counter(), Counter(), Counter()
    place_names = {}
    rows = Listing.objects.filter(status=Listing.Status.ACTIVE).values_list('category', 'group', 'variety', 'district', 'state')
    for category, group, variety, district, state in rows.iterator():
        crops[item_key(category, variety)] += 1
        if group:
            groups[group] += 1
        for name in {district.strip(), state.strip()} - {''}:
            key = _norm(name)
            places[key] += 1
            place_names.setdefault(key, name if name != name.lower() else name.title())  # 'pune' -> 'Pune'
        words.update(set(normalise(variety)))

    trie = Trie()
    known = set()
    for crop, aliases in SYNONYMS.items():
        for spelling in [crop, *aliases]:
            text = _norm(spelling)
            known.update(text.split())
            trie.insert(text, Suggestion('crop', crop, text, crops[crop]))
    for group in explore_groups():
        for label in CATEGORY_LABELS.get(group, []):
            known.update(label.split())
            trie.insert(label, Suggestion('category', group, label, groups[group]))
    for key, count in places.items():
        known.update(key.split())
        trie.insert(key, Suggestion('place', key, place_names[key], count))
    for word, count in words.items():
        if word not in known and len(word) >= MIN_WORD and not word.isdigit():
            trie.insert(word, Suggestion('word', word, word, count))
    return trie


_trie = {'built': 0.0, 'trie': None}
SUGGEST_REBUILD_SECONDS = 10 * 60


def current_trie():
    if _trie['trie'] is None or time.monotonic() - _trie['built'] > SUGGEST_REBUILD_SECONDS:
        _trie.update(built=time.monotonic(), trie=build())
    return _trie['trie']


def reset_trie():
    _trie.update(built=0.0, trie=None)


def suggest(typed, interests=None, limit=SHOW):
    """Suggestions for what is in the search box, as dicts for the API."""
    words = normalise(typed)[:MAX_WORDS]
    if not words:
        return []
    trie = current_trie()
    before, found = [], trie.find(' '.join(words))
    if not found and len(words) > 1:
        before, found = words[:-1], trie.find(words[-1])
    if interests:
        items, groups = interests
        liked = lambda s: items.get(s.key, 0) if s.kind == 'crop' else groups.get(s.key, 0) if s.kind == 'category' else 0
        found = sorted(found, key=lambda s: -liked(s))  # stable: the rest keep their order
    results = []
    for s in found[:limit]:
        if s.kind == 'category':  # a category becomes the Explore filter; the other words stay in the box
            results.append({'kind': s.kind, 'key': s.key, 'text': s.text, 'count': s.count, 'query': ' '.join(before), 'category': s.key})
        else:
            results.append({'kind': s.kind, 'key': s.key, 'text': s.text, 'count': s.count, 'query': ' '.join([*before, s.text])})
    return results
```
