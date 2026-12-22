# Krushisetu API (Django + gunicorn). Settings come from the environment, never from this image.
FROM python:3.15-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# The app runs as this user, which can write only to /app/media (and /tmp).
RUN useradd --uid 10001 --no-create-home --home-dir /tmp --shell /usr/sbin/nologin app

WORKDIR /app
COPY requirements.txt .
# pip itself isn't needed once the packages are in, so it is removed: one program less inside.
RUN pip install -r requirements.txt \
 && pip uninstall -y pip

COPY . .
RUN python -m compileall -q . \
 && mkdir media \
 && chown app:app media

USER app
EXPOSE 8000
CMD ["gunicorn", "--config", "config/gunicorn.py", "config.wsgi:application"]
