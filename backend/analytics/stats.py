"""The numbers behind each Analytics screen in the admin panel (docs/Analytics-Module.md).

Every screen looks at a window of the last 7, 30 or 90 days, ending today, and compares it with the
window just before (for "+12% vs previous 30 days"). Charts split the window into buckets of 1, 3 or
7 days (7, 10 and 13 points). All counting is done by the database with grouped queries; Python only
places the per-day rows into their buckets.
"""
import math
import statistics
from datetime import datetime, time, timedelta

from django.conf import settings
from django.db.models import Avg, Case, Count, F, IntegerField, Min, Q, Sum, Value, When
from django.db.models.functions import Coalesce, Collate, Lower, Trim, TruncDate
from django.utils import timezone

from accounts.models import User
from buyers.models import ContactUnlock, CreditEntry, SavedListing
from content.models import Article, Faq
from listings.models import BoostRun, Listing, SearchGap
from payments.models import Payment
from requirements.models import Offer, Requirement
from support.models import Ticket, TicketMessage

from .models import ActiveDay, DailyCount

STEP = {7: 1, 30: 3, 90: 7}   # days per chart bucket
TOP = 6
APP_ROLES = ('farmer', 'buyer')


class Window:
    """The last `days` days (today included), the same length before it, and the chart buckets."""

    def __init__(self, days):
        self.days = days if days in STEP else 30
        self.step = STEP[self.days]
        self.today = timezone.localdate()
        self.start = self.today - timedelta(days=self.days - 1)
        self.prev_start = self.start - timedelta(days=self.days)
        self.buckets = [self.start + timedelta(days=i * self.step) for i in range(math.ceil(self.days / self.step))]
        tz = timezone.get_current_timezone()
        self.start_at = timezone.make_aware(datetime.combine(self.start, time.min), tz)
        self.prev_start_at = timezone.make_aware(datetime.combine(self.prev_start, time.min), tz)

    def info(self):
        return {'days': self.days, 'step': self.step, 'start': self.start.isoformat(), 'buckets': [b.isoformat() for b in self.buckets]}

    # ----- filters -----

    def now_q(self, field):
        return Q(**{f'{field}__gte': self.start_at})

    def before_q(self, field):
        return Q(**{f'{field}__gte': self.prev_start_at, f'{field}__lt': self.start_at})

    def day_now_q(self, field):
        return Q(**{f'{field}__gte': self.start})

    def day_before_q(self, field):
        return Q(**{f'{field}__gte': self.prev_start, f'{field}__lt': self.start})

    # ----- numbers -----

    def period(self, queryset, field, total=None, dates=False):
        """{current, previous}: rows (or the sum of `total`) in this window and the one before."""
        now, before = (self.day_now_q(field), self.day_before_q(field)) if dates else (self.now_q(field), self.before_q(field))
        make = (lambda q: Coalesce(Sum(total, filter=q), 0)) if total else (lambda q: Count('pk', filter=q))
        row = queryset.aggregate(current=make(now), previous=make(before))
        return {'current': row['current'], 'previous': row['previous']}

    def distinct(self, queryset, field, key):
        """{current, previous}: distinct `key` values among rows in this window and the one before."""
        row = queryset.aggregate(
            current=Count(key, filter=self.now_q(field), distinct=True),
            previous=Count(key, filter=self.before_q(field), distinct=True),
        )
        return {'current': row['current'], 'previous': row['previous']}

    def series(self, queryset, field, total=None, dates=False):
        """Per bucket: rows (or the sum of `total`) whose `field` falls in it."""
        day = F(field) if dates else TruncDate(field)
        rows = (
            queryset.filter(self.day_now_q(field) if dates else self.now_q(field))
            .annotate(d=day)
            .values('d')
            .annotate(v=Sum(total) if total else Count('pk'))
            .order_by()
        )
        out = [0] * len(self.buckets)
        for row in rows:
            i = (row['d'] - self.start).days // self.step
            if 0 <= i < len(out):
                out[i] += row['v'] or 0
        return out

    def cumulative(self, queryset, field):
        """Per bucket: all rows up to the end of that bucket (a growth line)."""
        before = queryset.filter(**{f'{field}__lt': self.start_at}).count()
        out, running = [], before
        for added in self.series(queryset, field):
            running += added
            out.append(running)
        return out

    def daily_average(self, values):
        """Bucket totals -> average per day (the last bucket may be shorter)."""
        out = []
        for i, value in enumerate(values):
            length = min(self.step, (self.today - self.buckets[i]).days + 1)
            out.append(round(value / length, 1) if length else 0)
        return out


