from django.contrib import admin

from .models import District, Taluka, Village


@admin.register(District)
class DistrictAdmin(admin.ModelAdmin):
    list_display = ('name', 'state', 'code')
    list_filter = ('state',)
    search_fields = ('name',)


@admin.register(Taluka)
class TalukaAdmin(admin.ModelAdmin):
    list_display = ('name', 'district', 'code')
    list_select_related = ('district',)
    search_fields = ('name', 'district__name')


@admin.register(Village)
class VillageAdmin(admin.ModelAdmin):
    list_display = ('name', 'name_local', 'taluka', 'code')
    list_select_related = ('taluka__district',)
    search_fields = ('name', 'name_local')
    show_full_result_count = False
