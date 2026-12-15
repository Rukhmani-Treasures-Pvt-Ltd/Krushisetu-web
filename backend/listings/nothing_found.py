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
