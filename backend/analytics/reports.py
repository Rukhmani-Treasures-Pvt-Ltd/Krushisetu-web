"""Rows for the admin Reports pages (docs/Analytics-Module.md).

Each report is one kind of record over a period: today, the last 7 / 30 / 90 days, this month or all
time. Rows are flat (names, not ids) so the admin panel can group, chart and export them to CSV as
they are. At most ROW_LIMIT rows (newest first); `truncated` says when there were more.
"""
from datetime import datetime, time, timedelta

from django.conf import settings
from django.db.models import Count, Q
from django.utils import timezone

from accounts.models import User
from buyers.models import ContactUnlock, CreditEntry
from listings.models import BoostRun, Listing
from payments.models import Payment
from requirements.models import Requirement

ROW_LIMIT = 5000
RANGES = {'today': 1, '7d': 7, '30d': 30, '90d': 90, 'month': None, 'all': None}
CATEGORY = dict(Listing.Category.choices)
STATE = dict(User._meta.get_field('state').choices)


def since(range_id):
    """The first moment in the period, or None for all time."""
    today = timezone.localdate()
    if range_id == 'all':
        return None
    first = today.replace(day=1) if range_id == 'month' else today - timedelta(days=RANGES.get(range_id, 30) - 1)
    return timezone.make_aware(datetime.combine(first, time.min), timezone.get_current_timezone())


def iso(value):
    return value.isoformat() if value else None


def users(start):
    rows = User.objects.filter(role__in=('farmer', 'buyer')).annotate(
        listing_count=Count('listings', filter=~Q(listings__status=Listing.Status.DELETED), distinct=True),
        unlock_count=Count('unlocked_contacts', distinct=True),
    )
    if start:
        rows = rows.filter(date_joined__gte=start)
    for u in rows.order_by('-date_joined')[:ROW_LIMIT + 1]:
        yield {
            'id': u.pk, 'name': u.name, 'role': u.role, 'phone': u.phone, 'state': STATE.get(u.state, u.state), 'district': u.district,
            'language': u.get_language_display(), 'listings': u.listing_count if u.role == 'farmer' else None,
            'unlocks': u.unlock_count if u.role == 'buyer' else None, 'credits': u.contact_credits if u.role == 'buyer' else None,
            'date': iso(u.date_joined), 'lastLogin': iso(u.last_login), 'status': 'active' if u.is_active else 'blocked',
        }


def crops(start):
    rows = Listing.objects.select_related('owner').annotate(
        save_count=Count('saves', distinct=True), unlock_count=Count('unlocks', distinct=True),
    )
    if start:
        rows = rows.filter(created_at__gte=start)
    now = timezone.now()
    for x in rows.order_by('-created_at')[:ROW_LIMIT + 1]:
        yield {
            'id': x.pk, 'crop': x.title, 'category': CATEGORY.get(x.category, x.category), 'farmer': x.owner.name, 'farmerId': x.owner_id,
            'state': STATE.get(x.state, x.state), 'district': x.district, 'taluka': x.taluka, 'quantity': float(x.quantity), 'unit': x.unit,
            'price': float(x.price), 'priceUnit': x.price_unit,
            'pricePerQuintal': float(x.price_per_quintal) if x.price_per_quintal is not None else None, 'grade': x.grade, 'views': x.views,
            'saves': x.save_count, 'unlocks': x.unlock_count, 'boosted': bool(x.boosted_until and x.boosted_until > now),
            'date': iso(x.created_at), 'status': x.status,
        }


def requirements(start):
    rows = Requirement.objects.select_related('buyer').annotate(offer_count=Count('offers', distinct=True))
    if start:
        rows = rows.filter(created_at__gte=start)
    for r in rows.order_by('-created_at')[:ROW_LIMIT + 1]:
        yield {
            'id': r.pk, 'crop': r.title, 'category': CATEGORY.get(r.category, r.category), 'buyer': r.buyer.name, 'buyerId': r.buyer_id,
            'quantity': float(r.quantity), 'unit': r.unit, 'price': float(r.price) if r.price is not None else None,
            'state': STATE.get(r.state, r.state), 'district': r.district, 'neededBy': iso(r.needed_by), 'offers': r.offer_count,
            'date': iso(r.created_at), 'status': r.shown_status,
        }


