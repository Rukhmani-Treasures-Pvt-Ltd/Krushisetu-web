"""Admin panel API (/api/admin/): staff only.

Every staff member can see everything and moderate listings. Blocking users, changing contact
credits and managing staff accounts need a Super Admin (is_superuser). Each change is written
to the activity log (models.Activity).
"""
from collections import Counter
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count, IntegerField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce, TruncDate
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from accounts.models import User
from accounts.views import IsStaffMember, error
from buyers.credits import NoCredits, change_credits
from buyers.models import ContactUnlock, CreditEntry
from buyers.views import pack_list
from listings.models import Listing, SearchGap
from listings.search import item_key
from listings.views import with_details
from notifications import send as alerts
from requirements.models import Offer, Requirement

from .models import Activity, log
from .serializers import (
    ActivitySerializer,
    AdminCreditSerializer,
    AdminListingSerializer,
    AdminOfferSerializer,
    AdminRequirementSerializer,
    AdminSearchGapSerializer,
    AdminUnlockSerializer,
    AdminUserSerializer,
    CreditChangeSerializer,
    ListingStatusSerializer,
    ReasonSerializer,
    RequirementStatusSerializer,
    StaffCreateSerializer,
    StaffMemberSerializer,
    StaffUpdateSerializer,
)

APP_ROLES = (User.Role.FARMER, User.Role.BUYER)
DETAIL_ROWS = 200  # rows of each kind on a user or listing page


class IsSuperAdmin(IsStaffMember):
    message = 'Only a Super Admin can do this.'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.is_superuser


class AdminPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = 'pageSize'
    max_page_size = 500


def paged(view, request, queryset, serializer_class):
    paginator = AdminPagination()
    page = paginator.paginate_queryset(queryset, request, view=view)
    return paginator.get_paginated_response(serializer_class(page, many=True, context={'request': request}).data)


def count_of(queryset, field):
    """Per-row count from another table, as a subquery (cheaper than several joined COUNTs)."""
    counts = queryset.filter(**{field: OuterRef('pk')}).order_by().values(field).annotate(n=Count('pk')).values('n')[:1]
    return Coalesce(Subquery(counts, output_field=IntegerField()), Value(0))


def app_users():
    return User.objects.filter(role__in=APP_ROLES).annotate(
        listing_count=count_of(Listing.objects.exclude(status=Listing.Status.DELETED), 'owner'),
        unlocks_made=count_of(ContactUnlock.objects.all(), 'buyer'),
        unlocks_received=count_of(ContactUnlock.objects.all(), 'farmer'),
    )


def unlocks():
    return ContactUnlock.objects.select_related('buyer', 'farmer', 'listing')


def requirements():
    return Requirement.objects.select_related('buyer').annotate(
        offer_count=count_of(Offer.objects.filter(status=Offer.Status.ACTIVE), 'requirement'),
        unlock_count=count_of(ContactUnlock.objects.all(), 'requirement'),
    )


def offers():
    return Offer.objects.select_related('farmer', 'listing', 'requirement')


def credits():
    return CreditEntry.objects.select_related('buyer', 'created_by')


def activity_for(kind, pk):
    return Activity.objects.filter(target_type=kind, target_id=pk)[:DETAIL_ROWS]


def end_sessions(user):
    """Signs the user out everywhere: their refresh tokens stop working.
    (Access tokens of inactive users are refused already.)"""
    for token in OutstandingToken.objects.filter(user=user, blacklistedtoken__isnull=True):
        BlacklistedToken.objects.get_or_create(token=token)


def serialize(serializer_class, data, request, many=False):
    return serializer_class(data, many=many, context={'request': request}).data


# ---------- dashboard ----------

