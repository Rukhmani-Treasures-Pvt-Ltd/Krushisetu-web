"""python manage.py load_places [--dir FOLDER]

Downloads India's states, districts, sub-districts (talukas) and villages from the Local Government
Directory (lgdirectory.gov.in), using the daily copies at https://ramseraph.github.io/opendata/lgd/,
and replaces every place in the database. Run it once after setup, and again whenever you want the
latest list (villages change a little every month). Needs `pyarrow` (in requirements.txt).

--dir FOLDER reads states*.parquet, districts*.parquet, subdistricts*.parquet and villages*.parquet
from a folder instead of downloading them.
"""
import json
import tempfile
import urllib.request
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from places.loader import load

METADATA = 'https://ramseraph.github.io/opendata/lgd/data/metadata.json'
DATASETS = ['states', 'districts', 'subdistricts', 'villages']
COLUMNS = {
    'states': ['state_code', 'state_name'],
    'districts': ['district_code', 'district_name', 'state_code'],
    'subdistricts': ['subdistrict_code', 'subdistrict_name', 'district_code'],
    'villages': ['village_code', 'village_name', 'village_name_local', 'village_status', 'subdistrict_code'],
}


def fetch(url, path=None):
    request = urllib.request.Request(url, headers={'User-Agent': 'krushisetu-load-places'})
    with urllib.request.urlopen(request, timeout=120) as response:
        data = response.read()
    if path:
        path.write_bytes(data)
    return data


def rows(path, columns):
    import pyarrow.parquet as pq

    file = pq.ParquetFile(path)
    present = [c for c in columns if c in file.schema_arrow.names]
    for batch in file.iter_batches(columns=present, batch_size=50000):
        yield from batch.to_pylist()


class Command(BaseCommand):
    help = "Loads India's districts, talukas and villages (LGD) for the place drop-downs."

    def add_arguments(self, parser):
        parser.add_argument('--dir', help='folder with the four .parquet files (skip the download)')

    def handle(self, *args, **options):
        try:
            import pyarrow  # noqa: F401
        except ImportError as error:
            raise CommandError('pyarrow is needed: pip install -r requirements.txt') from error

        with tempfile.TemporaryDirectory() as temp:
            folder = Path(options['dir']) if options['dir'] else Path(temp)
            files = {}
            if options['dir']:
                for name in DATASETS:
                    matches = sorted(folder.glob(f'{name}*.parquet'))
                    if not matches:
                        raise CommandError(f'No {name}*.parquet in {folder}')
                    files[name] = matches[-1]
            else:
                self.stdout.write(f'Reading {METADATA}')
                datasets = json.loads(fetch(METADATA))['datasets']
                for name in DATASETS:
                    info = datasets[name]['daily']
                    self.stdout.write(f"Downloading {name} ({info['rows']} rows, LGD of {info['observed_on']})")
                    files[name] = folder / f'{name}.parquet'
                    fetch(info['file']['url'], files[name])

            result = load(*(rows(files[name], COLUMNS[name]) for name in DATASETS), log=self.stdout.write)
        if result['skipped_states']:
            self.stdout.write(self.style.WARNING(f"States not matched (skipped): {', '.join(result['skipped_states'])}"))
        self.stdout.write(self.style.SUCCESS(
            f"Loaded {result['districts']} districts, {result['talukas']} talukas and {result['villages']} villages."
        ))
