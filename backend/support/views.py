"""Help and support API.

/api/support/tickets/...          farmers and buyers: their own tickets
/api/admin/support/...            staff: every ticket (registered in adminpanel/urls.py)
"""
from django.db.models import Count, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import User
from accounts.views import IsStaffMember, error

from . import flow
from .models import Ticket, TicketMessage
from .serializers import (
    AdminTicketDetailSerializer,
    AdminTicketSerializer,
    MessageWriteSerializer,
    StaffMessageSerializer,
    TicketChangeSerializer,
    TicketDetailSerializer,
    TicketSerializer,
    TicketWriteSerializer,
)

Kind = TicketMessage.Kind


class IsAppUser(IsAuthenticated):
    """A farmer or buyer (staff answer tickets in the admin panel; they do not open them)."""

    message = 'Help tickets are for farmers and buyers.'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in (User.Role.FARMER, User.Role.BUYER)


class TicketPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'pageSize'
    max_page_size = 100


def with_last_line(tickets):
    """Adds last_kind / last_text / last_at: the newest reply or user message (not notes or events)."""
    lines = (TicketMessage.objects.filter(ticket=OuterRef('pk'), internal=False, kind__in=[Kind.USER, Kind.STAFF])
             .order_by('-created_at', '-id'))
    return tickets.annotate(
        last_kind=Subquery(lines.values('kind')[:1]),
        last_text=Subquery(lines.values('text')[:1]),
        last_at=Subquery(lines.values('created_at')[:1]),
    )


def throttled(request):
    """Only sending is rate-limited, not reading."""
    return [ScopedRateThrottle()] if request.method == 'POST' else []


# ---------- farmers and buyers ----------

class TicketListView(APIView):
    """GET ?show=active|done : the user's tickets, latest activity first.
    POST {topic, subject, message}: open a ticket (at most flow.MAX_ACTIVE open at once)."""

    permission_classes = [IsAppUser]
    throttle_scope = 'support_ticket'

    def get_throttles(self):
        return throttled(self.request)

    def get(self, request):
        flow.close_stale()
        tickets = with_last_line(Ticket.objects.filter(user=request.user))
        show = request.query_params.get('show')
        if show == 'active':
            tickets = tickets.filter(status__in=[*Ticket.ACTIVE, Ticket.Status.RESOLVED])
        elif show == 'done':
            tickets = tickets.filter(status=Ticket.Status.CLOSED)
        paginator = TicketPagination()
        page = paginator.paginate_queryset(tickets, request, view=self)
        return paginator.get_paginated_response(TicketSerializer(page, many=True).data)

    def post(self, request):
        data = TicketWriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        try:
            ticket = flow.open_ticket(request.user, fields['topic'], fields['subject'], fields['message'])
        except flow.TooManyOpen:
            return error('too_many_open', f'You already have {flow.MAX_ACTIVE} open questions. Please wait for an answer, '
                                          'or close one that is solved.', status.HTTP_409_CONFLICT)
        return Response(TicketDetailSerializer(ticket).data, status=status.HTTP_201_CREATED)


def own_ticket(request, pk):
    return get_object_or_404(Ticket.objects.prefetch_related('messages'), pk=pk, user=request.user)


class TicketDetailView(APIView):
    """GET: one of the user's tickets with the conversation (staff notes left out)."""

    permission_classes = [IsAppUser]

    def get(self, request, pk):
        flow.close_stale()
        return Response(TicketDetailSerializer(own_ticket(request, pk)).data)


