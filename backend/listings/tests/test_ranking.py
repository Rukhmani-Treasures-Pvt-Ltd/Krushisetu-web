"""Algorithm 2: "best match" ranking score out of 100."""
import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal
from io import BytesIO
from types import SimpleNamespace

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers.models import ContactUnlock, SavedListing
from listings import ranking
from listings.models import Listing, ListingPhoto
from listings.search import parse_query, reset_speller

MEDIA = tempfile.mkdtemp(prefix='krushisetu-test-rank-')


class Photos:
    def __init__(self, count):
        self.items = [object()] * count

    def all(self):
        return self.items


def fake(**changes):
    values = {
        'id': 1, 'category': 'vegetables', 'group': 'vegetables', 'variety': 'Red Onion', 'location': 'Lasalgaon',
        'district': 'Nashik', 'state': 'Maharashtra', 'grade': 'C', 'delivery': 'pickup', 'description': '',
        'photos': Photos(0), 'created_at': timezone.now(),
    }
    return SimpleNamespace(**{**values, **changes})


class PointsTests(SimpleTestCase):
    def test_match_points(self):
        onion = fake()
        self.assertEqual(ranking.match_points(onion, parse_query('')), 40)        # just browsing
        self.assertEqual(ranking.match_points(onion, parse_query('kanda')), 40)   # item name
        self.assertEqual(ranking.match_points(onion, parse_query('red')), 30)     # word in variety
        self.assertEqual(ranking.match_points(onion, parse_query('भाजीपाला')), 20)  # category
        self.assertEqual(ranking.match_points(onion, parse_query('nashik')), 10)  # place
        self.assertEqual(ranking.match_points(onion, parse_query('onion nashik')), 25)  # average of 40 and 10
        wheat = fake(category='wheat', group='grains', variety='Lokwan')
        self.assertEqual(ranking.match_points(wheat, parse_query('गहू')), 40)
        self.assertEqual(ranking.match_points(wheat, parse_query('lokwan')), 30)

    def test_near_points(self):
        listing = fake()
        self.assertEqual(ranking.near_points(listing, None), 0)
        self.assertEqual(ranking.near_points(listing, SimpleNamespace(state='Maharashtra', district='nashik ')), 20)
        self.assertEqual(ranking.near_points(listing, SimpleNamespace(state='Maharashtra', district='Pune')), 10)
        self.assertEqual(ranking.near_points(listing, SimpleNamespace(state='Gujarat', district='Nashik')), 0)

    def test_fresh_points(self):
        now = timezone.now()
        self.assertEqual(ranking.fresh_points(fake(created_at=now), now), 15)
        self.assertAlmostEqual(ranking.fresh_points(fake(created_at=now - timedelta(days=15)), now), 7.5)
        self.assertEqual(ranking.fresh_points(fake(created_at=now - timedelta(days=45)), now), 0)

    def test_quality_points(self):
        self.assertEqual(ranking.quality_points(fake()), 0)
        best = fake(photos=Photos(3), grade='Premium', delivery='both', description='x' * 40)
        self.assertEqual(ranking.quality_points(best), 15)
        self.assertEqual(ranking.quality_points(fake(photos=Photos(1), grade='A')), 5)

    def test_popular_points_grow_slowly_and_stop_at_10(self):
        self.assertEqual(ranking.popular_points(0, 0), 0)
        self.assertEqual(ranking.popular_points(1, 0), 3)
        self.assertLess(ranking.popular_points(7, 0), 10)
        self.assertEqual(ranking.popular_points(200, 50), 10)


def image():
    out = BytesIO()
    Image.new('RGB', (40, 40), (40, 160, 60)).save(out, 'JPEG')
    return SimpleUploadedFile('p.jpg', out.getvalue(), content_type='image/jpeg')