class StatsView(APIView):
    """GET: totals, today's numbers and the last 30 days, for the dashboard."""

    permission_classes = [IsStaffMember]
    DAYS = 30

    def get(self, request):
        today = timezone.localdate()
        start = today - timedelta(days=self.DAYS - 1)
        users = User.objects.filter(role__in=APP_ROLES)
        roles = dict(users.values_list('role').annotate(n=Count('id')).order_by())
        listing_status = dict(Listing.objects.values_list('status').annotate(n=Count('id')).order_by())
        packs = CreditEntry.objects.filter(reason=CreditEntry.Reason.PACK).aggregate(
            purchases=Count('id'),
            test_purchases=Count('id', filter=Q(test_mode=True)),
            credits=Coalesce(Sum('change'), 0),
            revenue=Coalesce(Sum('amount_paid', filter=Q(test_mode=False)), 0),
        )
        used = CreditEntry.objects.filter(reason=CreditEntry.Reason.UNLOCK).aggregate(n=Coalesce(Sum('change'), 0))['n']

        def per_day(queryset, field):
            rows = (
                queryset.filter(**{f'{field}__date__gte': start})
                .annotate(day=TruncDate(field))
                .values('day')
                .annotate(n=Count('id'))
                .order_by()
            )
            return {row['day']: row['n'] for row in rows}

        series = {
            'farmers': per_day(users.filter(role=User.Role.FARMER), 'date_joined'),
            'buyers': per_day(users.filter(role=User.Role.BUYER), 'date_joined'),
            'listings': per_day(Listing.objects.all(), 'created_at'),
            'unlocks': per_day(ContactUnlock.objects.all(), 'created_at'),
            'requirements': per_day(Requirement.objects.all(), 'created_at'),
        }
        days = [start + timedelta(days=i) for i in range(self.DAYS)]
        active = Listing.objects.filter(status=Listing.Status.ACTIVE).order_by()
        return Response({
            'farmers': roles.get(User.Role.FARMER, 0),
            'buyers': roles.get(User.Role.BUYER, 0),
            'blocked': users.filter(is_active=False).count(),
            'listings': {s.value: listing_status.get(s.value, 0) for s in Listing.Status},
            'unlocks': ContactUnlock.objects.count(),
            'requirements': {'open': Requirement.objects.live().count(), 'total': Requirement.objects.count()},
            'packs': {
                'purchases': packs['purchases'],
                'testPurchases': packs['test_purchases'],
                'creditsSold': packs['credits'],
                'revenue': packs['revenue'],
            },
            'creditsUsed': -used,
            'testMode': settings.PAYMENTS_TEST_MODE,
            'days': [{'date': day.isoformat(), **{key: counts.get(day, 0) for key, counts in series.items()}} for day in days],
            'topCategories': [
                {'id': row['category'], 'count': row['n']}
                for row in active.values('category').annotate(n=Count('id')).order_by('-n', 'category')[:6]
            ],
            'topDistricts': [
                {'id': row['district'], 'count': row['n']}
                for row in active.exclude(district='').values('district').annotate(n=Count('id')).order_by('-n', 'district')[:6]
            ],
        })


class SearchView(APIView):
    """GET ?q= -> up to 6 farmers/buyers and 6 listings, for the header search box."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        q = request.query_params.get('q', '').strip()
        if len(q) < 2:
            return Response({'users': [], 'listings': []})
        digits = ''.join(ch for ch in q if ch.isdigit())
        user_match = Q(name__icontains=q) | Q(district__icontains=q)
        listing_match = Q(variety__icontains=q) | Q(district__icontains=q) | Q(owner__name__icontains=q)
        if len(digits) >= 4:
            user_match |= Q(phone__contains=digits[-10:])
        if q.isdigit():
            listing_match |= Q(pk=int(q))
        users = User.objects.filter(user_match, role__in=APP_ROLES)[:6]
        listings = Listing.objects.filter(listing_match).select_related('owner')[:6]
        return Response({
            'users': [{'id': u.id, 'name': u.name, 'role': u.role, 'phone': u.phone, 'district': u.district} for u in users],
            'listings': [{'id': li.id, 'title': li.title, 'district': li.district, 'status': li.status, 'owner': li.owner.name} for li in listings],
        })


class ActivityListView(APIView):
    """GET: recent staff actions (newest first)."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        return paged(self, request, Activity.objects.all(), ActivitySerializer)


# ---------- farmers and buyers ----------