class TicketMessageView(APIView):
    """POST {text}: write to support. On a resolved ticket this reopens it; a closed one takes no
    more messages (409 ticket_closed: open a new ticket)."""

    permission_classes = [IsAppUser]
    throttle_scope = 'support_message'

    def get_throttles(self):
        return throttled(self.request)

    def post(self, request, pk):
        ticket = get_object_or_404(Ticket, pk=pk, user=request.user)
        data = MessageWriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            flow.user_writes(ticket, request.user, data.validated_data['text'])
        except flow.TicketClosed:
            return error('ticket_closed', 'This question is closed. Please ask a new one.', status.HTTP_409_CONFLICT)
        return Response(TicketDetailSerializer(own_ticket(request, pk)).data, status=status.HTTP_201_CREATED)


class TicketCloseView(APIView):
    """POST: the user's problem is solved; close the ticket."""

    permission_classes = [IsAppUser]

    def post(self, request, pk):
        flow.user_closes(get_object_or_404(Ticket, pk=pk, user=request.user), request.user)
        return Response(TicketDetailSerializer(own_ticket(request, pk)).data)


# ---------- staff ----------

def queue():
    return with_last_line(Ticket.objects.select_related('user', 'assignee')).annotate(
        reply_count=Count('messages', filter=Q(messages__kind=Kind.STAFF), distinct=True),
    ).order_by('-updated_at', '-id')


class AdminTicketListView(APIView):
    """GET: every ticket, latest activity first (paged like the other admin lists)."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        from adminpanel.views import AdminPagination

        flow.close_stale()
        paginator = AdminPagination()
        page = paginator.paginate_queryset(queue(), request, view=self)
        return paginator.get_paginated_response(AdminTicketSerializer(page, many=True).data)


class AdminTicketSummaryView(APIView):
    """GET: counts for the sidebar badge and the stat cards.
    needsReply = open or in progress, and the user wrote last."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        flow.close_stale()
        S = Ticket.Status
        active = Q(status__in=Ticket.ACTIVE)
        counts = Ticket.objects.aggregate(
            needsReply=Count('pk', filter=active & Q(waiting_on=Ticket.Turn.STAFF)),
            open=Count('pk', filter=Q(status=S.OPEN)),
            inProgress=Count('pk', filter=Q(status=S.IN_PROGRESS)),
            highOpen=Count('pk', filter=active & Q(priority=Ticket.Priority.HIGH)),
            unassigned=Count('pk', filter=active & Q(assignee__isnull=True)),
            mine=Count('pk', filter=active & Q(assignee=request.user)),
            resolved=Count('pk', filter=Q(status=S.RESOLVED)),
            closed=Count('pk', filter=Q(status=S.CLOSED)),
        )
        return Response(counts)


def staff_ticket(pk):
    ticket = get_object_or_404(queue().prefetch_related('messages'), pk=pk)
    ticket.other_tickets = Ticket.objects.filter(user_id=ticket.user_id).exclude(pk=pk).count()
    return ticket


class AdminTicketDetailView(APIView):
    """GET: the ticket, the whole conversation (with internal notes) and who raised it.
    PATCH {status?, priority?, assigneeId?}: change it. The user is told when it is resolved or closed."""

    permission_classes = [IsStaffMember]

    def get(self, request, pk):
        flow.close_stale()
        return Response(AdminTicketDetailSerializer(staff_ticket(pk)).data)

    def patch(self, request, pk):
        ticket = get_object_or_404(Ticket, pk=pk)
        data = TicketChangeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        flow.staff_changes(ticket, request.user, data.validated_data)
        return Response(AdminTicketDetailSerializer(staff_ticket(pk)).data)


class AdminTicketMessageView(APIView):
    """POST {text, note?, resolve?}: reply to the user (resolve=true also marks it resolved), or
    leave an internal note. Replying takes an unassigned ticket."""

    permission_classes = [IsStaffMember]

    def post(self, request, pk):
        ticket = get_object_or_404(Ticket, pk=pk)
        data = StaffMessageSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        flow.staff_writes(ticket, request.user, fields['text'], resolve=fields['resolve'], note=fields['note'])
        return Response(AdminTicketDetailSerializer(staff_ticket(pk)).data, status=status.HTTP_201_CREATED)
