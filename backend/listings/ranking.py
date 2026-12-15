"""Algorithm 2: ranking score out of 100 (docs/Boost-Search-Recommendation-Algorithm.md, section 5).

    SCORE = MATCH (0-40) + NEAR (0-20) + FRESH (0-15) + QUALITY (0-15) + POPULAR (0-10)

MATCH   per search word, the best field it matched: item name 40, variety 30, category 20,
        place 10; then the average over the words. Just browsing (no words): 40 for everyone.
NEAR    viewer's district 20, viewer's state 10, else 0 (guests: 0).
FRESH   15 x (1 - age_days / 30), never below 0.
QUALITY 3+ photos 5 (1-2 photos 2), grade Premium 4 / A 3 / B 1 / C 0, delivery 3,
        description of 40+ characters 3.
POPULAR min(10, 3 x log2(1 + saves + 2 x unlocks)) over the last 30 days; the log keeps
        a few popular listings from taking over.

Used for `?sort=best`. Boosted listings get Smart Boost bonus points on top (boost.py).
"""
import math
from datetime import timedelta

from django.db.models import Count
from django.utils import timezone

from . import boost
from .search import ASCII_WORD, SHORT, categories_for, item_key, normalise

MAX_CANDIDATES = 500
FRESH_DAYS = 30
POPULAR_DAYS = 30
GRADE_POINTS = {'Premium': 4, 'A': 3, 'B': 1, 'C': 0}


def _contains(word, typed, words, text):
    """Same rule as the search filter: short expanded spellings must be whole words."""
    if word != typed and len(word) <= SHORT and ASCII_WORD.match(word):
        return word in words
    return word in text


def match_points(listing, query):
    if query.empty:
        return 40.0
    item = item_key(listing.category, listing.variety)
    variety_words = normalise(listing.variety)
    variety = ' '.join(variety_words)
    place_words = normalise(' '.join([listing.location, listing.district, listing.state]))
    places = ' '.join(place_words)
    total = 0
    for typed, term in zip(query.words, query.terms):
        categories = categories_for(typed)
        for word in term - {typed}:
            categories |= categories_for(word, partial=False)
        if item in term:
            total += 40
        elif any(_contains(word, typed, set(variety_words), variety) for word in term):
            total += 30
        elif listing.category in categories or listing.group in categories:
            total += 20
        elif any(_contains(word, typed, set(place_words), places) for word in term):
            total += 10
    return total / len(query.terms)


def near_points(listing, viewer):
    state = getattr(viewer, 'state', '') or ''
    if not state or listing.state != state:
        return 0
    district = (getattr(viewer, 'district', '') or '').strip().lower()
    return 20 if district and listing.district.strip().lower() == district else 10


def fresh_points(listing, now):
    age_days = (now - listing.created_at).total_seconds() / 86400
    return 15 * min(1.0, max(0.0, 1 - age_days / FRESH_DAYS))


def quality_points(listing):
    photos = len(listing.photos.all())  # prefetched by with_details()
    return (
        (5 if photos >= 3 else 2 if photos else 0)
        + GRADE_POINTS.get(listing.grade, 0)
        + (3 if listing.delivery != 'pickup' else 0)
        + (3 if len(listing.description.strip()) >= 40 else 0)
    )


def popular_points(saves, unlocks):
    return min(10.0, 3 * math.log2(1 + saves + 2 * unlocks))


def popularity(listing_ids, now):
    """{listing_id: (saves, unlocks)} over the last 30 days. Two grouped queries for all candidates."""
    from buyers.models import ContactUnlock, SavedListing

    since = now - timedelta(days=POPULAR_DAYS)
    saves = dict(
        SavedListing.objects.filter(listing_id__in=listing_ids, created_at__gte=since)
        .values_list('listing_id').annotate(n=Count('id')).order_by()
    )
    unlocks = dict(
        ContactUnlock.objects.filter(listing_id__in=listing_ids, created_at__gte=since)
        .values_list('listing_id').annotate(n=Count('buyer', distinct=True)).order_by()
    )
    return {pk: (saves.get(pk, 0), unlocks.get(pk, 0)) for pk in listing_ids}


def score_parts(listing, query, viewer, now, popular):
    saves, unlocks = popular.get(listing.id, (0, 0))
    return {
        'match': match_points(listing, query),
        'near': near_points(listing, viewer),
        'fresh': fresh_points(listing, now),
        'quality': quality_points(listing),
        'popular': popular_points(saves, unlocks),
    }


def score_listings(listings, query, viewer=None, boosted=None):
    """Loads up to 500 newest listings and sets on each: .score (0-100), .match, .parts and .bonus
    (Smart Boost points, 0 when not boosted). `listings` is a queryset from with_details(boosted_first(...)).
    `boosted` ({listing id: True/False}) pretends a listing is or is not boosted (boost preview)."""
    now = timezone.now()
    candidates = list(listings.order_by('-created_at', '-id')[:MAX_CANDIDATES])
    for listing in candidates:
        if boosted and listing.id in boosted:
            listing.boosted = boosted[listing.id]
    popular = popularity([listing.id for listing in candidates], now)
    for listing in candidates:
        listing.parts = score_parts(listing, query, viewer, now, popular)
        listing.match = listing.parts['match']
        listing.score = round(sum(listing.parts.values()), 2)
    market = boost.market_averages([listing for listing in candidates if listing.boosted])
    for listing in candidates:
        if listing.boosted:
            boost.compute_bonus(listing, listing.match, query.empty, market)
        else:
            listing.bonus = 0
    return candidates


def rank(listings, query, viewer=None, boosted=None):
    """Listings in "best match" order: score, plus Smart Boost bonuses within the per-page limits.
    O(n log n + n x B) for n <= 500 listings of which B are boosted, plus three queries."""
    return boost.place(score_listings(listings, query, viewer, boosted))
