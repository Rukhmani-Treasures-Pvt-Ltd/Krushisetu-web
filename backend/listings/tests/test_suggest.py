"""Algorithm 7: search suggestions while typing (listings/suggest.py)."""
from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers.models import BuyerInterest
from listings import suggest
from listings.models import Listing
from listings.suggest import Suggestion, Trie


class TrieTests(SimpleTestCase):
    def test_every_prefix_finds_the_word_and_unknown_prefixes_find_nothing(self):
        trie = Trie()
        trie.insert('onion', Suggestion('crop', 'onion', 'onion', 3))
        for prefix in ('o', 'on', 'oni', 'onio', 'onion'):
            self.assertEqual([s.key for s in trie.find(prefix)], ['onion'])
        self.assertEqual(trie.find('onions'), [])
        self.assertEqual(trie.find('x'), [])

    def test_more_listings_first_and_only_the_best_are_kept(self):
        trie = Trie(keep=2)
        trie.insert('potato', Suggestion('crop', 'potato', 'potato', 1))
        trie.insert('pune', Suggestion('place', 'pune', 'Pune', 5))
        trie.insert('pomegranate', Suggestion('crop', 'pomegranate', 'pomegranate', 3))
        self.assertEqual([s.key for s in trie.find('p')], ['pune', 'pomegranate'])
        self.assertEqual([s.key for s in trie.find('po')], ['pomegranate', 'potato'])

    def test_one_suggestion_per_crop_the_first_spelling_stays(self):
        trie = Trie()
        for spelling in ('pyaj', 'pyaz', 'pyaaz'):
            trie.insert(spelling, Suggestion('crop', 'onion', spelling, 4))
        self.assertEqual([s.text for s in trie.find('pya')], ['pyaj'])
        self.assertEqual([s.text for s in trie.find('pyaa')], ['pyaaz'])


class SuggestTests(TestCase):
    def setUp(self):
        suggest.reset_trie()
        self.addCleanup(suggest.reset_trie)
        self.farmer = User.objects.create_user(phone='+919876500081', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.buyer = User.objects.create_user(phone='+919876500082', role='buyer', name='Asha', state='Maharashtra', district='Pune')
        for variety in ('Nashik Red Onion', 'White Onion', 'Pink Onion'):
            self.listing(variety)
        self.listing('Lokwan', category='wheat')
        self.listing('Desi Potato', district='Pune')
        self.listing('Old Onion', status=Listing.Status.SOLD)

    def listing(self, variety, category='vegetables', district='nashik', **extra):
        return Listing.objects.create(owner=self.farmer, category=category, variety=variety, grade='A', quantity=10, unit='quintal',
                                      price=2000, location=district, state='Maharashtra', district=district, delivery='pickup', **extra)

    def texts(self, typed, **kwargs):
        return [(s['kind'], s['text'], s['count']) for s in suggest.suggest(typed, **kwargs)]

    def test_local_and_hindi_names_suggest_the_crop_with_its_listings(self):
        self.assertEqual(self.texts('kan')[0], ('crop', 'kanda', 3))     # the sold onion does not count
        self.assertEqual(self.texts('प्या')[0], ('crop', 'प्याज', 3))
        self.assertEqual(self.texts('geh')[0], ('crop', 'gehu', 1))

    def test_crops_with_listings_come_before_crops_without(self):
        self.assertEqual([text for _, text, _ in self.texts('o')][:2], ['onion', 'okra'])

    def test_two_word_names_and_completing_the_last_word(self):
        self.assertEqual(self.texts('lady f'), [('crop', 'lady finger', 0)])
        found = suggest.suggest('onion nas')
        self.assertEqual((found[0]['kind'], found[0]['query']), ('place', 'onion Nashik'))

    def test_places_are_shown_with_a_capital_and_counted(self):
        self.assertIn(('place', 'Nashik', 4), self.texts('nas'))   # the potato is in Pune; the sold onion does not count
        self.assertIn(('place', 'Maharashtra', 5), self.texts('mah'))

    def test_a_category_becomes_the_explore_filter(self):
        found = suggest.suggest('veg')
        self.assertEqual(found[0], {'kind': 'category', 'key': 'vegetables', 'text': 'vegetables', 'count': 4, 'query': '', 'category': 'vegetables'})
        self.assertEqual(suggest.suggest('सब्ज़ि')[0]['category'], 'vegetables')
        self.assertEqual(suggest.suggest('red veg')[0]['query'], 'red')

    def test_variety_words_are_suggested_but_not_short_words_or_numbers(self):
        self.listing('Lokwan 147', category='wheat')
        self.assertIn(('word', 'lokwan', 2), self.texts('lok'))
        self.assertEqual(self.texts('147'), [])

    def test_nothing_typed_or_nothing_known(self):
        self.assertEqual(suggest.suggest(''), [])
        self.assertEqual(suggest.suggest('  !! '), [])
        self.assertEqual(suggest.suggest('zzz'), [])

    def test_a_buyers_own_crops_come_first(self):
        self.assertEqual(self.texts('po')[0][1], 'potato')
        self.assertEqual(self.texts('po', interests=({'pomegranate': 4}, {}))[0][1], 'pomegranate')

    def test_the_trie_is_kept_until_it_is_rebuilt(self):
        suggest.suggest('kan')
        self.listing('Fresh Onion')
        self.assertEqual(self.texts('kan')[0][2], 3)   # still the trie built a moment ago
        suggest.reset_trie()
        self.assertEqual(self.texts('kan')[0][2], 4)

    def test_endpoint(self):
        client = APIClient()
        url = reverse('listings:suggest')
        data = client.get(url, {'q': 'kan'}).data
        self.assertEqual(data['suggestions'][0]['query'], 'kanda')
        self.assertEqual(client.get(url).data, {'suggestions': []})
        self.assertEqual(client.get(url, {'q': 'x' * 500}).status_code, 200)
        BuyerInterest.objects.create(buyer=self.buyer, key='item:pomegranate', score=5, updated_at=timezone.now())
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(self.buyer).access_token}')
        self.assertEqual(client.get(url, {'q': 'po'}).data['suggestions'][0]['key'], 'pomegranate')
