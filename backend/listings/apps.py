from django.apps import AppConfig


class ListingsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'listings'
    verbose_name = 'Crop listings'

    def ready(self):
        from . import signals  # noqa: F401  (deletes photo files with their rows)
