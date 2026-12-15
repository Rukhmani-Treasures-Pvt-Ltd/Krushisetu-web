"""Algorithm 5: what each buyer is interested in, fading with time (docs/Buyer-Interest-Algorithm.md).

Every signed-in buyer with `personalise` on collects points per crop ("item:onion") and per Explore
category ("cat:vegetables") from what they do:

    search 1 · open a listing 2 · save 4 · unlock a number 6 · post a requirement 8   (category: half)

Points fade exponentially with a half-life of INTEREST_HALF_LIFE_DAYS (14):

    value(t) = score × 0.5 ^ ((t − updated_at) / half-life)

Each row keeps only (score, updated_at). The fading is applied when the row is read or changed
("lazy decay"), so there is no nightly job and an update is O(1). At most INTEREST_MAX_KEYS rows are
kept per buyer; the weakest are dropped (a heap picks them).

Recording never breaks the buyer's request: errors are logged and ignored.
"""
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
    """score ← value(now) + points; updated_at ← now. One locked row: O(1)."""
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
    """Adds interest points for one action. action: search | open | save | unlock | requirement.

    search: `query` is the parsed search (listings.search.Query) and `category` the Explore filter, if any.
    Others: the crop's sell `category` and `variety`. Returns True if anything was recorded."""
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
            groups |= {group_of(name) for name in categories_for(word, partial=False)}  # "vegetables", "सब्ज़ियाँ" typed as a word
        if category:
            groups.add(group_of(category))  # Explore filter: a group ('grains') or a sell category ('wheat' -> 'grains')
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
    """Keeps the INTEREST_MAX_KEYS strongest interests. heapq.nsmallest picks the ones to drop: O(n log k)."""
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
    """({item: value}, {category: value}): the strongest interests right now, best first.
    Top-K with a heap (heapq.nlargest): O(n log K) for n ≤ INTEREST_MAX_KEYS rows."""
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