def top(queryset, field, n=TOP, labels=None):
    """[{id, label, count}] for the `n` most common values of `field` (blank values left out)."""
    rows = queryset.exclude(**{field: ''}).values(field).annotate(n=Count('pk')).order_by('-n', field)[:n]
    return [{'id': r[field], 'label': (labels or {}).get(r[field], r[field]), 'count': r['n']} for r in rows]


def top_places(queryset, field, n=TOP):
    """Like top() for typed-in names (districts): "Pune", "pune " and "PUNE" count as one place.
    The label is the spelling first in character order ("C": capitals first), the same on every server."""
    rows = (
        queryset.exclude(**{field: ''}).annotate(key=Lower(Trim(field))).values('key')
        .annotate(n=Count('pk'), label=Min(Collate(Trim(field), 'C'))).order_by('-n', 'key')[:n]
    )
    return [{'id': r['key'], 'label': r['label'].strip(), 'count': r['n']} for r in rows]


def choice_counts(queryset, field, choices):
    found = dict(queryset.values_list(field).annotate(n=Count('pk')).order_by())
    return [{'id': value, 'label': label, 'count': found.get(value, 0)} for value, label in choices]


CATEGORY = dict(Listing.Category.choices)
STATE = dict(User._meta.get_field('state').choices)
LANGUAGE = dict(User.Language.choices)


def app_users():
    return User.objects.filter(role__in=APP_ROLES)


def daily(name):
    return DailyCount.objects.filter(name=name)


def tracking_since():
    first = [d for d in (ActiveDay.objects.aggregate(d=Min('day'))['d'], DailyCount.objects.aggregate(d=Min('day'))['d']) if d]
    return min(first).isoformat() if first else None


def pack_price():
    """CreditEntry.pack -> its list price, as an SQL expression (packs bought in test mode cost nothing)."""
    whens = [When(pack=pack_id, then=Value(pack['price'])) for pack_id, pack in settings.CONTACT_PACKS.items()]
    return Case(*whens, default=Value(0), output_field=IntegerField())


# ---------- screens ----------

def overview(w):
    users, listings = app_users(), Listing.objects.all()
    farmers, buyers = users.filter(role='farmer'), users.filter(role='buyer')
    shown = listings.exclude(status=Listing.Status.DELETED)
    top_category = top(shown, 'category', 1, CATEGORY)
    return {
        'users': {'total': users.count(), **w.period(users, 'date_joined')},
        'farmers': farmers.count(),
        'buyers': buyers.count(),
        'activeUsers': w.distinct(ActiveDay.objects.all(), 'day', 'user'),
        'activeListings': listings.filter(status=Listing.Status.ACTIVE).count(),
        'listings': w.period(listings, 'created_at'),
        'unlocks': w.period(ContactUnlock.objects.all(), 'created_at'),
        'requirements': w.period(Requirement.objects.all(), 'created_at'),
        'growth': {'farmers': w.cumulative(farmers, 'date_joined'), 'buyers': w.cumulative(buyers, 'date_joined')},
        'trend': {
            'listings': w.series(listings, 'created_at'),
            'requirements': w.series(Requirement.objects.all(), 'created_at'),
            'unlocks': w.series(ContactUnlock.objects.all(), 'created_at'),
        },
        'topCategory': {**top_category[0], 'share': top_category[0]['count'] / shown.count()} if top_category else None,
        'trackingSince': tracking_since(),
    }


def users_screen(w):
    users = app_users()
    active = ActiveDay.objects.all()
    return {
        'total': users.count(),
        'farmers': users.filter(role='farmer').count(),
        'buyers': users.filter(role='buyer').count(),
        'blocked': users.filter(is_active=False).count(),
        'new': w.period(users, 'date_joined'),
        'active': w.distinct(active, 'day', 'user'),
        'signedIn': w.period(users, 'last_login'),
        'registrations': {
            'farmers': w.series(users.filter(role='farmer'), 'date_joined'),
            'buyers': w.series(users.filter(role='buyer'), 'date_joined'),
        },
        'dailyActive': {
            'farmers': w.daily_average(w.series(active.filter(role='farmer'), 'day', dates=True)),
            'buyers': w.daily_average(w.series(active.filter(role='buyer'), 'day', dates=True)),
        },
        'byState': top(users, 'state', 8, STATE),
        'byDistrict': top_places(users, 'district', 8),
        'byLanguage': choice_counts(users, 'language', User.Language.choices),
        'trackingSince': tracking_since(),
    }


