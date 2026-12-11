from copy import copy
from datetime import timedelta

from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from adminpanel.models import Activity
from buyers.credits import change_credits
from buyers.models import ContactUnlock, CreditEntry
from listings.models import Listing

STRONG = 'Kh3t!-Mandi-2026'


def make_listing(owner, **fields):
    data = {
        'category': 'wheat', 'variety': 'Sharbati', 'grade': 'A', 'quantity': 50, 'unit': 'quintal', 'price': 2800,
        'location': 'Indore, Madhya Pradesh', 'district': 'Indore', 'delivery': 'pickup', **fields,
    }
    return Listing.objects.create(owner=owner, **data)


@override_settings(OTP_RETURN_CODE=True)
class AdminApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.boss = User.objects.create_superuser(phone='+919800000001', password=STRONG, name='Asha Admin', email='boss@example.com')
        self.staff = User.objects.create_user(
            phone='+919800000002', password=STRONG, role='staff', name='Sunil Staff', email='staff@example.com'
        )
        self.farmer = User.objects.create_user(phone='+919876500001', role='farmer', name='Kishan Singh', state='Madhya Pradesh', district='Indore')
        self.buyer = User.objects.create_user(phone='+919876500003', role='buyer', name='Asha Traders', state='Maharashtra', district='Pune')
        self.listing = make_listing(self.farmer)

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def url(self, name, *args):
        return reverse(f'adminpanel:{name}', args=args)

    # ---------- who can use it ----------

    def test_only_staff(self):
        self.assertEqual(self.client.get(self.url('users')).status_code, 401)
        for user in (self.farmer, self.buyer):
            self.login(user)
            self.assertEqual(self.client.get(self.url('stats')).status_code, 403)
        self.login(self.staff)
        self.assertEqual(self.client.get(self.url('stats')).status_code, 200)

    def test_super_admin_only_actions(self):
        self.login(self.staff)
        self.assertEqual(self.client.post(self.url('user-block', self.buyer.pk), {'reason': 'Spam'}).status_code, 403)
        self.assertEqual(self.client.post(self.url('user-credits', self.buyer.pk), {'change': 5, 'note': 'Gift'}).status_code, 403)
        new = {'name': 'New', 'email': 'new@example.com', 'phone': '9800000009', 'password': STRONG}
        self.assertEqual(self.client.post(self.url('staff'), new).status_code, 403)
        self.assertEqual(self.client.patch(self.url('staff-member', self.boss.pk), {'isActive': False}).status_code, 403)
        # Seeing the staff list is fine.
        self.assertEqual(self.client.get(self.url('staff')).status_code, 200)

    # ---------- dashboard and lists ----------

    def test_stats(self):
        make_listing(self.farmer, status='rejected')
        ContactUnlock.objects.create(buyer=self.buyer, farmer=self.farmer, listing=self.listing, farmer_name='Kishan Singh',
                                     phone=self.farmer.phone, crop_category='wheat', crop_variety='Sharbati')
        change_credits(self.buyer.pk, 20, 'pack', pack='standard', amount_paid=1599, test_mode=True)
        change_credits(self.buyer.pk, -1, 'unlock')
        self.login(self.staff)
        data = self.client.get(self.url('stats')).data
        self.assertEqual((data['farmers'], data['buyers'], data['blocked']), (1, 1, 0))
        self.assertEqual(data['listings']['active'], 1)
        self.assertEqual(data['listings']['rejected'], 1)
        self.assertEqual(data['unlocks'], 1)
        self.assertEqual(data['packs'], {'purchases': 1, 'testPurchases': 1, 'creditsSold': 20, 'revenue': 0})
        self.assertEqual(data['creditsUsed'], 1)
        self.assertEqual(len(data['days']), 30)
        today = data['days'][-1]
        self.assertEqual(today['date'], timezone.localdate().isoformat())
        self.assertEqual((today['farmers'], today['buyers'], today['listings'], today['unlocks']), (1, 1, 2, 1))
        self.assertEqual(data['topCategories'], [{'id': 'wheat', 'count': 1}])
        self.assertEqual(data['topDistricts'], [{'id': 'Indore', 'count': 1}])

    def test_user_list_and_filters(self):
        make_listing(self.farmer, status='deleted')
        self.login(self.staff)
        results = self.client.get(self.url('users')).data['results']
        self.assertEqual({u['name'] for u in results}, {'Kishan Singh', 'Asha Traders'})  # no staff accounts
        farmer = next(u for u in results if u['role'] == 'farmer')
        self.assertEqual(farmer['phone'], '+919876500001')
        self.assertEqual(farmer['listings'], 1)  # deleted listings are not counted
        self.assertEqual(farmer['status'], 'active')
        names = lambda **params: [u['name'] for u in self.client.get(self.url('users'), params).data['results']]  # noqa: E731
        self.assertEqual(names(role='buyer'), ['Asha Traders'])
        self.assertEqual(names(q='65000'), ['Asha Traders', 'Kishan Singh'])
        self.assertEqual(names(q='indore'), ['Kishan Singh'])
        self.assertEqual(names(status='blocked'), [])

    def test_user_detail(self):
        ContactUnlock.objects.create(buyer=self.buyer, farmer=self.farmer, listing=self.listing, farmer_name='Kishan Singh',
                                     phone=self.farmer.phone, crop_category='wheat', crop_variety='Sharbati')
        self.login(self.staff)
        farmer = self.client.get(self.url('user', self.farmer.pk)).data
        self.assertEqual(farmer['user']['unlocksReceived'], 1)
        self.assertEqual([li['id'] for li in farmer['listings']], [self.listing.pk])
        self.assertEqual(farmer['unlocksReceived'][0]['buyer']['name'], 'Asha Traders')
        buyer = self.client.get(self.url('user', self.buyer.pk)).data
        self.assertEqual(buyer['unlocksMade'][0]['listing']['title'], 'Sharbati Wheat')
        # Staff accounts are not shown here.
        self.assertEqual(self.client.get(self.url('user', self.staff.pk)).status_code, 404)

    def test_search(self):
        self.login(self.staff)
        data = self.client.get(self.url('search'), {'q': 'kishan'}).data
        self.assertEqual([u['name'] for u in data['users']], ['Kishan Singh'])
        self.assertEqual([li['id'] for li in data['listings']], [self.listing.pk])  # by farmer name
        self.assertEqual(self.client.get(self.url('search'), {'q': 'k'}).data, {'users': [], 'listings': []})

    # ---------- listings ----------

    def test_reject_listing_needs_reason_and_is_logged(self):
        self.listing.boosted_until = timezone.now() + timedelta(hours=5)
        self.listing.save()
        self.login(self.staff)
        url = self.url('listing-status')
        response = self.client.post(url, {'ids': [self.listing.pk], 'status': 'rejected'}, format='json')
        self.assertEqual(response.status_code, 400)
        response = self.client.post(url, {'ids': [self.listing.pk], 'status': 'rejected', 'reason': 'Photos unclear'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['updated'][0]['status'], 'rejected')
        self.listing.refresh_from_db()
        self.assertEqual((self.listing.status, self.listing.reject_reason, self.listing.boosted_until), ('rejected', 'Photos unclear', None))
        entry = Activity.objects.get()
        self.assertEqual((entry.actor, entry.target_type, entry.target_id), (self.staff, 'listing', self.listing.pk))
        self.assertIn('Photos unclear', entry.summary)
        # The farmer sees the reason on their own listing.
        self.login(self.farmer)
        mine = self.client.get(reverse('listings:mine')).data
        self.assertEqual(mine[0]['rejectReason'], 'Photos unclear')
        # Making it live again clears the reason.
        self.login(self.staff)
        self.client.post(url, {'ids': [self.listing.pk], 'status': 'active'}, format='json')
        self.listing.refresh_from_db()
        self.assertEqual((self.listing.status, self.listing.reject_reason), ('active', ''))

    def test_bulk_status_skips_deleted_and_unchanged(self):
        gone = make_listing(self.farmer, status='deleted')
        sold = make_listing(self.farmer, status='sold')
        self.login(self.staff)
        response = self.client.post(self.url('listing-status'), {'ids': [self.listing.pk, gone.pk, sold.pk, 99999], 'status': 'sold'}, format='json')
        self.assertEqual([li['id'] for li in response.data['updated']], [self.listing.pk])
        self.assertEqual(sorted(response.data['skipped']), sorted([gone.pk, sold.pk, 99999]))
        gone.refresh_from_db()
        self.assertEqual(gone.status, 'deleted')

    def test_listing_list_and_detail(self):
        make_listing(self.farmer, status='deleted', variety='Lokwan')
        self.login(self.staff)
        results = self.client.get(self.url('listings')).data['results']
        self.assertEqual(len(results), 2)  # deleted ones too
        self.assertEqual(results[1]['owner']['phone'], '+919876500001')
        self.assertEqual(len(self.client.get(self.url('listings'), {'status': 'deleted'}).data['results']), 1)
        detail = self.client.get(self.url('listing', self.listing.pk)).data
        self.assertEqual(detail['listing']['title'], 'Sharbati Wheat')
        self.assertEqual((detail['unlocks'], detail['activity']), ([], []))

    # ---------- blocking ----------

    def test_block_signs_out_and_stops_login(self):
        refresh = RefreshToken.for_user(self.buyer)
        self.login(self.boss)
        self.assertEqual(self.client.post(self.url('user-block', self.buyer.pk), {}).status_code, 400)  # reason needed
        response = self.client.post(self.url('user-block', self.buyer.pk), {'reason': 'Fake buyer'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data['status'], response.data['blockReason']), ('blocked', 'Fake buyer'))
        self.assertEqual(self.client.post(self.url('user-block', self.buyer.pk), {'reason': 'Again'}).status_code, 409)

        self.client.credentials()
        # The refresh token no longer works, nor does the access token ...
        self.assertEqual(self.client.post(reverse('accounts:token-refresh'), {'refresh': str(refresh)}).status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')
        self.assertEqual(self.client.get(reverse('accounts:me')).status_code, 401)
        # ... and no new login code is sent.
        self.client.credentials()
        response = self.client.post(reverse('accounts:otp-send'), {'phone': '9876500003', 'purpose': 'login'})
        self.assertEqual((response.status_code, response.data['code']), (403, 'account_inactive'))

        self.login(self.boss)
        response = self.client.delete(self.url('user-block', self.buyer.pk))
        self.assertEqual((response.status_code, response.data['status'], response.data['blockReason']), (200, 'active', ''))
        self.assertEqual(
            list(Activity.objects.order_by('id').values_list('action', flat=True)), ['user_blocked', 'user_unblocked']
        )
        self.assertEqual(self.client.post(reverse('accounts:otp-send'), {'phone': '9876500003', 'purpose': 'login'}).status_code, 200)

    def test_cannot_block_staff(self):
        self.login(self.boss)
        self.assertEqual(self.client.post(self.url('user-block', self.staff.pk), {'reason': 'Not allowed'}).status_code, 404)

    # ---------- credits ----------

    def test_credit_changes(self):
        self.login(self.boss)
        url = self.url('user-credits', self.buyer.pk)
        response = self.client.post(url, {'change': 5, 'note': 'Sorry for the trouble'})
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['balanceAfter'], response.data['reason'], response.data['createdBy']), (5, 'staff', 'Asha Admin'))
        response = self.client.post(url, {'change': -6, 'note': 'Too many'})
        self.assertEqual((response.status_code, response.data['code']), (409, 'not_enough_credits'))
        self.assertEqual(self.client.post(url, {'change': -2, 'note': 'Correction'}).status_code, 201)
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.contact_credits, 3)
        self.assertEqual(self.client.post(url, {'change': 0, 'note': 'Nothing'}).status_code, 400)
        self.assertEqual(self.client.post(url, {'change': 1}).status_code, 400)  # note needed
        response = self.client.post(self.url('user-credits', self.farmer.pk), {'change': 1, 'note': 'Gift'})
        self.assertEqual(response.data['code'], 'not_buyer')
        self.assertEqual(Activity.objects.filter(action='credits').count(), 2)
        history = self.client.get(self.url('credits'), {'reason': 'staff'}).data['results']
        self.assertEqual([e['change'] for e in history], [-2, 5])

    def test_unlock_list(self):
        ContactUnlock.objects.create(buyer=self.buyer, farmer=None, listing=None, farmer_name='Old Farmer',
                                     phone='+919876500009', crop_category='rice', crop_variety='Basmati')
        self.login(self.staff)
        row = self.client.get(self.url('unlocks')).data['results'][0]
        self.assertEqual(row['buyer']['name'], 'Asha Traders')
        self.assertEqual((row['farmer']['id'], row['farmer']['name'], row['listing']), (None, 'Old Farmer', None))

    def test_plans(self):
        change_credits(self.buyer.pk, 20, 'pack', pack='standard', amount_paid=1599, test_mode=True)
        self.login(self.staff)
        data = self.client.get(self.url('plans')).data
        standard = next(p for p in data['packs'] if p['id'] == 'standard')
        self.assertEqual((standard['contacts'], standard['price'], standard['sold']), (20, 1599, 1))
        self.assertEqual([b['id'] for b in data['boosts']], ['quick', 'day', 'weekend'])

    # ---------- staff ----------

    def test_add_and_change_staff(self):
        self.login(self.boss)
        new = {'name': 'Meena Ops', 'email': 'Meena@Example.com', 'phone': '98000 00009', 'password': 'password'}
        response = self.client.post(self.url('staff'), new)
        self.assertEqual(response.status_code, 400)
        self.assertIn('password', response.data)
        self.assertEqual(self.client.post(self.url('staff'), {**new, 'password': STRONG, 'email': 'STAFF@example.com'}).status_code, 400)
        response = self.client.post(self.url('staff'), {**new, 'password': STRONG})
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['email'], response.data['isSuperuser']), ('meena@example.com', False))
        member = User.objects.get(pk=response.data['id'])
        self.assertEqual((member.role, member.is_staff), ('staff', False))

        self.client.credentials()
        login = lambda email, password: self.client.post(reverse('accounts:admin-login'), {'email': email, 'password': password})  # noqa: E731
        self.assertEqual(login('meena@example.com', STRONG).status_code, 200)

        self.login(self.boss)
        url = self.url('staff-member', member.pk)
        response = self.client.patch(url, {'isSuperuser': True, 'name': 'Meena Patil'}, format='json')
        self.assertEqual((response.data['isSuperuser'], response.data['name']), (True, 'Meena Patil'))
        self.assertEqual(self.client.patch(url, {'isActive': False}, format='json').data['isActive'], False)
        self.client.credentials()
        self.assertEqual(login('meena@example.com', STRONG).status_code, 401)

        self.login(self.boss)
        response = self.client.patch(self.url('staff-member', self.boss.pk), {'isSuperuser': False}, format='json')
        self.assertEqual((response.status_code, response.data['code']), (409, 'own_account'))
        self.assertEqual(self.client.patch(self.url('staff-member', self.farmer.pk), {'isActive': False}, format='json').status_code, 404)
        self.assertEqual(Activity.objects.filter(action__startswith='staff').count(), 3)
        staff = self.client.get(self.url('staff')).data
        self.assertEqual([s['name'] for s in staff], ['Asha Admin', 'Meena Patil', 'Sunil Staff'])

    def test_activity_feed(self):
        self.login(self.staff)
        self.client.post(self.url('listing-status'), {'ids': [self.listing.pk], 'status': 'inactive'}, format='json')
        feed = self.client.get(self.url('activity')).data['results']
        self.assertEqual((feed[0]['actor'], feed[0]['action'], feed[0]['targetId']), ('Sunil Staff', 'listing_status', self.listing.pk))
        self.assertTrue(CreditEntry.objects.count() == 0)   

    def test_listing_status(self):
        self.login(self.boss)
        self.client.post(self.url('listing-status'), {'ids': [self.listing.pk], 'status': 'inactive'}, format='json')
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.status, 'inactive')
        self.assertEqual()
        self.listing_2 = copy(self.listing)
        self.listing_2.id = self.listing.pk+1000
        self.listing_2.save()
        response = self.client.post(self.url("listing-status"),{'ids': [self.listing_2.pk], 'status': 'inactive'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.listing_2.refresh_from_db()
        self.assertEqual(self.listing_2.status, 'inactive')

    def test_listing_status_2(self):
        self.login(self.boss)
        self.client.post(self.url('listing-status'), {'ids': [self.listing.pk], 'status': 'inactive'}, format='json')
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.status, 'inactive')
        self.assertEqual()
        self.listing.status = 'active'
        self.listing.save()
        self.client.post(self.url(''))
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.status,)
        self.assertEqual(len(Listing).filter)
        self.listing.status = 'active'
        self.listing.save()
        self.assertEqual(self.listing.date_removed,None)
        self.client.post()
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.date_removed,None)
        self.assertEqual(len(Listing.objects.filter()))
        self.listing_2.status = 'inactive'
        self.listing_2.date_removed = None
        
