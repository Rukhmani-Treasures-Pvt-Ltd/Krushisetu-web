"""Help and support tickets (support/flow.py, support/views.py)."""
from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from notifications.models import Notification
from support import flow
from support.models import Ticket, TicketMessage

Kind = Notification.Kind
STRONG = 'Kh3t!-Mandi-2026'


@override_settings(CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class SupportTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500201', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.buyer = User.objects.create_user(phone='+919876500202', role='buyer', name='Asha', state='Maharashtra', district='Pune')
        self.boss = User.objects.create_superuser(phone='+919800000201', password=STRONG, name='Boss', email='boss@example.com')
        self.sunil = User.objects.create_user(phone='+919800000202', password=STRONG, role='staff', name='Sunil', email='s@example.com')

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def open(self, user=None, **fields):
        self.login(user or self.farmer)
        body = {'topic': 'listing', 'subject': 'My listing is not showing', 'message': 'I posted onions yesterday but cannot find them.'}
        return self.client.post(reverse('support:tickets'), {**body, **fields}, format='json')

    def ticket(self, **fields):
        response = self.open(**fields)
        self.assertEqual(response.status_code, 201, response.data)
        return Ticket.objects.get(pk=response.data['id'])

    def reply(self, ticket, staff=None, **fields):
        self.login(staff or self.sunil)
        return self.client.post(reverse('adminpanel:ticket-messages', args=[ticket.pk]), {'text': 'We are checking it.', **fields}, format='json')

    def user_view(self, ticket, user=None):
        self.login(user or self.farmer)
        return self.client.get(reverse('support:ticket', args=[ticket.pk]))

    def notes(self, user, kind):
        return Notification.objects.filter(user=user, kind=kind)

    # ---------- the user ----------

    def test_opening_a_ticket_saves_the_first_message_and_tells_every_staff_member(self):
        response = self.open(topic='payment', subject='Paid but no credits')
        self.assertEqual(response.status_code, 201, response.data)
        data = response.data
        self.assertEqual((data['status'], data['waitingOn'], data['topic']), ('open', 'staff', 'payment'))
        self.assertEqual([(m['kind'], m['by']) for m in data['messages']], [('user', None)])
        self.assertEqual(Ticket.objects.get(pk=data['id']).priority, 'high')  # payments start high
        for member in (self.boss, self.sunil):
            alert = self.notes(member, Kind.NEW_TICKET).get()
            self.assertEqual((alert.link, alert.data['name'], alert.data['priority']), (f"/admin/support/{data['id']}", 'Ramesh', 'high'))
        self.assertEqual(self.ticket().priority, 'medium')

    def test_bad_input_staff_and_guests_are_turned_away(self):
        self.assertEqual(self.open(subject='Hi').status_code, 400)
        self.assertEqual(self.open(message='help').status_code, 400)
        self.assertEqual(self.open(topic='weather').status_code, 400)
        self.assertEqual(self.open(user=self.sunil).status_code, 403)  # staff answer, they do not ask
        self.client.credentials()
        self.assertEqual(self.client.get(reverse('support:tickets')).status_code, 401)
        self.assertEqual(Ticket.objects.count(), 0)

    def test_a_user_can_have_only_a_few_open_tickets(self):
        for _ in range(flow.MAX_ACTIVE):
            self.ticket()
        response = self.open()
        self.assertEqual((response.status_code, response.data['code']), (409, 'too_many_open'))
        self.login(self.farmer)
        first = Ticket.objects.order_by('pk').first()
        self.client.post(reverse('support:close', args=[first.pk]))
        self.assertEqual(self.open().status_code, 201)  # closing one makes room

    def test_users_see_only_their_own_tickets(self):
        mine = self.ticket()
        self.ticket(user=self.buyer)
        self.login(self.farmer)
        listed = self.client.get(reverse('support:tickets')).data
        self.assertEqual([t['id'] for t in listed['results']], [mine.pk])
        self.assertEqual(listed['results'][0]['last']['kind'], 'user')
        self.assertEqual(self.user_view(mine, self.buyer).status_code, 404)
        self.login(self.buyer)
        self.assertEqual(self.client.post(reverse('support:messages', args=[mine.pk]), {'text': 'hello'}, format='json').status_code, 404)

    # ---------- staff replies ----------

    def test_a_staff_reply_takes_the_ticket_and_tells_the_user(self):
        ticket = self.ticket()
        response = self.reply(ticket)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['status'], response.data['waitingOn'], response.data['assignee']['name']), ('in_progress', 'user', 'Sunil'))
        # Staff see the assignment line; the user sees only the reply.
        self.assertEqual([(m['kind'], m['internal']) for m in response.data['messages']], [('user', False), ('event', True), ('staff', False)])
        seen = self.user_view(ticket).data
        self.assertEqual([(m['kind'], m['by']) for m in seen['messages']], [('user', None), ('staff', 'Sunil')])
        note = self.notes(self.farmer, Kind.TICKET_REPLY).get()
        self.assertEqual((note.link, note.data['resolved'], note.data['subject']), (f'/help/{ticket.pk}', False, 'My listing is not showing'))

    def test_an_internal_note_is_hidden_from_the_user_and_changes_nothing(self):
        ticket = self.ticket()
        response = self.reply(ticket, text='Looks like a moderation delay.', note=True)
        self.assertEqual((response.data['status'], response.data['assignee']), ('open', None))
        self.assertEqual([m['kind'] for m in self.user_view(ticket).data['messages']], ['user'])
        self.assertFalse(self.notes(self.farmer, Kind.TICKET_REPLY).exists())
        self.assertEqual(self.reply(ticket, note=True, resolve=True).status_code, 400)

    def test_reply_and_resolve_then_the_user_writes_again_and_it_reopens(self):
        ticket = self.ticket()
        data = self.reply(ticket, resolve=True).data
        self.assertEqual(data['status'], 'resolved')
        self.assertEqual([m['text'] for m in self.user_view(ticket).data['messages'] if m['kind'] == 'event'], ['status:resolved'])
        self.assertTrue(self.notes(self.farmer, Kind.TICKET_REPLY).get().data['resolved'])

        self.login(self.farmer)
        response = self.client.post(reverse('support:messages', args=[ticket.pk]), {'text': 'Still not showing.'}, format='json')
        self.assertEqual((response.status_code, response.data['status'], response.data['waitingOn']), (201, 'in_progress', 'staff'))
        self.assertEqual([m['text'] for m in response.data['messages']][-2:], ['reopened', 'Still not showing.'])
        # Only the staff member handling it hears about it.
        self.assertTrue(self.notes(self.sunil, Kind.TICKET_MESSAGE).get().data['reopened'])
        self.assertFalse(self.notes(self.boss, Kind.TICKET_MESSAGE).exists())

    def test_a_message_on_an_unassigned_ticket_reaches_all_staff(self):
        ticket = self.ticket()
        self.login(self.farmer)
        self.client.post(reverse('support:messages', args=[ticket.pk]), {'text': 'Any update?'}, format='json')
        self.assertEqual(Notification.objects.filter(kind=Kind.TICKET_MESSAGE).count(), 2)

    def test_closing_stops_further_messages(self):
        ticket = self.ticket()
        self.login(self.farmer)
        data = self.client.post(reverse('support:close', args=[ticket.pk])).data
        self.assertEqual((data['status'], data['messages'][-1]['text']), ('closed', 'closed_by_user'))
        self.assertIsNotNone(data['closedAt'])
        response = self.client.post(reverse('support:messages', args=[ticket.pk]), {'text': 'One more thing'}, format='json')
        self.assertEqual((response.status_code, response.data['code']), (409, 'ticket_closed'))
        # Staff can still answer a closed ticket; it opens again.
        self.assertEqual(self.reply(ticket).data['status'], 'in_progress')

    def test_a_resolved_ticket_closes_itself_after_a_week(self):
        ticket = self.ticket()
        self.reply(ticket, resolve=True)
        resolved = timezone.now() - timedelta(days=flow.AUTO_CLOSE_DAYS, hours=1)
        Ticket.objects.filter(pk=ticket.pk).update(resolved_at=resolved)
        fresh = self.ticket(subject='Another question')
        self.reply(fresh, resolve=True)

        self.login(self.farmer)
        rows = {t['id']: t['status'] for t in self.client.get(reverse('support:tickets')).data['results']}
        self.assertEqual(rows, {ticket.pk: 'closed', fresh.pk: 'resolved'})
        line = TicketMessage.objects.get(ticket=ticket, text='auto_closed')
        self.assertEqual((line.text, line.created_at), ('auto_closed', resolved + timedelta(days=flow.AUTO_CLOSE_DAYS)))
        self.assertEqual(flow.close_stale(), 0)  # runs once
        self.login(self.farmer)
        done = self.client.get(reverse('support:tickets'), {'show': 'done'}).data['results']
        self.assertEqual([t['id'] for t in done], [ticket.pk])

    # ---------- staff changes ----------

    def test_staff_change_priority_assignee_and_status(self):
        ticket = self.ticket()
        self.login(self.boss)
        url = reverse('adminpanel:ticket', args=[ticket.pk])
        data = self.client.patch(url, {'priority': 'high', 'assigneeId': self.sunil.pk}, format='json').data
        self.assertEqual((data['priority'], data['assignee']['id']), ('high', self.sunil.pk))
        self.assertEqual([m['text'] for m in data['messages'] if m['kind'] == 'event'], ['priority:high', 'assigned:Sunil'])
        self.assertEqual(self.notes(self.sunil, Kind.TICKET_ASSIGNED).get().data['by'], 'Boss')
        self.assertEqual([m['kind'] for m in self.user_view(ticket).data['messages']], ['user'])  # all staff-only

        self.login(self.boss)
        data = self.client.patch(url, {'status': 'closed'}, format='json').data
        self.assertEqual(data['status'], 'closed')
        self.assertEqual(self.notes(self.farmer, Kind.TICKET_STATUS).get().data['status'], 'closed')
        self.assertEqual(self.client.patch(url, {'assigneeId': self.farmer.pk}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(url, {}, format='json').status_code, 400)
        data = self.client.patch(url, {'assigneeId': None}, format='json').data
        self.assertIsNone(data['assignee'])

    def test_staff_lists_and_summary(self):
        first = self.ticket(topic='payment', subject='Paid but no credits')
        second = self.ticket(user=self.buyer)
        self.reply(second)  # Sunil takes it; now waiting on the buyer
        self.login(self.sunil)
        summary = self.client.get(reverse('adminpanel:ticket-summary')).data
        self.assertEqual(summary, {'needsReply': 1, 'open': 1, 'inProgress': 1, 'highOpen': 1, 'unassigned': 1, 'mine': 1,
                                   'resolved': 0, 'closed': 0})
        rows = self.client.get(reverse('adminpanel:tickets')).data['results']
        self.assertEqual([r['id'] for r in rows], [second.pk, first.pk])
        self.assertEqual((rows[0]['replies'], rows[0]['last']['kind'], rows[0]['user']['name']), (1, 'staff', 'Asha'))
        detail = self.client.get(reverse('adminpanel:ticket', args=[first.pk])).data
        self.assertEqual((detail['user']['district'], detail['otherTickets'], detail['user']['credits']), ('Nashik', 0, None))
        self.login(self.farmer)
        self.assertEqual(self.client.get(reverse('adminpanel:tickets')).status_code, 403)
