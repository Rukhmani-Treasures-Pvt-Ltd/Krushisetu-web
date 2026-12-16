from django.urls import path

from notifications.views import BroadcastListView, BroadcastReachView
from analytics import views as analytics
from payments import admin_views as payments
from content import views as content
from support import views as support

from . import views

app_name = 'adminpanel'

urlpatterns = [
    path('stats/', views.StatsView.as_view(), name='stats'),
    path('search/', views.SearchView.as_view(), name='search'),
    path('activity/', views.ActivityListView.as_view(), name='activity'),
    path('users/', views.UserListView.as_view(), name='users'),
    path('users/<int:pk>/', views.UserDetailView.as_view(), name='user'),
    path('users/<int:pk>/block/', views.BlockUserView.as_view(), name='user-block'),
    path('users/<int:pk>/credits/', views.UserCreditsView.as_view(), name='user-credits'),
    path('listings/', views.ListingListView.as_view(), name='listings'),
    path('listings/status/', views.ListingStatusView.as_view(), name='listing-status'),
    path('listings/<int:pk>/', views.ListingDetailView.as_view(), name='listing'),
    path('requirements/', views.RequirementListView.as_view(), name='requirements'),
    path('requirements/status/', views.RequirementStatusView.as_view(), name='requirement-status'),
    path('requirements/<int:pk>/', views.RequirementDetailView.as_view(), name='requirement'),
    path('unlocks/', views.UnlockListView.as_view(), name='unlocks'),
    path('search-gaps/', views.SearchGapListView.as_view(), name='search-gaps'),
    path('broadcasts/', BroadcastListView.as_view(), name='broadcasts'),
    path('broadcasts/reach/', BroadcastReachView.as_view(), name='broadcast-reach'),
    path('support/tickets/', support.AdminTicketListView.as_view(), name='tickets'),
    path('support/tickets/<int:pk>/', support.AdminTicketDetailView.as_view(), name='ticket'),
    path('support/tickets/<int:pk>/messages/', support.AdminTicketMessageView.as_view(), name='ticket-messages'),
    path('support/summary/', support.AdminTicketSummaryView.as_view(), name='ticket-summary'),
    path('content/articles/', content.AdminArticleListView.as_view(), name='articles'),
    path('content/articles/<int:pk>/', content.AdminArticleDetailView.as_view(), name='article'),
    path('content/articles/<int:pk>/cover/', content.AdminArticleCoverView.as_view(), name='article-cover'),
    path('content/faqs/', content.AdminFaqListView.as_view(), name='faqs'),
    path('content/faqs/<int:pk>/', content.AdminFaqDetailView.as_view(), name='faq'),
    path('credits/', views.CreditListView.as_view(), name='credits'),
    path('plans/', views.PlansView.as_view(), name='plans'),
    path('staff/', views.StaffListView.as_view(), name='staff'),
    path('staff/<int:pk>/', views.StaffDetailView.as_view(), name='staff-member'),
    path('payments/', payments.PaymentListView.as_view(), name='payments'),
    path('payments/summary/', payments.PaymentSummaryView.as_view(), name='payment-summary'),
    path('payments/<int:pk>/', payments.PaymentDetailView.as_view(), name='payment'),
    path('payments/<int:pk>/check/', payments.PaymentCheckView.as_view(), name='payment-check'),
    path('payments/<int:pk>/refund/', payments.PaymentRefundView.as_view(), name='payment-refund'),
    path('analytics/<slug:screen>/', analytics.AnalyticsView.as_view(), name='analytics'),
    path('reports/summary/', analytics.ReportSummaryView.as_view(), name='report-summary'),
    path('reports/saved/', analytics.SavedReportListView.as_view(), name='saved-reports'),
    path('reports/saved/<int:pk>/', analytics.SavedReportDetailView.as_view(), name='saved-report'),
    path('reports/<slug:source>/', analytics.ReportView.as_view(), name='report'),
]
