"""Algorithm 5: buyer interest profile with time decay."""
from datetime import timedelta
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers import interests
from buyers.credits import change_credits
from buyers.models import BuyerInterest
from listings.models import Listing
from listings.search import parse_query, reset_speller

NOW = timezone.now()


class DecayTests(SimpleTestCase):
    def test_halves_every_14_days(self):
        self.assertEqual(interests.decayed(8, NOW, NOW), 8)
        self.assertAlmostEqual(interests.decayed(8, NOW - timedelta(days=14), NOW), 4)
        self.assertAlmostEqual(interests.decayed(8, NOW - timedelta(days=28), NOW), 2)
        self.assertAlmostEqual(interests.decayed(8, NOW - timedelta(days=7), NOW), 8 / 2 ** 0.5)

    def test_groups(self):
        self.assertEqual(interests.group_of('wheat'), 'grains')
        self.assertEqual(interests.group_of('vegetables'), 'vegetables')
        self.assertEqual(interests.group_of('cotton'), 'cotton')


@override_settings(PAYMENTS_TEST_MODE=True, CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class InterestTests(TestCase):
    def setUp(self):
        cache.clear()
        reset_speller()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500051', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.buyer = User.objects.create_user(phone='+919876500052', role='buyer', name='Asha', state='Maharashtra', district='Pune')
        self.onion = self.listing('Nashik Red Onion')
        self.wheat = self.listing('Lokwan', category='wheat')

    def listing(self, variety, category='vegetables'):
        return Listing.objects.create(owner=self.farmer, category=category, variety=variety, grade='A', quantity=10, unit='quintal',
                                      price=2000, location='Nashik', state='Maharashtra', district='Nashik', delivery='pickup')

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def scores(self, user=None):
        return {row.key: round(row.score, 2) for row in BuyerInterest.objects.filter(buyer=user or self.buyer)}

    # ---------- points per action, through the real API ----------

    def test_each_action_adds_its_points(self):
        self.login(self.buyer)
        self.client.get(reverse('listings:list'), {'q': 'kanda'})                      # search: onion +1, vegetables +0.5
        self.assertEqual(self.scores(), {'item:onion': 1, 'cat:vegetables': 0.5})
        self.client.post(reverse('listings:view', args=[self.onion.id]), format='json')  # open +2
        self.client.put(reverse('buyers:saved-item', args=[self.onion.id]))              # save +4
        self.client.put(reverse('buyers:saved-item', args=[self.onion.id]))              # saved again: nothing
        change_credits(self.buyer.pk, 1, 'pack')
        self.client.post(reverse('listing-unlock', args=[self.onion.id]))               # unlock +6
        self.client.post(reverse('requirements:list'), {
            'category': 'wheat', 'variety': 'Sharbati', 'quantity': 50, 'unit': 'quintal', 'price': 2600,
            'neededBy': (timezone.localdate() + timedelta(days=10)).isoformat(), 'state': 'Maharashtra', 'district': 'Pune',
        }, format='json')                                                                # requirement +8
        self.assertEqual(self.scores(), {'item:onion': 13, 'cat:vegetables': 6.5, 'item:wheat': 8, 'cat:grains': 4})

    def test_same_search_counts_once_in_10_minutes_and_paging_does_not_count(self):
        self.login(self.buyer)
        for params in ({'q': 'onion'}, {'q': 'Onion'}, {'q': 'onion', 'page': 2}):
            self.client.get(reverse('listings:list'), params)
        self.assertEqual(self.scores()['item:onion'], 1)
        self.client.get(reverse('listings:list'), {'q': 'onion', 'category': 'vegetables'})  # another filter: counts
        self.assertEqual(self.scores()['item:onion'], 2)

    def test_category_browsing_and_category_words(self):
        self.login(self.buyer)
        self.client.get(reverse('listings:list'), {'category': 'grains'})
        self.client.get(reverse('listings:list'), {'q': 'सब्ज़ियाँ'})                        # "vegetables" in Hindi
        self.assertEqual(self.scores(), {'cat:grains': 0.5, 'cat:vegetables': 0.5})

    def test_corrected_search_learns_the_corrected_crop(self):
        self.login(self.buyer)
        response = self.client.get(reverse('listings:list'), {'q': 'onian'})
        self.assertEqual(response.data['search']['correctedTo'], 'onion')
        self.assertIn('item:onion', self.scores())

    def test_farmers_guests_and_buyers_who_turned_it_off_are_not_recorded(self):
        self.client.get(reverse('listings:list'), {'q': 'onion'})                       # guest
        self.login(self.farmer)
        self.client.get(reverse('listings:list'), {'q': 'onion'})
        self.buyer.personalise = False
        self.buyer.save()
        self.login(self.buyer)
        self.client.get(reverse('listings:list'), {'q': 'onion'})
        self.assertFalse(BuyerInterest.objects.exists())

    def test_a_failure_never_breaks_the_request(self):
        self.login(self.buyer)
        with mock.patch('buyers.interests._record', side_effect=RuntimeError('db down')):
            with self.assertLogs('buyers.interests', 'WARNING'):
                self.assertEqual(self.client.get(reverse('listings:list'), {'q': 'onion'}).status_code, 200)

    # ---------- decay, top interests, pruning ----------

    def test_old_interest_fades_and_a_new_one_overtakes_it(self):
        old = NOW - timedelta(days=28)
        BuyerInterest.objects.create(buyer=self.buyer, key='item:onion', score=6, updated_at=old)    # worth 1.5 now
        interests.record(self.buyer, 'open', category='vegetables', variety='Hybrid Tomato')         # tomato 2
        items, groups = interests.top_interests(self.buyer)
        self.assertEqual(list(items), ['tomato', 'onion'])
        self.assertAlmostEqual(items['onion'], 1.5, places=2)
        # A new action on the old interest starts from its faded value: 1.5 + 2 = 3.5.
        interests.record(self.buyer, 'open', category='vegetables', variety='Red Onion')
        self.assertAlmostEqual(BuyerInterest.objects.get(buyer=self.buyer, key='item:onion').score, 3.5, places=2)

    def test_one_search_shows_its_crop_and_category(self):
        self.login(self.buyer)
        self.client.get(reverse('listings:list'), {'q': 'kanda'})  # onion 1, vegetables 0.5, decaying from now on
        later = timezone.now() + timedelta(days=13)
        with mock.patch('buyers.interests.timezone.now', return_value=later):
            self.assertEqual(list(interests.top_interests(self.buyer)[1]), ['vegetables'])
        with mock.patch('buyers.interests.timezone.now', return_value=later + timedelta(days=2)):
            self.assertEqual(interests.top_interests(self.buyer)[1], {})  # category faded below the minimum
        response = self.client.get(reverse('buyers:interests'))
        self.assertEqual([c['key'] for c in response.data['categories']], ['vegetables'])

    def test_very_weak_interests_are_ignored(self):
        BuyerInterest.objects.create(buyer=self.buyer, key='item:mango', score=1, updated_at=NOW - timedelta(days=60))  # ~0.05
        self.assertEqual(interests.top_interests(self.buyer), ({}, {}))

    @override_settings(INTEREST_MAX_KEYS=5)
    def test_keeps_only_the_strongest_keys(self):
        for i in range(6):
            BuyerInterest.objects.create(buyer=self.buyer, key=f'item:crop{i}', score=10 + i, updated_at=NOW)
        BuyerInterest.objects.create(buyer=self.buyer, key='item:faded', score=40, updated_at=NOW - timedelta(days=70))  # ~1.25
        self.assertEqual(interests.prune(self.buyer.id), 2)
        self.assertEqual(sorted(self.scores()), ['item:crop1', 'item:crop2', 'item:crop3', 'item:crop4', 'item:crop5'])

    # ---------- the buyer's own endpoint ----------

    def test_interests_endpoint_shows_turns_off_and_clears(self):
        self.login(self.buyer)
        url = reverse('buyers:interests')
        interests.record(self.buyer, 'save', category='vegetables', variety='Red Onion')
        interests.record(self.buyer, 'open', category='wheat', variety='Lokwan')
        data = self.client.get(url).data
        self.assertTrue(data['personalise'])
        self.assertEqual([item['key'] for item in data['items']], ['onion', 'wheat'])
        self.assertEqual([item['key'] for item in data['categories']], ['vegetables', 'grains'])

        self.assertEqual(self.client.delete(url).data['items'], [])                    # clear: learning stays on
        self.assertTrue(User.objects.get(pk=self.buyer.pk).personalise)
        interests.record(User.objects.get(pk=self.buyer.pk), 'save', category='vegetables', variety='Red Onion')

        off = self.client.patch(url, {'personalise': False}, format='json').data       # off: forgets too
        self.assertEqual((off['personalise'], off['items']), (False, []))
        self.assertFalse(BuyerInterest.objects.filter(buyer=self.buyer).exists())
        self.assertEqual(self.client.patch(url, {'personalise': 'no'}, format='json').status_code, 400)
        self.assertTrue(self.client.patch(url, {'personalise': True}, format='json').data['personalise'])

        self.login(self.farmer)
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_parse_query_items_feed_search_points(self):
        query = parse_query('pyaz aur gehu')
        self.assertTrue(interests.record(self.buyer, 'search', query=query))
        self.assertEqual(self.scores(), {'item:onion': 1, 'item:wheat': 1, 'cat:vegetables': 0.5, 'cat:grains': 0.5})
