from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from adminpanel.models import Activity
from buyers.credits import change_credits
from buyers.models import ContactUnlock
from listings.models import Listing
from requirements.models import Offer, Requirement


def days(n):
    return (timezone.localdate() + timedelta(days=n)).isoformat()


class RequirementApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.buyer = User.objects.create_user(phone='+919876533333', role='buyer', name='Asha Traders', state='Maharashtra', district='Pune')
        self.buyer2 = User.objects.create_user(phone='+919876544444', role='buyer', name='Other Buyer')
        self.farmer = User.objects.create_user(phone='+919876511111', role='farmer', name='Ramesh Patil', state='Maharashtra', district='Nashik')
        self.farmer2 = User.objects.create_user(phone='+919876522222', role='farmer', name='Sunita Devi', district='Pune')
        self.onion_listing = Listing.objects.create(
            owner=self.farmer, category='vegetables', variety='Nashik Red Onion', grade='A', quantity=10, unit='quintal',
            price=2000, location='Nashik', delivery='pickup',
        )

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def post(self, **fields):
        body = {
            'category': 'vegetables', 'variety': 'Red Onion', 'quantity': 50, 'unit': 'quintal', 'price': 1800,
            'neededBy': days(10), 'state': 'Maharashtra', 'district': 'Pune', 'note': 'Medium size',
        }
        return self.client.post(reverse('requirements:list'), {**body, **fields}, format='json')

    def offer(self, requirement_id, **fields):
        body = {'price': 1900, 'quantity': 40, 'message': 'Fresh stock'}
        return self.client.put(reverse('requirements:offer', args=[requirement_id]), {**body, **fields}, format='json')

    # ---------- buyers post ----------

    def test_buyer_posts_and_sees_it_in_mine(self):
        self.login(self.buyer)
        response = self.post()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['title'], response.data['status'], response.data['offerCount']), ('Red Onion', 'open', 0))
        self.assertEqual(response.data['offers'], [])
        mine = self.client.get(reverse('requirements:mine')).data
        self.assertEqual([r['variety'] for r in mine], ['Red Onion'])

    def test_post_checks_the_date_and_who_posts(self):
        self.login(self.buyer)
        self.assertIn('neededBy', self.post(neededBy=days(-1)).data)
        self.assertIn('neededBy', self.post(neededBy=days(400)).data)
        self.assertIn('quantity', self.post(quantity=0).data)
        self.login(self.farmer)
        self.assertEqual(self.post().status_code, 403)
        self.client.credentials()
        self.assertEqual(self.post().status_code, 401)

    @override_settings(MAX_OPEN_REQUIREMENTS=2)
    def test_open_requirements_are_limited(self):
        self.login(self.buyer)
        self.post()
        self.post()
        response = self.post()
        self.assertEqual((response.status_code, response.data['code']), (409, 'too_many_open'))
        # Closing one makes room.
        first = Requirement.objects.filter(buyer=self.buyer).first()
        self.client.patch(reverse('requirements:detail', args=[first.pk]), {'status': 'closed'}, format='json')
        self.assertEqual(self.post().status_code, 201)

    def test_buyer_edits_closes_and_reopens(self):
        self.login(self.buyer)
        rid = self.post().data['id']
        url = reverse('requirements:detail', args=[rid])
        response = self.client.patch(url, {'quantity': 80, 'note': 'Any size'}, format='json')
        self.assertEqual((response.data['quantity'], response.data['note']), (80, 'Any size'))
        self.assertEqual(self.client.patch(url, {'status': 'closed'}, format='json').data['status'], 'closed')
        self.assertEqual(self.client.patch(url, {'status': 'open'}, format='json').data['status'], 'open')
        # Past its date it shows as expired and can only reopen with a new date.
        Requirement.objects.filter(pk=rid).update(needed_by=timezone.localdate() - timedelta(days=1))
        self.assertEqual(self.client.get(url).data['status'], 'expired')
        self.assertEqual(self.client.patch(url, {'status': 'open'}, format='json').data['code'], 'date_passed')
        self.client.patch(url, {'neededBy': days(5)}, format='json')
        self.assertEqual(self.client.get(url).data['status'], 'open')
        # Another buyer cannot see or change it.
        self.login(self.buyer2)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.patch(url, {'status': 'closed'}, format='json').status_code, 404)

    # ---------- farmers browse and offer ----------

    def test_farmers_see_open_ones_their_crops_first_and_no_phone(self):
        self.login(self.buyer)
        rice = self.post(category='rice', variety='Basmati', district='Nashik').data['id']
        onion = self.post().data['id']
        closed = self.post(variety='Garlic').data['id']
        self.client.patch(reverse('requirements:detail', args=[closed]), {'status': 'closed'}, format='json')
        expired = self.post(variety='Potato').data['id']
        Requirement.objects.filter(pk=expired).update(needed_by=timezone.localdate() - timedelta(days=1))

        self.login(self.farmer)  # sells vegetables, lives in Nashik
        response = self.client.get(reverse('requirements:list'))
        self.assertEqual([r['id'] for r in response.data], [onion, rice])
        self.assertEqual(response.data[0]['buyer'], {'id': self.buyer.pk, 'name': 'Asha Traders', 'district': 'Pune', 'state': 'Maharashtra', 'photo': None})
        self.assertNotIn('9876533333', response.content.decode())
        self.assertIsNone(response.data[0]['offers'])
        self.assertEqual([r['id'] for r in self.client.get(reverse('requirements:list'), {'category': 'rice'}).data], [rice])
        self.assertEqual(self.client.get(reverse('requirements:detail', args=[closed])).status_code, 404)
        # Buyers do not browse other buyers' requirements.
        self.login(self.buyer2)
        self.assertEqual(self.client.get(reverse('requirements:list')).status_code, 403)

    def test_offer_send_change_withdraw(self):
        self.login(self.buyer)
        rid = self.post().data['id']
        self.login(self.farmer)
        response = self.offer(rid, listingId=self.onion_listing.pk)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data['myOffer']['price'], response.data['myOffer']['listing']['id']), (1900, self.onion_listing.pk))
        self.assertEqual(response.data['offerCount'], 1)
        self.assertEqual(self.offer(rid, price=1850).data['myOffer']['price'], 1850)
        self.assertEqual(Offer.objects.count(), 1)
        # Only the farmer's own live listing can be attached.
        other = Listing.objects.create(owner=self.farmer2, category='vegetables', variety='X', grade='A', quantity=1, price=1, location='P', delivery='pickup')
        self.assertIn('listingId', self.offer(rid, listingId=other.pk).data)
        self.assertEqual([r['id'] for r in self.client.get(reverse('requirements:my-offers')).data], [rid])

        response = self.client.delete(reverse('requirements:offer', args=[rid]))
        self.assertEqual((response.data['myOffer']['status'], response.data['offerCount']), ('withdrawn', 0))
        self.assertEqual(self.offer(rid).data['myOffer']['status'], 'active')

        # No offers on a closed requirement.
        Requirement.objects.filter(pk=rid).update(status='closed')
        self.assertEqual(self.offer(rid).status_code, 404)
        # Buyers cannot offer.
        self.login(self.buyer2)
        self.assertEqual(self.offer(rid).status_code, 403)

    def test_buyer_sees_offers_but_not_phones_then_unlocks(self):
        self.login(self.buyer)
        rid = self.post().data['id']
        self.login(self.farmer)
        self.offer(rid, listingId=self.onion_listing.pk)
        self.login(self.farmer2)
        self.offer(rid, price=1700)
        self.client.delete(reverse('requirements:offer', args=[rid]))  # withdrawn: not shown

        self.login(self.buyer)
        response = self.client.get(reverse('requirements:detail', args=[rid]))
        self.assertEqual([o['farmer']['name'] for o in response.data['offers']], ['Ramesh Patil'])
        self.assertEqual(response.data['offers'][0]['listing']['title'], 'Nashik Red Onion')
        for phone in ('9876511111', '9876522222'):
            self.assertNotIn(phone, response.content.decode())

        offer = Offer.objects.get(farmer=self.farmer)
        url = reverse('requirements:offer-unlock', args=[rid, offer.pk])
        self.assertEqual(self.client.post(url).data['code'], 'no_credits')
        change_credits(self.buyer.pk, 2, 'staff')
        unlocked = self.client.post(url).data
        self.assertEqual((unlocked['contact']['phone'], unlocked['credits'], unlocked['charged']), ('+919876511111', 1, True))
        self.assertEqual(self.client.post(url).data['charged'], False)  # still visible: free
        # The offer's listing is covered too (free); the farmer's other listings are not.
        self.assertEqual(self.client.post(reverse('listing-unlock', args=[self.onion_listing.pk])).data['charged'], False)
        unlock = ContactUnlock.objects.get()
        self.assertEqual((unlock.requirement_id, unlock.listing_id, unlock.crop_variety), (rid, self.onion_listing.pk, 'Red Onion'))
        # The farmer sees the buyer under that listing's "buyers who contacted you".
        self.login(self.farmer)
        buyers = self.client.get(reverse('listings:buyers', args=[self.onion_listing.pk])).data
        self.assertEqual([b['name'] for b in buyers], ['Asha Traders'])

        # Withdrawn offers and other buyers' requirements cannot be unlocked.
        self.login(self.buyer)
        withdrawn = Offer.objects.get(farmer=self.farmer2)
        self.assertEqual(self.client.post(reverse('requirements:offer-unlock', args=[rid, withdrawn.pk])).data['code'], 'offer_withdrawn')
        self.login(self.buyer2)
        self.assertEqual(self.client.post(url).status_code, 404)

    # ---------- admin panel ----------

    def test_staff_hide_and_reopen_with_activity(self):
        staff = User.objects.create_user(phone='+919876555555', role='staff', name='Sunil Staff', email='s@example.test', password='x-Long-pass-123')
        self.login(self.buyer)
        rid = self.post().data['id']
        self.login(self.farmer)
        self.offer(rid)

        self.login(staff)
        rows = self.client.get(reverse('adminpanel:requirements'), {'status': 'open'}).data['results']
        self.assertEqual([(r['id'], r['offers'], r['buyer']['phone']) for r in rows], [(rid, 1, '+919876533333')])
        bad = self.client.post(reverse('adminpanel:requirement-status'), {'ids': [rid], 'status': 'hidden'}, format='json')
        self.assertIn('reason', bad.data)
        done = self.client.post(reverse('adminpanel:requirement-status'), {'ids': [rid], 'status': 'hidden', 'reason': 'Fake order'}, format='json')
        self.assertEqual(done.data['updated'][0]['status'], 'hidden')
        detail = self.client.get(reverse('adminpanel:requirement', args=[rid])).data
        self.assertEqual(len(detail['offers']), 1)
        self.assertEqual(detail['activity'][0]['summary'], f'Hid requirement #{rid} (Red Onion): Fake order')
        self.assertEqual(Activity.objects.get().target_type, 'requirement')
        self.assertEqual(self.client.get(reverse('adminpanel:stats')).data['requirements'], {'open': 0, 'total': 1})

        # Hidden: farmers no longer see it, the buyer sees why and cannot change it.
        self.login(self.farmer)
        self.assertEqual(self.client.get(reverse('requirements:list')).data, [])
        self.login(self.buyer)
        mine = self.client.get(reverse('requirements:mine')).data[0]
        self.assertEqual((mine['status'], mine['hideReason']), ('hidden', 'Fake order'))
        self.assertEqual(self.client.patch(reverse('requirements:detail', args=[rid]), {'status': 'open'}, format='json').data['code'], 'hidden')

        self.login(staff)
        self.client.post(reverse('adminpanel:requirement-status'), {'ids': [rid], 'status': 'open'}, format='json')
        self.login(self.farmer)
        self.assertEqual(len(self.client.get(reverse('requirements:list')).data), 1)