class UserListView(APIView):
    """GET ?role=farmer|buyer &status=active|blocked &q= : farmers and buyers, newest first."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        users = app_users()
        params = request.query_params
        if params.get('role') in APP_ROLES:
            users = users.filter(role=params['role'])
        if params.get('status') in ('active', 'blocked'):
            users = users.filter(is_active=params['status'] == 'active')
        if q := params.get('q', '').strip():
            users = users.filter(Q(name__icontains=q) | Q(phone__contains=q) | Q(district__icontains=q))
        return paged(self, request, users.order_by('-date_joined'), AdminUserSerializer)


class UserDetailView(APIView):
    """GET: one farmer or buyer with their listings, unlocks, credit history and staff activity."""

    permission_classes = [IsStaffMember]

    def get(self, request, pk):
        user = get_object_or_404(app_users(), pk=pk)
        listings = with_details(Listing.objects.filter(owner=user))[:DETAIL_ROWS]
        return Response({
            'user': serialize(AdminUserSerializer, user, request),
            'listings': serialize(AdminListingSerializer, listings, request, many=True),
            'unlocksMade': serialize(AdminUnlockSerializer, unlocks().filter(buyer=user)[:DETAIL_ROWS], request, many=True),
            'unlocksReceived': serialize(AdminUnlockSerializer, unlocks().filter(farmer=user)[:DETAIL_ROWS], request, many=True),
            'credits': serialize(AdminCreditSerializer, credits().filter(buyer=user)[:DETAIL_ROWS], request, many=True),
            'requirements': serialize(AdminRequirementSerializer, requirements().filter(buyer=user)[:DETAIL_ROWS], request, many=True),
            'offers': serialize(AdminOfferSerializer, offers().filter(farmer=user)[:DETAIL_ROWS], request, many=True),
            'activity': serialize(ActivitySerializer, activity_for(Activity.Target.USER, user.pk), request, many=True),
        })


class BlockUserView(APIView):
    """POST {reason}: block a farmer or buyer (they are signed out and cannot log in). DELETE: unblock."""

    permission_classes = [IsSuperAdmin]

    def post(self, request, pk):
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        reason = data.validated_data['reason']
        with transaction.atomic():
            user = get_object_or_404(User.objects.select_for_update(), pk=pk, role__in=APP_ROLES)
            if not user.is_active:
                return error('already_blocked', 'This account is already blocked.', status.HTTP_409_CONFLICT)
            user.is_active = False
            user.block_reason = reason
            user.save(update_fields=['is_active', 'block_reason', 'updated_at'])
            end_sessions(user)
            log(request.user, Activity.Action.USER_BLOCKED, user, f'Blocked {user.name}: {reason}')
        return Response(serialize(AdminUserSerializer, get_object_or_404(app_users(), pk=pk), request))

    def delete(self, request, pk):
        with transaction.atomic():
            user = get_object_or_404(User.objects.select_for_update(), pk=pk, role__in=APP_ROLES)
            if user.is_active:
                return error('not_blocked', 'This account is not blocked.', status.HTTP_409_CONFLICT)
            user.is_active = True
            user.block_reason = ''
            user.save(update_fields=['is_active', 'block_reason', 'updated_at'])
            log(request.user, Activity.Action.USER_UNBLOCKED, user, f'Unblocked {user.name}')
        return Response(serialize(AdminUserSerializer, get_object_or_404(app_users(), pk=pk), request))


class UserCreditsView(APIView):
    """POST {change, note}: add (positive) or remove (negative) a buyer's contact credits."""

    permission_classes = [IsSuperAdmin]

    def post(self, request, pk):
        user = get_object_or_404(User, pk=pk, role__in=APP_ROLES)
        if user.role != User.Role.BUYER:
            return error('not_buyer', 'Only buyers have contact credits.')
        data = CreditChangeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        change, note = data.validated_data['change'], data.validated_data['note']
        try:
            with transaction.atomic():
                entry = change_credits(user.pk, change, CreditEntry.Reason.STAFF, note=note, created_by=request.user)
                verb = f'Added {change}' if change > 0 else f'Removed {-change}'
                log(request.user, Activity.Action.CREDITS, user, f'{verb} contact credit{"s" if abs(change) != 1 else ""}: {note}')
                alerts.credits_changed(user, change, entry.balance_after, note)
        except NoCredits:
            user.refresh_from_db(fields=['contact_credits'])
            return error('not_enough_credits', f'{user.name} has only {user.contact_credits} credits.', status.HTTP_409_CONFLICT)
        return Response(serialize(AdminCreditSerializer, entry, request), status=status.HTTP_201_CREATED)


