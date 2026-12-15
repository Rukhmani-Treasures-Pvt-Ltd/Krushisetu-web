"""Algorithm 6: "Recommended for you" (buyers/recommend.py)."""
from collections import Counter
from datetime import timedelta

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers import recommend
from buyers.models import BuyerInterest, ContactUnlock
from listings.models import Listing

PLACES = {'pune': ('Maharashtra', 'Pune'), 'nashik': ('Maharashtra', 'Nashik'), 'indore': ('Madhya Pradesh', 'Indore')}


class RecommendTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.buyer = User.objects.create_user(phone='+919876500061', role='buyer', name='Asha', state='Maharashtra', district='Pune')
        self.farmers = [
            User.objects.create_user(phone=f'+91987650007{i}', role='farmer', name=f'Farmer {i}', state='Maharashtra', district='Nashik')
            for i in range(6)
        ]

    def listing(self, variety, category='vegetables', farmer=0, place='nashik', **extra):
        state, district = PLACES[place]
        return Listing.objects.create(owner=self.farmers[farmer], category=category, variety=variety, grade='A', quantity=10,
                                      unit='quintal', price=2000, location=district, state=state, district=district,
                                      delivery='pickup', **extra)

    def interest(self, **scores):
        for key, score in scores.items():
            BuyerInterest.objects.create(buyer=self.buyer, key=key.replace('__', ':'), score=score, updated_at=timezone.now())

    def ids(self, picks):
        return [pick.listing.id for pick in picks]

    # ---------- interest-based ----------

    def test_interest_crop_first_then_its_category_then_popular(self):
        self.interest(item__onion=8, cat__vegetables=4)
        wheat = self.listing('Lokwan', category='wheat', farmer=2, place='pune')  # nearer, but not an interest
        tomato = self.listing('Desi Tomato', farmer=1)
        onion = self.listing('Nashik Red Onion', farmer=0, place='indore')        # far away, still first
        picks = recommend.recommend(self.buyer)
        self.assertEqual(self.ids(picks), [onion.id, tomato.id, wheat.id])
        self.assertEqual([pick.because for pick in picks], ['item:onion', 'cat:vegetables', 'popular'])
        self.assertEqual(recommend.based_on(picks), {'items': ['onion'], 'categories': ['vegetables']})

    def test_among_the_same_crop_the_better_listing_wins(self):
        self.interest(item__onion=5)
        far = self.listing('Red Onion', farmer=0, place='indore')
        near = self.listing('White Onion', farmer=1, place='pune', description='Clean, dry, well-sorted onions, ready for pickup.')
        self.assertEqual(self.ids(recommend.recommend(self.buyer))[:2], [near.id, far.id])

    def test_at_most_two_per_farmer_and_three_per_crop(self):
        self.interest(item__onion=8, cat__vegetables=4)
        for farmer in (0, 0, 0, 0, 1, 1, 1):
            self.listing('Red Onion', farmer=farmer)
        for farmer in (2, 3, 4):
            self.listing('Potato', farmer=farmer)
        picks = recommend.recommend(self.buyer)
        self.assertEqual(len(picks), 6)  # 3 onions + 3 potatoes; nothing else is listed
        self.assertLessEqual(max(Counter(pick.listing.owner_id for pick in picks).values()), 2)
        self.assertEqual(Counter(pick.item for pick in picks), {'onion': 3, 'potato': 3})

    def test_one_long_category_makes_room_for_another(self):
        self.interest(item__onion=10, cat__vegetables=5, cat__grains=0.6)
        for i, crop in enumerate(['Onion', 'Potato', 'Tomato', 'Garlic']):
            self.listing(crop, farmer=i)
        wheat = self.listing('Lokwan', category='wheat', farmer=5)
        picks = recommend.recommend(self.buyer, 4)
        self.assertEqual(len(picks), 4)
        self.assertEqual(picks[-1].listing.id, wheat.id)
        self.assertEqual(picks[-1].because, 'cat:grains')

    def test_boosted_listings_get_no_bonus_and_are_not_marked_sponsored(self):
        self.interest(item__onion=5)
        boosted = self.listing('Red Onion', farmer=0, place='indore', boosted_until=timezone.now() + timedelta(days=2))
        plain = self.listing('White Onion', farmer=1, place='pune')
        self.assertEqual(self.ids(recommend.recommend(self.buyer))[:2], [plain.id, boosted.id])
        self.login(self.buyer)
        results = self.client.get(reverse('buyers:recommendations')).data['results']
        self.assertFalse(any(result['sponsored'] for result in results))

    def test_skips_unlocked_and_inactive_listings(self):
        self.interest(item__onion=5)
        unlocked = self.listing('Red Onion', farmer=0)
        sold = self.listing('White Onion', farmer=1, status=Listing.Status.SOLD)
        kept = self.listing('Pink Onion', farmer=2)
        ContactUnlock.objects.create(buyer=self.buyer, farmer=self.farmers[0], listing=unlocked, farmer_name='Farmer 0',
                                     phone=self.farmers[0].phone, crop_category='vegetables', crop_variety='Red Onion')
        self.assertEqual(self.ids(recommend.recommend(self.buyer)), [kept.id])
        self.assertNotIn(sold.id, self.ids(recommend.recommend(self.buyer)))

    # ---------- cold start ----------

    def test_cold_start_prefers_the_buyers_district_then_state(self):
        other_state = self.listing('Onion', farmer=0, place='indore')
        same_state = self.listing('Potato', farmer=1, place='nashik')
        same_district = self.listing('Tomato', farmer=2, place='pune')
        picks = recommend.recommend(self.buyer)
        self.assertEqual(self.ids(picks), [same_district.id, same_state.id, other_state.id])
        self.assertEqual({pick.because for pick in picks}, {'popular'})
        self.assertEqual(recommend.based_on(picks), {'items': [], 'categories': []})

    def test_personalisation_off_gives_only_popular_listings(self):
        self.interest(item__onion=8)
        self.listing('Onion', farmer=0)
        self.buyer.personalise = False
        self.buyer.save()
        self.assertEqual({pick.because for pick in recommend.recommend(self.buyer)}, {'popular'})

    def test_nothing_listed_gives_an_empty_row(self):
        self.interest(item__onion=8)
        self.assertEqual(recommend.recommend(self.buyer), [])

    # ---------- endpoint ----------

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def test_endpoint(self):
        self.interest(item__onion=8)
        onion = self.listing('Red Onion', farmer=0)
        for i in range(1, 4):
            self.listing('Potato', farmer=i)
        url = reverse('buyers:recommendations')
        self.assertEqual(self.client.get(url).status_code, 401)
        self.login(self.farmers[0])
        self.assertEqual(self.client.get(url).status_code, 403)
        self.login(self.buyer)
        data = self.client.get(url, {'limit': 2}).data
        self.assertEqual(len(data['results']), 2)
        self.assertEqual((data['results'][0]['id'], data['results'][0]['because']), (onion.id, 'item:onion'))
        self.assertEqual(data['results'][1]['because'], 'popular')
        self.assertEqual(data['basedOn'], {'items': ['onion'], 'categories': []})
        self.assertEqual(len(self.client.get(url, {'limit': 'x'}).data['results']), 4)
