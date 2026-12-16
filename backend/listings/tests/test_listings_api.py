import json
import shutil
import tempfile
from io import BytesIO
from pathlib import Path

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from listings.models import Listing, ListingPhoto

MEDIA = tempfile.mkdtemp(prefix='krushisetu-test-media-')


def image_file(name='photo.jpg', size=(1600, 1200), fmt='JPEG', color=(40, 160, 60)):
    out = BytesIO()
    Image.new('RGB', size, color).save(out, fmt)
    return SimpleUploadedFile(name, out.getvalue(), content_type=f'image/{fmt.lower()}')


FIELDS = {
    'category': 'wheat',
    'variety': '  Sharbati ',
    'grade': 'A',
    'quantity': '50',
    'unit': 'quintal',
    'price': '2800',
    'negotiable': 'true',
    'location': 'Indore, Madhya Pradesh',
    'delivery': 'both',
    'description': 'Clean, well dried grain.',
}


@override_settings(
    MEDIA_ROOT=MEDIA,
    PAYMENTS_TEST_MODE=True,
    CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}},
)
class ListingApiTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500001', role='farmer', name='Kishan Singh', state='Madhya Pradesh', district='Indore')
        self.other = User.objects.create_user(phone='+919876500002', role='farmer', name='Mohan Lal', state='Uttar Pradesh', district='Agra')
        self.buyer = User.objects.create_user(phone='+919876500003', role='buyer', name='Asha Traders', state='Maharashtra', district='Pune')

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def logout(self):
        self.client.credentials()

    def create(self, user=None, photos=1, **changes):
        self.login(user or self.farmer)
        files = changes.pop('newPhotos', None) or [image_file(f'p{i}.jpg') for i in range(photos)]
        data = {**FIELDS, **changes, 'newPhotos': files}
        return self.client.post(reverse('listings:list'), data, format='multipart')

    # ---------- create ----------

    def test_farmer_creates_listing_with_photos(self):
        response = self.create(photos=2)
        self.assertEqual(response.status_code, 201, response.data)
        data = response.data
        self.assertEqual(data['variety'], 'Sharbati')
        self.assertEqual(data['group'], 'grains')
        self.assertEqual(data['quantity'], 50)
        self.assertEqual(data['pricePerQuintal'], 2800)
        self.assertTrue(data['negotiable'])
        self.assertEqual(data['status'], 'active')
        self.assertEqual(data['seller'], {'name': 'Kishan Singh'})
        self.assertEqual((data['state'], data['district']), ('Madhya Pradesh', 'Indore'))
        self.assertEqual(len(data['photos']), 2)
        self.assertTrue(data['photos'][0]['url'].startswith('http://testserver/media/listings/'))
        body = response.content.decode()
        self.assertNotIn('phone', body)
        self.assertNotIn('9876500001', body)
        self.assertIn('"quantity":50.0', body)

    def test_photos_are_resized_to_webp(self):
        response = self.create(newPhotos=[image_file('big.png', size=(3000, 1000), fmt='PNG')], photos=0)
        self.assertEqual(response.status_code, 201, response.data)
        photo = ListingPhoto.objects.get()
        with Image.open(photo.image.path) as image:
            self.assertEqual(image.format, 'WEBP')
            self.assertEqual(max(image.size), 1280)

    def test_only_the_webp_files_are_stored(self):
        uploads = [image_file('a.png', fmt='PNG'), image_file('b.gif', fmt='GIF'), image_file('c.tiff', size=(800, 600), fmt='TIFF'), image_file('d.bmp', size=(800, 600), fmt='BMP')]
        response = self.create(newPhotos=uploads, photos=0)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(all(photo['url'].endswith('.webp') for photo in response.data['photos']))
        folder = Path(ListingPhoto.objects.first().image.path).parent
        self.assertEqual(sorted(path.suffix for path in folder.iterdir()), ['.webp'] * 4)

    def test_buyer_cannot_sell(self):
        self.assertEqual(self.create(user=self.buyer).status_code, 403)

    def test_signed_out_cannot_sell(self):
        response = self.client.post(reverse('listings:list'), FIELDS, format='multipart')
        self.assertEqual(response.status_code, 401)

    def test_photo_rules(self):
        response = self.create(photos=0)
        self.assertEqual(response.data['code'], 'photo_count')
        response = self.create(photos=6)
        self.assertEqual(response.data['code'], 'photo_count')
        fake = SimpleUploadedFile('virus.jpg', b'not really an image', content_type='image/jpeg')
        response = self.create(photos=0, newPhotos=[fake])
        self.assertEqual(response.data['code'], 'photo_invalid')
        with self.settings(LISTING_PHOTO_MAX_BYTES=100):
            self.assertEqual(self.create().data['code'], 'photo_too_large')
        self.assertFalse(Listing.objects.exists())

    def test_field_validation(self):
        for change in [{'price': '0'}, {'quantity': '-1'}, {'category': 'gold'}, {'grade': 'Z'}, {'variety': '   '}, {'delivery': 'drone'}, {'description': 'x' * 501}]:
            with self.subTest(change):
                response = self.create(**change)
                self.assertEqual(response.status_code, 400)
                self.assertIn(next(iter(change)), response.data)

    # ---------- browse ----------

    def test_public_list_shows_active_only_and_respects_the_chosen_sort(self):
        old = self.create().data
        new = self.create(user=self.other, category='vegetables', variety='Nashik Red Onion', unit='kg', price='20', delivery='pickup').data
        hidden = self.create(variety='Lokwan').data
        Listing.objects.filter(pk=hidden['id']).update(status='inactive')
        Listing.objects.filter(pk=old['id']).update(boosted_until=timezone.now() + timezone.timedelta(hours=5))
        self.logout()

        ids = lambda response: [item['id'] for item in response.data['results']]  # noqa: E731
        url = reverse('listings:list')
        # Newest and price sorts are what the buyer asked for: a boost does not change them (Smart Boost
        # only adds points in "best match").
        self.assertEqual(ids(self.client.get(url)), [new['id'], old['id']])
        self.assertEqual(ids(self.client.get(url, {'category': 'vegetables'})), [new['id']])
        self.assertEqual(ids(self.client.get(url, {'q': 'onion nashik'})), [new['id']])
        self.assertEqual(ids(self.client.get(url, {'delivery': '1'})), [old['id']])
        # ₹20/kg = ₹2,000/quintal, cheaper than ₹2,800/quintal.
        self.assertEqual(ids(self.client.get(url, {'sort': 'price-low'})), [new['id'], old['id']])
        self.assertEqual(ids(self.client.get(url, {'sort': 'price-high'})), [old['id'], new['id']])
        self.assertEqual(self.client.get(url, {'pageSize': 1}).data['count'], 2)

    def test_seller_name_only_after_the_buyer_gets_the_number(self):
        from datetime import timedelta

        from buyers.models import ContactUnlock

        listing = self.create().data
        detail = reverse('listings:detail', args=[listing['id']])
        names = lambda: (self.client.get(reverse('listings:list')).data['results'][0]['seller'], self.client.get(detail).data['seller'])
        hidden, shown = {'name': None}, {'name': 'Kishan Singh'}
        self.assertEqual(names(), (shown, shown))  # the farmer's own listing
        self.logout()
        self.assertEqual(names(), (hidden, hidden))
        self.assertNotIn('Kishan', self.client.get(reverse('listings:list')).content.decode())
        self.login(self.other)  # another farmer
        self.assertEqual(names(), (hidden, hidden))
        self.login(self.buyer)  # a buyer without the number
        self.assertEqual(names(), (hidden, hidden))
        self.assertNotIn('Kishan', self.client.get(detail).content.decode())
        unlock = ContactUnlock.objects.create(buyer=self.buyer, farmer=self.farmer, listing_id=listing['id'], farmer_name='Kishan Singh',
                                              phone=self.farmer.phone, crop_category='wheat', crop_variety='Sharbati')
        self.assertEqual(names(), (shown, shown))
        # Only on that listing: the same farmer's other crop stays private.
        second = self.create(variety='Lokwan').data
        self.login(self.buyer)
        other_detail = self.client.get(reverse('listings:detail', args=[second['id']]))
        self.assertEqual(other_detail.data['seller'], hidden)
        self.assertNotIn('Kishan', other_detail.content.decode())
        rows = {r['id']: r['seller'] for r in self.client.get(reverse('listings:list')).data['results']}
        self.assertEqual((rows[listing['id']], rows[second['id']]), (shown, hidden))
        unlock.expires_at = timezone.now() - timedelta(minutes=1)  # the unlock ran out: private again
        unlock.save(update_fields=['expires_at'])
        self.assertEqual(names(), (hidden, hidden))
        staff = User.objects.create_user(phone='+919876500009', role='staff', name='Staff', email='staff@example.invalid', password='x-Pass-123!')
        self.login(staff)
        self.assertEqual(self.client.get(detail).data['seller'], shown)

    def test_detail_visibility(self):
        listing = self.create().data
        Listing.objects.filter(pk=listing['id']).update(status='rejected', reject_reason='Photos unclear')
        url = reverse('listings:detail', args=[listing['id']])
        self.logout()
        self.assertEqual(self.client.get(url).status_code, 404)
        self.login(self.farmer)
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['rejectReason'], 'Photos unclear')

    # ---------- own listings ----------

    def test_mine_edit_and_delete(self):
        first = self.create(photos=2).data
        self.create(user=self.other)
        self.login(self.farmer)
        mine = self.client.get(reverse('listings:mine')).data
        self.assertEqual([item['id'] for item in mine], [first['id']])

        url = reverse('listings:detail', args=[first['id']])
        kept, dropped = first['photos'][1]['id'], first['photos'][0]['id']
        response = self.client.patch(
            url,
            {'price': '3000', 'unit': 'ton', 'priceUnit': 'ton', 'photoOrder': json.dumps(['new', kept]), 'newPhotos': [image_file()]},
            format='multipart',
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['price'], 3000)
        self.assertEqual(response.data['pricePerQuintal'], 300)
        # The quantity unit alone does not change what the price is for.
        response = self.client.patch(url, {'unit': 'kg'}, format='multipart')
        self.assertEqual((response.data['unit'], response.data['priceUnit'], response.data['pricePerQuintal']), ('kg', 'ton', 300))
        self.assertEqual([photo['id'] for photo in response.data['photos']][1], kept)
        self.assertFalse(ListingPhoto.objects.filter(id=dropped).exists())

        # Changing fields only keeps the photos as they are.
        response = self.client.patch(url, {'variety': 'Lokwan'}, format='multipart')
        self.assertEqual(len(response.data['photos']), 2)

        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(Listing.objects.get(pk=first['id']).status, 'deleted')
        self.assertEqual(self.client.get(reverse('listings:mine')).data, [])
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_cannot_touch_someone_elses_listing(self):
        listing = self.create(user=self.other).data
        self.login(self.farmer)
        url = reverse('listings:detail', args=[listing['id']])
        self.assertEqual(self.client.patch(url, {'price': '1'}, format='multipart').status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.assertEqual(self.client.post(reverse('listings:boost', args=[listing['id']]), {'plan': 'quick'}).status_code, 404)

    def test_bad_photo_order(self):
        listing = self.create().data
        url = reverse('listings:detail', args=[listing['id']])
        for order in [['999'], ['new'], [str(listing['photos'][0]['id'])] * 2, 'nope']:
            with self.subTest(order):
                response = self.client.patch(url, {'photoOrder': json.dumps(order) if order != 'nope' else order}, format='multipart')
                self.assertEqual(response.status_code, 400)

    def test_editing_a_rejected_listing_puts_it_live_again(self):
        listing = self.create().data
        Listing.objects.filter(pk=listing['id']).update(status='rejected', reject_reason='Price looks incorrect')
        response = self.client.patch(reverse('listings:detail', args=[listing['id']]), {'price': '2700'}, format='multipart')
        self.assertEqual((response.data['status'], response.data['rejectReason']), ('active', ''))

    # ---------- views, price hint, boost ----------

    def test_view_counting(self):
        listing = self.create().data
        url = reverse('listings:view', args=[listing['id']])
        self.assertFalse(self.client.post(url).data['counted'])  # the owner
        self.logout()
        self.assertTrue(self.client.post(url).data['counted'])
        self.assertFalse(self.client.post(url).data['counted'])  # same visitor again
        self.login(self.buyer)
        response = self.client.post(url)
        self.assertEqual(response.data, {'views': 2, 'counted': True})

    def test_price_unit_is_chosen_separately_from_the_quantity_unit(self):
        response = self.create(quantity='50', unit='quintal', price='30', priceUnit='kg')
        self.assertEqual(response.status_code, 201, response.data)
        data = response.data
        self.assertEqual((data['quantity'], data['unit'], data['price'], data['priceUnit']), (50, 'quintal', 30, 'kg'))
        self.assertEqual((data['pricePerQuintal'], data['pricePerPiece']), (3000, None))
        same = self.create(user=self.other, unit='kg').data  # no priceUnit: the quantity unit
        self.assertEqual(same['priceUnit'], 'kg')

    def test_piece_and_dozen_prices(self):
        coconut = self.create(category='fruits', variety='Coconut', quantity='2000', unit='piece', price='25', priceUnit='piece').data
        banana = self.create(user=self.other, category='fruits', variety='Banana', quantity='40', unit='quintal', price='60', priceUnit='dozen').data
        self.assertEqual((coconut['pricePerQuintal'], coconut['pricePerPiece']), (None, 25))
        self.assertEqual((banana['pricePerQuintal'], banana['pricePerPiece']), (None, 5))
        wheat = self.create(user=self.other, price='2600').data

        # Sorting by price: weight prices first (per quintal), then piece and dozen prices (per piece).
        url = reverse('listings:list')
        low = [item['id'] for item in self.client.get(url, {'sort': 'price-low'}).data['results']]
        high = [item['id'] for item in self.client.get(url, {'sort': 'price-high'}).data['results']]
        self.assertEqual(low, [wheat['id'], banana['id'], coconut['id']])
        self.assertEqual(high, [wheat['id'], coconut['id'], banana['id']])

        # The price hint compares piece prices with piece prices only, in the unit asked for.
        self.login(self.farmer)
        hint = self.client.get(reverse('listings:price-hint'), {'category': 'fruits', 'variety': 'Banana', 'unit': 'dozen'}).data
        self.assertEqual(hint, {'count': 1, 'low': 60, 'high': 60, 'average': 60})
        hint = self.client.get(reverse('listings:price-hint'), {'category': 'fruits', 'variety': 'Banana', 'unit': 'kg'}).data
        self.assertEqual(hint, {'count': 0})

    def test_place_is_taluka_district_and_state_never_the_village(self):
        User.objects.filter(pk=self.farmer.pk).update(taluka='Sanwer', village='Palasia', location='Palasia, Sanwer')
        self.farmer.refresh_from_db()
        data = self.create(location='Palasia village, Sanwer').data  # old clients' free text is ignored
        self.assertEqual((data['state'], data['district'], data['taluka']), ('Madhya Pradesh', 'Indore', 'Sanwer'))
        self.assertEqual(data['location'], 'Sanwer, Indore, Madhya Pradesh')
        self.assertNotIn('Palasia', json.dumps(data, default=str))

        url = reverse('listings:detail', args=[data['id']])
        moved = self.client.patch(url, {'state': 'Maharashtra', 'district': 'Nashik', 'taluka': 'Niphad'}, format='multipart').data
        self.assertEqual(moved['location'], 'Niphad, Nashik, Maharashtra')
        moved = self.client.patch(url, {'district': 'Pune'}, format='multipart').data  # a new district clears the taluka
        self.assertEqual((moved['taluka'], moved['location']), ('', 'Pune, Maharashtra'))
        self.assertEqual(self.client.patch(url, {'state': 'Atlantis'}, format='multipart').status_code, 400)

    def test_price_hint(self):
        self.create(price='2600')
        self.create(user=self.other, price='3000')
        self.create(user=self.other, category='vegetables', variety='Red Onion', price='1800')
        self.login(self.farmer)
        url = reverse('listings:price-hint')
        response = self.client.get(url, {'category': 'wheat', 'unit': 'kg'})
        self.assertEqual(response.data, {'count': 2, 'low': 26, 'high': 30, 'average': 28})
        self.assertEqual(self.client.get(url, {'category': 'vegetables', 'variety': 'Fresh onions'}).data['count'], 1)
        self.assertEqual(self.client.get(url, {'category': 'vegetables', 'variety': 'fresh organic'}).data, {'count': 0})
        self.login(self.buyer)
        self.assertEqual(self.client.get(url, {'category': 'wheat'}).status_code, 403)

    def test_boost_adds_time(self):
        listing = self.create().data
        url = reverse('listings:boost', args=[listing['id']])
        first = self.client.post(url, {'plan': 'quick'}, format='json')
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(first.data['boost']['plan'], 'quick')
        second = self.client.post(url, {'plan': 'day'}, format='json')
        hours = (second.data['boost']['until'] - timezone.now()).total_seconds() / 3600
        self.assertAlmostEqual(hours, 45, delta=0.1)
        self.assertEqual(self.client.post(url, {'plan': 'forever'}, format='json').status_code, 400)
        Listing.objects.filter(pk=listing['id']).update(status='sold')
        self.assertEqual(self.client.post(url, {'plan': 'quick'}, format='json').data['code'], 'listing_not_active')