def crops(w):
    listings = Listing.objects.all()
    shown = listings.exclude(status=Listing.Status.DELETED)
    active = listings.filter(status=Listing.Status.ACTIVE)
    per = lambda qs, key: dict(qs.values_list(key).annotate(n=Count('pk')).order_by())
    saves, unlocks = per(SavedListing.objects.all(), 'listing__category'), per(ContactUnlock.objects.all(), 'crop_category')
    stats = {
        r['category']: r
        for r in shown.values('category').annotate(
            listings=Count('pk'),
            active=Count('pk', filter=Q(status=Listing.Status.ACTIVE)),
            views=Coalesce(Sum('views'), 0),
            price=Avg('price_per_quintal', filter=Q(status=Listing.Status.ACTIVE)),
        ).order_by()
    }
    performance = [
        {
            'id': value, 'label': label, 'listings': stats.get(value, {}).get('listings', 0), 'active': stats.get(value, {}).get('active', 0),
            'views': stats.get(value, {}).get('views', 0), 'saves': saves.get(value, 0), 'unlocks': unlocks.get(value, 0),
            'avgPrice': round(float(stats[value]['price'])) if stats.get(value, {}).get('price') else None,
        }
        for value, label in Listing.Category.choices
        if stats.get(value) or unlocks.get(value)
    ]
    performance.sort(key=lambda r: (-r['listings'], r['label']))
    varieties = (
        active.annotate(name=Lower('variety')).values('name', 'category')
        .annotate(n=Count('pk'), price=Avg('price_per_quintal')).order_by('-n', 'name')[:8]
    )
    return {
        'total': shown.count(),
        'active': active.count(),
        'new': w.period(listings, 'created_at'),
        'views': shown.aggregate(n=Coalesce(Sum('views'), 0))['n'],
        'viewsInPeriod': w.period(daily(DailyCount.Name.LISTING_VIEW), 'day', total='count', dates=True),
        'trend': {
            'listings': w.series(listings, 'created_at'),
            'views': w.series(daily(DailyCount.Name.LISTING_VIEW), 'day', total='count', dates=True),
        },
        'status': choice_counts(listings, 'status', Listing.Status.choices),
        'byCategory': performance,
        'topVarieties': [
            {'name': r['name'], 'category': CATEGORY.get(r['category'], r['category']), 'count': r['n'], 'avgPrice': round(float(r['price']))}
            for r in varieties
        ],
        'byState': top(active, 'state', 5, STATE),
        'activeWithState': active.exclude(state='').count(),
        'byDistrict': top_places(active, 'district', 8),
        'trackingSince': tracking_since(),
    }


def requirements_screen(w):
    reqs = Requirement.objects.all()
    today = timezone.localdate()
    open_q = Q(status=Requirement.Status.OPEN)
    recent = reqs.filter(w.now_q('created_at')).annotate(offer_count=Count('offers'))
    answered = recent.filter(offer_count__gt=0).count()
    waiting = (
        Requirement.objects.live().annotate(offer_count=Count('offers', filter=Q(offers__status=Offer.Status.ACTIVE)))
        .filter(offer_count=0).select_related('buyer').order_by('created_at')[:5]
    )
    total = reqs.count()
    return {
        'total': total,
        'open': Requirement.objects.live().count(),
        'new': w.period(reqs, 'created_at'),
        'offers': w.period(Offer.objects.all(), 'created_at'),
        'answeredInPeriod': answered,
        'createdInPeriod': recent.count(),
        'avgOffers': round(Offer.objects.count() / total, 1) if total else 0,
        'unlocksFromOffers': w.period(ContactUnlock.objects.filter(requirement__isnull=False), 'created_at'),
        'trend': {'requirements': w.series(reqs, 'created_at'), 'offers': w.series(Offer.objects.all(), 'created_at')},
        'status': [
            {'id': 'open', 'label': 'Open', 'count': reqs.filter(open_q, needed_by__gte=today).count()},
            {'id': 'expired', 'label': 'Expired', 'count': reqs.filter(open_q, needed_by__lt=today).count()},
            {'id': 'closed', 'label': 'Closed', 'count': reqs.filter(status=Requirement.Status.CLOSED).count()},
            {'id': 'hidden', 'label': 'Hidden', 'count': reqs.filter(status=Requirement.Status.HIDDEN).count()},
        ],
        'byCategory': top(reqs, 'category', 5, CATEGORY),
        'byDistrict': top_places(reqs, 'district', 5),
        'waiting': [
            {'id': r.pk, 'title': r.title, 'district': r.district, 'buyer': r.buyer.name, 'createdAt': r.created_at, 'neededBy': r.needed_by}
            for r in waiting
        ],
    }


