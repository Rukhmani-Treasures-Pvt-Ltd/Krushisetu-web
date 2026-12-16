"""Analytics screens, tracking and reports (analytics/stats.py, track.py, reports.py, views.py)."""
import json
from datetime import timedelta
from unittest import mock

from django.conf import settings
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from analytics import reports, stats, track
from analytics.models import ActiveDay, DailyCount, SavedReport
from buyers.models import ContactUnlock, CreditEntry
from listings.models import BoostRun, Listing
from payments.models import Payment
from requirements.models import Requirement

STRONG = 'Kh3t!-Mandi-2026'
Name = DailyCount.Name


@override_settings(
    PAYMENTS_TEST_MODE=True,
    CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}},
)
class AnalyticsTests(TestCase):
    def setUp(self):
        cache.clear()
        track.forget_active()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500301', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.farmer2 = User.objects.create_user(phone='+919876500302', role='farmer', name='Sunita', state='Maharashtra', district='Pune')
        self.buyer = User.objects.create_user(phone='+919876500303', role='buyer', name='Asha Traders', state='Maharashtra', district='Pune')
        self.boss = User.objects.create_superuser(phone='+919800000301', password=STRONG, name='Boss', email='boss@example.com')
        self.sunil = User.objects.create_user(phone='+919800000302', password=STRONG, role='staff', name='Sunil', email='s@example.com')
        self.onion = self.listing(self.farmer, 'Nashik Red Onion')
        self.rice = self.listing(self.farmer2, 'Basmati 1121', category='rice')

    def tearDown(self):
        track.forget_active()

    # ---------- helpers ----------

    def listing(self, owner, variety, category='vegetables', days_old=0):
        listing = Listing.objects.create(
            owner=owner, category=category, variety=variety, grade='A', quantity=10, unit='quintal',
            price=2000, location='Nashik', delivery='pickup', state='Maharashtra', district=owner.district,
        )
        if days_old:
            Listing.objects.filter(pk=listing.pk).update(created_at=timezone.now() - timedelta(days=days_old))
        return listing

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def screen(self, name, days=30, user=None):
        self.login(user or self.sunil)
        return self.client.get(reverse('adminpanel:analytics', args=[name]), {'days': days})

    def report(self, source, range_id='30d', user=None):
        self.login(user or self.sunil)
        return self.client.get(reverse('adminpanel:report', args=[source]), {'range': range_id})

    def daily_count(self, name):
        row = DailyCount.objects.filter(day=timezone.localdate(), name=name).first()
        return row.count if row else 0

    def unlock_and_buy(self):
        """The buyer buys a starter pack (test mode) and unlocks the onion farmer."""
        self.login(self.buyer)
        self.assertEqual(self.client.post(reverse('buyers:buy-pack', args=['starter'])).status_code, 200)
        self.assertEqual(self.client.post(reverse('listing-unlock', args=[self.onion.pk])).status_code, 200)

    # ---------- the window ----------

    def test_window_sizes_and_buckets(self):
        for days, step, buckets in ((7, 1, 7), (30, 3, 10), (90, 7, 13), (45, 3, 10)):
            w = stats.Window(days)
            self.assertEqual((w.step, len(w.buckets)), (step, buckets), days)
            self.assertEqual(w.buckets[0], timezone.localdate() - timedelta(days=w.days - 1))
            self.assertLessEqual(w.buckets[-1], timezone.localdate())

    def test_period_compares_with_the_window_before(self):
        self.listing(self.farmer, 'Old Onion', days_old=10)    # previous 7 days
        self.listing(self.farmer, 'Older Onion', days_old=20)  # before both windows
        w = stats.Window(7)
        self.assertEqual(w.period(Listing.objects.all(), 'created_at'), {'current': 2, 'previous': 1})
        self.assertEqual(sum(w.series(Listing.objects.all(), 'created_at')), 2)
        self.assertEqual(w.series(Listing.objects.all(), 'created_at')[-1], 2)  # both made today
        self.assertEqual(w.cumulative(Listing.objects.all(), 'created_at'), [2] * 6 + [4])

    def test_daily_average_uses_the_length_of_each_bucket(self):
        w = stats.Window(30)
        averages = w.daily_average([3] * len(w.buckets))
        self.assertEqual(averages[0], 1.0)
        last_length = (timezone.localdate() - w.buckets[-1]).days + 1
        self.assertEqual(averages[-1], round(3 / last_length, 1))

    # ---------- access ----------

    def test_only_staff_can_open_analytics_and_reports(self):
        self.client.credentials()
        self.assertEqual(self.client.get(reverse('adminpanel:analytics', args=['overview'])).status_code, 401)
        self.assertEqual(self.client.get(reverse('adminpanel:report', args=['users'])).status_code, 401)
        self.assertEqual(self.screen('overview', user=self.farmer).status_code, 403)
        self.assertEqual(self.report('users', user=self.buyer).status_code, 403)
        self.login(self.buyer)
        self.assertEqual(self.client.get(reverse('adminpanel:saved-reports')).status_code, 403)
        self.assertEqual(self.screen('overview').status_code, 200)
        self.assertEqual(self.screen('nothing').status_code, 404)
        self.assertEqual(self.report('nothing').status_code, 404)

    # ---------- screens ----------

    def test_every_screen_builds_for_every_window(self):
        self.unlock_and_buy()
        BoostRun.objects.create(listing=self.onion, plan='day', hours_paid=30, started_at=timezone.now(), ends_at=timezone.now() + timedelta(hours=30), shown=10, opened=2)
        Requirement.objects.create(buyer=self.buyer, category='vegetables', variety='Onion', quantity=50, needed_by=timezone.localdate() + timedelta(days=5), state='Maharashtra', district='Pune')
        for name in stats.SCREENS:
            for days in (7, 30, 90):
                response = self.screen(name, days)
                self.assertEqual(response.status_code, 200, (name, days))
                self.assertEqual(response.data['window']['days'], days)
                json.dumps(response.json())  # plain JSON all the way down
        self.assertEqual(self.screen('overview', 'abc').data['window']['days'], 30)

    def test_overview_counts(self):
        self.unlock_and_buy()
        User.objects.filter(pk=self.farmer2.pk).update(date_joined=timezone.now() - timedelta(days=40))
        data = self.screen('overview').data
        self.assertEqual((data['users']['total'], data['users']['current'], data['users']['previous']), (3, 2, 1))
        self.assertEqual((data['farmers'], data['buyers'], data['activeListings']), (2, 1, 2))
        self.assertEqual(data['unlocks']['current'], 1)
        self.assertEqual(data['topCategory']['count'], 1)
        self.assertEqual(data['activeUsers']['current'], 1)          # the buyer's API calls
        self.assertEqual(data['trackingSince'], timezone.localdate().isoformat())

    def test_revenue_in_test_mode_shows_list_price_not_money(self):
        self.unlock_and_buy()
        data = self.screen('revenue').data
        self.assertTrue(data['testMode'])
        self.assertEqual(data['purchases']['current'], 1)
        self.assertEqual(data['revenue']['current'], 0)
        price = settings.CONTACT_PACKS['starter']['price']
        self.assertEqual(data['testValue']['current'], price)
        starter = next(p for p in data['byPack'] if p['id'] == 'starter')
        self.assertEqual((starter['sold'], starter['credits'], starter['testValue']), (1, 1, price))

    def test_revenue_is_real_payments_for_packs_and_boosts_less_refunds(self):
        now = timezone.now()
        def payment(kind, item, amount, status='paid', **extra):
            Payment.objects.create(user=self.buyer, kind=kind, item=item, amount=amount, gateway='razorpay', test=False,
                                   order_id=f'order_{item}', status=status, **{'paid_at': now, **extra})
        payment('pack', 'standard', 1599)
        payment('boost', 'day', 89)
        payment('pack', 'starter', 100, 'refunded', refunded_at=now)
        payment('pack', 'premium', 1999, 'created', paid_at=None)   # never paid
        data = self.screen('revenue').data
        self.assertEqual((data['received']['current'], data['refunded']['current'], data['revenue']['current']), (1788, 100, 1688))
        self.assertEqual((data['packRevenue'], data['boostRevenue'], data['allTime']['revenue']), (1699, 89, 1688))
        self.assertEqual((sum(data['trend']['packs']), sum(data['trend']['boosts']), sum(data['trend']['refunds'])), (1699, 89, 100))
        rows = self.report('revenue').data['rows']
        self.assertEqual(sorted((r['item'], r['status'], r['net']) for r in rows), [('day', 'paid', 89), ('standard', 'paid', 1599), ('starter', 'refunded', 0)])

    def test_packs_and_boosts_screen(self):
        self.unlock_and_buy()
        now = timezone.now()
        BoostRun.objects.create(listing=self.onion, plan='day', hours_paid=30, started_at=now, ends_at=now + timedelta(hours=30), shown=10, opened=2, views=3)
        data = self.screen('plans').data
        self.assertEqual(data['credits'], {'sold': 1, 'used': 1, 'staff': 0, 'unused': 0})
        self.assertEqual((data['boosts']['current'], data['boostHours'], data['boostingNow']), (1, 30, 0))
        self.assertEqual(data['performance']['clickRate'], 0.2)
        self.assertEqual(next(p for p in data['byPlan'] if p['id'] == 'day')['count'], 1)
        self.assertEqual(data['topBoosts'][0]['title'], self.onion.title)

    def test_districts_are_counted_whatever_their_spelling(self):
        User.objects.create_user(phone='+919876500304', role='buyer', name='Ravi', state='Maharashtra', district='pune ')
        by_district = {d['label']: d['count'] for d in self.screen('users').data['byDistrict']}
        self.assertEqual(by_district, {'Pune': 3, 'Nashik': 1})

    def test_connections_screen_splits_by_source(self):
        self.unlock_and_buy()
        data = self.screen('connections').data
        self.assertEqual((data['total'], data['buyers']['current'], data['farmers']['current']), (1, 1, 1))
        self.assertEqual({s['id']: s['count'] for s in data['source']}, {'listing': 1, 'offer': 0})
        self.assertEqual(data['topFarmers'][0]['name'], 'Ramesh')

    # ---------- tracking ----------

    def test_searches_are_counted_once_per_search(self):
        self.login(self.buyer)
        url = reverse('listings:list')
        self.client.get(url, {'q': 'onion'})
        self.client.get(url, {'q': 'onion', 'page': '2'})            # paging is the same search
        self.client.get(url, {'q': 'zzqqxx dragonfruitxyz'})          # nothing at all
        self.client.get(url)                                           # browsing, not searching
        self.assertEqual((self.daily_count(Name.SEARCH), self.daily_count(Name.SEARCH_EMPTY)), (2, 1))
        self.login(self.sunil)
        self.client.get(url, {'q': 'onion'})                           # staff checks are left out
        self.assertEqual(self.daily_count(Name.SEARCH), 2)
        data = self.screen('performance').data
        self.assertEqual((data['searches']['current'], data['emptySearches']['current']), (2, 1))

    def test_listing_views_are_counted_like_the_view_counter(self):
        self.login(self.buyer)
        url = reverse('listings:view', args=[self.onion.pk])
        self.client.post(url)
        self.client.post(url)                                          # same person within 6 hours
        self.login(self.farmer)
        self.client.post(url)                                          # the owner
        self.assertEqual(self.daily_count(Name.LISTING_VIEW), 1)
        self.assertEqual(self.screen('crops').data['viewsInPeriod']['current'], 1)

    def test_count_adds_to_todays_row(self):
        track.count(Name.SEARCH)
        track.count(Name.SEARCH, 4)
        self.assertEqual(DailyCount.objects.get(name=Name.SEARCH).count, 5)

    def test_active_day_is_recorded_once_per_app_user_per_day(self):
        self.login(self.buyer)
        self.client.get(reverse('buyers:contacts'))
        self.client.get(reverse('buyers:contacts'))
        track.forget_active()                                          # a second server process
        self.client.get(reverse('buyers:contacts'))
        self.assertEqual(list(ActiveDay.objects.values_list('user', 'role', 'day')), [(self.buyer.pk, 'buyer', timezone.localdate())])
        self.client.get(reverse('listings:detail', args=[999999]))      # failed requests do not count
        self.login(self.farmer)
        self.client.get(reverse('listings:detail', args=[999999]))
        self.login(self.sunil)
        self.client.get(reverse('adminpanel:analytics', args=['overview']))  # staff are not app users
        self.client.credentials()
        self.client.get(reverse('listings:list'))                      # nor are guests
        self.assertEqual(ActiveDay.objects.count(), 1)

    # ---------- reports ----------

    def test_every_report_builds(self):
        self.unlock_and_buy()
        BoostRun.objects.create(listing=self.onion, plan='day', hours_paid=30, started_at=timezone.now(), ends_at=timezone.now() + timedelta(hours=30))
        Requirement.objects.create(buyer=self.buyer, category='vegetables', variety='Onion', quantity=50, needed_by=timezone.localdate() + timedelta(days=5), state='Maharashtra', district='Pune')
        expected = {'users': 3, 'crops': 2, 'requirements': 1, 'connections': 1, 'credits': 2, 'revenue': 1, 'boosts': 1}
        for source, rows in expected.items():
            data = self.report(source).data
            self.assertEqual(len(data['rows']), rows, source)
            self.assertFalse(data['truncated'])
            for row in data['rows']:
                self.assertTrue({'id', 'date', 'status'} <= set(row), source)
            json.dumps(self.report(source).json())

    def test_report_rows_are_flat_and_readable(self):
        self.unlock_and_buy()
        crop = next(r for r in self.report('crops').data['rows'] if r['id'] == self.onion.pk)
        self.assertEqual((crop['farmer'], crop['category'], crop['unlocks'], crop['status']), ('Ramesh', 'Vegetables', 1, 'active'))
        credits = self.report('credits').data['rows']
        self.assertEqual([(r['reason'], r['change'], r['status']) for r in credits], [('unlock', -1, 'unlock'), ('pack', 1, 'test')])
        buyer = next(r for r in self.report('users').data['rows'] if r['role'] == 'buyer')
        self.assertEqual((buyer['unlocks'], buyer['credits'], buyer['listings']), (1, 0, None))

    def test_report_periods(self):
        self.listing(self.farmer, 'Old Onion', days_old=40)
        counts = {r: len(self.report('crops', r).data['rows']) for r in ('today', '7d', '30d', '90d', 'all')}
        self.assertEqual(counts, {'today': 2, '7d': 2, '30d': 2, '90d': 3, 'all': 3})
        self.assertEqual(self.report('crops', 'forever').data['range'], '30d')
        self.assertLessEqual(reports.since('month').date(), timezone.localdate())
        self.assertEqual(reports.since('month').day, 1)

    def test_report_summary_counts_each_report(self):
        self.unlock_and_buy()
        self.listing(self.farmer, 'Old Onion', days_old=40)
        self.login(self.sunil)
        data = self.client.get(reverse('adminpanel:report-summary')).data
        self.assertEqual(data, {'range': '30d', 'users': 3, 'crops': 2, 'requirements': 0, 'connections': 1, 'credits': 2, 'revenue': 1, 'boosts': 0})
        self.assertEqual(self.client.get(reverse('adminpanel:report-summary'), {'range': '90d'}).data['crops'], 3)
        self.assertEqual(set(data) - {'range'}, set(reports.SOURCES))

    def test_reports_stop_at_the_row_limit(self):
        with mock.patch.object(reports, 'ROW_LIMIT', 1):
            data = self.report('crops').data
        self.assertEqual((len(data['rows']), data['truncated']), (1, True))

    # ---------- saved reports ----------

    def save(self, user=None, **fields):
        self.login(user or self.sunil)
        body = {'name': 'Nashik onions', 'kind': 'custom', 'source': 'crops', 'config': {'range': '90d', 'group': 'district', 'columns': ['crop', 'price']}}
        return self.client.post(reverse('adminpanel:saved-reports'), {**body, **fields}, format='json')

    def test_saving_and_listing_reports(self):
        response = self.save()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['createdBy'], response.data['createdById']), ('Sunil', self.sunil.pk))
        self.login(self.boss)
        listed = self.client.get(reverse('adminpanel:saved-reports')).data
        self.assertEqual([r['name'] for r in listed], ['Nashik onions'])  # shared with every staff member

    def test_saved_report_checks(self):
        for fields in (
            {'name': '   '},
            {'source': 'secrets'},
            {'config': {'range': '90d', 'sql': 'drop table'}},
            {'config': {'range': 'forever'}},
            {'config': {'columns': 'crop'}},
            {'config': ['crop']},
        ):
            self.assertEqual(self.save(**fields).status_code, 400, fields)
        self.assertEqual(SavedReport.objects.count(), 0)

    def test_only_the_creator_or_a_super_admin_changes_a_saved_report(self):
        report_id = self.save().data['id']
        url = reverse('adminpanel:saved-report', args=[report_id])
        other = User.objects.create_user(phone='+919800000303', password=STRONG, role='staff', name='Meena', email='m@example.com')
        self.login(other)
        self.assertEqual(self.client.patch(url, {'name': 'Mine now'}, format='json').status_code, 403)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.login(self.sunil)
        response = self.client.patch(url, {'name': 'Nashik onions 90 days'}, format='json')
        self.assertEqual((response.status_code, response.data['name']), (200, 'Nashik onions 90 days'))
        self.login(self.boss)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(SavedReport.objects.exists())

    def test_a_saved_report_outlives_the_staff_member(self):
        report_id = self.save().data['id']
        self.sunil.delete()
        report = SavedReport.objects.get(pk=report_id)
        self.assertEqual((report.created_by, report.created_by_name), (None, 'Sunil'))


class ContactUnlockSanity(TestCase):
    """The connection screen reads ContactUnlock fields by name; fail loudly if they move."""

    def test_fields_used_by_analytics_exist(self):
        names = {f.name for f in ContactUnlock._meta.get_fields()}
        self.assertTrue({'buyer', 'farmer', 'listing', 'requirement', 'farmer_name', 'crop_category', 'crop_variety', 'expires_at'} <= names)
        names = {f.name for f in CreditEntry._meta.get_fields()}
        self.assertTrue({'reason', 'change', 'pack', 'amount_paid', 'test_mode', 'balance_after'} <= names)
