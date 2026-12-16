from django.urls import path

from . import views

app_name = 'support'

urlpatterns = [
    path('tickets/', views.TicketListView.as_view(), name='tickets'),
    path('tickets/<int:pk>/', views.TicketDetailView.as_view(), name='ticket'),
    path('tickets/<int:pk>/messages/', views.TicketMessageView.as_view(), name='messages'),
    path('tickets/<int:pk>/close/', views.TicketCloseView.as_view(), name='close'),
]
