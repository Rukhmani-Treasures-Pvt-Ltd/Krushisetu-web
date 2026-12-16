"""Notifications module (notifications/send.py, notifications/views.py)."""
from datetime import timedelta
from unittest import mock

from django.core import signing
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from accounts.views import SIGNUP_SALT
from listings.models import Listing
from notifications import send
from notifications.models import Broadcast, Notification
from requirements.models import Requirement

Kind = Notification.Kind
STRONG = 'Kh3t!-Mandi-2026'


def days(n):
    return (timezone.localdate() + timedelta(days=n)).isoformat()


@override_settings(CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class NotificationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.buyer = User.objects.create_user(phone='+919876500101', role='buyer', name='Asha', state='Maharashtra', district='Pune')
        self.farmer = User.objects.create_user(phone='+919876500102', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.near = User.objects.create_user(phone='+919876500103', role='farmer', name='Sunita', state='Maharashtra', district='Pune')
        self.far = User.objects.create_user(phone='+919876500104', role='farmer', name='Gopal', state='Madhya Pradesh', district='Indore')
        self.boss = User.objects.create_superuser(phone='+919800000101', password=STRONG, name='Boss', email='boss@example.com')
        self.staff = User.objects.create_user(phone='+919800000102', password=STRONG, role='staff', name='Sunil', email='s@example.com')
        self.onion = self.listing(self.farmer, 'Nashik Red Onion', 'Nashik')
        self.kanda = self.listing(self.near, 'Kanda', 'Pune')               # also onion, nearer to the buyer
        self.far_onion = self.listing(self.far, 'Onion', 'Indore', state='Madhya Pradesh')
        self.tomato = self.listing(self.near, 'Desi Tomato', 'Pune')

    def listing(self, owner, variety, district, state='Maharashtra', category='vegetables'):
        return Listing.objects.create(owner=owner, category=category, variety=variety, grade='A', quantity=10, unit='quintal',
                                      price=2000, location=district, state=state, district=district, delivery='pickup')

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def kinds(self, user):
        return list(Notification.objects.filter(user=user).values_list('kind', flat=True))

    def post_requirement(self, **fields):
        self.login(self.buyer)
        body = {'category': 'vegetables', 'variety': 'Red Onion', 'quantity': 50, 'unit': 'quintal', 'price': 1800,
                'neededBy': days(10), 'state': 'Maharashtra', 'district': 'Pune', 'note': ''}
        response = self.client.post(reverse('requirements:list'), {**body, **fields}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return response.data['id']

    def offer(self, requirement_id, farmer=None, **fields):
        self.login(farmer or self.farmer)
        body = {'price': 1900, 'quantity': 40, 'message': 'Fresh stock'}
        return self.client.put(reverse('requirements:offer', args=[requirement_id]), {**body, **fields}, format='json')

    # ---------- events ----------

    def test_a_new_requirement_tells_the_farmers_who_sell_the_crop_nearest_first(self):
        rid = self.post_requirement()
        told = Notification.objects.filter(kind=Kind.REQUIREMENT_MATCH)
        self.assertEqual({n.user_id for n in told}, {self.farmer.pk, self.near.pk, self.far.pk})  # kanda counts as onion
        self.assertEqual(send.matching_farmers(Requirement.objects.get(pk=rid))[0], [self.near.pk, self.farmer.pk, self.far.pk])
        note = told.get(user=self.near)
        self.assertEqual((note.link, note.data['crop'], note.data['quantity'], note.data['sameCrop']), (f'/requirements/{rid}', 'Red Onion', 50, True))
        self.assertEqual(self.kinds(self.buyer), [])
        # Staff hear about it too, with how many farmers were told.
        for member in (self.boss, self.staff):
            alert = Notification.objects.get(user=member, kind=Kind.NEW_REQUIREMENT)
            self.assertEqual((alert.data['farmersTold'], alert.link), (3, f'/admin/requirements/{rid}'))

    def test_nobody_sells_it_so_farmers_in_the_buyers_district_are_told(self):
        self.post_requirement(variety='Garlic')
        self.assertEqual(list(Notification.objects.filter(kind=Kind.REQUIREMENT_MATCH).values_list('user_id', 'data__sameCrop')), [(self.near.pk, False)])

    def test_offers_tell_the_buyer(self):
        rid = self.post_requirement()
        self.offer(rid)
        self.offer(rid, price=1850)                                                   # changed
        self.client.delete(reverse('requirements:offer', args=[rid]))                 # withdrawn: nothing
        self.offer(rid)                                                               # sent again
        offers = Notification.objects.filter(user=self.buyer, kind=Kind.OFFER).order_by('id')
        self.assertEqual([n.data['changed'] for n in offers], [False, True, False])
        self.assertEqual((offers[0].data['district'], offers[0].data['price'], offers[0].link), ('Nashik', 1900, f'/requirements/{rid}'))

    def test_a_farmer_hears_when_a_buyer_takes_their_number_once(self):
        self.buyer.contact_credits = 5
        self.buyer.save(update_fields=['contact_credits'])
        self.login(self.buyer)
        self.client.post(reverse('listing-unlock', args=[self.onion.pk]))
        self.client.post(reverse('listing-unlock', args=[self.onion.pk]))  # still visible: free, no new notification
        taken = Notification.objects.get(user=self.farmer, kind=Kind.CONTACT_TAKEN)
        self.assertEqual((taken.data['crop'], taken.data['district'], taken.link), ('Nashik Red Onion', 'Pune', '/my-listings'))

    def test_staff_changes_tell_the_owner(self):
        rid = self.post_requirement()
        self.login(self.staff)
        self.client.post(reverse('adminpanel:listing-status'), {'ids': [self.onion.pk], 'status': 'rejected', 'reason': 'Blurry photo'}, format='json')
        self.client.post(reverse('adminpanel:requirement-status'), {'ids': [rid], 'status': 'hidden', 'reason': 'Duplicate'}, format='json')
        self.login(self.boss)
        self.client.post(reverse('adminpanel:user-credits', args=[self.buyer.pk]), {'change': 3, 'note': 'Welcome gift'}, format='json')
        listing = Notification.objects.get(user=self.farmer, kind=Kind.LISTING_STATUS).data
        self.assertEqual((listing['status'], listing['reason']), ('rejected', 'Blurry photo'))
        self.assertEqual(Notification.objects.get(user=self.buyer, kind=Kind.REQUIREMENT_STATUS).data['status'], 'hidden')
        credits = Notification.objects.get(user=self.buyer, kind=Kind.CREDITS).data
        self.assertEqual((credits['change'], credits['balance'], credits['note']), (3, 3, 'Welcome gift'))

    def test_staff_hear_about_sign_ups_listings_packs_and_boosts(self):
        token = signing.dumps({'phone': '+919876500109'}, salt=SIGNUP_SALT)
        self.client.post(reverse('accounts:signup'), {'verificationToken': token, 'role': 'farmer', 'name': 'Mohan', 'state': 'Maharashtra',
                                                      'district': 'Satara', 'location': 'Satara'}, format='json')
        self.login(self.buyer)
        self.client.post(reverse('buyers:buy-pack', args=['starter']))
        self.login(self.farmer)
        self.client.post(reverse('listings:boost', args=[self.onion.pk]), {'plan': 'quick'}, format='json')
        alerts = {n.kind: n for n in Notification.objects.filter(user=self.staff)}
        self.assertEqual(alerts[Kind.NEW_USER].data['name'], 'Mohan')
        self.assertTrue(alerts[Kind.NEW_USER].link.startswith('/admin/farmers/'))
        self.assertEqual(alerts[Kind.PACK_BOUGHT].data['contacts'], 1)
        self.assertEqual(alerts[Kind.BOOST_BOUGHT].data['plan'], 'quick')
        self.assertFalse(Notification.objects.filter(user=self.farmer, kind=Kind.NEW_USER).exists())  # staff only

    def test_a_failure_never_breaks_the_action(self):
        rid = self.post_requirement()
        with mock.patch.object(Notification.objects, 'bulk_create', side_effect=RuntimeError('db down')), self.assertLogs('notifications.send', 'WARNING'):
            response = self.offer(rid)
        self.assertEqual(response.status_code, 200)

    # ---------- reminders, made when the user opens the app ----------

    def test_boost_reminders_are_made_once(self):
        now = timezone.now()
        Listing.objects.filter(pk=self.onion.pk).update(boosted_until=now + timedelta(hours=1))
        send.catch_up(self.farmer, force=True)
        send.catch_up(self.farmer, force=True)
        self.assertEqual(self.kinds(self.farmer), [Kind.BOOST_ENDING])
        ending = Notification.objects.get(user=self.farmer)
        self.assertEqual(ending.link, f'/boost?for={self.onion.pk}')
        # It ended: "ended", dated when it ended. Deleting it does not bring it back.
        until = now - timedelta(hours=5)
        Listing.objects.filter(pk=self.onion.pk).update(boosted_until=until)
        send.catch_up(self.farmer, force=True)
        ended = Notification.objects.get(user=self.farmer, kind=Kind.BOOST_ENDED)
        self.assertEqual(ended.created_at, until)
        self.login(self.farmer)
        self.client.delete(reverse('notifications:detail', args=[ended.pk]))
        send.catch_up(self.farmer, force=True)
        self.assertEqual(Notification.objects.filter(user=self.farmer, kind=Kind.BOOST_ENDED).count(), 1)
        self.assertEqual(self.client.get(reverse('notifications:list')).data['count'], 1)

    def test_a_long_ended_boost_is_not_mentioned(self):
        Listing.objects.filter(pk=self.onion.pk).update(boosted_until=timezone.now() - timedelta(days=4))
        send.catch_up(self.farmer, force=True)
        self.assertEqual(self.kinds(self.farmer), [])

    def test_a_requirement_ending_tomorrow_is_reminded_once(self):
        rid = self.post_requirement(neededBy=days(1))
        self.post_requirement(neededBy=days(5))
        send.catch_up(self.buyer, force=True)
        send.catch_up(self.buyer, force=True)
        reminder = Notification.objects.get(user=self.buyer, kind=Kind.REQUIREMENT_ENDING)
        self.assertEqual((reminder.data['requirementId'], reminder.data['neededBy']), (rid, days(1)))

    def test_old_notifications_are_deleted(self):
        old = send.notify(self.farmer, Kind.BROADCAST, {'title': 'Old', 'message': 'x'})
        self.assertEqual(old, 1)
        Notification.objects.filter(user=self.farmer).update(created_at=timezone.now() - timedelta(days=send.KEEP_DAYS + 1))
        send.catch_up(self.farmer, force=True)
        self.assertEqual(self.kinds(self.farmer), [])

    # ---------- broadcasts ----------

    def test_staff_send_a_message_to_farmers_in_a_district(self):
        url = reverse('adminpanel:broadcasts')
        self.login(self.buyer)
        self.assertEqual(self.client.post(url, {'title': 'x', 'message': 'y'}, format='json').status_code, 403)
        self.login(self.staff)
        self.assertEqual(self.client.get(reverse('adminpanel:broadcast-reach'), {'audience': 'farmer', 'state': 'Maharashtra'}).data['reach'], 2)
        self.assertIn('district', self.client.post(url, {'title': 'x', 'message': 'y', 'district': 'Pune'}, format='json').data)
        sent = self.client.post(url, {'title': 'Rain alert', 'message': 'Heavy rain on Friday. Cover your stock.', 'audience': 'farmer',
                                      'state': 'Maharashtra', 'district': 'pune'}, format='json')
        self.assertEqual((sent.status_code, sent.data['reach'], sent.data['sentBy']), (201, 1, 'Sunil'))
        # Delivered when each user next opens the app.
        for user in (self.near, self.farmer, self.buyer):
            self.login(user)
            self.client.get(reverse('notifications:unread'))
        self.assertEqual(self.kinds(self.near), [Kind.BROADCAST])
        self.assertEqual((self.kinds(self.farmer), self.kinds(self.buyer)), ([], []))  # other district; buyers
        self.assertEqual(Notification.objects.get(user=self.near).data, {'title': 'Rain alert', 'message': 'Heavy rain on Friday. Cover your stock.'})
        self.login(self.staff)
        self.assertEqual(self.client.get(url).data['results'][0]['delivered'], 1)

    def test_a_broadcast_does_not_reach_users_who_joined_later_or_too_late(self):
        Broadcast.objects.create(title='Old news', message='x', sent_by_name='Sunil', created_at=timezone.now() - timedelta(days=send.BROADCAST_DAYS + 1))
        Broadcast.objects.create(title='News', message='x', sent_by_name='Sunil')
        newcomer = User.objects.create_user(phone='+919876500108', role='buyer', name='New', date_joined=timezone.now() + timedelta(minutes=1))
        send.catch_up(self.buyer, force=True)
        send.catch_up(newcomer, force=True)
        self.assertEqual(list(Notification.objects.filter(user=self.buyer).values_list('data__title', flat=True)), ['News'])
        self.assertEqual(self.kinds(newcomer), [])

    # ---------- the API ----------

    def test_list_read_unread_delete(self):
        for n in range(3):
            send.notify(self.buyer, Kind.CREDITS, {'change': n, 'balance': n, 'note': ''}, link='/contacts')
        send.notify(self.farmer, Kind.CREDITS, {'change': 9, 'balance': 9, 'note': ''})
        self.assertEqual(self.client.get(reverse('notifications:list')).status_code, 401)
        self.login(self.buyer)
        page = self.client.get(reverse('notifications:list')).data
        self.assertEqual((page['count'], page['unread'], page['results'][0]['data']['change']), (3, 3, 2))  # newest first
        first = page['results'][0]['id']
        self.assertEqual(self.client.patch(reverse('notifications:detail', args=[first]), {'read': True}, format='json').data['unread'], 2)
        self.assertEqual(self.client.get(reverse('notifications:list'), {'unread': 1}).data['count'], 2)
        self.assertEqual(self.client.patch(reverse('notifications:detail', args=[first]), {'read': False}, format='json').data['unread'], 3)
        self.assertEqual(self.client.delete(reverse('notifications:detail', args=[first])).data['unread'], 2)
        self.assertEqual(self.client.post(reverse('notifications:read-all')).data['unread'], 0)
        self.assertEqual(self.client.get(reverse('notifications:unread')).data['unread'], 0)
        self.assertEqual(self.client.get(reverse('notifications:list')).data['count'], 2)
        theirs = Notification.objects.get(user=self.farmer).pk
        self.assertEqual(self.client.patch(reverse('notifications:detail', args=[theirs]), {'read': True}, format='json').status_code, 404)
        self.assertEqual(self.client.delete(reverse('notifications:detail', args=[theirs])).status_code, 404)

    def test_staff_use_the_same_api_for_their_alerts(self):
        self.post_requirement()
        self.login(self.staff)
        data = self.client.get(reverse('notifications:list')).data
        self.assertEqual((data['unread'], data['results'][0]['kind']), (1, Kind.NEW_REQUIREMENT))
