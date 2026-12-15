"""Algorithm 6: "Recommended for you" (docs/Recommendation-Algorithm.md).

Content-based filtering on the buyer's interest profile (Algorithm 5), no machine learning:

    1. items, categories <- top_interests(buyer)                     (3 crops, 2 categories)
    2. pool  <- active listings of those crops / categories, not the buyer's own, not already unlocked
    3. affinity = items[crop] + 0.5 x categories[category]           (then / the best affinity -> 0..1)
       rec      = 0.6 x affinity + 0.4 x score / 100                 (score: Algorithm 2, nearness to the buyer etc.)
    4. greedy diversity pass: at most 2 cards per farmer and 3 per crop; if every card is one category,
       the last one makes room for the best card of another category
    5. too few? top up with the best listings near the buyer (Algorithm 2 score alone)

A buyer with nothing learned (or personalisation off) gets only step 5: "Popular near you".
The row is organic: no Smart Boost bonus here; boosted listings have their own Sponsored row.
"""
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
    """Greedy re-rank, O(n): walk the ranked list and take a card only while its farmer has fewer than
    RECOMMEND_PER_FARMER cards and its crop fewer than RECOMMEND_PER_ITEM. Appends to `picked`."""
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
    """If 3+ cards are all one category, the last card makes room for the best card of another category
    (still within the per-farmer limit), so the row is not one long list of the same thing."""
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
    """The interests that actually produced cards, for the row's subtitle ("Because you looked at onion")."""
    reasons = [pick.because for pick in picks]
    keys = lambda prefix: list(dict.fromkeys(reason.split(':', 1)[1] for reason in reasons if reason.startswith(prefix)))
    return {'items': keys('item:'), 'categories': keys('cat:')}
