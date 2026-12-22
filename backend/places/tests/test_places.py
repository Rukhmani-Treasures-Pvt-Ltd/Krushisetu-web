from django.test import TestCase
from rest_framework.test import APIClient

from places.loader import load
from places.views import unique
from places.models import District, Taluka, Village

STATES = [
    {'state_code': '27', 'state_name': 'Maharashtra'},
    {'state_code': '26', 'state_name': 'The Dadra And Nagar Haveli And Daman And Diu'},
    {'state_code': '99', 'state_name': 'Atlantis'},
]
DISTRICTS = [
    {'district_code': '516', 'district_name': 'Nashik', 'state_code': '27'},
    {'district_code': '521', 'district_name': 'Pune', 'state_code': '27'},
    {'district_code': '640', 'district_name': 'Daman', 'state_code': '26'},
    {'district_code': '900', 'district_name': 'Lost', 'state_code': '99'},
]
SUBDISTRICTS = [
    {'subdistrict_code': '4085', 'subdistrict_name': 'Niphad', 'district_code': '516'},
    {'subdistrict_code': '4086', 'subdistrict_name': 'Sinnar', 'district_code': '516'},
    {'subdistrict_code': '4200', 'subdistrict_name': 'Haveli', 'district_code': '521'},
    {'subdistrict_code': '9000', 'subdistrict_name': 'Nowhere', 'district_code': '900'},
]
VILLAGES = [
    {'village_code': '551001', 'village_name': 'Lasalgaon', 'village_name_local': 'लासलगाव', 'village_status': 'Inhabitant', 'subdistrict_code': '4085'},
    {'village_code': '551002', 'village_name': 'Ozar', 'village_name_local': 'ओझर', 'village_status': '', 'subdistrict_code': '4085'},
    {'village_code': '551003', 'village_name': 'ozar', 'village_name_local': '', 'village_status': '', 'subdistrict_code': '4085'},
    {'village_code': '551004', 'village_name': 'Gone', 'village_name_local': '', 'village_status': 'Deleted', 'subdistrict_code': '4085'},
    {'village_code': '551005', 'village_name': '  Chandori  ', 'village_name_local': 'Chandori', 'village_status': 'Uninhabitant', 'subdistrict_code': '4085'},
    {'village_code': '551006', 'village_name': 'Dapur', 'village_name_local': 'दापूर', 'village_status': '', 'subdistrict_code': '4086'},
    {'village_code': '551007', 'village_name': 'Orphan', 'village_name_local': '', 'village_status': '', 'subdistrict_code': '9000'},
]


class PlacesTests(TestCase):
    def setUp(self):
        self.result = load(STATES, DISTRICTS, SUBDISTRICTS, VILLAGES, log=lambda _: None)
        self.client = APIClient()

    def names(self, path):
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        return response.json()['results']

    def test_load(self):
        self.assertEqual(self.result, {'districts': 3, 'talukas': 3, 'villages': 5, 'skipped_states': ['Atlantis']})
        self.assertEqual(District.objects.get(code=640).state, 'Dadra and Nagar Haveli and Daman and Diu')
        self.assertFalse(Village.objects.filter(name='Gone').exists())  # removed in LGD
        chandori = Village.objects.get(code=551005)
        self.assertEqual((chandori.name, chandori.name_local), ('Chandori', ''))  # trimmed; local same as English dropped
        # Loading again replaces everything.
        load(STATES[:1], DISTRICTS[:1], SUBDISTRICTS[:1], VILLAGES[:1], log=lambda _: None)
        self.assertEqual((District.objects.count(), Taluka.objects.count(), Village.objects.count()), (1, 1, 1))

    def test_api(self):
        self.assertEqual(self.names('/api/places/districts/?state=Maharashtra'), [{'name': 'Nashik', 'local': ''}, {'name': 'Pune', 'local': ''}])
        self.assertEqual([t['name'] for t in self.names('/api/places/talukas/?state=Maharashtra&district=nashik')], ['Niphad', 'Sinnar'])
        villages = self.names('/api/places/villages/?state=Maharashtra&district=Nashik&taluka=Niphad')
        self.assertEqual(villages, [
            {'name': 'Chandori', 'local': ''}, {'name': 'Lasalgaon', 'local': 'लासलगाव'}, {'name': 'Ozar', 'local': 'ओझर'},
        ])  # sorted, one "Ozar"
        # Wrong or missing parents: empty lists, so the app lets people type.
        self.assertEqual(self.names('/api/places/districts/'), [])
        self.assertEqual(self.names('/api/places/talukas/?state=Gujarat&district=Nashik'), [])
        self.assertEqual(self.names('/api/places/villages/?state=Maharashtra&district=Pune&taluka=Niphad'), [])

    def test_public_and_cached(self):
        response = self.client.get('/api/places/districts/?state=Maharashtra', HTTP_AUTHORIZATION='Bearer not-a-token')
        self.assertEqual(response.status_code, 200)  # no sign-in needed, a bad token is ignored
        self.assertIn('max-age=86400', response['Cache-Control'])

    def test_one_spelling_wins_whatever_the_database_order(self):
        rows = [('ozar', ''), ('Ozar', 'ओझर'), ('OZAR', '')]
        for order in (rows, rows[::-1]):
            self.assertEqual(unique(order), [{'name': 'Ozar', 'local': 'ओझर'}])  # the local name wins
        self.assertEqual(unique([('pune', ''), ('Pune', '')]), [{'name': 'Pune', 'local': ''}])  # then a capital