def connections(w):
    unlocks = ContactUnlock.objects.all()
    now = unlocks.filter(w.now_q('created_at'))
    farmers = (
        now.exclude(farmer__isnull=True).values('farmer_id', 'farmer_name', 'farmer__district')
        .annotate(n=Count('pk'), buyers=Count('buyer', distinct=True)).order_by('-n', 'farmer_name')[:5]
    )
    repeat = now.values('buyer').annotate(n=Count('pk')).filter(n__gte=2).count()
    return {
        'total': unlocks.count(),
        'new': w.period(unlocks, 'created_at'),
        'buyers': w.distinct(unlocks, 'created_at', 'buyer'),
        'farmers': w.distinct(unlocks, 'created_at', 'farmer'),
        'repeatBuyers': repeat,
        'source': [
            {'id': 'listing', 'label': 'Crop listing', 'count': now.filter(requirement__isnull=True).count()},
            {'id': 'offer', 'label': 'Offer on a requirement', 'count': now.filter(requirement__isnull=False).count()},
        ],
        'trend': w.series(unlocks, 'created_at'),
        'byCategory': top(now, 'crop_category', 6, CATEGORY),
        'funnel': {
            'views': w.period(daily(DailyCount.Name.LISTING_VIEW), 'day', total='count', dates=True)['current'],
            'saves': SavedListing.objects.filter(w.now_q('created_at')).count(),
            'unlocks': now.count(),
        },
        'topFarmers': [
            {'id': r['farmer_id'], 'name': r['farmer_name'], 'district': r['farmer__district'] or '', 'unlocks': r['n'], 'buyers': r['buyers']}
            for r in farmers
        ],
        'trackingSince': tracking_since(),
    }


def pack_rows(queryset):
    """Per contact pack: bought, credits, money paid and the list-price value of test purchases."""
    found = {
        r['pack']: r
        for r in queryset.values('pack').annotate(
            n=Count('pk'), credits=Coalesce(Sum('change'), 0),
            paid=Coalesce(Sum('amount_paid', filter=Q(test_mode=False)), 0),
            test=Count('pk', filter=Q(test_mode=True)),
        ).order_by()
    }
    return [
        {
            'id': pack_id, 'price': pack['price'], 'contacts': pack['contacts'],
            'sold': found.get(pack_id, {}).get('n', 0), 'credits': found.get(pack_id, {}).get('credits', 0),
            'revenue': found.get(pack_id, {}).get('paid', 0), 'testValue': found.get(pack_id, {}).get('test', 0) * pack['price'],
        }
        for pack_id, pack in settings.CONTACT_PACKS.items()
    ]


def plus(a, b):
    """Adds two {current, previous} numbers, or two bucket lists."""
    if isinstance(a, dict):
        return {key: a[key] + b[key] for key in a}
    return [x + y for x, y in zip(a, b)]


