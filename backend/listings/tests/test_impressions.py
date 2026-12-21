"""Algorithm 4: counting how often boosts are shown (server side) and opened, the flush, and the boost report."""
import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal
from io import BytesIO, StringIO
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers.models import ContactUnlock
from listings import impressions
from listings.models import BoostRun, Listing, ListingPhoto
from listings.search import reset_speller

MEDIA = tempfile.mkdtemp(prefix='krushisetu-test-impressions-')
STRONG = {'photos': 3, 'grade': 'Premium', 'delivery': 'both', 'description': 'Sorted and bagged onions, ready to load today.'}
 

def image():
    out = BytesIO()
    Image.new('RGB', (40, 40), (200, 60, 90)).save(out, 'JPEG')
    return SimpleUploadedFile('p.jpg', out.getvalue(), content_type='image/jpeg')


@override_settings(MEDIA_ROOT=MEDIA, PAYMENTS_TEST_MODE=True, CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class ImpressionTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        cache.clear()
        reset_speller()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500041', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.other = User.objects.create_user(phone='+919876500042', role='farmer', name='Suresh', state='Maharashtra', district='Pune')
        self.buyer = User.objects.create_user(phone='+919876500043', role='buyer', name='Asha', state='Maharashtra', district='Nashik')
        self.buyer2 = User.objects.create_user(phone='+919876500044', role='buyer', name='Meena', state='Maharashtra', district='Pune')

    def make(self, owner=None, days_old=0, photos=1, boosted=False, **changes):
        values = {'owner': owner or self.other, 'category': 'vegetables', 'variety': 'Red Onion', 'grade': 'B', 'quantity': Decimal(10),
                  'price': Decimal(1500), 'location': 'Nashik', 'district': 'Nashik', 'state': 'Maharashtra', 'delivery': 'pickup',
                  'created_at': timezone.now() - timedelta(days=days_old), **changes}
        now = timezone.now()
        if boosted:
            values['boosted_until'] = now + timedelta(hours=10)
        listing = Listing.objects.create(**values)
        for position in range(photos):
            ListingPhoto.objects.create(listing=listing, image=image(), position=position)
        if boosted:
            listing.run = BoostRun.objects.create(listing=listing, plan='day', hours_paid=11, started_at=now - timedelta(hours=1), ends_at=values['boosted_until'])
        return listing

    def boosted_listing(self):
        return self.make(owner=self.farmer, days_old=3, boosted=True, description='Dry onions, sorted by size.')

    def login(self, user=None):
        self.client.credentials(**({'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'} if user else {}))

    def best(self, **params):
        response = self.client.get(reverse('listings:list'), {'sort': 'best', 'q': 'onion', **params})
        self.assertEqual(response.status_code, 200)
        return response.data['results']

    def live(self, run):
        """Stored + still in Redis, as the farmer sees it."""
        run.refresh_from_db()
        return impressions.report(run, unlocks=0)

    # ---------- shown ----------

    def test_best_match_counts_the_sponsored_listing_once_per_viewer(self):
        mine = self.boosted_listing()
        self.make(days_old=1)
        results = self.best()
        self.assertEqual((results[0]['id'], results[0]['sponsored']), (mine.id, True))
        self.best()                                   # same guest again within 30 minutes: not counted
        self.assertEqual(self.live(mine.run)['shown'], 1)
        self.assertEqual(self.live(mine.run)['averagePlace'], 1.0)

        self.login(self.buyer)
        self.best()                                   # another viewer counts
        self.login(self.farmer)
        self.best()                                   # the owner seeing their own listing does not
        self.assertEqual(self.live(mine.run)['shown'], 2)

    def test_not_counted_when_the_boost_did_not_place_it(self):
        mine = self.make(owner=self.farmer, boosted=True, price=4000, description='Dry onions, sorted by size.')  # bonus 0
        for _ in range(3):
            self.make()
        self.assertFalse(next(item for item in self.best() if item['id'] == mine.id)['sponsored'])
        self.client.get(reverse('listings:list'), {'q': 'onion'})          # newest first: boosts play no part
        self.assertEqual(self.live(mine.run)['shown'], 0)

    def test_place_counts_across_pages(self):
        # Three strong listings score 70; the boosted one 44 + 25 = 69, so it is 4th: page 2 of size 2.
        for days in range(3):
            self.make(days_old=days, **STRONG)
        mine = self.make(owner=self.farmer, days_old=28, boosted=True, description='Dry onions, sorted by size.')
        page = self.best(pageSize=2, page=2)
        self.assertEqual((page[1]['id'], page[1]['sponsored']), (mine.id, True))
        self.assertEqual(self.live(mine.run)['averagePlace'], 4.0)

    def test_sponsored_row_counts_shown_without_a_place(self):
        mine = self.boosted_listing()
        self.client.get(reverse('listings:sponsored'))
        report = self.live(mine.run)
        self.assertEqual((report['shown'], report['averagePlace']), (1, None))

    def test_a_counter_failure_never_breaks_the_page(self):
        self.boosted_listing()
        with mock.patch('listings.impressions._count_shown', side_effect=ConnectionError('redis down')):
            with self.assertLogs('listings.impressions', 'WARNING'):
                self.assertEqual(len(self.best()), 1)

    # ---------- opened ----------

    def test_opened_from_a_sponsored_card_gives_the_click_rate(self):
        mine = self.boosted_listing()
        self.best()                                                         # shown to a guest
        self.login(self.buyer)
        self.best()                                                         # shown to Asha
        self.client.post(reverse('listings:view', args=[mine.id]), {'from': 'sponsored'}, format='json')
        self.login(self.buyer2)
        self.client.post(reverse('listings:view', args=[mine.id]), format='json')   # opened some other way
        self.login(self.farmer)
        self.client.post(reverse('listings:view', args=[mine.id]), {'from': 'sponsored'}, format='json')  # owner: not counted
        report = self.live(mine.run)
        self.assertEqual((report['shown'], report['opened'], report['views']), (2, 1, 2))
        self.assertEqual(report['clickRate'], 50.0)

    # ---------- flush ----------

    def test_flush_moves_counts_to_the_database_without_changing_totals(self):
        mine = self.boosted_listing()
        self.best()
        self.login(self.buyer)
        self.best()
        self.assertEqual(self.live(mine.run)['shown'], 2)
        out = StringIO()
        call_command('flush_boost_counts', stdout=out)
        self.assertIn('1 boost', out.getvalue())
        mine.run.refresh_from_db()
        self.assertEqual((mine.run.shown, mine.run.place_total, mine.run.place_count), (2, 2, 2))
        self.assertEqual(impressions.pending([mine.run.id])[mine.run.id], {'shown': 0, 'place_total': 0, 'place_count': 0})
        self.assertEqual(self.live(mine.run)['shown'], 2)                     # nothing counted twice
        self.login(self.buyer2)
        self.best()
        self.assertEqual(self.live(mine.run)['shown'], 3)                     # counting carries on after a flush
        self.assertEqual(impressions.flush(), 1)
        self.assertEqual(impressions.flush(), 0)                              # nothing left to move

    # ---------- runs and the report ----------

    def test_extending_keeps_one_run_and_a_new_boost_starts_another(self):
        self.login(self.farmer)
        onion = self.make(owner=self.farmer)
        url = reverse('listings:boost', args=[onion.id])
        self.client.post(url, {'plan': 'quick'}, format='json')
        self.client.post(url, {'plan': 'day'}, format='json')
        run = BoostRun.objects.get(listing=onion)
        self.assertEqual((run.hours_paid, run.plan), (45, 'day'))
        Listing.objects.filter(pk=onion.pk).update(boosted_until=timezone.now() - timedelta(minutes=1))
        BoostRun.objects.filter(pk=run.pk).update(ends_at=timezone.now() - timedelta(minutes=1))
        self.client.post(url, {'plan': 'quick'}, format='json')
        self.assertEqual(BoostRun.objects.filter(listing=onion).count(), 2)

    def test_deleting_a_listing_ends_its_boost_run(self):
        mine = self.boosted_listing()
        self.login(self.farmer)
        self.client.delete(reverse('listings:detail', args=[mine.id]))
        mine.run.refresh_from_db()
        self.assertLessEqual(mine.run.ends_at, timezone.now())

    def test_report_has_the_running_boost_history_and_a_low_click_tip(self):
        mine = self.boosted_listing()
        now = timezone.now()
        old = BoostRun.objects.create(listing=mine, plan='weekend', hours_paid=72, started_at=now - timedelta(days=10),
                                      ends_at=now - timedelta(days=7), shown=40, opened=4, place_total=120, place_count=40)
        mine.run.shown, mine.run.opened = 150, 1                            # seen a lot, almost never opened
        mine.run.save()
        unlock = ContactUnlock.objects.create(buyer=self.buyer, farmer=self.farmer, listing=mine, farmer_name='Ramesh',
                                              phone='+919876500041', crop_category='vegetables', crop_variety='Red Onion')
        ContactUnlock.objects.filter(pk=unlock.pk).update(created_at=now - timedelta(days=8))  # during the old boost
        self.login(self.farmer)
        data = self.client.get(reverse('listings:boost-report', args=[mine.id])).data
        self.assertTrue(data['current']['running'])
        self.assertEqual((data['current']['shown'], data['current']['clickRate']), (150, 0.7))
        self.assertEqual([tip['code'] for tip in data['tips']], ['low_clicks'])
        self.assertEqual(len(data['history']), 1)
        past = data['history'][0]
        self.assertEqual((past['plan'], past['shown'], past['clickRate'], past['averagePlace'], past['unlocks']), ('weekend', 40, 10.0, 3.0, 1))

        mine_card = self.client.get(reverse('listings:mine')).data[0]
        self.assertEqual((mine_card['boost']['shown'], mine_card['boost']['tips'][0]['code']), (150, 'low_clicks'))
        self.assertEqual(old.listing_id, mine.id)

        self.login(self.other)
        self.assertEqual(self.client.get(reverse('listings:boost-report', args=[mine.id])).status_code, 404)

    def test_advertised_listings_page_shows_boosted_only_once_per_viewer(self):
        mine = self.boosted_listing()
        self.login(self.buyer)
        for _ in range(2):                            # the same buyer opens the row twice: counted once
            row = self.client.get(reverse('listings:sponsored')).data['results']
            self.assertEqual([item['id'] for item in row], [mine.id])
        page = self.best()                            # and Best match shows it once, not counted again
        self.assertEqual([(item['id'], item['sponsored']) for item in page], [(mine.id, True)])
        self.assertEqual(self.live(mine.run)['shown'], 1)

    def test_sponsored_filter_works_even_without_a_query_string(self):
        mine = self.boosted_listing()
        self.make()                                   # not boosted: left out of the sponsored row
        row = self.client.get(reverse('listings:sponsored')).data['results']
        self.assertEqual([(item['id'], item['sponsored']) for item in row], [(mine.id, True)])
