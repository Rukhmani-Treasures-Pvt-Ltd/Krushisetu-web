"""Existing listings: the price was per quantity unit, and the place was free text that often began
with the village. Now: price_unit = unit, and the place is "Taluka, District, State" from the farmer's
profile (the taluka only when the profile is in the listing's district)."""
from django.db import migrations


def place_text(taluka, district, state):
    return ', '.join(part.strip() for part in (taluka, district, state) if part and part.strip())


def forwards(apps, schema_editor):
    Listing = apps.get_model('listings', 'Listing')
    for listing in Listing.objects.select_related('owner').iterator():
        owner = listing.owner
        same_district = listing.district and owner.district and owner.district.strip().lower() == listing.district.strip().lower()
        listing.taluka = owner.taluka.strip() if same_district else ''
        listing.location = place_text(listing.taluka, listing.district, listing.state) or listing.location
        listing.price_unit = listing.price_unit or listing.unit
        Listing.objects.filter(pk=listing.pk).update(taluka=listing.taluka, location=listing.location, price_unit=listing.price_unit)


class Migration(migrations.Migration):
    dependencies = [('listings', '0005_price_unit_and_taluka'), ('accounts', '0005_google_sign_in')]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