def revenue(w):
    """Money in: real payments for packs and boosts, less refunds (payments/). Test payments count as test value."""
    packs = CreditEntry.objects.filter(reason=CreditEntry.Reason.PACK)
    taken = Payment.objects.filter(status__in=(Payment.Status.PAID, Payment.Status.REFUNDED))
    real, test = taken.filter(test=False), taken.filter(test=True)
    refunds = real.filter(status=Payment.Status.REFUNDED)
    # Test packs bought before payments were recorded have no Payment; they count at list price.
    older = packs.filter(test_mode=True, payment__isnull=True).annotate(list_price=pack_price())
    received = w.period(real, 'paid_at', total='amount')
    refunded = w.period(refunds, 'refunded_at', total='amount')
    all_time = real.aggregate(n=Coalesce(Sum('amount'), 0))['n'] - refunds.aggregate(n=Coalesce(Sum('amount'), 0))['n']
    return {
        'testMode': settings.PAYMENTS_TEST_MODE,
        'purchases': w.period(packs, 'created_at'),
        'revenue': {key: received[key] - refunded[key] for key in received},
        'received': received,
        'refunded': refunded,
        'packRevenue': w.period(real.filter(kind=Payment.Kind.PACK), 'paid_at', total='amount')['current'],
        'boostRevenue': w.period(real.filter(kind=Payment.Kind.BOOST), 'paid_at', total='amount')['current'],
        'testValue': plus(w.period(test, 'paid_at', total='amount'), w.period(older, 'created_at', total='list_price')),
        'payingBuyers': w.distinct(packs, 'created_at', 'buyer'),
        'creditsSold': w.period(packs, 'created_at', total='change'),
        'trend': {
            'packs': w.series(real.filter(kind=Payment.Kind.PACK), 'paid_at', total='amount'),
            'boosts': w.series(real.filter(kind=Payment.Kind.BOOST), 'paid_at', total='amount'),
            'refunds': w.series(refunds, 'refunded_at', total='amount'),
            'testValue': plus(w.series(test, 'paid_at', total='amount'), w.series(older, 'created_at', total='list_price')),
            'purchases': w.series(packs, 'created_at'),
        },
        'byPack': pack_rows(packs.filter(w.now_q('created_at'))),
        'byPackAllTime': pack_rows(packs),
        'allTime': {'revenue': all_time, 'purchases': packs.count()},
    }


def plans(w):
    entries = CreditEntry.objects.all()
    packs = entries.filter(reason=CreditEntry.Reason.PACK)
    used = entries.filter(reason=CreditEntry.Reason.UNLOCK)
    runs = BoostRun.objects.all()
    now_runs = runs.filter(w.now_q('started_at'))
    perf = now_runs.aggregate(shown=Coalesce(Sum('shown'), 0), opened=Coalesce(Sum('opened'), 0), views=Coalesce(Sum('views'), 0))
    best = now_runs.select_related('listing', 'listing__owner').order_by('-views', '-opened', '-id')[:5]
    return {
        'testMode': settings.PAYMENTS_TEST_MODE,
        'packs': pack_rows(packs.filter(w.now_q('created_at'))),
        'credits': {
            'sold': w.period(packs, 'created_at', total='change')['current'],
            'used': -w.period(used, 'created_at', total='change')['current'],
            'staff': w.period(entries.filter(reason=CreditEntry.Reason.STAFF), 'created_at', total='change')['current'],
            'unused': app_users().filter(role='buyer').aggregate(n=Coalesce(Sum('contact_credits'), 0))['n'],
        },
        'creditTrend': {
            'sold': w.series(packs, 'created_at', total='change'),
            'used': [-v for v in w.series(used, 'created_at', total='change')],
        },
        'boosts': w.period(runs, 'started_at'),
        'boostHours': w.period(runs, 'started_at', total='hours_paid')['current'],
        'boostingNow': Listing.objects.filter(status=Listing.Status.ACTIVE, boosted_until__gt=timezone.now()).count(),
        'boostTrend': w.series(runs, 'started_at'),
        'byPlan': [
            {'id': plan_id, 'hours': hours, 'count': now_runs.filter(plan=plan_id).count()} for plan_id, hours in settings.BOOST_PLANS.items()
        ],
        'performance': {**perf, 'clickRate': perf['opened'] / perf['shown'] if perf['shown'] else None},
        'topBoosts': [
            {
                'id': run.pk, 'listingId': run.listing_id, 'title': run.listing.title, 'farmer': run.listing.owner.name, 'plan': run.plan,
                'shown': run.shown, 'opened': run.opened, 'views': run.views, 'running': run.ends_at > timezone.now(),
            }
            for run in best
        ],
    }


def first_reply_hours(tickets):
    """Median hours from a question to the first staff reply, for tickets that got one."""
    firsts = dict(
        TicketMessage.objects.filter(ticket__in=tickets, kind=TicketMessage.Kind.STAFF)
        .values('ticket').annotate(first=Min('created_at')).values_list('ticket', 'first')
    )
    waits = [(firsts[t.pk] - t.created_at).total_seconds() / 3600 for t in tickets if t.pk in firsts]
    return round(statistics.median(waits), 1) if waits else None


