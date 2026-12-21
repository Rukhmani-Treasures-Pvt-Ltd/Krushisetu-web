"""gunicorn settings for the live site (used by backend/Dockerfile)."""
import os

bind = '0.0.0.0:8000'
workers = int(os.environ.get('GUNICORN_WORKERS', 3))
# Threads, so a phone uploading photos over a slow connection does not hold a whole worker.
worker_class = 'gthread'
threads = int(os.environ.get('GUNICORN_THREADS', 4))
timeout = 60
graceful_timeout = 25       # finish running requests before a restart (compose waits 30 s)
keepalive = 5
# Restart each worker now and then, at different moments, so memory never creeps up.
max_requests = 2000
max_requests_jitter = 300
worker_tmp_dir = '/dev/shm'
# Caddy writes the access log. Errors go to the container log.
accesslog = None
errorlog = '-'
