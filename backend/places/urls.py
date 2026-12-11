from django.urls import path

from .views import PlaceListView

urlpatterns = [
    path('districts/', PlaceListView.as_view(kind='districts'), name='place-districts'),
    path('talukas/', PlaceListView.as_view(kind='talukas'), name='place-talukas'),
    path('villages/', PlaceListView.as_view(kind='villages'), name='place-villages'),
]