# ---------- listings ----------

class ListingListView(APIView):
    """GET ?status= &owner= &q= : every listing (deleted ones too), newest first."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        listings = with_details(Listing.objects.all())
        params = request.query_params
        if params.get('status') in Listing.Status.values:
            listings = listings.filter(status=params['status'])
        if params.get('owner', '').isdigit():
            listings = listings.filter(owner_id=params['owner'])
        if q := params.get('q', '').strip():
            listings = listings.filter(Q(variety__icontains=q) | Q(district__icontains=q) | Q(owner__name__icontains=q))
        return paged(self, request, listings.order_by('-created_at'), AdminListingSerializer)


class ListingDetailView(APIView):
    """GET: one listing with the buyers who unlocked the farmer from it, and staff activity."""

    permission_classes = [IsStaffMember]

    def get(self, request, pk):
        listing = get_object_or_404(with_details(Listing.objects.all()), pk=pk)
        return Response({
            'listing': serialize(AdminListingSerializer, listing, request),
            'unlocks': serialize(AdminUnlockSerializer, unlocks().filter(listing=listing)[:DETAIL_ROWS], request, many=True),
            'activity': serialize(ActivitySerializer, activity_for(Activity.Target.LISTING, listing.pk), request, many=True),
        })


STATUS_WORDS = {
    Listing.Status.ACTIVE: 'Made live',
    Listing.Status.INACTIVE: 'Hid',
    Listing.Status.SOLD: 'Marked as sold',
    Listing.Status.REJECTED: 'Rejected',
    Listing.Status.DELETED: 'Deleted',
}


class ListingStatusView(APIView):
    """POST {ids, status, reason}: change listings' status (reason needed to reject).

    Listings the farmer deleted stay deleted. Returns {updated: [...], skipped: [ids]}.
    """

    permission_classes = [IsStaffMember]

    def post(self, request):
        data = ListingStatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        ids, new_status, reason = (data.validated_data[k] for k in ('ids', 'status', 'reason'))
        updated, skipped = [], []
        with transaction.atomic():
            for listing in Listing.objects.select_for_update().filter(pk__in=ids).order_by('pk'):
                if listing.status == Listing.Status.DELETED or listing.status == new_status:
                    skipped.append(listing.pk)
                    continue
                listing.status = new_status
                listing.reject_reason = reason if new_status == Listing.Status.REJECTED else ''
                fields = ['status', 'reject_reason']
                if new_status != Listing.Status.ACTIVE:
                    listing.boosted_until = None  # a boost does not keep running on a hidden listing
                    fields.append('boosted_until')
                listing.save(update_fields=fields)
                summary = f'{STATUS_WORDS[new_status]} listing #{listing.pk} ({listing.title})'
                log(request.user, Activity.Action.LISTING_STATUS, listing, f'{summary}: {reason}' if reason else summary)
                alerts.listing_status_changed(listing, reason)
                updated.append(listing.pk)
        missing = sorted(set(ids) - set(updated) - set(skipped))
        listings = with_details(Listing.objects.filter(pk__in=updated))
        return Response({
            'updated': serialize(AdminListingSerializer, listings, request, many=True),
            'skipped': skipped + missing,
        })


# ---------- buyer requirements ----------

def filter_status(rows, value):
    """open / expired are worked out from the needed-by date; closed / hidden are stored."""
    today = timezone.localdate()
    if value == 'open':
        return rows.filter(status=Requirement.Status.OPEN, needed_by__gte=today)
    if value == 'expired':
        return rows.filter(status=Requirement.Status.OPEN, needed_by__lt=today)
    if value in (Requirement.Status.CLOSED, Requirement.Status.HIDDEN):
        return rows.filter(status=value)
    return rows


class RequirementListView(APIView):
    """GET ?status=open|expired|closed|hidden &buyer= &q= : every buyer requirement, newest first."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        params = request.query_params
        rows = filter_status(requirements(), params.get('status'))
        if params.get('buyer', '').isdigit():
            rows = rows.filter(buyer_id=params['buyer'])
        if q := params.get('q', '').strip():
            rows = rows.filter(Q(variety__icontains=q) | Q(district__icontains=q) | Q(buyer__name__icontains=q))
        return paged(self, request, rows.order_by('-created_at'), AdminRequirementSerializer)


