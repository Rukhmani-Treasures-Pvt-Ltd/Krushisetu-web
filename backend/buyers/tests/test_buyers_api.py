import shutil
import tempfile
from datetime import timedelta
from io import BytesIO

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers.credits import change_credits
from buyers.models import ContactUnlock, CreditEntry, SavedListing
from listings.models import Listing

MEDIA = tempfile.mkdtemp(prefix='krushisetu-test-media-')


def jpeg(size=(1200, 900)):
    out = BytesIO()
    Image.new('RGB', size, (200, 120, 40)).save(out, 'JPEG')
    return SimpleUploadedFile('me.jpg', out.getvalue(), content_type='image/jpeg')


@override_settings(
    MEDIA_ROOT=MEDIA,
    PAYMENTS_TEST_MODE=True,
    CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}},
)
class BuyerApiTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876511111', role='farmer', name='Ramesh Patil')
        self.farmer2 = User.objects.create_user(phone='+919876522222', role='farmer', name='Sunita Devi')
        self.buyer = User.objects.create_user(phone='+919876533333', role='buyer', name='Asha Traders')
        self.onion = self.listing(self.farmer, 'Nashik Red Onion')
        self.tomato = self.listing(self.farmer, 'Hybrid Tomato')
        self.rice = self.listing(self.farmer2, 'Basmati 1121', category='rice')

    def listing(self, owner, variety, category='vegetables'):
        return Listing.objects.create(
            owner=owner, category=category, variety=variety, grade='A', quantity=10, unit='quintal',
            price=2000, location='Nashik', delivery='pickup',
        )

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def unlock(self, listing):
        return self.client.post(reverse('listing-unlock', args=[listing.pk]))

    def buy(self, pack='standard'):
        return self.client.post(reverse('buyers:buy-pack', args=[pack]))

    # ---------- packs ----------

    def test_packs_and_test_mode_purchase(self):
        packs = self.client.get(reverse('buyers:packs')).data
        self.assertTrue(packs['testMode'])
        self.assertEqual([p['id'] for p in packs['packs']], ['starter', 'standard', 'premium'])

        self.login(self.buyer)
        self.assertEqual(self.buy().data, {'credits': 20, 'added': 20})
        self.assertEqual(self.buy('starter').data['credits'], 21)
        self.assertEqual(self.buy('gold').status_code, 404)
        entry = CreditEntry.objects.first()
        self.assertEqual((entry.reason, entry.pack, entry.test_mode, entry.balance_after), ('pack', 'starter', True, 21))
        self.assertEqual(self.client.get(reverse('accounts:me')).data['contactCredits'], 21)

    @override_settings(PAYMENTS_TEST_MODE=False)
    def test_no_free_packs_or_boosts_when_test_mode_is_off(self):
        self.login(self.buyer)
        response = self.buy()
        self.assertEqual((response.status_code, response.data['code']), (403, 'test_mode_off'))
        self.login(self.farmer)
        response = self.client.post(reverse('listings:boost', args=[self.onion.pk]), {'plan': 'quick'}, format='json')
        self.assertEqual(response.data['code'], 'test_mode_off')

    def test_only_buyers_buy_and_unlock(self):
        self.login(self.farmer)
        self.assertEqual(self.buy().status_code, 403)
        self.assertEqual(self.unlock(self.rice).status_code, 403)
        self.client.credentials()
        self.assertEqual(self.unlock(self.rice).status_code, 401)

    # ---------- unlocking ----------

    def test_unlock_costs_one_credit_per_listing(self):
        self.login(self.buyer)
        response = self.unlock(self.onion)
        self.assertEqual((response.status_code, response.data['code']), (402, 'no_credits'))

        self.buy('starter')
        response = self.unlock(self.onion)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['contact']['phone'], '+919876511111')
        self.assertEqual(response.data['contact']['farmerName'], 'Ramesh Patil')
        self.assertEqual((response.data['credits'], response.data['charged']), (0, True))

        # Same listing again: free.
        response = self.unlock(self.onion)
        self.assertEqual((response.data['credits'], response.data['charged']), (0, False))
        # The same farmer's other listing is unlocked separately, like a different farmer's.
        self.assertEqual(self.unlock(self.tomato).data['code'], 'no_credits')
        self.assertEqual(self.unlock(self.rice).data['code'], 'no_credits')

        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.contact_credits, 0)
        self.assertEqual(ContactUnlock.objects.count(), 1)
        self.assertEqual(list(CreditEntry.objects.values_list('change', flat=True)), [-1, 1])

        # With another credit, the tomato listing gets its own unlock; both are in the contacts.
        self.buy('starter')
        response = self.unlock(self.tomato)
        self.assertEqual((response.data['credits'], response.data['charged']), (0, True))
        self.assertEqual(response.data['contact']['listingId'], self.tomato.pk)
        contacts = self.client.get(reverse('buyers:contacts')).data
        self.assertEqual([c['listingId'] for c in contacts], [self.tomato.pk, self.onion.pk])

    def test_number_is_hidden_after_15_days_and_costs_a_credit_again(self):
        self.login(self.buyer)
        self.buy('standard')
        unlocked = self.unlock(self.onion).data
        self.assertEqual(unlocked['credits'], 19)
        expires = ContactUnlock.objects.get().expires_at
        self.assertEqual(round((expires - ContactUnlock.objects.get().created_at).total_seconds()), 15 * 24 * 3600)
        self.assertIn('expiresAt', unlocked['contact'])

        # Day 14: still visible and free.
        ContactUnlock.objects.update(expires_at=timezone.now() + timedelta(days=1))
        self.assertEqual(len(self.client.get(reverse('buyers:contacts')).data), 1)
        self.assertFalse(self.unlock(self.onion).data['charged'])

        # Day 15 passed: gone from the contacts, and unlocking again costs a credit.
        ContactUnlock.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.client.get(reverse('buyers:contacts')).data, [])
        again = self.unlock(self.onion).data
        self.assertEqual((again['charged'], again['credits']), (True, 18))
        self.assertEqual([c['id'] for c in self.client.get(reverse('buyers:contacts')).data], [again['contact']['id']])
        self.assertEqual(ContactUnlock.objects.count(), 2)  # the old unlock is kept as history

        # The farmer still counts one buyer, not two unlocks.
        self.login(self.farmer)
        mine = {item['variety']: item['contacts'] for item in self.client.get(reverse('listings:mine')).data}
        self.assertEqual(mine['Nashik Red Onion'], 1)

    def test_inactive_listing_cannot_be_unlocked(self):
        self.login(self.buyer)
        self.buy()
        Listing.objects.filter(pk=self.onion.pk).update(status='sold')
        self.assertEqual(self.unlock(self.onion).data['code'], 'listing_not_active')

    def test_contacts_stay_after_listing_is_deleted(self):
        self.login(self.buyer)
        self.buy()
        self.unlock(self.onion)
        self.unlock(self.rice)
        self.onion.delete()
        contacts = self.client.get(reverse('buyers:contacts')).data
        self.assertEqual([c['farmerName'] for c in contacts], ['Sunita Devi', 'Ramesh Patil'])
        self.assertIsNone(contacts[1]['listingId'])
        self.assertEqual(contacts[1]['crop'], {'category': 'vegetables', 'variety': 'Nashik Red Onion'})

    def test_phone_never_reaches_anyone_else(self):
        self.login(self.buyer)
        self.buy()
        self.unlock(self.onion)
        other = User.objects.create_user(phone='+919876544444', role='buyer', name='Other Buyer')
        self.login(other)
        self.assertEqual(self.client.get(reverse('buyers:contacts')).data, [])
        for url in (reverse('listings:list'), reverse('listings:detail', args=[self.onion.pk])):
            self.assertNotIn('9876511111', self.client.get(url).content.decode())

    def test_farmer_sees_how_many_buyers_got_the_number(self):
        self.login(self.buyer)
        self.buy()
        self.unlock(self.onion)
        self.login(self.farmer)
        mine = {item['variety']: item['contacts'] for item in self.client.get(reverse('listings:mine')).data}
        self.assertEqual(mine, {'Nashik Red Onion': 1, 'Hybrid Tomato': 0})
        self.login(self.buyer)
        self.assertIsNone(self.client.get(reverse('listings:detail', args=[self.onion.pk])).data['contacts'])

    def test_farmer_sees_who_got_the_number_but_not_their_phone(self):
        User.objects.filter(pk=self.buyer.pk).update(district='Pune', state='Maharashtra')
        self.login(self.buyer)
        self.buy()
        self.unlock(self.onion)
        ContactUnlock.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.unlock(self.onion)  # unlocked again after 15 days: still one buyer
        other = User.objects.create_user(phone='+919876544444', role='buyer', name='Other Buyer')
        self.login(other)
        self.buy()
        self.unlock(self.tomato)  # a different listing of the same farmer

        url = reverse('listings:buyers', args=[self.onion.pk])
        self.login(self.farmer)
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([(b['name'], b['district'], b['state']) for b in response.data], [('Asha Traders', 'Pune', 'Maharashtra')])
        self.assertIn('contactedAt', response.data[0])
        for phone in ('9876533333', '9876544444'):
            self.assertNotIn(phone, response.content.decode())
        self.assertEqual([b['name'] for b in self.client.get(reverse('listings:buyers', args=[self.tomato.pk])).data], ['Other Buyer'])

        # Nobody else can see the list: another farmer, a buyer, or a visitor.
        self.login(self.farmer2)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.login(self.buyer)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.credentials()
        self.assertEqual(self.client.get(url).status_code, 401)

    def test_credits_never_go_negative(self):
        from buyers.credits import NoCredits

        with self.assertRaises(NoCredits):
            change_credits(self.buyer.pk, -1, 'unlock')
        self.assertFalse(CreditEntry.objects.exists())

    # ---------- saved ----------

    def test_save_and_unsave(self):
        self.login(self.buyer)
        url = lambda listing: reverse('buyers:saved-item', args=[listing.pk])  # noqa: E731
        self.assertTrue(self.client.put(url(self.onion)).data['saved'])
        self.client.put(url(self.rice))
        self.client.put(url(self.rice))  # twice is fine
        Listing.objects.filter(pk=self.onion.pk).update(status='sold')

        saved = self.client.get(reverse('buyers:saved')).data
        self.assertEqual(saved['ids'], [self.rice.pk, self.onion.pk])
        self.assertEqual([item['id'] for item in saved['listings']], [self.rice.pk])  # the sold one is hidden

        self.assertFalse(self.client.delete(url(self.rice)).data['saved'])
        self.assertEqual(SavedListing.objects.count(), 1)
        self.assertEqual(self.client.put(url(self.onion)).status_code, 404)  # not active any more

    # ---------- profile photo ----------

    def test_profile_photo(self):
        self.login(self.farmer)
        url = reverse('accounts:me-photo')
        response = self.client.put(url, {'photo': jpeg()}, format='multipart')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['photo'].startswith('http://testserver/media/profiles/'))
        self.farmer.refresh_from_db()
        first = self.farmer.photo.path
        with Image.open(first) as image:
            self.assertEqual(max(image.size), 400)

        self.client.put(url, {'photo': jpeg()}, format='multipart')
        self.farmer.refresh_from_db()
        import os

        self.assertFalse(os.path.exists(first))  # the old file is removed

        response = self.client.delete(url)
        self.assertIsNone(response.data['photo'])
        bad = SimpleUploadedFile('x.jpg', b'nope', content_type='image/jpeg')
        self.assertEqual(self.client.put(url, {'photo': bad}, format='multipart').data['code'], 'photo_invalid')