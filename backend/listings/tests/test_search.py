"""Algorithm 1: local names, Hindi/Marathi words and spelling fixes in listing search."""
from decimal import Decimal

from django.core.cache import cache
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from accounts.models import User
from listings.models import Listing
from listings.search import Speller, levenshtein, normalise, parse_query, reset_speller


class QueryTests(SimpleTestCase):
    def test_normalise(self):
        self.assertEqual(normalise('  Tamato,  NASHIK! '), ['tamato', 'nashik'])
        self.assertEqual(normalise('कांदा-नाशिक'), ['कांदा', 'नाशिक'])

    def test_local_names_become_one_item(self):
        for text in ('kanda', 'Pyaj', 'प्याज', 'कांदा', 'onions'):
            query = parse_query(text)
            self.assertEqual(query.items, {'onion'}, text)
            self.assertIn('onion', query.terms[0])
            self.assertIn('कांदा', query.terms[0])

    def test_two_word_names(self):
        query = parse_query('lady finger nashik')
        self.assertEqual(query.items, {'okra'})
        self.assertEqual(len(query.terms), 2)

    def test_levenshtein(self):
        self.assertEqual(levenshtein('tamato', 'tomato', 2), 1)
        self.assertEqual(levenshtein('kitten', 'sitting', 3), 3)
        self.assertEqual(levenshtein('abc', 'abcdefgh', 2), 3)  # too far: stops early

    def test_speller(self):
        speller = Speller(['tomato', 'potato', 'nashik', 'onion'])
        self.assertEqual(speller.fix('tamato'), 'tomato')
        self.assertEqual(speller.fix('nasik'), 'nashik')
        self.assertEqual(speller.fix('toma'), 'toma')      # part of a known word: kept
        self.assertEqual(speller.fix('alo'), 'alo')        # too short to fix
        self.assertEqual(speller.fix('xyzzyq'), 'xyzzyq')  # nothing close

    def test_parse_with_speller(self):
        query = parse_query('Tamato pune', Speller(['tomato', 'pune']))
        self.assertTrue(query.corrected)
        self.assertEqual(query.text, 'tomato pune')
        self.assertEqual(query.items, {'tomato'})


@override_settings(CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class SearchApiTests(TestCase):
    def setUp(self):
        cache.clear()
        reset_speller()
        self.client = APIClient()
        farmer = User.objects.create_user(phone='+919876500011', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        common = {'owner': farmer, 'grade': 'A', 'quantity': Decimal(10), 'price': Decimal(2000), 'delivery': 'both', 'state': 'Maharashtra'}
        self.onion = Listing.objects.create(category='vegetables', variety='Red Onion', location='Lasalgaon', district='Nashik', **common)
        self.kanda = Listing.objects.create(category='vegetables', variety='कांदा', location='Niphad', district='Nashik', **common)
        self.tomato = Listing.objects.create(category='vegetables', variety='Hybrid Tomato', location='Narayangaon', district='Pune', **common)
        self.wheat = Listing.objects.create(category='wheat', variety='Lokwan', location='Baramati', district='Pune', **common)
        self.dhaniya = Listing.objects.create(category='spices', variety='Dhaniya', location='Indapur', district='Pune', **common)
        self.basmati = Listing.objects.create(category='rice', variety='Basmati Dhan', location='Indapur', district='Pune', **common)

    def search(self, q, **params):
        response = self.client.get(reverse('listings:list'), {'q': q, **params})
        self.assertEqual(response.status_code, 200)
        return response.data, {item['id'] for item in response.data['results']}

    def test_local_name_finds_english_and_marathi_listings(self):
        for q in ('kanda', 'onion', 'pyaj', 'कांदा'):
            _, ids = self.search(q)
            self.assertEqual(ids, {self.onion.id, self.kanda.id}, q)

    def test_category_names_in_other_languages(self):
        _, ids = self.search('भाजीपाला')
        self.assertEqual(ids, {self.onion.id, self.kanda.id, self.tomato.id})
        _, ids = self.search('गहू')
        self.assertEqual(ids, {self.wheat.id})
        _, ids = self.search('veg')  # part of a category name, as before
        self.assertEqual(ids, {self.onion.id, self.kanda.id, self.tomato.id})

    def test_every_word_must_match(self):
        _, ids = self.search('kanda niphad')
        self.assertEqual(ids, {self.kanda.id})

    def test_short_spellings_match_whole_words_only(self):
        _, ids = self.search('rice')  # spellings include "dhan", which must not find "Dhaniya"
        self.assertEqual(ids, {self.basmati.id})
        _, ids = self.search('dhan')  # typed by the buyer: part of a word is fine
        self.assertEqual(ids, {self.basmati.id, self.dhaniya.id})

    def test_spelling_fix_only_when_nothing_matches(self):
        data, ids = self.search('tamato')
        self.assertEqual(ids, {self.tomato.id})
        self.assertEqual(data['search']['correctedTo'], 'tomato')
        data, ids = self.search('tomato')
        self.assertIsNone(data['search']['correctedTo'])
        data, ids = self.search('lasalgoan')  # place names from listings are in the vocabulary
        self.assertEqual(ids, {self.onion.id})
        self.assertEqual(data['search']['correctedTo'], 'lasalgaon')

    def test_no_search_info_without_a_query(self):
        data, ids = self.search('')
        self.assertNotIn('search', data)
        self.assertEqual(len(ids), 6)

    def test_still_combines_with_category_filter(self):
        _, ids = self.search('pune', category='vegetables')
        self.assertEqual(ids, {self.tomato.id})
