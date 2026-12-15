"""Algorithm 7: search suggestions while typing (docs/Search-Suggestions-Algorithm.md).

A trie (prefix tree) of every word the search understands: each crop in English, Hindi, Marathi and
local spellings ("kanda", "प्याज"), the Explore categories, the districts and states of active
listings, and the other words in their varieties ("lokwan"). Every node keeps its best K suggestions,
so answering a prefix is a walk of len(prefix) steps, however many words there are.

    weight of a suggestion = active listings it would find (crops with none are still suggested, last)
    one suggestion per crop / category / place under a prefix: "pya" -> Onion once, not pyaj, pyaz, pyaaz

The trie is built from the database once per worker and rebuilt every SUGGEST_REBUILD_SECONDS, like
Algorithm 1's spelling index. A signed-in buyer's crops and categories (Algorithm 5) move up first.
"""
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
    """One pass over the active listings for the counts, then every word into the trie.
    O(L + W x len x KEEP) for L listings and W words: a few milliseconds for thousands."""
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
    """Suggestions for what is in the search box, as dicts for the API.

    The whole text is tried as a prefix first ("lady f" -> lady finger). If nothing starts with it,
    only the last word is completed and the words before it stay ("onion nas" -> "onion nashik").
    `interests` = ({crop: value}, {category: value}) from Algorithm 5: those move to the top."""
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
