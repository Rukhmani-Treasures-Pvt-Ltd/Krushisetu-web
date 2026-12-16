"""Smart Boost, stage 1: bonus factors, placement limits, Sponsored rows, boost rules, report and preview."""
import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal
from io import BytesIO
from types import SimpleNamespace
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers.models import ContactUnlock
from listings import boost
from listings.models import BoostRun, Listing, ListingPhoto
from listings.search import reset_speller

MEDIA = tempfile.mkdtemp(prefix='krushisetu-test-boost-')
NOW = timezone.now()


class Photos:
    def __init__(self, count):
        self.items = [object()] * count

    def all(self):
        return self.items


class FactorTests(SimpleTestCase):
    def test_relevance(self):
        self.assertEqual(boost.relevance_factor(10, browsing=True), 1.0)
        self.assertEqual(boost.relevance_factor(40, browsing=False), 1.0)
        self.assertEqual(boost.relevance_factor(30, browsing=False), 0.75)
        self.assertEqual(boost.relevance_factor(20, browsing=False), 0.5)
        self.assertEqual(boost.relevance_factor(10, browsing=False), 0.0)  # place only: no bonus

    def test_price_fairness(self):
        self.assertEqual(boost.price_factor(Decimal(2000), None), 1.0)            # market unknown
        self.assertEqual(boost.price_factor(Decimal(1100), Decimal(1000)), 1.0)   # 10% above
        self.assertEqual(boost.price_factor(Decimal(1200), Decimal(1000)), 1.0)   # 20% above: still fair
        self.assertEqual(boost.price_factor(Decimal(1300), Decimal(1000)), 0.5)   # 30% above
        self.assertEqual(boost.price_factor(Decimal(1600), Decimal(1000)), 0.0)   # 60% above

    def test_quality(self):
        self.assertEqual(boost.quality_factor(SimpleNamespace(photos=Photos(1), description='')), 0.6)
        self.assertEqual(boost.quality_factor(SimpleNamespace(photos=Photos(2), description='')), 1.0)
        self.assertEqual(boost.quality_factor(SimpleNamespace(photos=Photos(1), description='Dry, sorted, bagged onions')), 1.0)


def item(pk, score, bonus=0, owner=None, age=0):
    return SimpleNamespace(id=pk, owner_id=owner or pk, score=score, bonus=bonus, created_at=NOW - timedelta(minutes=age))


class PlaceTests(SimpleTestCase):
    def ids(self, ranked):
        return [(l.id, l.sponsored) for l in ranked]

    def test_bonus_moves_a_listing_up(self):
        ranked = boost.place([item(1, 80), item(2, 70), item(3, 60, bonus=25)])
        self.assertEqual(self.ids(ranked), [(3, True), (1, False), (2, False)])  # 60 + 25 = 85
        self.assertEqual(ranked[0].final, 85)

    def test_at_most_three_per_block_one_per_farmer_never_two_in_a_row(self):
        organic = [item(100 + i, 50 - i) for i in range(20)]
        boosted = [item(1, 45, 25, owner=7), item(2, 44, 25, owner=7), item(3, 43, 25), item(4, 42, 25), item(5, 41, 25)]
        ranked = boost.place(organic + boosted)
        first_block = ranked[:12]
        sponsored = [l for l in first_block if l.sponsored]
        self.assertEqual(len(sponsored), 3)
        self.assertEqual(len({l.owner_id for l in sponsored}), 3)  # farmer 7 only once
        flags = [l.sponsored for l in ranked]
        self.assertFalse(any(a and b for a, b in zip(flags, flags[1:])))  # never two in a row
        self.assertEqual(len(ranked), 25)                                  # nobody lost

    def test_a_boost_that_cannot_use_its_bonus_competes_with_its_normal_score(self):
        ranked = boost.place([item(1, 90, 25), item(2, 89, 25), item(3, 10)])
        # 1 takes the top with its bonus; 2 may not follow it directly, but 89 still beats 10 on merit.
        self.assertEqual(self.ids(ranked), [(1, True), (2, False), (3, False)])

    def test_zero_bonus_is_a_normal_listing(self):
        ranked = boost.place([item(1, 50, 0), item(2, 60)])
        self.assertEqual(self.ids(ranked), [(2, False), (1, False)])


def image():
    out = BytesIO()
    Image.new('RGB', (40, 40), (200, 60, 90)).save(out, 'JPEG')
    return SimpleUploadedFile('p.jpg', out.getvalue(), content_type='image/jpeg')


