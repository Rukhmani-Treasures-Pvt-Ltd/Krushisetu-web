"""Moves boost impression counters from Redis into BoostRun (Algorithm 4).

Run every 5 minutes in production, e.g. cron:  */5 * * * *  python manage.py flush_boost_counts
Reports add the counts still in Redis, so numbers are right even if this has not run yet.
"""
from django.core.management.base import BaseCommand

from listings import impressions


class Command(BaseCommand):
    help = 'Move boost "shown" counters from Redis into the database.'

    def add_arguments(self, parser):
        parser.add_argument('--days', type=int, default=None, help='Also flush boosts that ended up to this many days ago (default BOOST_FLUSH_DAYS).')

    def handle(self, *args, days=None, **options):
        updated = impressions.flush(days)
        self.stdout.write(f'Flushed counts for {updated} boost(s).')
