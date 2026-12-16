"""Staff API for analytics and reports (registered in adminpanel/urls.py under /api/admin/).

GET  analytics/<screen>/?days=7|30|90     the numbers for one Analytics screen (stats.py)
GET  reports/<source>/?range=...          the rows of one report (reports.py)
GET  reports/summary/?range=...           rows per report in the period (the Reports overview)
GET  reports/saved/   POST                saved reports (shared by all staff)
PATCH / DELETE reports/saved/<id>/        the person who saved it, or a Super Admin
"""
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.serializers import TrimmedChar
from accounts.views import IsStaffMember

from . import reports, stats
from .models import SavedReport

KEYS = {'range', 'group', 'columns', 'status'}


class AnalyticsView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request, screen):
        build = stats.SCREENS.get(screen)
        if build is None:
            raise Http404
        days = request.query_params.get('days', '30')
        window = stats.Window(int(days) if days.isdigit() else 30)
        return Response({'window': window.info(), **build(window)})


class ReportView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request, source):
        if source not in reports.SOURCES:
            raise Http404
        range_id = request.query_params.get('range', '30d')
        return Response(reports.build(source, range_id if range_id in reports.RANGES else '30d'))


class ReportSummaryView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        range_id = request.query_params.get('range', '30d')
        return Response(reports.summary(range_id if range_id in reports.RANGES and range_id != 'all' else '30d'))


class SavedReportSerializer(serializers.ModelSerializer):
    name = TrimmedChar(min_length=1, max_length=80)
    source = serializers.ChoiceField(choices=sorted(reports.SOURCES))
    createdBy = serializers.CharField(source='created_by_name', read_only=True)
    createdById = serializers.IntegerField(source='created_by_id', read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)
    updatedAt = serializers.DateTimeField(source='updated_at', read_only=True)

    class Meta:
        model = SavedReport
        fields = ['id', 'name', 'kind', 'source', 'config', 'createdBy', 'createdById', 'createdAt', 'updatedAt']

    def validate_config(self, value):
        if not isinstance(value, dict) or set(value) - KEYS:
            raise serializers.ValidationError(f'Use only: {", ".join(sorted(KEYS))}.')
        if value.get('range') not in (None, *reports.RANGES):
            raise serializers.ValidationError('Unknown period.')
        columns = value.get('columns')
        if columns is not None and (not isinstance(columns, list) or len(columns) > 40 or not all(isinstance(c, str) for c in columns)):
            raise serializers.ValidationError('columns must be a list of names.')
        return value


class SavedReportListView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        return Response(SavedReportSerializer(SavedReport.objects.all()[:200], many=True).data)

    def post(self, request):
        data = SavedReportSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = request.user
        report = data.save(created_by=user, created_by_name=(user.name or user.email)[:80])
        return Response(SavedReportSerializer(report).data, status=status.HTTP_201_CREATED)


class SavedReportDetailView(APIView):
    permission_classes = [IsStaffMember]

    def mine(self, request, pk):
        report = get_object_or_404(SavedReport, pk=pk)
        if report.created_by_id != request.user.pk and not request.user.is_superuser:
            self.permission_denied(request, message='Only the person who saved this report, or a Super Admin, can change it.')
        return report

    def patch(self, request, pk):
        data = SavedReportSerializer(self.mine(request, pk), data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        return Response(SavedReportSerializer(data.save()).data)

    def delete(self, request, pk):
        self.mine(request, pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