@override_settings(MEDIA_ROOT=MEDIA, CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class BestMatchApiTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        cache.clear()
        reset_speller()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500021', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.buyer = User.objects.create_user(phone='+919876500022', role='buyer', name='Asha', state='Maharashtra', district='Nashik')
        self.now = timezone.now()

    def make(self, variety='Red Onion', district='Nashik', state='Maharashtra', days_old=0, photos=0, **changes):
        values = {'owner': self.farmer, 'category': 'vegetables', 'variety': variety, 'grade': 'B', 'quantity': Decimal(10),
                  'price': Decimal(1500), 'location': district, 'district': district, 'state': state, 'delivery': 'pickup',
                  'created_at': self.now - timedelta(days=days_old), **changes}
        listing = Listing.objects.create(**values)
        for position in range(photos):
            ListingPhoto.objects.create(listing=listing, image=image(), position=position)
        return listing

    def best(self, **params):
        response = self.client.get(reverse('listings:list'), {'sort': 'best', **params})
        self.assertEqual(response.status_code, 200)
        return [item['id'] for item in response.data['results']]

    def test_nearby_listing_first_for_a_signed_in_buyer(self):
        pune = self.make(district='Pune')
        nashik = self.make(district='Nashik', days_old=1)
        self.assertEqual(self.best(), [pune.id, nashik.id])  # guest: no nearness, newer first
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(self.buyer).access_token}')
        self.assertEqual(self.best(), [nashik.id, pune.id])

    def test_better_match_beats_a_place_match(self):
        in_kanda_bazaar = self.make(variety='Garlic', district='Kanda Bazaar')
        onion = self.make(variety='Red Onion', days_old=2)
        self.assertEqual(self.best(q='kanda'), [onion.id, in_kanda_bazaar.id])

    def test_quality_counts(self):
        plain = self.make()
        good = self.make(photos=3, grade='Premium', delivery='both', description='Well dried, sorted, ready to load.' * 2, days_old=3)
        self.assertEqual(self.best(), [good.id, plain.id])

    def test_popularity_counts(self):
        quiet = self.make()
        liked = self.make(days_old=2)
        SavedListing.objects.create(user=self.buyer, listing=liked)
        ContactUnlock.objects.create(buyer=self.buyer, farmer=self.farmer, listing=liked, farmer_name='Ramesh',
                                     phone='+919876500021', crop_category='vegetables', crop_variety='Red Onion')
        self.assertEqual(self.best(), [liked.id, quiet.id])

    def test_old_listings_lose_freshness(self):
        old = self.make(days_old=40)
        new = self.make(days_old=1)
        self.assertEqual(self.best(), [new.id, old.id])

    def test_boosted_listing_gets_bonus_points_not_the_top_spot(self):
        weak_boosted = self.make(district='Pune', days_old=20)          # score 46, bonus 25 x 0.6 (no photo) = 15
        best = self.make(photos=3, grade='Premium', delivery='both')     # score 67
        Listing.objects.filter(pk=weak_boosted.pk).update(boosted_until=self.now + timedelta(hours=5))
        response = self.client.get(reverse('listings:list'), {'sort': 'best'})
        results = response.data['results']
        self.assertEqual([item['id'] for item in results], [best.id, weak_boosted.id])  # +25 is not enough
        self.assertEqual([item['sponsored'] for item in results], [False, True])

    def test_other_sorts_unchanged(self):
        older = self.make(photos=3, grade='Premium', days_old=2)
        newer = self.make()
        ids = [item['id'] for item in self.client.get(reverse('listings:list')).data['results']]
        self.assertEqual(ids, [newer.id, older.id])  # default stays newest first

    def test_search_and_paging_work_with_best(self):
        for i in range(30):
            self.make(variety=f'Onion lot {i}', days_old=i % 5)
        self.make(variety='Wheat', category='wheat')
        response = self.client.get(reverse('listings:list'), {'sort': 'best', 'q': 'onion', 'pageSize': 24})
        self.assertEqual(response.data['count'], 30)
        self.assertEqual(len(response.data['results']), 24)
        second = self.client.get(reverse('listings:list'), {'sort': 'best', 'q': 'onion', 'pageSize': 24, 'page': 2})
        ids = [item['id'] for item in response.data['results'] + second.data['results']]
        self.assertEqual(len(set(ids)), 30)