def recent(n=20):
    """The newest events across the platform, newest first."""
    events = []
    for u in app_users().order_by('-date_joined')[:n]:
        events.append({'at': u.date_joined, 'kind': 'join', 'title': f'New {u.role} joined', 'text': f'{u.name or u.phone} ({u.district or "no district"})', 'link': f'/admin/{u.role}s/{u.pk}'})
    for x in Listing.objects.select_related('owner').order_by('-created_at')[:n]:
        events.append({'at': x.created_at, 'kind': 'listing', 'title': 'New crop listing', 'text': f'{x.title} · {x.quantity.normalize():f} {x.unit} ({x.district or x.location})', 'link': f'/admin/listings/{x.pk}'})
    for c in ContactUnlock.objects.select_related('buyer').order_by('-created_at')[:n]:
        events.append({'at': c.created_at, 'kind': 'connection', 'title': 'Farmer number unlocked', 'text': f'{c.buyer.name or "Buyer"} → {c.farmer_name} ({c.crop_variety})', 'link': '/admin/connections'})
    for r in Requirement.objects.select_related('buyer').order_by('-created_at')[:n]:
        events.append({'at': r.created_at, 'kind': 'requirement', 'title': 'New buyer requirement', 'text': f'{r.title} in {r.district}', 'link': f'/admin/requirements/{r.pk}'})
    for e in CreditEntry.objects.filter(reason=CreditEntry.Reason.PACK).select_related('buyer').order_by('-created_at')[:n]:
        events.append({'at': e.created_at, 'kind': 'payment', 'title': 'Contact pack bought' + (' (test)' if e.test_mode else ''), 'text': f'{e.buyer.name or "Buyer"}: {e.pack.title()} pack · {e.change} contact{"" if e.change == 1 else "s"}', 'link': '/admin/transactions'})
    for t in Ticket.objects.select_related('user').order_by('-created_at')[:n]:
        events.append({'at': t.created_at, 'kind': 'message', 'title': 'Help question asked', 'text': f'{t.subject} ({t.user.name or "user"})', 'link': f'/admin/support/{t.pk}'})
    events.sort(key=lambda e: e['at'], reverse=True)
    return events[:n]


def performance(w):
    searches, empty = daily(DailyCount.Name.SEARCH), daily(DailyCount.Name.SEARCH_EMPTY)
    tickets = list(Ticket.objects.filter(w.now_q('created_at')).only('pk', 'created_at')[:2000])
    gaps = SearchGap.objects.filter(last_searched_at__gte=w.start_at).order_by('-searches', '-last_searched_at')[:5]
    votes = Faq.objects.aggregate(yes=Coalesce(Sum('helpful_yes'), 0), no=Coalesce(Sum('helpful_no'), 0))
    return {
        'searches': w.period(searches, 'day', total='count', dates=True),
        'emptySearches': w.period(empty, 'day', total='count', dates=True),
        'listingViews': w.period(daily(DailyCount.Name.LISTING_VIEW), 'day', total='count', dates=True),
        'activeUsers': w.distinct(ActiveDay.objects.all(), 'day', 'user'),
        'trend': {
            'searches': w.series(searches, 'day', total='count', dates=True),
            'emptySearches': w.series(empty, 'day', total='count', dates=True),
            'activeUsers': w.daily_average(w.series(ActiveDay.objects.all(), 'day', dates=True)),
        },
        'topGaps': [{'text': g.text, 'searches': g.searches} for g in gaps],
        'support': {
            'opened': w.period(Ticket.objects.all(), 'created_at'),
            'resolved': w.period(Ticket.objects.filter(resolved_at__isnull=False), 'resolved_at'),
            'waiting': Ticket.objects.filter(status__in=['open', 'in_progress'], waiting_on='staff').count(),
            'firstReplyHours': first_reply_hours(tickets),
        },
        'content': {
            'articleViews': Article.objects.aggregate(n=Coalesce(Sum('views'), 0))['n'],
            'faqYes': votes['yes'], 'faqNo': votes['no'],
        },
        'recent': recent(),
        'trackingSince': tracking_since(),
    }


SCREENS = {
    'overview': overview, 'users': users_screen, 'crops': crops, 'requirements': requirements_screen,
    'connections': connections, 'revenue': revenue, 'plans': plans, 'performance': performance,
}
