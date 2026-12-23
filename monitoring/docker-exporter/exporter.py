"""Container numbers for Prometheus (docker-compose.monitoring.yml, "docker-exporter").

Asks Docker, through the read-only proxy, about each container of the site and answers on
port 9417 at /metrics: running or not, healthy or not, restarts, memory, CPU and network.

cAdvisor would be the usual tool, but with Docker 29's image store it needs containerd's socket,
which can start and stop any container. This needs only the read-only proxy. Standard library only.
"""
import http.client
import json
import os
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PROXY = os.environ.get('DOCKER_PROXY', 'docker-proxy:2375')
PROJECT = os.environ.get('COMPOSE_PROJECT', 'krushisetu')     # only the site's own containers
PREFIX = 'krushisetu_container_'
EVERY = 15          # seconds between two rounds of questions to Docker
KEEP = 90           # if Docker stops answering, the last numbers are shown this long


def docker(path):
    """One GET request to Docker (through the proxy); the answer as JSON."""
    host, port = PROXY.split(':')
    conn = http.client.HTTPConnection(host, int(port), timeout=10)
    try:
        conn.request('GET', path)
        resp = conn.getresponse()
        body = resp.read()
        if resp.status != 200:
            raise RuntimeError(f'GET {path}: HTTP {resp.status}')
        return json.loads(body)
    finally:
        conn.close()


def seconds(timestamp):
    """Docker's "2026-12-23T07:29:02.123456789Z" as Unix seconds (0 if never)."""
    if not timestamp or timestamp.startswith('0001'):
        return 0
    return datetime.strptime(timestamp[:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=timezone.utc).timestamp()


def container_lines(summary):
    """The metric lines of one container."""
    labels = 'service="{}",container="{}"'.format(
        summary['Labels'].get('com.docker.compose.service', ''), summary['Names'][0].lstrip('/'))
    try:
        info = docker(f"/containers/{summary['Id']}/json")
    except Exception as error:                   # slow or gone: still say whether it runs
        print(f'error: {labels}: {error}', flush=True)
        return [f'{PREFIX}running{{{labels}}} {int(summary["State"] == "running")}']
    state = info['State']
    running = state['Status'] == 'running'
    lines = [
        f'{PREFIX}running{{{labels}}} {int(running)}',
        f'{PREFIX}restarts_total{{{labels}}} {info["RestartCount"]}',
        f'{PREFIX}started_timestamp_seconds{{{labels}}} {seconds(state.get("StartedAt"))}',
        f'{PREFIX}exit_code{{{labels}}} {state.get("ExitCode", 0)}',
    ]
    health = (state.get('Health') or {}).get('Status')
    if health:                                   # only containers that have a health check
        lines.append(f'{PREFIX}healthy{{{labels}}} {int(health == "healthy")}')
        lines.append(f'{PREFIX}unhealthy{{{labels}}} {int(health == "unhealthy")}')
    if running:
        try:
            stats = docker(f"/containers/{summary['Id']}/stats?stream=false&one-shot=true")
        except Exception as error:               # the lines above still count
            print(f'error: {labels}: {error}', flush=True)
            return lines
        memory = stats.get('memory_stats') or {}
        # Like "docker stats": without the file cache the kernel can drop at any time.
        used = memory.get('usage', 0) - (memory.get('stats') or {}).get('inactive_file', 0)
        networks = (stats.get('networks') or {}).values()
        lines += [
            f'{PREFIX}memory_bytes{{{labels}}} {max(used, 0)}',
            f'{PREFIX}memory_limit_bytes{{{labels}}} {memory.get("limit", 0)}',
            f'{PREFIX}cpu_seconds_total{{{labels}}} {stats["cpu_stats"]["cpu_usage"]["total_usage"] / 1e9}',
            f'{PREFIX}network_receive_bytes_total{{{labels}}} {sum(n.get("rx_bytes", 0) for n in networks)}',
            f'{PREFIX}network_transmit_bytes_total{{{labels}}} {sum(n.get("tx_bytes", 0) for n in networks)}',
        ]
    return lines


HELP = {
    'running': ('gauge', '1 while the container runs.'),
    'restarts_total': ('counter', 'Times Docker restarted the container by itself.'),
    'started_timestamp_seconds': ('gauge', 'When the container last started.'),
    'exit_code': ('gauge', 'Exit code of the last stop.'),
    'healthy': ('gauge', '1 while the health check passes.'),
    'unhealthy': ('gauge', '1 while the health check fails.'),
    'memory_bytes': ('gauge', 'Memory in use (as docker stats shows it).'),
    'memory_limit_bytes': ('gauge', 'The memory limit (mem_limit).'),
    'cpu_seconds_total': ('counter', 'CPU time used.'),
    'network_receive_bytes_total': ('counter', 'Bytes received.'),
    'network_transmit_bytes_total': ('counter', 'Bytes sent.'),
}

# The result of the last round. Prometheus gets it at once, however slow Docker is.
latest = {'lines': [], 'ok': 0, 'duration': 0.0, 'good_at': 0.0}
lock = threading.Lock()


def collect():
    """One round: ask Docker about every container of the project."""
    started = time.monotonic()
    query = urllib.parse.quote(json.dumps({'label': [f'com.docker.compose.project={PROJECT}']}))
    try:
        containers = docker(f'/containers/json?all=1&filters={query}')
        with ThreadPoolExecutor(max_workers=4) as pool:
            lines = [line for one in pool.map(container_lines, containers) for line in one]
    except Exception as error:                   # Docker or the proxy didn't answer
        print(f'error: {error}', flush=True)
        lines = None
    with lock:
        if lines is not None:
            latest.update(lines=lines, ok=1, good_at=time.monotonic())
        else:
            latest['ok'] = 0
            if time.monotonic() - latest['good_at'] > KEEP:
                latest['lines'] = []             # too old to trust
        latest['duration'] = time.monotonic() - started


def collect_forever():
    while True:
        collect()
        time.sleep(EVERY)


def metrics():
    """The text Prometheus reads, built from the last round."""
    with lock:
        lines, ok, duration = list(latest['lines']), latest['ok'], latest['duration']
    out = []
    for name, (kind, text) in HELP.items():
        out += [f'# HELP {PREFIX}{name} {text}', f'# TYPE {PREFIX}{name} {kind}']
        out += [line for line in lines if line.startswith(f'{PREFIX}{name}{{')]
    out += [
        '# HELP krushisetu_docker_exporter_up 1 if Docker answered in the last round.',
        '# TYPE krushisetu_docker_exporter_up gauge',
        f'krushisetu_docker_exporter_up {ok}',
        f'krushisetu_docker_exporter_duration_seconds {duration:.3f}',
    ]
    return '\n'.join(out) + '\n'


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/metrics':
            self.send_error(404)
            return
        body = metrics().encode()
        try:
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain; version=0.0.4')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass                                 # Prometheus stopped waiting: nothing to do

    def log_message(self, *args):                # no line per request in the log
        pass


if __name__ == '__main__':
    print(f'Container numbers for project "{PROJECT}" on :9417/metrics', flush=True)
    collect()                                    # the first numbers, before the first request
    threading.Thread(target=collect_forever, daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0', 9417), Handler).serve_forever()
