from django.utils.cache import patch_cache_control
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import District, Taluka, Village

CACHE_SECONDS = 24 * 60 * 60


def unique(rows):
    """[{name, local}] without repeated names (two villages of a taluka can share a name).

    Of the same name written twice ("Ozar", "ozar"), the one with a local name wins, then the one with
    a capital letter. Chosen here, not by the database's order, which differs between servers."""
    best = {}
    for name, local in rows:
        rank = (not local, name.islower(), name)
        if name.lower() not in best or rank < best[name.lower()][0]:
            best[name.lower()] = (rank, {'name': name, 'local': local})
    return [row for _, row in best.values()]


class PlaceListView(APIView):
    """GET the places inside a parent, by name (that is what accounts store):
        districts/?state=Maharashtra
        talukas/?state=Maharashtra&district=Nashik
        villages/?state=Maharashtra&district=Nashik&taluka=Niphad
    -> {results: [{name, local}]}, sorted by name. `local` is the name in the state's language, or ''.
    An unknown parent gives an empty list, and the app then lets the person type the name."""

    permission_classes = [AllowAny]
    authentication_classes = []
    kind = None

    def get(self, request):
        p = request.query_params
        state, district, taluka = (p.get(key, '').strip() for key in ('state', 'district', 'taluka'))
        if self.kind == 'districts':
            rows = [(name, '') for name in District.objects.filter(state=state).values_list('name', flat=True)]
        elif self.kind == 'talukas':
            rows = Taluka.objects.filter(district__state=state, district__name__iexact=district).values_list('name', flat=True)
            rows = [(name, '') for name in rows]
        else:
            rows = Village.objects.filter(
                taluka__district__state=state, taluka__district__name__iexact=district, taluka__name__iexact=taluka,
            ).values_list('name', 'name_local')
        results = sorted(unique(rows), key=lambda row: row['name'].lower()) if state else []
        response = Response({'results': results})
        patch_cache_control(response, public=True, max_age=CACHE_SECONDS)
        return response