@override_settings(MEDIA_ROOT=MEDIA, PAYMENTS_TEST_MODE=True, CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class SmartBoostApiTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        cache.clear()
        reset_speller()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500031', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.other = User.objects.create_user(phone='+919876500032', role='farmer', name='Suresh', state='Maharashtra', district='Pune')
        self.buyer = User.objects.create_user(phone='+919876500033', role='buyer', name='Asha', state='Maharashtra', district='Nashik')

    def make(self, owner=None, variety='Red Onion', price=1500, days_old=0, photos=1, district='Nashik', boosted=False, **changes):
        values = {'owner': owner or self.other, 'category': 'vegetables', 'variety': variety, 'grade': 'B', 'quantity': Decimal(10),
                  'price': Decimal(price), 'location': district, 'district': district, 'state': 'Maharashtra', 'delivery': 'pickup',
                  'created_at': timezone.now() - timedelta(days=days_old), **changes}
        if boosted:
            values['boosted_until'] = timezone.now() + timedelta(hours=10)
        listing = Listing.objects.create(**values)
        if boosted:
            BoostRun.objects.create(listing=listing, plan='day', hours_paid=11, started_at=timezone.now() - timedelta(hours=1),
                                    ends_at=values['boosted_until'])
        for position in range(photos):
            ListingPhoto.objects.create(listing=listing, image=image(), position=position)
        return listing

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def best(self, **params):
        response = self.client.get(reverse('listings:list'), {'sort': 'best', **params})
        self.assertEqual(response.status_code, 200)
        return [(item['id'], item['sponsored']) for item in response.data['results']]

    # ---------- best match ----------

    def test_boost_moves_up_and_is_marked_sponsored(self):
        # Scores (guest, so no nearness): top 70, middle 57, boosted 44 + bonus 25 = 69.
        top = self.make(photos=3, grade='Premium', delivery='both', description='Sorted and bagged onions, ready to load today.')
        middle = self.make(days_old=2)
        boosted = self.make(days_old=28, boosted=True, description='Dry onions, sorted by size.')
        self.assertEqual(self.best(q='onion'), [(top.id, False), (boosted.id, True), (middle.id, False)])

    def test_piece_prices_are_judged_against_piece_prices_only(self):
        for price in (60, 62, 58):  # per dozen -> about ₹5 a piece
            self.make(variety='Banana', price=price, price_unit='dozen')
        for price in (40, 42, 38):  # per kg: a different way of pricing, not compared
            self.make(variety='Banana', price=price, price_unit='kg')
        mine = self.make(owner=self.farmer, variety='Banana', price=Decimal('5.50'), price_unit='piece', boosted=True)
        average, count = boost.market_averages([mine])[mine.id]
        self.assertEqual(count, 3)
        self.assertAlmostEqual(float(average), 5.0, places=2)
        self.assertEqual(boost.price_factor(mine.base_price, average), 1.0)  # 10% above: fair

    def test_overpriced_boost_gets_no_bonus(self):
        for _ in range(3):
            self.make(price=1000, days_old=1)  # market: ₹1,000 per quintal
        fair = self.make(price=1100, days_old=5, boosted=True, owner=self.farmer, description='Fresh and dry onions.')
        costly = self.make(price=1700, days_old=5, boosted=True, description='Fresh and dry onions.')
        flags = dict(self.best(q='onion'))
        self.assertTrue(flags[fair.id])
        self.assertFalse(flags[costly.id])
        self.assertEqual(self.best(q='onion')[0], (fair.id, True))

    def test_place_only_match_gets_no_bonus(self):
        onion = self.make(days_old=1)
        garlic = self.make(variety='Garlic', district='Kanda Bazaar', boosted=True, description='Strong white garlic bulbs.')
        self.assertEqual(self.best(q='kanda'), [(onion.id, False), (garlic.id, False)])

    def test_newest_and_price_sorts_ignore_boosts(self):
        boosted = self.make(days_old=3, boosted=True)
        plain = self.make(days_old=1)
        ids = [i['id'] for i in self.client.get(reverse('listings:list')).data['results']]
        self.assertEqual(ids, [plain.id, boosted.id])
        flags = [i['sponsored'] for i in self.client.get(reverse('listings:list')).data['results']]
        self.assertEqual(flags, [False, False])

    def test_bonus_stops_by_itself_when_the_boost_ends(self):
        plain = self.make(days_old=1)
        boosted = self.make(days_old=3, boosted=True, description='Dry onions, sorted by size.')
        self.assertEqual(self.best(), [(boosted.id, True), (plain.id, False)])
        Listing.objects.filter(pk=boosted.pk).update(boosted_until=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.best(), [(plain.id, False), (boosted.id, False)])

    # ---------- Sponsored rows ----------

    def test_sponsored_rows_one_per_farmer_and_turns_every_hour(self):
        third = User.objects.create_user(phone='+919876500034', role='farmer', name='Ganesh', state='Maharashtra', district='Pune')
        a = self.make(owner=self.farmer, boosted=True, photos=3)
        self.make(owner=self.farmer, variety='Tomato', boosted=True)          # same farmer: only the best one
        b = self.make(owner=self.other, boosted=True, days_old=2, photos=2)
        c = self.make(owner=third, boosted=True, days_old=4, photos=2)
        self.make(owner=third, variety='Potato')                               # not boosted
        url = reverse('listings:sponsored')
        hour = int(timezone.now().timestamp() // 3600)
        orders = []
        for shift in range(3):
            moment = timezone.datetime.fromtimestamp((hour + shift) * 3600 + 60, tz=timezone.get_current_timezone())
            with mock.patch('django.utils.timezone.now', return_value=moment):
                data = self.client.get(url).data
            orders.append([item['id'] for item in data['results']])
            self.assertTrue(all(item['sponsored'] for item in data['results']))
        self.assertTrue(all(sorted(order) == sorted([a.id, b.id, c.id]) for order in orders))
        self.assertEqual(len({order[0] for order in orders}), 3)  # each farmer gets the front in turn

    def test_sponsored_rows_leave_out_overpriced(self):
        for _ in range(3):
            self.make(price=1000)
        costly = self.make(price=2000, boosted=True)
        fair = self.make(owner=self.farmer, price=1000, boosted=True)
        ids = [item['id'] for item in self.client.get(reverse('listings:sponsored')).data['results']]
        self.assertEqual(ids, [fair.id])
        self.assertNotIn(costly.id, ids)

    # ---------- buying a boost ----------

    def test_boost_rules_and_report(self):
        self.login(self.farmer)
        onion = self.make(owner=self.farmer)
        url = reverse('listings:boost', args=[onion.id])
        first = self.client.post(url, {'plan': 'weekend'}, format='json')
        self.assertEqual(first.status_code, 200)
        self.assertIsNotNone(first.data['boost']['startedAt'])
        self.assertEqual(first.data['boost']['views'], 0)
        self.client.post(url, {'plan': 'weekend'}, format='json')                     # 6 days ahead: fine
        third = self.client.post(url, {'plan': 'weekend'}, format='json')             # 9 days: too long
        self.assertEqual(third.data['code'], 'boost_too_long')

        second_onion = self.make(owner=self.farmer, variety='Nashik Onion')
        same = self.client.post(reverse('listings:boost', args=[second_onion.id]), {'plan': 'quick'}, format='json')
        self.assertEqual(same.data['code'], 'boost_same_crop')
        tomato = self.make(owner=self.farmer, variety='Tomato')
        self.assertEqual(self.client.post(reverse('listings:boost', args=[tomato.id]), {'plan': 'quick'}, format='json').status_code, 200)

        # A buyer views it and unlocks the number during the boost.
        self.login(self.buyer)
        self.client.post(reverse('listings:view', args=[onion.id]))
        ContactUnlock.objects.create(buyer=self.buyer, farmer=self.farmer, listing=onion, farmer_name='Ramesh',
                                     phone='+919876500031', crop_category='vegetables', crop_variety='Red Onion')
        public = self.client.get(reverse('listings:detail', args=[onion.id])).data
        self.assertNotIn('views', public['boost'])  # the report is only for the farmer
        self.assertIsNone(public['lastBoost'])

        self.login(self.farmer)
        mine = self.client.get(reverse('listings:detail', args=[onion.id])).data
        self.assertEqual((mine['boost']['views'], mine['boost']['unlocks']), (1, 1))

        # The boost ends: the bonus stops and the card gets the "Boost ended" report.
        now = timezone.now()
        Listing.objects.filter(pk=onion.pk).update(boosted_until=now - timedelta(minutes=1))
        BoostRun.objects.filter(listing=onion).update(started_at=now - timedelta(hours=2), ends_at=now - timedelta(minutes=1))
        ContactUnlock.objects.filter(listing=onion).update(created_at=now - timedelta(minutes=30))
        ended = self.client.get(reverse('listings:detail', args=[onion.id])).data
        self.assertIsNone(ended['boost'])
        self.assertEqual((ended['lastBoost']['views'], ended['lastBoost']['unlocks']), (1, 1))
        # Boosting again starts a fresh report.
        again = self.client.post(url, {'plan': 'quick'}, format='json').data
        self.assertEqual(again['boost']['views'], 0)
        self.assertEqual(BoostRun.objects.filter(listing=onion).count(), 2)  # extensions kept one run; this is a new one

    # ---------- preview ----------

    def test_preview_shows_place_without_and_with_boost_and_tips(self):
        for days in range(8):
            self.make(days_old=days, price=1000, photos=2, grade='A')
        mine = self.make(owner=self.farmer, days_old=9, price=1300)  # 30% above, 1 photo, no description
        self.login(self.farmer)
        data = self.client.get(reverse('listings:boost-preview', args=[mine.id])).data
        self.assertEqual(data['search'], 'onion')
        self.assertEqual(data['total'], 9)
        self.assertEqual(data['placeWithout'], 9)
        self.assertLess(data['placeWith'], data['placeWithout'])
        self.assertEqual(data['factors'], {'relevance': 1.0, 'price': 0.5, 'quality': 0.6})
        self.assertEqual(data['bonus'], 7.5)
        self.assertEqual(data['market']['percentAbove'], 30)
        self.assertEqual([tip['code'] for tip in data['tips']], ['price_high', 'add_details'])

        self.login(self.other)
        self.assertEqual(self.client.get(reverse('listings:boost-preview', args=[mine.id])).status_code, 404)