class RequirementDetailView(APIView):
    """GET: one requirement with every offer (withdrawn too), numbers unlocked from it, and staff activity."""

    permission_classes = [IsStaffMember]

    def get(self, request, pk):
        requirement = get_object_or_404(requirements(), pk=pk)
        return Response({
            'requirement': serialize(AdminRequirementSerializer, requirement, request),
            'offers': serialize(AdminOfferSerializer, offers().filter(requirement=requirement), request, many=True),
            'unlocks': serialize(AdminUnlockSerializer, unlocks().filter(requirement=requirement)[:DETAIL_ROWS], request, many=True),
            'activity': serialize(ActivitySerializer, activity_for(Activity.Target.REQUIREMENT, requirement.pk), request, many=True),
        })


REQUIREMENT_WORDS = {Requirement.Status.OPEN: 'Opened', Requirement.Status.CLOSED: 'Closed', Requirement.Status.HIDDEN: 'Hid'}


class RequirementStatusView(APIView):
    """POST {ids, status: open|closed|hidden, reason}: change requirements' status (reason needed to hide).
    Returns {updated: [...], skipped: [ids]}."""

    permission_classes = [IsStaffMember]

    def post(self, request):
        data = RequirementStatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        ids, new_status, reason = (data.validated_data[k] for k in ('ids', 'status', 'reason'))
        updated, skipped = [], []
        with transaction.atomic():
            for requirement in Requirement.objects.select_for_update().filter(pk__in=ids).order_by('pk'):
                if requirement.status == new_status:
                    skipped.append(requirement.pk)
                    continue
                requirement.status = new_status
                requirement.hide_reason = reason if new_status == Requirement.Status.HIDDEN else ''
                requirement.closed_at = timezone.now() if new_status == Requirement.Status.CLOSED else None
                requirement.save(update_fields=['status', 'hide_reason', 'closed_at', 'updated_at'])
                summary = f'{REQUIREMENT_WORDS[new_status]} requirement #{requirement.pk} ({requirement.title})'
                log(request.user, Activity.Action.REQUIREMENT_STATUS, requirement, f'{summary}: {reason}' if reason else summary)
                alerts.requirement_status_changed(requirement, reason)
                updated.append(requirement.pk)
        missing = sorted(set(ids) - set(updated) - set(skipped))
        return Response({
            'updated': serialize(AdminRequirementSerializer, requirements().filter(pk__in=updated), request, many=True),
            'skipped': skipped + missing,
        })


# ---------- unlocks, credits, plans ----------

class UnlockListView(APIView):
    """GET ?buyer= &farmer= : every unlocked farmer number, newest first."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        rows = unlocks()
        for key in ('buyer', 'farmer'):
            if request.query_params.get(key, '').isdigit():
                rows = rows.filter(**{f'{key}_id': request.query_params[key]})
        return paged(self, request, rows, AdminUnlockSerializer)


class SearchGapListView(APIView):
    """GET: searches no active listing matched (Algorithm 8, "Searched, not listed"), last searched first.
    Each row has how many listings of its crops are active now, so staff see which gaps have closed."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        crop_counts = Counter(
            item_key(category, variety)
            for category, variety in Listing.objects.filter(status=Listing.Status.ACTIVE).values_list('category', 'variety').iterator()
        )
        paginator = AdminPagination()
        page = paginator.paginate_queryset(SearchGap.objects.all(), request, view=self)
        context = {'request': request, 'crop_counts': crop_counts}
        return paginator.get_paginated_response(AdminSearchGapSerializer(page, many=True, context=context).data)


