from django.urls import path

from . import views

app_name = 'payments'

urlpatterns = [
    path('config/', views.ConfigView.as_view(), name='config'),
    path('orders/', views.OrderView.as_view(), name='orders'),
    path('orders/<str:order_id>/', views.PaymentView.as_view(), name='order'),
    path('orders/<str:order_id>/cancel/', views.CancelView.as_view(), name='cancel'),
    path('verify/', views.VerifyView.as_view(), name='verify'),
    path('mine/', views.MyPaymentsView.as_view(), name='mine'),
    path('simulator/pay/', views.SimulatorPayView.as_view(), name='simulator-pay'),
    path('webhook/', views.WebhookView.as_view(), name='webhook'),
]
