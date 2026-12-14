"""Algorithm 1: turns what a buyer typed into search terms (docs/Boost-Search-Recommendation-Algorithm.md).

1. Normalise: Unicode NFKC, lower-case, anything that is not a letter/digit/Devanagari -> space.
2. Each word becomes a "term": a set of spellings that all mean the same thing
   (kanda, pyaj, प्याज, कांदा -> onion). A listing matches a term if any spelling matches;
   it matches the query if it matches every term (AND), as before.
3. Unknown words with a likely typo (tamato) are corrected with a trigram index + edit distance.
"""
import re
import time
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from django.db.models import Q

# Item -> other ways people write it (English spellings, Hindi, Marathi).
SYNONYMS = {
    'onion': ['onions', 'kanda', 'pyaj', 'pyaz', 'pyaaz', 'प्याज', 'प्याज़', 'कांदा', 'कांदे'],
    'potato': ['potatoes', 'aloo', 'alu', 'batata', 'आलू', 'बटाटा', 'बटाटे'],
    'tomato': ['tomatoes', 'tamatar', 'टमाटर', 'टोमॅटो', 'टोमाटो'],
    'garlic': ['lahsun', 'lehsun', 'lasun', 'लहसुन', 'लसूण'],
    'ginger': ['adrak', 'aale', 'अदरक', 'आले'],
    'chilli': ['chili', 'chillies', 'mirchi', 'mirch', 'मिर्च', 'मिर्ची', 'मिरची'],
    'brinjal': ['eggplant', 'baingan', 'vangi', 'बैंगन', 'वांगी', 'वांगे'],
    'cabbage': ['patta gobi', 'kobi', 'पत्ता गोभी', 'कोबी'],
    'cauliflower': ['phool gobi', 'gobi', 'फूलगोभी', 'गोभी', 'फुलकोबी'],
    'okra': ['bhindi', 'bhendi', 'lady finger', 'भिंडी', 'भेंडी'],
    'wheat': ['gehu', 'gehun', 'gahu', 'गेहूं', 'गेहूँ', 'गहू'],
    'rice': ['chawal', 'tandul', 'dhan', 'paddy', 'चावल', 'तांदूळ', 'धान'],
    'maize': ['corn', 'makka', 'maka', 'मक्का', 'मका'],
    'jowar': ['sorghum', 'ज्वार', 'ज्वारी'],
    'bajra': ['pearl millet', 'bajri', 'बाजरा', 'बाजरी'],
    'soybean': ['soya', 'soyabean', 'सोयाबीन'],
    'groundnut': ['peanut', 'moongphali', 'shengdana', 'मूंगफली', 'शेंगदाणा', 'भुईमूग'],
    'cotton': ['kapas', 'kapus', 'कपास', 'कापूस'],
    'sugarcane': ['ganna', 'गन्ना', 'ऊस'],
    'turmeric': ['haldi', 'halad', 'हल्दी', 'हळद'],
    'gram': ['chana', 'harbhara', 'चना', 'हरभरा'],
    'tur': ['arhar', 'toor', 'pigeon pea', 'तूर', 'अरहर'],
    'pomegranate': ['anar', 'dalimb', 'अनार', 'डाळिंब'],
    'grapes': ['grape', 'angur', 'draksha', 'अंगूर', 'द्राक्ष', 'द्राक्षे'],
    'banana': ['bananas', 'kela', 'keli', 'केला', 'केळी'],
    'mango': ['mangoes', 'aam', 'amba', 'आम', 'आंबा'],
    'orange': ['oranges', 'santra', 'narangi', 'संतरा', 'संत्रा'],
}

# Listing categories (Listing.Category) and Explore groups, in English, Hindi and Marathi.
# Same words as the React app (i18n/messages.js `categories`, i18n/site.js `exploreCategories`).
CATEGORY_WORDS = {
    'rice': ['rice', 'चावल', 'तांदूळ'],
    'wheat': ['wheat', 'गेहूं', 'गहू'],
    'maize': ['maize', 'मक्का', 'मका'],
    'vegetables': ['vegetables', 'सब्ज़ियाँ', 'भाजीपाला'],
    'fruits': ['fruits', 'फल', 'फळे'],
    'pulses': ['pulses', 'legumes', 'दालें', 'कडधान्ये'],
    'oilseeds': ['oilseeds', 'तिलहन', 'तेलबिया'],
    'spices': ['spices', 'मसाले'],
    'cotton': ['cotton', 'कपास', 'कापूस'],
    'sugarcane': ['sugarcane', 'गन्ना', 'ऊस'],
    'flowers': ['flowers', 'फूल', 'फुले'],
    'others': ['others', 'अन्य', 'इतर'],
    'grains': ['grains', 'cereals', 'अनाज', 'धान्ये'],
}

MAX_WORDS = 8
NON_WORD = re.compile(r'[^0-9a-zऀ-ॿ]+')


def normalise(text):
    """'Tamato,  NASHIK!' -> ['tamato', 'nashik']"""
    text = unicodedata.normalize('NFKC', text or '').lower()
    return NON_WORD.sub(' ', text).split()


def _norm(word):
    return ' '.join(normalise(word))


# Hash maps: every spelling -> its item, and item -> all its spellings. O(1) lookups.
ALIAS = {}
SPELLINGS = defaultdict(set)
for _item, _aliases in SYNONYMS.items():
    for _alias in [_item, *_aliases]:
        ALIAS[_norm(_alias)] = _item
        SPELLINGS[_item].add(_norm(_alias))

CATEGORY_LABELS = {key: [_norm(word) for word in words] for key, words in CATEGORY_WORDS.items()}


