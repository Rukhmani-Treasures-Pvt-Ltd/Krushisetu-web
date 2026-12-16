"""Smart Boost, stage 1 (docs/Smart-Boost-Algorithm.md).

A boost no longer forces a listing to the top. While it runs, the listing gets bonus points on top of
its "best match" score (ranking.py):

    bonus = BOOST_BONUS (25) x relevance x price fairness x quality, at most BOOST_MAX_BONUS (40)

    relevance  1.0 when just browsing; otherwise MATCH / 40, and 0 when only the place matched
    price      1.0 up to 20% above the market average for that crop, 0.5 up to 50% above, else 0
    quality    1.0 with 2+ photos or a description; 0.6 with one photo and no description

Then place() decides the order. In every block of 12 results at most 3 listings get their bonus,
at most 1 per farmer, never two in a row; a boosted listing that cannot get its bonus there competes
with its normal score. Listings shown with their bonus are marked `sponsored`.

Nothing is stored: the bonus is worked out on every request from `boosted_until`, so it stops by
itself the moment the boost ends.
"""
from collections import defaultdict

from django.conf import settings

from .search import item_key


def relevance_factor(match, browsing):
    if browsing:
        return 1.0
    if match < 20:  # only the place name matched: paying must not push an unrelated crop up
        return 0.0
    return min(1.0, match / 40)


def price_factor(base_price, average):
    """Compare with the average price of the same crop, priced the same way (per quintal, or per piece).
    Unknown market (too few listings): 1.0."""
    if average is None or average <= 0 or base_price is None:
        return 1.0
    above = float(base_price) / float(average) - 1
    if above <= settings.BOOST_PRICE_FAIR:
        return 1.0
    if above <= settings.BOOST_PRICE_HIGH:
        return 0.5
    return 0.0


def quality_factor(listing):
    photos = len(listing.photos.all())  # prefetched by with_details()
    return 1.0 if photos >= 2 or len(listing.description.strip()) >= 20 else 0.6


def market_averages(listings):
    """{listing id: (average price of the OTHER active listings of the same crop, how many)}.
    Prices are compared the same way as the listing's: per quintal for weight prices, per piece for piece
    and dozen prices. One query for all the given (boosted) listings; the average is None with fewer
    than BOOST_MARKET_MIN."""
    from .models import Listing

    if not listings:
        return {}
    crop_of = {listing.id: (listing.category, item_key(listing.category, listing.variety), listing.price_per_quintal is None) for listing in listings}
    prices = defaultdict(list)  # (category, item, per piece?) -> [(id, price per quintal or per piece)]
    rows = Listing.objects.filter(status=Listing.Status.ACTIVE, category__in={crop[0] for crop in crop_of.values()})
    for pk, category, variety, per_quintal, per_piece in rows.values_list('id', 'category', 'variety', 'price_per_quintal', 'price_per_piece').iterator():
        per_piece_priced = per_quintal is None
        prices[(category, item_key(category, variety), per_piece_priced)].append((pk, per_piece if per_piece_priced else per_quintal))
    averages = {}
    for listing in listings:
        others = [price for pk, price in prices.get(crop_of[listing.id], []) if pk != listing.id]
        enough = len(others) >= settings.BOOST_MARKET_MIN
        averages[listing.id] = (sum(others) / len(others) if enough else None, len(others))
    return averages


def compute_bonus(listing, match, browsing, market):
    """Sets listing.bonus (points) and listing.factors; returns the bonus."""
    average, count = market.get(listing.id, (None, 0))
    factors = {
        'relevance': round(relevance_factor(match, browsing), 3),
        'price': price_factor(listing.base_price, average),
        'quality': quality_factor(listing),
    }
    points = settings.BOOST_BONUS * factors['relevance'] * factors['price'] * factors['quality']
    listing.bonus = round(min(settings.BOOST_MAX_BONUS, points), 2)
    listing.factors = factors
    listing.market = {'average': average, 'count': count}
    return listing.bonus


def _key(listing, value):
    return (value, listing.created_at.timestamp(), listing.id)


def place(listings):
    """Final order for "best match". Each listing has .score (0-100) and .bonus (0 if not boosted).

    Greedy, one position at a time:
      - normal listings wait in a list sorted by score (best first);
      - each boosted listing is worth score + bonus if it may use its bonus at this position
        (fewer than BOOST_PER_BLOCK sponsored in this block of BOOST_BLOCK, its farmer not sponsored
        in this block yet, the previous card not sponsored), otherwise just its score;
      - the highest value takes the position.
    Time O(n x B) for n listings of which B are boosted (B is small)."""
    block = settings.BOOST_BLOCK
    organic = sorted((l for l in listings if not l.bonus), key=lambda l: _key(l, l.score), reverse=True)
    boosted = [l for l in listings if l.bonus]
    out, next_organic = [], 0
    while next_organic < len(organic) or boosted:
        start = len(out) - len(out) % block
        sponsored_here = [l for l in out[start:] if l.sponsored]
        farmers_here = {l.owner_id for l in sponsored_here}
        room = len(sponsored_here) < settings.BOOST_PER_BLOCK and not (out and out[-1].sponsored)

        best, best_key, best_sponsored = None, None, False
        for listing in boosted:
            allowed = room and listing.owner_id not in farmers_here
            key = _key(listing, listing.score + listing.bonus if allowed else listing.score)
            if best_key is None or key > best_key:
                best, best_key, best_sponsored = listing, key, allowed
        if next_organic < len(organic):
            candidate = organic[next_organic]
            if best_key is None or _key(candidate, candidate.score) > best_key:
                candidate.sponsored = False
                candidate.final = candidate.score
                out.append(candidate)
                next_organic += 1
                continue
        boosted.remove(best)
        best.sponsored = best_sponsored
        best.final = round(best.score + (best.bonus if best_sponsored else 0), 2)
        out.append(best)
    return out
