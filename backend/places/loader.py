"""Turns LGD rows into District / Taluka / Village rows. Kept apart from the command (which
downloads and reads the files) so the tests can feed it small lists."""
import re

from django.db import transaction

from accounts.validators import INDIAN_STATES

from .models import District, Taluka, Village

BATCH = 5000


def clean(text):
    return re.sub(r'\s+', ' ', str(text or '')).strip()


def state_key(name):
    """'The Dadra And Nagar Haveli & Daman And Diu' and 'Dadra and Nagar Haveli and Daman and Diu' match."""
    name = clean(name).lower().replace('&', ' and ')
    name = re.sub(r'^the\s+', '', name)
    name = re.sub(r'\b(nct of|national capital territory of)\b', '', name)
    return re.sub(r'[^a-z]', '', name)


OUR_STATES = {state_key(state): state for state in INDIAN_STATES}


def code(value):
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def is_active(row):
    """Skips villages LGD marks as removed; any other status (inhabited, uninhabited, forest…) is kept."""
    return clean(row.get('village_status')).lower() not in ('inactive', 'deleted', 'invalid', 'invalidated')


@transaction.atomic
def load(states, districts, subdistricts, villages, log=print):
    """Each argument: rows (dicts) with the LGD column names (state_code, state_name, district_code, ...).
    Replaces every place. Returns {districts, talukas, villages, skipped_states}."""
    state_names = {}
    skipped = []
    for row in states:
        ours = OUR_STATES.get(state_key(row.get('state_name')))
        if ours:
            state_names[code(row.get('state_code'))] = ours
        else:
            skipped.append(clean(row.get('state_name')))

    Village.objects.all().delete()
    Taluka.objects.all().delete()
    District.objects.all().delete()

    district_rows = []
    for row in districts:
        state = state_names.get(code(row.get('state_code')))
        pk = code(row.get('district_code'))
        if state and pk and clean(row.get('district_name')):
            district_rows.append(District(code=pk, state=state, name=clean(row['district_name'])))
    District.objects.bulk_create(district_rows, batch_size=BATCH)
    district_codes = {d.code for d in district_rows}
    log(f'{len(district_rows)} districts')

    taluka_rows = []
    for row in subdistricts:
        pk, parent = code(row.get('subdistrict_code')), code(row.get('district_code'))
        if pk and parent in district_codes and clean(row.get('subdistrict_name')):
            taluka_rows.append(Taluka(code=pk, district_id=parent, name=clean(row['subdistrict_name'])))
    Taluka.objects.bulk_create(taluka_rows, batch_size=BATCH)
    taluka_codes = {t.code for t in taluka_rows}
    log(f'{len(taluka_rows)} talukas')

    count, batch = 0, []
    for row in villages:
        pk, parent = code(row.get('village_code')), code(row.get('subdistrict_code'))
        name = clean(row.get('village_name'))
        if not (pk and parent in taluka_codes and name and is_active(row)):
            continue
        local = clean(row.get('village_name_local'))
        batch.append(Village(code=pk, taluka_id=parent, name=name[:120], name_local='' if local == name else local[:120]))
        if len(batch) >= BATCH:
            Village.objects.bulk_create(batch)
            count += len(batch)
            batch = []
    Village.objects.bulk_create(batch)
    count += len(batch)
    log(f'{count} villages')
    return {'districts': len(district_rows), 'talukas': len(taluka_rows), 'villages': count, 'skipped_states': skipped}