def connections(start):
    rows = ContactUnlock.objects.select_related('buyer', 'farmer')
    if start:
        rows = rows.filter(created_at__gte=start)
    now = timezone.now()
    for c in rows.order_by('-created_at')[:ROW_LIMIT + 1]:
        yield {
            'id': c.pk, 'buyer': c.buyer.name, 'buyerId': c.buyer_id, 'farmer': c.farmer_name, 'farmerId': c.farmer_id,
            'farmerDistrict': c.farmer.district if c.farmer else '', 'crop': c.crop_variety, 'category': CATEGORY.get(c.crop_category, c.crop_category),
            'source': 'offer' if c.requirement_id else 'listing', 'listingId': c.listing_id, 'requirementId': c.requirement_id,
            'date': iso(c.created_at), 'expiresAt': iso(c.expires_at), 'status': 'visible' if c.expires_at > now else 'expired',
        }


def credits(start):
    rows = CreditEntry.objects.select_related('buyer', 'created_by')
    if start:
        rows = rows.filter(created_at__gte=start)
    for e in rows.order_by('-created_at', '-id')[:ROW_LIMIT + 1]:
        yield {
            'id': e.pk, 'buyer': e.buyer.name, 'buyerId': e.buyer_id, 'reason': e.reason, 'change': e.change, 'balance': e.balance_after,
            'pack': e.pack, 'amount': e.amount_paid, 'testMode': e.test_mode, 'note': e.note,
            'by': (e.created_by.name or e.created_by.email) if e.created_by else '', 'date': iso(e.created_at),
            'status': 'test' if e.test_mode else ('paid' if e.reason == 'pack' else e.reason),
        }


def taken():
    """Payments where money changed hands (refunded ones included)."""
    return Payment.objects.filter(status__in=(Payment.Status.PAID, Payment.Status.REFUNDED))


def revenue(start):
    rows = taken().select_related('user')
    if start:
        rows = rows.filter(paid_at__gte=start)
    for p in rows.order_by('-paid_at', '-id')[:ROW_LIMIT + 1]:
        refunded = p.status == Payment.Status.REFUNDED
        yield {
            'id': p.pk, 'payer': p.user_name, 'payerId': p.user_id, 'role': p.user.role if p.user else '',
            'district': p.user.district if p.user else '', 'kind': p.kind, 'item': p.item, 'crop': p.listing_title,
            'amount': p.amount, 'refunded': p.amount if refunded else 0, 'net': 0 if refunded else p.amount,
            'testMode': p.test, 'paymentId': p.payment_id, 'date': iso(p.paid_at),
            'status': 'refunded' if refunded else ('test' if p.test else 'paid'),
        }


def boosts(start):
    rows = BoostRun.objects.select_related('listing', 'listing__owner')
    if start:
        rows = rows.filter(started_at__gte=start)
    now = timezone.now()
    for b in rows.order_by('-started_at', '-id')[:ROW_LIMIT + 1]:
        yield {
            'id': b.pk, 'listingId': b.listing_id, 'crop': b.listing.title, 'category': CATEGORY.get(b.listing.category, b.listing.category),
            'farmer': b.listing.owner.name, 'farmerId': b.listing.owner_id, 'district': b.listing.district, 'plan': b.plan,
            'hours': b.hours_paid, 'shown': b.shown, 'opened': b.opened, 'views': b.views,
            'clickRate': round(b.opened / b.shown, 4) if b.shown else None,
            'date': iso(b.started_at), 'endsAt': iso(b.ends_at), 'status': 'running' if b.ends_at > now else 'ended',
        }


SOURCES = {
    'users': users, 'crops': crops, 'requirements': requirements, 'connections': connections,
    'credits': credits, 'revenue': revenue, 'boosts': boosts,
}


def summary(range_id='30d'):
    """How many rows each report has in the period (the Reports overview cards)."""
    start = since(range_id)
    return {
        'range': range_id,
        'users': User.objects.filter(role__in=('farmer', 'buyer'), date_joined__gte=start).count(),
        'crops': Listing.objects.filter(created_at__gte=start).count(),
        'requirements': Requirement.objects.filter(created_at__gte=start).count(),
        'connections': ContactUnlock.objects.filter(created_at__gte=start).count(),
        'credits': CreditEntry.objects.filter(created_at__gte=start).count(),
        'revenue': taken().filter(paid_at__gte=start).count(),
        'boosts': BoostRun.objects.filter(started_at__gte=start).count(),
    }


def build(source, range_id):
    rows = list(SOURCES[source](since(range_id)))
    return {'range': range_id, 'rows': rows[:ROW_LIMIT], 'truncated': len(rows) > ROW_LIMIT, 'testMode': settings.PAYMENTS_TEST_MODE}
