"""India's districts, talukas (sub-districts) and villages from the Local Government Directory (LGD).

Filled by `python manage.py load_places`. The codes are LGD codes. Accounts and requirements still
store place names as text, so a place missing here can always be typed in.
"""
from django.db import models

from accounts.validators import STATE_CHOICES


class District(models.Model):
    code = models.PositiveIntegerField(primary_key=True)
    state = models.CharField(max_length=50, choices=STATE_CHOICES)
    name = models.CharField(max_length=100)

    class Meta:
        ordering = ['state', 'name']
        indexes = [models.Index(fields=['state', 'name'])]

    def __str__(self):
        return f'{self.name}, {self.state}'


class Taluka(models.Model):
    code = models.PositiveIntegerField(primary_key=True)
    district = models.ForeignKey(District, on_delete=models.CASCADE, related_name='talukas')
    name = models.CharField(max_length=100)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f'{self.name} ({self.district.name})'


class Village(models.Model):
    code = models.PositiveIntegerField(primary_key=True)
    taluka = models.ForeignKey(Taluka, on_delete=models.CASCADE, related_name='villages')
    name = models.CharField(max_length=120)
    name_local = models.CharField(max_length=120, blank=True)  # in the state's own language, when LGD has it

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name