class CreditListView(APIView):
    """GET ?buyer= &reason=pack|unlock|staff : contact credit history, newest first."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        rows = credits()
        if request.query_params.get('buyer', '').isdigit():
            rows = rows.filter(buyer_id=request.query_params['buyer'])
        if request.query_params.get('reason') in CreditEntry.Reason.values:
            rows = rows.filter(reason=request.query_params['reason'])
        return paged(self, request, rows, AdminCreditSerializer)


class PlansView(APIView):
    """GET: contact packs and boost plans as configured in settings (read-only for now)."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        sold = dict(
            CreditEntry.objects.filter(reason=CreditEntry.Reason.PACK).values_list('pack').annotate(n=Count('id')).order_by()
        )
        boosts = dict(Listing.objects.exclude(boost_plan='').values_list('boost_plan').annotate(n=Count('id')).order_by())
        return Response({
            'testMode': settings.PAYMENTS_TEST_MODE,
            'packs': [{**pack, 'sold': sold.get(pack['id'], 0)} for pack in pack_list()],
            'boosts': [
                {'id': plan_id, 'hours': hours, 'price': settings.BOOST_PRICES.get(plan_id), 'listings': boosts.get(plan_id, 0)}
                for plan_id, hours in settings.BOOST_PLANS.items()
            ],
        })


# ---------- staff ----------

class StaffListView(APIView):
    """GET: staff accounts. POST (Super Admin) {name, email, phone, password, isSuperuser}: add one."""

    def get_permissions(self):
        return [IsSuperAdmin()] if self.request.method == 'POST' else [IsStaffMember()]

    def get(self, request):
        staff = User.objects.filter(role=User.Role.STAFF).order_by('-is_superuser', 'name')
        return Response(serialize(StaffMemberSerializer, staff, request, many=True))

    def post(self, request):
        data = StaffCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        with transaction.atomic():
            member = User.objects.create_user(
                phone=fields['phone'], password=fields['password'], role=User.Role.STAFF, name=fields['name'], email=fields['email'],
                # Super Admins can also open the Django admin site.
                is_superuser=fields['isSuperuser'], is_staff=fields['isSuperuser'],
            )
            role = 'Super Admin' if member.is_superuser else 'Staff'
            log(request.user, Activity.Action.STAFF_ADDED, member, f'Added {member.name} ({member.email}) as {role}')
        return Response(serialize(StaffMemberSerializer, member, request), status=status.HTTP_201_CREATED)


class StaffDetailView(APIView):
    """PATCH (Super Admin) {name?, isSuperuser?, isActive?, password?}: change another staff account."""

    permission_classes = [IsSuperAdmin]

    def patch(self, request, pk):
        member = get_object_or_404(User, pk=pk, role=User.Role.STAFF)
        if member.pk == request.user.pk:
            return error('own_account', 'You cannot change your own account here.', status.HTTP_409_CONFLICT)
        data = StaffUpdateSerializer(data=request.data, context={'member': member})
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        changes = []
        if 'name' in fields and fields['name'] != member.name:
            member.name = fields['name']
            changes.append(f'name to {member.name}')
        if 'isSuperuser' in fields and fields['isSuperuser'] != member.is_superuser:
            member.is_superuser = member.is_staff = fields['isSuperuser']
            changes.append('role to ' + ('Super Admin' if member.is_superuser else 'Staff'))
        if 'isActive' in fields and fields['isActive'] != member.is_active:
            member.is_active = fields['isActive']
            changes.append('account ' + ('activated' if member.is_active else 'deactivated'))
        if 'password' in fields:
            member.set_password(fields['password'])
            changes.append('password')
        if changes:
            with transaction.atomic():
                member.save()
                if not member.is_active or 'password' in fields:
                    end_sessions(member)
                log(request.user, Activity.Action.STAFF_CHANGED, member, f'Changed {member.name}: ' + ', '.join(changes))
        return Response(serialize(StaffMemberSerializer, member, request))
