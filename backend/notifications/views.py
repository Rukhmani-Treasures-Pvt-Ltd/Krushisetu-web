"""Notifications API.

/api/notifications/            any signed-in user (farmer, buyer or staff): their own notifications
/api/admin/broadcasts/...      staff: send a message to many users, and see what was sent
"""
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.views import IsStaffMember

from . import send
from .models import Broadcast, Notification
from .serializers import BroadcastSerializer, BroadcastWriteSerializer, NotificationSerializer, ReadSerializer


class FeedPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'pageSize'
    max_page_size = 100


def feed(user):
    return Notification.objects.filter(user=user, hidden=False)


def unread(user):
    return feed(user).filter(read_at__isnull=True).count()


class NotificationListView(APIView):
    """GET ?unread=1 &page= : the user's notifications, newest first, plus `unread` (how many)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        send.catch_up(request.user)
        rows = feed(request.user)
        if request.query_params.get('unread') in ('1', 'true'):
            rows = rows.filter(read_at__isnull=True)
        paginator = FeedPagination()
        page = paginator.paginate_queryset(rows, request, view=self)
        response = paginator.get_paginated_response(NotificationSerializer(page, many=True).data)
        response.data['unread'] = unread(request.user)
        return response


class UnreadCountView(APIView):
    """GET: {unread}. The bell asks every minute; due reminders and broadcasts are made here."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        send.catch_up(request.user)
        return Response({'unread': unread(request.user)})


class NotificationDetailView(APIView):
    """PATCH {read}: mark read or unread. DELETE: remove it from the list."""

    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        notification = get_object_or_404(feed(request.user), pk=pk)
        data = ReadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        notification.read_at = (notification.read_at or timezone.now()) if data.validated_data['read'] else None
        notification.save(update_fields=['read_at'])
        return Response({**NotificationSerializer(notification).data, 'unread': unread(request.user)})

    def delete(self, request, pk):
        notification = get_object_or_404(feed(request.user), pk=pk)
        notification.hidden = True
        notification.read_at = notification.read_at or timezone.now()
        notification.save(update_fields=['hidden', 'read_at'])
        return Response({'unread': unread(request.user)})


class ReadAllView(APIView):
    """POST: mark every notification read."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        feed(request.user).filter(read_at__isnull=True).update(read_at=timezone.now())
        return Response({'unread': 0})


# ---------- staff ----------

class BroadcastListView(APIView):
    """GET: messages sent, newest first, with how many users have received each so far.
    POST {title, message, audience: all|farmer|buyer, state?, district?}: send one. Users get it
    in the app the next time they open it (within BROADCAST_DAYS)."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        from adminpanel.views import AdminPagination

        rows = Broadcast.objects.annotate(delivered=Count('deliveries')).order_by('-created_at', '-id')
        paginator = AdminPagination()
        page = paginator.paginate_queryset(rows, request, view=self)
        return paginator.get_paginated_response(BroadcastSerializer(page, many=True).data)

    def post(self, request):
        data = BroadcastWriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        reach = send.audience(fields['audience'], fields['state'], fields['district']).count()
        broadcast = Broadcast.objects.create(
            **fields, reach=reach, sent_by=request.user, sent_by_name=request.user.name or request.user.email,
        )
        broadcast.delivered = 0
        return Response(BroadcastSerializer(broadcast).data, status=status.HTTP_201_CREATED)


class BroadcastReachView(APIView):
    """GET ?audience= &state= &district= : {reach}, how many active users a message would be for."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        p = request.query_params
        kind = p.get('audience') if p.get('audience') in Broadcast.Audience.values else Broadcast.Audience.ALL
        return Response({'reach': send.audience(kind, p.get('state', '').strip(), p.get('district', '').strip()).count()})
