"""Algorithm 4: boost history and counts move from two Listing fields into BoostRun.

Existing boost reports (boost_started_at / boost_views) become one BoostRun each, so no history is lost.
"""
import math

from django.db import migrations, models
import django.db.models.deletion


def copy_reports(apps, schema_editor):
    Listing = apps.get_model('listings', 'Listing')
    BoostRun = apps.get_model('listings', 'BoostRun')
    runs = []
    for listing in Listing.objects.filter(boost_started_at__isnull=False, boosted_until__isnull=False).iterator():
        hours = max(0, math.ceil((listing.boosted_until - listing.boost_started_at).total_seconds() / 3600))
        runs.append(BoostRun(
            listing_id=listing.pk, plan=listing.boost_plan, hours_paid=hours,
            started_at=listing.boost_started_at, ends_at=listing.boosted_until, views=listing.boost_views,
        ))
    BoostRun.objects.bulk_create(runs)


def copy_back(apps, schema_editor):
    Listing = apps.get_model('listings', 'Listing')
    BoostRun = apps.get_model('listings', 'BoostRun')
    for run in BoostRun.objects.order_by('listing_id', '-started_at').distinct('listing_id'):
        Listing.objects.filter(pk=run.listing_id).update(boost_started_at=run.started_at, boost_views=run.views)


class Migration(migrations.Migration):

    dependencies = [
        ('listings', '0002_boost_report'),
    ]

    operations = [
        migrations.CreateModel(
            name='BoostRun',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('plan', models.CharField(help_text='The last plan bought for this run.', max_length=20)),
                ('hours_paid', models.PositiveIntegerField(default=0)),
                ('started_at', models.DateTimeField()),
                ('ends_at', models.DateTimeField()),
                ('shown', models.PositiveIntegerField(default=0)),
                ('place_total', models.PositiveIntegerField(default=0)),
                ('place_count', models.PositiveIntegerField(default=0)),
                ('opened', models.PositiveIntegerField(default=0)),
                ('views', models.PositiveIntegerField(default=0)),
                ('listing', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='boost_runs', to='listings.listing')),
            ],
            options={
                'ordering': ['-started_at', '-id'],
                'indexes': [
                    models.Index(fields=['listing', '-started_at'], name='boostrun_listing_start'),
                    models.Index(fields=['ends_at'], name='boostrun_ends'),
                ],
            },
        ),
        migrations.RunPython(copy_reports, copy_back),
        migrations.RemoveField(model_name='listing', name='boost_started_at'),
        migrations.RemoveField(model_name='listing', name='boost_views'),
    ]
