"""Algorithm 8: when a search finds nothing (listings/nothing_found.py)."""
from unittest import mock

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from listings.models import Listing, SearchGap
from listings.search import reset_speller

PLACES = {'nashik': ('Maharashtra', 'Nashik'), 'pune': ('Maharashtra', 'Pune'), 'indore': ('Madhya Pradesh', 'Indore')}


@override_settings(CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class NothingFoundTests(TestCase):
    def setUp(self):
        cache.clear()
        reset_speller()
        self.addCleanup(reset_speller)
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500091', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.buyer = User.objects.create_user(phone='+919876500092', role='buyer', name='Asha', state='Maharashtra', district='Pune')
        self.onion = self.listing('Nashik Red Onion', place='nashik')
        self.tomato = self.listing('Desi Tomato', place='pune')
        self.wheat = self.listing('Lokwan', category='wheat', place='indore')

    def listing(self, variety, category='vegetables', place='nashik', **extra):
        state, district = PLACES[place]
        return Listing.objects.create(owner=self.farmer, category=category, variety=variety, grade='A', quantity=10, unit='quintal',
                                      price=2000, location=district, state=state, district=district, delivery='pickup', **extra)

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def search(self, **params):
        response = self.client.get(reverse('listings:list'), params)
        self.assertEqual(response.status_code, 200)
        return response.data

    def ids(self, data):
        return [listing['id'] for listing in data['results']]

    # ---------- what is shown instead ----------

    def test_an_exact_match_has_no_fallback(self):
        data = self.search(q='onion')
        self.assertEqual(self.ids(data), [self.onion.id])
        self.assertNotIn('noExactMatch', data['search'])

    def test_no_listing_has_every_word_so_any_word_is_shown(self):
        data = self.search(q='onion pune', sort='best')
        self.assertEqual(set(self.ids(data)), {self.onion.id, self.tomato.id})
        self.assertEqual((data['search']['noExactMatch'], data['search']['fallback']), (True, 'any'))
        self.assertEqual(data['search']['requirement'], {'category': 'vegetables', 'variety': 'Onion'})

    def test_a_crop_nobody_sells_shows_its_category_nearest_first(self):
        self.login(self.buyer)
        data = self.search(q='lahsun', sort='best')       # garlic, in Hindi
        self.assertEqual(self.ids(data), [self.tomato.id, self.onion.id])  # the buyer is in Pune
        self.assertEqual((data['search']['fallback'], data['search']['relatedTo']), ('related', ['vegetables']))
        self.assertEqual(data['search']['requirement'], {'category': 'vegetables', 'variety': 'Garlic'})

    def test_a_grain_falls_back_to_grains_and_a_crop_category_has_no_variety(self):
        data = self.search(q='jowar')
        self.assertEqual((self.ids(data), data['search']['relatedTo']), ([self.wheat.id], ['grains']))
        self.assertEqual(data['search']['requirement'], {'category': 'others', 'variety': 'Jowar'})
        self.wheat.delete()
        self.assertEqual(self.search(q='rice')['search']['requirement'], {'category': 'rice', 'variety': ''})

    def test_the_category_filter_that_is_on_is_the_related_category(self):
        mango = self.listing('Alphonso Mango', category='fruits')
        data = self.search(q='garlic', category='fruits')
        self.assertEqual((self.ids(data), data['search']['relatedTo']), ([mango.id], ['fruits']))

    def test_unknown_words_show_nothing_but_still_offer_a_requirement(self):
        data = self.search(q='  Xyzzy   seeds ')
        self.assertEqual((data['results'], data['search']['fallback'], data['search']['relatedTo']), ([], None, []))
        self.assertEqual(data['search']['requirement'], {'category': '', 'variety': 'Xyzzy seeds'})

    def test_a_typo_is_fixed_first(self):
        data = self.search(q='tamato')
        self.assertEqual((self.ids(data), data['search']['correctedTo']), ([self.tomato.id], 'tomato'))
        self.assertNotIn('noExactMatch', data['search'])

    # ---------- searched, not listed ----------

    def test_a_search_nobody_sells_is_counted_once_per_viewer(self):
        self.search(q='lahsun')
        self.search(q='lahsun')                    # same guest again: not counted
        self.login(self.buyer)
        self.search(q='garlic')                    # the same crop, other words: its own row
        self.client.get(reverse('listings:list'), {'q': 'lahsun', 'page': 2})  # paging does not count (404 here: 1 page)
        self.search(q='lahsun')                    # another viewer
        rows = {gap.text: (gap.items, gap.searches) for gap in SearchGap.objects.all()}
        self.assertEqual(rows, {'lahsun': ('garlic', 2), 'garlic': ('garlic', 1)})

    def test_what_is_listed_but_hidden_by_a_filter_is_not_a_gap(self):
        self.search(q='onion', delivery='1')       # onion is listed, only without delivery
        self.assertFalse(SearchGap.objects.exists())

    def test_the_fixed_spelling_is_recorded(self):
        self.search(q='garlik')
        self.assertEqual(list(SearchGap.objects.values_list('text', flat=True)), ['garlic'])

    def test_farmers_searches_are_not_gaps(self):
        self.login(self.farmer)
        self.search(q='garlic')
        self.assertFalse(SearchGap.objects.exists())

    def test_recording_never_breaks_the_search(self):
        with mock.patch('listings.nothing_found.add_gap', side_effect=RuntimeError('db down')):
            data = self.search(q='garlic')
        self.assertEqual(data['search']['fallback'], 'related')

    def test_admin_report(self):
        self.search(q='garlic')
        self.search(q='xyzzy')
        url = reverse('adminpanel:search-gaps')
        self.login(self.buyer)
        self.assertEqual(self.client.get(url).status_code, 403)
        staff = User.objects.create_user(phone='+919800000092', password='Kh3t!-Mandi-2026', role='staff', name='Sunil', email='s@example.com')
        self.login(staff)
        rows = {row['text']: row for row in self.client.get(url).data['results']}
        self.assertEqual((rows['garlic']['items'], rows['garlic']['searches'], rows['garlic']['nowListed']), (['garlic'], 1, 0))
        self.assertIsNone(rows['xyzzy']['nowListed'])
        self.listing('Desi Garlic')
        self.assertEqual({row['text']: row['nowListed'] for row in self.client.get(url).data['results']}['garlic'], 1)