def categories_for(word, partial=True):
    """Category / group ids named `word`; with partial, also names containing it ('veg' -> vegetables)."""
    return {key for key, labels in CATEGORY_LABELS.items() if any(word in label if partial else word == label for label in labels)}


# ---------- spelling fix: trigram inverted index + edit distance ----------

def trigrams(word):
    padded = f'  {word} '
    return {padded[i:i + 3] for i in range(len(padded) - 2)}


def levenshtein(a, b, limit):
    """Edit distance with two DP rows; returns limit + 1 as soon as it must be larger than limit."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    previous = list(range(len(b) + 1))
    for i, char_a in enumerate(a, 1):
        current = [i]
        for j, char_b in enumerate(b, 1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (char_a != char_b)))
        if min(current) > limit:
            return limit + 1
        previous = current
    return previous[-1]


def allowed_edits(word):
    return 0 if len(word) < 4 else 1 if len(word) < 8 else 2


class Speller:
    def __init__(self, vocabulary):
        self.vocabulary = {word for word in vocabulary if word}
        self.index = defaultdict(set)  # trigram -> words that contain it
        for word in self.vocabulary:
            for gram in trigrams(word):
                self.index[gram].add(word)

    def fix(self, token):
        """The closest known word, or the token itself. Words that are part of a known word are
        kept as typed, so half-typed words ('toma', 'nash') still match by substring."""
        limit = allowed_edits(token)
        if limit == 0 or token in self.vocabulary or any(token in word for word in self.vocabulary):
            return token
        shared = Counter()
        for gram in trigrams(token):
            for word in self.index.get(gram, ()):
                shared[word] += 1
        best = None
        for word, common in shared.most_common(20):
            distance = levenshtein(token, word, limit)
            if distance <= limit:
                rank = (distance, -common, word)
                best = min(best, rank) if best else rank
        return best[2] if best else token


_speller = {'built': 0.0, 'speller': None}
SPELLER_SECONDS = 10 * 60


def current_speller():
    """Built from the synonym/category words + words in active listings; rebuilt every 10 minutes."""
    if _speller['speller'] is None or time.monotonic() - _speller['built'] > SPELLER_SECONDS:
        from .models import Listing

        words = set(ALIAS)
        for labels in CATEGORY_LABELS.values():
            words.update(labels)
        rows = Listing.objects.filter(status=Listing.Status.ACTIVE).values_list('variety', 'location', 'district', 'state')
        for row in rows.iterator():
            for text in row:
                words.update(normalise(text))
        words = {word for spelling in words for word in spelling.split()}
        _speller.update(built=time.monotonic(), speller=Speller(words))
    return _speller['speller']


def reset_speller():
    _speller.update(built=0.0, speller=None)


# ---------- query ----------

@dataclass
class Query:
    raw: str
    words: list = field(default_factory=list)   # words after spelling fixes
    terms: list = field(default_factory=list)   # one set of spellings per word
    items: set = field(default_factory=set)     # items recognised, e.g. {'onion'}
    corrected: bool = False

    @property
    def empty(self):
        return not self.terms

    @property
    def text(self):
        return ' '.join(self.words)


def parse_query(raw, speller=None):
    query = Query(raw=raw or '')
    words = normalise(raw)[:MAX_WORDS]
    # Two-word names first ("lady finger", "patta gobi").
    i = 0
    while i < len(words):
        pair = ' '.join(words[i:i + 2])
        if i + 1 < len(words) and pair in ALIAS:
            token, i = pair, i + 2
        else:
            token, i = words[i], i + 1
            if token not in ALIAS and speller is not None:
                fixed = speller.fix(token)
                query.corrected |= fixed != token
                token = fixed
        item = ALIAS.get(token)
        query.words.append(token)
        if item:
            query.items.add(item)
            query.terms.append(SPELLINGS[item])
        else:
            query.terms.append({token})
    return query


# Sell categories that are a crop themselves (same as Listing.CROP_CATEGORIES).
CROP_CATEGORIES = {'rice', 'wheat', 'maize', 'cotton', 'sugarcane'}


def item_key(category, variety):
    """Which item a listing is: ('vegetables', 'Nashik Red Onion') -> 'onion', ('wheat', 'Lokwan') -> 'wheat'."""
    if category in CROP_CATEGORIES:
        return category
    words = normalise(variety)
    for i, word in enumerate(words):
        pair = ' '.join(words[i:i + 2])
        if pair in ALIAS:
            return ALIAS[pair]
        if word in ALIAS:
            return ALIAS[word]
    return words[-1] if words else category


TEXT_FIELDS = ('variety', 'category', 'location', 'district', 'state')
SHORT = 4
ASCII_WORD = re.compile(r'^[a-z0-9 ]+$')


def term_filter(typed, term):
    """Q for one term. The word as typed matches anywhere inside a field ('toma' finds tomato);
    the other spellings must be whole words when short, so 'dhan' (rice) does not find 'dhaniya'."""
    match = Q()
    categories = categories_for(typed)
    for word in term:
        whole = word != typed and len(word) <= SHORT and ASCII_WORD.match(word)
        for name in TEXT_FIELDS:
            if whole:
                match |= Q(**{f'{name}__iregex': rf'(^|[^a-z0-9]){re.escape(word)}([^a-z0-9]|$)'})
            else:
                match |= Q(**{f'{name}__icontains': word})
        if word != typed:
            categories |= categories_for(word, partial=False)
    if categories:
        match |= Q(category__in=categories) | Q(group__in=categories)
    return match


def filter_listings(listings, query):
    for typed, term in zip(query.words, query.terms):
        listings = listings.filter(term_filter(typed, term))
    return listings
