# KrushiSetu — Monitoring, Explained Line by Line

**Status:** built and tested on the development computer (WSL), 23 December 2026. It goes live together with the site.
**Covers:** what every monitoring file does, line by line; how the numbers, logs and alert emails flow; the 6 dashboards and 13 alerts; the small changes in the existing files; how it was tested.
**Files:** `docker-compose.monitoring.yml`, and in `monitoring/`: `prometheus/prometheus.yml`, `loki/loki.yaml`, `alloy/config.alloy`, `docker-exporter/exporter.py`, `postgres/create-user.sh`, the Grafana files in `grafana/provisioning/` and the 6 dashboards in `grafana/dashboards/`. Small changes in `frontend/Caddyfile`, `deploy/backup.sh`, `deploy/common.sh`, `deploy/restore.sh`, `.env.production.example` and `.github/workflows/security.yml`.
**How to use it on the server:** the Server Guide, part 12.

---

## 1. Summary

Monitoring answers three questions for you, without logging in to the server:

- **Is something wrong right now?** You get an **email** within minutes: the site is down or slow, many errors, a crashed container, a full disk, low memory, a missing backup, a certificate about to expire.
- **What happened earlier?** Graphs of the last 15 days: visits, errors, response times, memory, disk.
- **What did the program say?** A search over the logs of all containers of the last 14 days.

It is made of 10 extra containers next to the site. They only **read** from the site. The site's own code (Django, React) was not changed.

| Container | Program | Its job |
|---|---|---|
| **prometheus** | Prometheus | Collects numbers every 15 seconds and keeps them 15 days |
| **loki** | Loki | Keeps the logs of all containers for 14 days |
| **alloy** | Grafana Alloy | Reads every container's log and sends it to Loki; checks the site over HTTPS every minute |
| **grafana** | Grafana | The dashboards, the log search, the alert rules and the emails |
| **node-exporter** | node-exporter | Reports the server: CPU, memory, swap, disk, network, and the backup marker |
| **docker-exporter** | **our own** small Python program | Reports each container: running, healthy, restarts, memory, CPU, network |
| **docker-proxy** | docker-socket-proxy | A read-only gatekeeper in front of Docker for Alloy and the docker-exporter |
| **monitoring-db-user** | PostgreSQL's `psql`, runs once | Creates a read-only database user for the monitoring |
| **postgres-exporter** | postgres-exporter | Reports the database |
| **redis-exporter** | redis_exporter | Reports Redis |

**Cost: ₹0.** All of them are free, open-source programs on your own server. About 0.6 GB of memory in use.

---

## 2. Words used in this document

| Word | Simple meaning |
|---|---|
| **Metric** | One number that is measured again and again, e.g. "memory in use". Each measurement has a time |
| **Label** | A name tag on a metric, e.g. `service="backend"`. The same metric exists once per container, told apart by labels |
| **Exporter** | A small program that measures something and shows the numbers on a web page for Prometheus |
| **Scrape** | Prometheus fetching that page. It does this every 15 seconds |
| **Gauge / counter** | A gauge goes up and down (memory). A counter only grows (requests so far); graphs show how fast it grows |
| **PromQL / LogQL** | The question languages of Prometheus and Loki, e.g. `rate(requests[5m])` = requests per second over 5 minutes |
| **Panel / dashboard** | A panel is one graph or number; a dashboard is a page of panels |
| **Alert rule** | A question plus a limit, e.g. "% of errors" above 5. Checked every minute |
| **Contact point** | Where alerts go: here, one email address |
| **Provisioning** | Grafana loads its settings from files at start, so nothing depends on clicks in its web page |
| **Retention** | How long data is kept before it is deleted by itself |
| **Socket** | Docker's control line. Whoever can write to it controls every container, so it is the same as root |
| **SSH tunnel** | A private line from your computer to the server through your SSH login |
| **GOMEMLIMIT** | A setting for programs written in Go: "clean up memory when you get near this size" |

---

## 3. How it fits together

There are two paths. **Numbers** go to Prometheus; **text** (log lines) goes to Loki. Grafana reads both, so you can jump from "errors went up at 21:05" to the log lines of 21:05. Only Grafana sends emails.

| Program | Listens on | Who can reach it |
|---|---|---|
| Caddy's numbers | `web:2021` | Only Prometheus (monitoring network). Never published |
| node-exporter | `9100` | Only Prometheus |
| docker-exporter | `9417` | Only Prometheus |
| postgres-exporter, redis-exporter | `9187`, `9121` | Only Prometheus |
| docker-proxy | `2375` | Only Alloy and the docker-exporter (`docker_api` network) |
| Prometheus | `9090` | Grafana and Alloy |
| Loki | `3100` | Grafana and Alloy |
| Alloy's status page | `12345` | Prometheus |
| **Grafana** | `127.0.0.1:3000` | **Only the server itself.** You reach it through the SSH tunnel |

**Three private networks:**

| Network | Internet? | Who is on it |
|---|---|---|
| `monitoring` | No | All monitoring containers, and `web` (for its numbers) |
| `docker_api` | No | `docker-proxy`, `docker-exporter`, `alloy` |
| `grafana_out` | Yes | Only Grafana, to send the emails |

The exporters for the database and Redis are also on the site's existing `data` network, to reach `db` and `redis`.

---

## 4. The main file: `docker-compose.monitoring.yml`

**Goal:** add the monitoring containers to the site. It is switched on by one line in `.env`: `COMPOSE_FILE=docker-compose.prod.yml:docker-compose.monitoring.yml`. Then `docker compose` and `deploy.sh` always start both files together.

### Safety settings for every monitoring container

```code
 1  # Monitoring of the live site (docs/Monitoring-Plan.md, docs/Server-Guide.md part 12):
 2  #
 3  #   numbers: Caddy, server, containers, database, Redis -> Prometheus -> Grafana -> alert emails
 4  #   logs:    every container's log -> Alloy -> Loki -> Grafana
 5  #
 6  # Switched on in .env, together with the site:
 7  #   COMPOSE_FILE=docker-compose.prod.yml:docker-compose.monitoring.yml
 8  # Nothing here can be reached from the internet. Grafana listens on the server itself only
 9  # (127.0.0.1:3000): open it from your computer through an SSH tunnel.
10
11  x-monitoring: &monitoring
12    restart: unless-stopped
13    security_opt: ["no-new-privileges:true"]
14    cap_drop: [ALL]
15    read_only: true
16    logging:
17      driver: json-file
18      options: { max-size: 10m, max-file: "3" }
```

| Lines | What it does | Why |
|---|---|---|
| 1-9 | The note at the top: the two paths, how it is switched on, and that nothing is reachable from the internet | Read first |
| 11 | `x-monitoring: &monitoring` makes a reusable block of settings named "monitoring". Every monitoring container takes it with `<<: *monitoring` | Safety settings written once; no container can forget them |
| 12 | `restart: unless-stopped`: after a crash or a server restart, Docker starts the container again | Monitoring keeps running without you |
| 13 | `no-new-privileges`: a program inside can never gain more rights than it started with | Blocks a common trick after a break-in |
| 14 | `cap_drop: [ALL]`: removes all special Linux rights (changing the network, reading other users' files, …) | The monitoring only reads and answers on its port |
| 15 | `read_only: true`: the container's own files can't be changed. Only its data volume and small temporary folders can be written | Nothing can be planted inside |
| 16-18 | Each container's own log is at most 3 files of 10 MB | Logs can never fill the disk |

### The web container, and Prometheus

```code
20  services:
21    # The site's front door also reports its request numbers, on port 2021 (frontend/Caddyfile).
22    web:
23      networks: [front, monitoring]
24
25    # Stores the numbers: 15 days, at most 3 GB.
26    prometheus:
27      <<: *monitoring
28      image: prom/prometheus:v3.17.0
29      command:
30        - --config.file=/etc/prometheus/prometheus.yml
31        - --storage.tsdb.path=/prometheus
32        - --storage.tsdb.retention.time=15d
33        - --storage.tsdb.retention.size=3GB
34        - --web.enable-remote-write-receiver     # Alloy sends the HTTPS check results here
35      environment:
36        GOMEMLIMIT: 250MiB                       # tidies its memory before reaching mem_limit
37      volumes:
38        - ./monitoring/prometheus/prometheus.yml:/etc/prometheus/prometheus.yml:ro
39        - prometheus_data:/prometheus
40      networks: [monitoring]
41      mem_limit: 300m
```

| Lines | What it does | Why |
|---|---|---|
| 20 | Starts the list of containers | |
| 22-23 | Adds the existing `web` container to the `monitoring` network too. Its other settings stay as in `docker-compose.prod.yml` | Prometheus can then read Caddy's numbers on port 2021 |
| 26-28 | Prometheus, with the safety block, from the official image, version 3.17.0 | A fixed version: it only changes when we choose |
| 29-31 | The command line: where its settings file is and where it stores the numbers | |
| 32-33 | Keeps numbers 15 days and never more than 3 GB; whichever comes first, the oldest are deleted | The disk can't fill up |
| 34 | Lets Alloy send numbers in (the HTTPS check results) | Normally Prometheus only fetches |
| 35-36 | GOMEMLIMIT: clean up memory near 250 MB | Stays under its hard limit of 300 MB instead of being stopped |
| 37-38 | Our settings file, read-only (`:ro`) | |
| 39 | The volume `prometheus_data` keeps the numbers when the container is replaced | Updates don't lose the history |
| 40 | Only on the `monitoring` network | No internet, no database |
| 41 | Hard memory limit 300 MB | Can never take memory from the site |

### Loki and Alloy

```code
43    # Stores the logs: 14 days.
44    loki:
45      <<: *monitoring
46      image: grafana/loki:3.7.11
47      command: ["-config.file=/etc/loki/loki.yaml"]
48      environment:
49        GOMEMLIMIT: 220MiB
50      volumes:
51        - ./monitoring/loki/loki.yaml:/etc/loki/loki.yaml:ro
52        - loki_data:/loki
53      tmpfs: ["/tmp:size=64m"]
54      networks: [monitoring]
55      mem_limit: 256m
56
57    # Reads every container's log and passes it to Loki; checks the site over HTTPS every minute.
58    alloy:
59      <<: *monitoring
60      image: grafana/alloy:v1.23.0
61      user: "473:473"                            # the image's own "alloy" user, not root
62      command:
63        - run
64        - --server.http.listen-addr=0.0.0.0:12345
65        - --storage.path=/var/lib/alloy/data
66        - --disable-reporting
67        - /etc/alloy/config.alloy
68      environment:
69        GOMEMLIMIT: 150MiB                       # tidies its memory before reaching mem_limit
70        SITE_DOMAIN: ${SITE_DOMAIN:?set SITE_DOMAIN in .env}
71        PROBE_INSECURE: ${PROBE_INSECURE:-false}   # "true" only for tests without a real certificate
72      volumes:
73        - ./monitoring/alloy/config.alloy:/etc/alloy/config.alloy:ro
74        - alloy_data:/var/lib/alloy/data         # remembers how far it has read each log
75      tmpfs: ["/tmp:size=32m"]
76      networks: [monitoring, docker_api]
77      mem_limit: 200m                          # used about 115 MB in the test
78      depends_on: [loki, prometheus, docker-proxy]
```

| Lines | What it does | Why |
|---|---|---|
| 44-47 | Loki 3.7.11 with its settings file | |
| 48-49 | GOMEMLIMIT: clean up memory near 220 MB | Its hard limit is 256 MB |
| 50-52 | The settings file (read-only) and the volume `loki_data` with the logs | |
| 53 | A 64 MB temporary folder in memory (`tmpfs`) | The container itself is read-only |
| 54-55 | Only on `monitoring`; limit 256 MB | |
| 58-60 | Alloy 1.23.0 | |
| 61 | Runs as the image's own user number 473 ("alloy"), not root | Fewer rights. It also fixed a "permission denied" found in the test |
| 62-63 | `run` = start | |
| 64 | Alloy's status page on port 12345 | Prometheus reads Alloy's health there |
| 65 | Where it remembers how far it has read each log | |
| 66 | No usage reports to Grafana Labs | Nothing is sent outside |
| 67 | Its settings file | |
| 68-69 | GOMEMLIMIT: clean up memory near 150 MB | Its hard limit is 200 MB: room for short peaks |
| 70 | `SITE_DOMAIN` from `.env`: the HTTPS check asks for this name. `:?` stops the start with a message if it is empty | A forgotten setting is noticed at once |
| 71 | `PROBE_INSECURE`: `false` unless set. Only the WSL test sets `true`, because a local test certificate isn't trusted | The live site always checks the certificate |
| 72-74 | The settings file, and the volume `alloy_data` | After a restart it continues where it stopped: no log line lost or doubled |
| 75 | A 32 MB temporary folder | |
| 76 | `monitoring` (to reach Loki, Prometheus and web) and `docker_api` (to reach the proxy) | |
| 77 | Limit 200 MB; it used about 115 MB in the test | |
| 78 | Starts after Loki, Prometheus and the proxy | |

### Grafana

```code
 80    # Dashboards, log search and the alert emails.
 81    grafana:
 82      <<: *monitoring
 83      image: grafana/grafana:13.4.1
 84      ports: ["127.0.0.1:3000:3000"]           # this server only: reached through SSH
 85      environment:
 86        GOMEMLIMIT: 250MiB                       # tidies its memory before reaching mem_limit
 87        GF_SECURITY_ADMIN_USER: admin
 88        GF_SECURITY_ADMIN_PASSWORD: ${GRAFANA_ADMIN_PASSWORD:?set GRAFANA_ADMIN_PASSWORD in .env}
 89        GF_SECURITY_DISABLE_GRAVATAR: "true"
 90        GF_SECURITY_COOKIE_SAMESITE: strict
 91        GF_USERS_ALLOW_SIGN_UP: "false"
 92        GF_AUTH_ANONYMOUS_ENABLED: "false"
 93        GF_SERVER_ROOT_URL: http://localhost:3000
 94        # No calls home and no plugin downloads.
 95        GF_ANALYTICS_REPORTING_ENABLED: "false"
 96        GF_ANALYTICS_CHECK_FOR_UPDATES: "false"
 97        GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES: "false"
 98        GF_NEWS_NEWS_FEED_ENABLED: "false"
 99        GF_PLUGINS_PREINSTALL_DISABLED: "true"
100        # Alert emails (Gmail by default: smtp.gmail.com:587 and an app password).
101        GF_SMTP_ENABLED: "true"
102        GF_SMTP_HOST: ${SMTP_HOST:-smtp.gmail.com:587}
103        GF_SMTP_USER: ${SMTP_USER:?set SMTP_USER in .env}
104        GF_SMTP_PASSWORD: ${SMTP_PASSWORD:?set SMTP_PASSWORD in .env}
105        GF_SMTP_FROM_ADDRESS: ${SMTP_FROM:-${SMTP_USER}}
106        GF_SMTP_FROM_NAME: Krushisetu alerts
107        GF_SMTP_STARTTLS_POLICY: ${SMTP_STARTTLS:-MandatoryStartTLS}
108        ALERT_EMAIL_TO: ${ALERT_EMAIL_TO:?set ALERT_EMAIL_TO in .env}   # used in alerting/contact-points.yaml
109      volumes:
110        - ./monitoring/grafana/provisioning:/etc/grafana/provisioning:ro
111        - ./monitoring/grafana/dashboards:/etc/grafana/dashboards:ro
112        - grafana_data:/var/lib/grafana
113      tmpfs: ["/tmp:size=64m"]
114      networks: [monitoring, grafana_out]       # grafana_out: to send the emails
115      mem_limit: 384m                          # used about 215 MB in the test
116      depends_on: [prometheus, loki]
```

| Lines | What it does | Why |
|---|---|---|
| 81-83 | Grafana 13.4.1 | |
| 84 | Publishes port 3000 **only on 127.0.0.1**, the server itself | Not reachable from the internet, even if the firewall were off. You use the SSH tunnel |
| 85-86 | GOMEMLIMIT: clean up memory near 250 MB | Its hard limit is 384 MB: room for short peaks |
| 87-88 | Login name `admin`; the password from `.env` (refuses to start if empty) | |
| 89 | No Gravatar pictures | They would load from an outside site |
| 90 | The login cookie is only sent from Grafana's own pages (`SameSite strict`) | Blocks tricks from other sites |
| 91-92 | Nobody can sign up; no viewing without a login | |
| 93 | The address used in links inside the emails: `http://localhost:3000` | It works through the SSH tunnel |
| 95-99 | No usage reports, update checks, news feed or automatic plugin downloads | Grafana never contacts anything outside, except the mail server |
| 101 | Email on | |
| 102 | The mail server: `SMTP_HOST` from `.env`; Gmail (`smtp.gmail.com:587`) when empty | |
| 103-104 | The sending account and its app password, from `.env`; required | |
| 105 | Sender address: `SMTP_FROM`, or the same as `SMTP_USER` | |
| 106 | The sender name shown in your inbox: "Krushisetu alerts" | |
| 107 | Encryption is required (`MandatoryStartTLS`); without it Grafana refuses to send | The password never travels unencrypted |
| 108 | The receiving address from `.env`, passed to the email settings file (`contact-points.yaml`) | |
| 109-110 | `volumes:` The provisioning folder: data sources, dashboard folder, alert rules, email settings. Read-only | Everything comes from files in Git |
| 111 | The 6 dashboard files, read-only | |
| 112 | The volume `grafana_data`: Grafana's own small database (alert states, logins) | |
| 113 | A 64 MB temporary folder | |
| 114 | `monitoring`, and `grafana_out`: the only monitoring network with internet | To reach Gmail |
| 115-116 | Limit 384 MB (it used about 215 MB in the test); starts after Prometheus and Loki | |

### node-exporter and our docker-exporter

```code
118    # The server: CPU, memory, disk; and the backup marker that deploy/backup.sh writes.
119    node-exporter:
120      <<: *monitoring
121      image: prom/node-exporter:v1.13.1
122      command:
123        - --path.rootfs=/host
124        - --collector.textfile.directory=/textfile
125        - --collector.filesystem.mount-points-exclude=^/(dev|proc|run|sys|var/lib/docker/.+)($$|/)
126      pid: host
127      volumes:
128        - /:/host:ro
129        - ./backups/metrics:/textfile:ro
130      networks: [monitoring]
131      mem_limit: 50m
132
133    # Each container of the site: running, healthy, restarts, memory, CPU, network
134    # (monitoring/docker-exporter/exporter.py, our own: standard Python, no extra packages).
135    docker-exporter:
136      <<: *monitoring
137      image: python:3.15-slim
138      user: "65534:65534"                        # "nobody"
139      command: ["python", "/app/exporter.py"]
140      environment:
141        PYTHONDONTWRITEBYTECODE: "1"
142        COMPOSE_PROJECT: ${COMPOSE_PROJECT_NAME:-krushisetu}
143      volumes:
144        - ./monitoring/docker-exporter/exporter.py:/app/exporter.py:ro
145      networks: [monitoring, docker_api]
146      mem_limit: 50m
147      depends_on: [docker-proxy]
```

| Lines | What it does | Why |
|---|---|---|
| 119-121 | node-exporter 1.13.1 | |
| 122-123 | The server's own files are at `/host` inside the container; read the figures there | It measures the server, not the container |
| 124 | Also reads every `*.prom` file in `/textfile`: the backup marker | For the "Backup missing" alert |
| 125 | Ignores system and Docker internal folders when measuring disks. (`$$` is written because Compose gives `$` a special meaning) | "Disk in use" then means the real disk |
| 126 | `pid: host`: sees the server's processes | For the load and process figures; read-only |
| 127-128 | `volumes:` the whole server disk, read-only | |
| 129 | The folder `backups/metrics`, read-only | Where `backup.sh` writes the marker |
| 130-131 | Only on `monitoring`; limit 50 MB | |
| 135-137 | Our docker-exporter runs in the official `python:3.15-slim` image | Nothing to build or install |
| 138 | Runs as the user "nobody" (65534) | The fewest rights possible |
| 139 | Runs `/app/exporter.py` (section 8) | |
| 140-141 | `environment:` Python writes no cache files | The container is read-only |
| 142 | Which Compose project to report: `krushisetu`, unless `COMPOSE_PROJECT_NAME` is set | Only the site's own containers |
| 143-144 | `volumes:` our program, read-only | |
| 145-147 | `monitoring` and `docker_api`; limit 50 MB; starts after the proxy | |

### The read-only Docker gatekeeper

```code
149    # Lets the docker-exporter and Alloy READ the list of containers and their logs. Everything else
150    # (starting, stopping, changing anything) is refused: they never get Docker's own socket.
151    docker-proxy:
152      <<: *monitoring
153      image: tecnativa/docker-socket-proxy:v0.5.0
154      environment:
155        CONTAINERS: 1
156        NETWORKS: 1
157        VERSION: 1
158        EVENTS: 1
159        POST: 0
160      volumes:
161        - /var/run/docker.sock:/var/run/docker.sock:ro
162      tmpfs: ["/run:size=8m", "/tmp:size=8m", "/var/lib/haproxy:size=8m"]
163      networks: [docker_api]
164      mem_limit: 48m                           # used about 28 MB in the test
```

| Lines | What it does | Why |
|---|---|---|
| 151-153 | docker-socket-proxy 0.5.0 (a small HAProxy) | |
| 154-155 | `environment:` `CONTAINERS: 1` allows reading the container list, details, stats and logs | What Alloy and the docker-exporter need |
| 156 | `NETWORKS: 1`: allows reading the networks | Alloy's container search asks for them |
| 157-158 | `VERSION`, `EVENTS`: allows reading Docker's version and its event stream | |
| 159 | `POST: 0`: every request that would **change** something (start, stop, create, delete, run a command) is refused | Reading only |
| 160-161 | `volumes:` Docker's socket, mounted read-only. This is the **only** container that touches it | |
| 162 | Three small temporary folders that HAProxy needs | The container is read-only |
| 163 | Only on `docker_api` | Just Alloy and the docker-exporter can reach it, and it has no internet |
| 164 | Limit 48 MB (it used about 28 MB) | |

**Honest limit:** "reading container details" includes each container's settings, and those contain its passwords from `.env`. So the gatekeeper protects against *changes*, not against *reading*. That is why only two of our own containers can reach it.

### The database user, the database and Redis exporters, networks and volumes

```code
166    # Creates or updates the read-only database user "monitoring", then stops.
167    monitoring-db-user:
168      <<: *monitoring
169      image: postgres:18-trixie
170      restart: "no"
171      command: ["bash", "/create-user.sh"]
172      environment:
173        PGHOST: db
174        PGUSER: postgres
175        PGPASSWORD: ${POSTGRES_ADMIN_PASSWORD:?set POSTGRES_ADMIN_PASSWORD in .env}
176        PGDATABASE: postgres
177        DB_NAME: ${DB_NAME:-krushisetu}
178        MONITORING_DB_PASSWORD: ${MONITORING_DB_PASSWORD:?set MONITORING_DB_PASSWORD in .env}
179      volumes:
180        - ./monitoring/postgres/create-user.sh:/create-user.sh:ro
181      networks: [data]
182      mem_limit: 64m
183      depends_on:
184        db: { condition: service_healthy }
185
186    # The database: connections, size, transactions (as the read-only user).
187    postgres-exporter:
188      <<: *monitoring
189      image: prometheuscommunity/postgres-exporter:v0.21.1
190      environment:
191        DATA_SOURCE_URI: db:5432/${DB_NAME:-krushisetu}?sslmode=disable
192        DATA_SOURCE_USER: monitoring
193        DATA_SOURCE_PASS: ${MONITORING_DB_PASSWORD}
194      networks: [monitoring, data]
195      mem_limit: 50m
196      depends_on:
197        monitoring-db-user: { condition: service_completed_successfully }
198
199    # Redis: memory, keys, clients.
200    redis-exporter:
201      <<: *monitoring
202      image: oliver006/redis_exporter:v1.100.0
203      environment:
204        REDIS_ADDR: redis://redis:6379
205      networks: [monitoring, data]
206      mem_limit: 50m
207      depends_on:
208        redis: { condition: service_healthy }
209
210  networks:
211    monitoring:
212      internal: true      # no internet: monitoring only talks to itself and the site
213    docker_api:
214      internal: true      # only the Docker proxy, the docker-exporter and Alloy
215    grafana_out:          # Grafana's way out, to send the alert emails
216
217  volumes:
218    prometheus_data:
219    loki_data:
220    alloy_data:
221    grafana_data:
```

| Lines | What it does | Why |
|---|---|---|
| 167-169 | `monitoring-db-user` uses the official PostgreSQL 18 image, only for its `psql` tool | |
| 170 | `restart: "no"`: runs once and stops | |
| 171 | Runs our script (section 9) | |
| 172-176 | `environment:` connects to `db` as the admin user `postgres` with `POSTGRES_ADMIN_PASSWORD` | Only the admin can create users |
| 177 | The site's database name | |
| 178 | The new user's password, from `.env` | |
| 179-180 | `volumes:` the script, read-only | |
| 181-182 | Only on the `data` network (where the database is); limit 64 MB | |
| 183-184 | Waits until the database is healthy | |
| 187-189 | postgres-exporter 0.21.1 | |
| 190-191 | `environment:` which database: `db:5432/krushisetu`. `sslmode=disable` because the traffic stays on the private network | |
| 192-193 | Logs in as the read-only user `monitoring` | It can't change data |
| 194-195 | `monitoring` (Prometheus asks it) and `data` (it reaches the database); limit 50 MB | |
| 196-197 | Starts only after `monitoring-db-user` finished without an error | The user exists before it logs in |
| 200-202 | redis_exporter 1.100.0 | |
| 203-204 | `environment:` where Redis is | |
| 205-208 | `monitoring` and `data`; limit 50 MB; starts after Redis is healthy | |
| 210-212 | The `monitoring` network is `internal`: no internet at all | |
| 213-214 | `docker_api` is internal too | |
| 215 | `grafana_out`: a normal network with internet. Only Grafana is on it | For the emails |
| 217-221 | The four volumes: numbers, logs, Alloy's reading positions, Grafana's database | They survive updates. `docker compose down -v` would delete them |

---

## 5. What Prometheus collects: `monitoring/prometheus/prometheus.yml`

**Goal:** the list of pages Prometheus fetches numbers from, and how often.

```code
 1  # What Prometheus collects (docker-compose.monitoring.yml). Every 15 seconds it asks each of these
 2  # for its numbers. The HTTPS check results arrive from Alloy instead (monitoring/alloy/config.alloy).
 3  global:
 4    scrape_interval: 15s
 5    scrape_timeout: 10s
 6
 7  scrape_configs:
 8    - job_name: caddy             # requests, answers and response times of the site
 9      static_configs: [{ targets: ["web:2021"] }]
10    - job_name: node              # the server: CPU, memory, disk, the backup marker
11      static_configs: [{ targets: ["node-exporter:9100"] }]
12    - job_name: containers        # each container (monitoring/docker-exporter/exporter.py)
13      scrape_interval: 30s
14      static_configs: [{ targets: ["docker-exporter:9417"] }]
15    - job_name: postgres
16      static_configs: [{ targets: ["postgres-exporter:9187"] }]
17    - job_name: redis
18      static_configs: [{ targets: ["redis-exporter:9121"] }]
19    - job_name: prometheus        # the monitoring itself
20      static_configs: [{ targets: ["localhost:9090"] }]
21    - job_name: loki
22      static_configs: [{ targets: ["loki:3100"] }]
23    - job_name: alloy
24      static_configs: [{ targets: ["alloy:12345"] }]
```

| Lines | What it does | Why |
|---|---|---|
| 3-5 | Every 15 seconds it asks each target for its numbers, and gives up after 10 seconds | Fine enough to see short problems, light on the server |
| 7 | The list of targets. Each one is a "job" | |
| 8-9 | `caddy`: the web container's numbers on port 2021: requests, answers (200, 404, 500…), response times, per site name | The Site dashboard and the "Many server errors" alert |
| 10-11 | `node`: the server's numbers | Server dashboard; disk, memory, swap and backup alerts |
| 12-14 | `containers`: our docker-exporter, every 30 seconds | Asking Docker takes about 0.4 s; more often isn't needed |
| 15-16 | `postgres`: the database | |
| 17-18 | `redis` | |
| 19-24 | Prometheus, Loki and Alloy themselves | The monitoring watches itself too |

For every job Prometheus also records `up`: 1 if the page answered, 0 if not. The alert "Monitoring source not reporting" uses it.

---

## 6. Where the logs are kept: `monitoring/loki/loki.yaml`

**Goal:** Loki stores the logs on the server's disk for 14 days, using little memory.

```code
 1  # Loki keeps the logs of all containers for 14 days, on this server's disk
 2  # (docker-compose.monitoring.yml). One process, no login: only Alloy and Grafana can reach it.
 3  auth_enabled: false
 4
 5  server:
 6    http_listen_port: 3100
 7    log_level: warn
 8
 9  common:
10    path_prefix: /loki
11    replication_factor: 1
12    ring:
13      kvstore:
14        store: inmemory
15    storage:
16      filesystem:
17        chunks_directory: /loki/chunks
18        rules_directory: /loki/rules
19
20  schema_config:
21    configs:
22      - from: 2026-01-01
23        store: tsdb
24        object_store: filesystem
25        schema: v13
26        index:
27          prefix: index_
28          period: 24h
29
30  limits_config:
31    retention_period: 336h          # 14 days
32    reject_old_samples: true
33    reject_old_samples_max_age: 168h
34    ingestion_rate_mb: 4
35    ingestion_burst_size_mb: 8
36    max_query_series: 1000
37
38  compactor:
39    working_directory: /loki/compactor
40    retention_enabled: true         # actually deletes logs older than retention_period
41    delete_request_store: filesystem
42    retention_delete_delay: 2h
43
44  # Small caches: this server has little memory to spare.
45  query_range:
46    results_cache:
47      cache:
48        embedded_cache:
49          enabled: true
50          max_size_mb: 32
51
52  ruler:
53    enable_api: false
54
55  analytics:
56    reporting_enabled: false
```

| Lines | What it does | Why |
|---|---|---|
| 3 | No login | Loki is only on the internal network; only Alloy and Grafana reach it |
| 5-7 | Port 3100; writes only warnings to its own log | Its log stays small |
| 9-11 | Data under `/loki`; one copy | One server, so no copies on other machines |
| 12-14 | Its internal coordination is kept in memory | One single process |
| 15-18 | Stored on the disk: `chunks` (the log text) and `rules` | |
| 20-28 | How the data is laid out: from 1 January 2026, the current format (`tsdb`, `v13`), one index file per day | One file per day makes deleting old days simple |
| 30-31 | Keep logs 14 days (336 hours) | |
| 32-33 | Refuse lines older than 7 days | e.g. old logs re-read after a long stop |
| 34-35 | At most 4 MB of logs per second, bursts of 8 MB | A runaway program can't flood Loki |
| 36 | A search returns at most 1000 different streams | Protects the memory |
| 38-42 | The compactor merges small files and **deletes logs older than 14 days**, with 2 hours' safety delay | Without `retention_enabled` nothing would be deleted |
| 45-50 | A 32 MB cache of search results | Repeated searches are faster |
| 52-53 | Loki's own alert rules are off | Grafana does all alerts |
| 55-56 | No usage reports | Nothing is sent outside |

---

## 7. Logs and the HTTPS check: `monitoring/alloy/config.alloy`

**Goal:** Alloy does two jobs: it passes every container's log to Loki, and it checks every minute that the site answers over HTTPS. The file is written in Alloy's own language: blocks with a type and a name, connected to each other.

### Job 1: the logs

```code
 1  // Grafana Alloy (docker-compose.monitoring.yml) does two jobs:
 2  //   1. reads the log of every container and sends it to Loki, labelled with the service name;
 3  //   2. checks every minute that the site answers over HTTPS, and sends the result to Prometheus.
 4
 5  // ---- 1. Logs ----------------------------------------------------------------------------
 6
 7  // The containers, from the read-only Docker proxy (it refuses any change).
 8  discovery.docker "containers" {
 9    host             = "tcp://docker-proxy:2375"
10    refresh_interval = "15s"
11  }
12
13  // Labels for each log line: service (web, backend, db, ...) and the container's name.
14  discovery.relabel "containers" {
15    targets = []
16
17    rule {
18      source_labels = ["__meta_docker_container_label_com_docker_compose_service"]
19      target_label  = "service"
20    }
21    rule {
22      source_labels = ["__meta_docker_container_name"]
23      regex         = "/(.*)"
24      target_label  = "container"
25    }
26  }
27
28  loki.source.docker "containers" {
29    host          = "tcp://docker-proxy:2375"
30    targets       = discovery.docker.containers.targets
31    relabel_rules = discovery.relabel.containers.rules
32    forward_to    = [loki.write.loki.receiver]
33  }
34
35  loki.write "loki" {
36    endpoint {
37      url = "http://loki:3100/loki/api/v1/push"
38    }
39  }
```

| Lines | What it does | Why |
|---|---|---|
| 1-5 | Notes: the two jobs | |
| 7-11 | `discovery.docker`: every 15 seconds asks the read-only proxy for the list of containers | A new or replaced container is found by itself |
| 13-15 | `discovery.relabel`: the rules that give each log line its labels. `targets = []` because only its rules are used (line 31) | |
| 17-20 | Label `service` = the container's Compose service name (web, backend, db…) | In Grafana you pick "backend" and see its log |
| 21-25 | Label `container` = the container's name, without the leading `/` | Tells two copies of a service apart |
| 28-29 | `loki.source.docker`: reads the logs through the proxy | |
| 30 | Of the containers found in lines 8-11 | |
| 31 | With the labels from lines 14-26 | |
| 32 | And sends the lines to the writer below | |
| 35-39 | `loki.write`: sends the lines to Loki | |

### Job 2: the HTTPS check

```code
41  // ---- 2. HTTPS check -----------------------------------------------------------------------
42
43  // Asks the web container directly for /api/health/, as a visitor would: with the site's name, over
44  // HTTPS, checking the certificate. (The check from outside, through DNS and the firewall, is
45  // UptimeRobot's job.) /api/health/ also checks the database and Redis.
46  prometheus.exporter.blackbox "site" {
47    config = string.format(`
48  modules:
49    site:
50      prober: http
51      timeout: 10s
52      http:
53        method: GET
54        headers:
55          Host: "%s"
56        valid_status_codes: [200]
57        fail_if_not_ssl: true
58        tls_config:
59          server_name: "%s"
60          insecure_skip_verify: %s
61  `, sys.env("SITE_DOMAIN"), sys.env("SITE_DOMAIN"), coalesce(sys.env("PROBE_INSECURE"), "false"))
62
63    target {
64      name    = "site"
65      address = "https://web:8443/api/health/"
66      module  = "site"
67    }
68  }
69
70  prometheus.scrape "site_check" {
71    targets         = prometheus.exporter.blackbox.site.targets
72    scrape_interval = "60s"
73    scrape_timeout  = "15s"
74    forward_to      = [prometheus.remote_write.prometheus.receiver]
75  }
76
77  prometheus.remote_write "prometheus" {
78    endpoint {
79      url = "http://prometheus:9090/api/v1/write"
80    }
81  }
```

| Lines | What it does | Why |
|---|---|---|
| 41-45 | Notes: it asks the web container directly, like a visitor would. The check from outside (through DNS and the firewall) is UptimeRobot's job | |
| 46 | A built-in "blackbox" checker named `site` | |
| 47 | Its settings, as text. `string.format` puts the three values of line 61 in place of each `%s` | |
| 48-51 | A check named `site`: an HTTP request, at most 10 seconds | |
| 52-55 | A GET request with the `Host` header set to your domain | Caddy answers it like a real visit |
| 56 | Only the answer 200 counts as success | |
| 57 | It must be HTTPS | |
| 58-59 | The certificate must be valid for your domain | Also gives the certificate's end date |
| 60 | Skip the certificate check only when `PROBE_INSECURE` is `true` (the WSL test) | |
| 61 | The three values: the domain, the domain again, and `PROBE_INSECURE` (or `false`) | |
| 63-67 | What to check: `https://web:8443/api/health/` on the web container | `/api/health/` also checks the database and Redis |
| 70-75 | Run the check every 60 seconds (at most 15 s) and pass the results on | |
| 77-81 | Send the results to Prometheus | Line 34 of the compose file allows this |

The results are three numbers: `probe_success` (1 = fine), `probe_duration_seconds` (how long it took) and `probe_ssl_earliest_cert_expiry` (when the certificate ends). The alerts "Site down" and "Certificate expiring" use them.

---

## 8. Our own container reporter: `monitoring/docker-exporter/exporter.py`

**Goal:** report each container of the site to Prometheus: running, healthy, restarts, memory, CPU, network.

**Why our own program:** the usual tool, cAdvisor, needs Docker's full control socket with the Docker version on the server, and that equals root access. This program needs only the read-only gatekeeper. It uses only Python's standard library: no packages to install.

**How it works:** every 15 seconds it asks Docker about all containers of the site, in the background, and keeps the result. When Prometheus asks, it gets the last result at once. So even when the server is overloaded and Docker answers slowly, Prometheus never waits and never times out. (The test found exactly this: with a slow Docker, the first version failed completely.)

### Settings and the request to Docker

```code
 1  """Container numbers for Prometheus (docker-compose.monitoring.yml, "docker-exporter").
 2
 3  Asks Docker, through the read-only proxy, about each container of the site and answers on
 4  port 9417 at /metrics: running or not, healthy or not, restarts, memory, CPU and network.
 5
 6  cAdvisor would be the usual tool, but with Docker 29's image store it needs containerd's socket,
 7  which can start and stop any container. This needs only the read-only proxy. Standard library only.
 8  """
 9  import http.client
10  import json
11  import os
12  import threading
13  import time
14  import urllib.parse
15  from concurrent.futures import ThreadPoolExecutor
16  from datetime import datetime, timezone
17  from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
18
19  PROXY = os.environ.get('DOCKER_PROXY', 'docker-proxy:2375')
20  PROJECT = os.environ.get('COMPOSE_PROJECT', 'krushisetu')     # only the site's own containers
21  PREFIX = 'krushisetu_container_'
22  EVERY = 15          # seconds between two rounds of questions to Docker
23  KEEP = 90           # if Docker stops answering, the last numbers are shown this long
24
25
26  def docker(path):
27      """One GET request to Docker (through the proxy); the answer as JSON."""
28      host, port = PROXY.split(':')
29      conn = http.client.HTTPConnection(host, int(port), timeout=10)
30      try:
31          conn.request('GET', path)
32          resp = conn.getresponse()
33          body = resp.read()
34          if resp.status != 200:
35              raise RuntimeError(f'GET {path}: HTTP {resp.status}')
36          return json.loads(body)
37      finally:
38          conn.close()
39
40
41  def seconds(timestamp):
42      """Docker's "2026-12-23T07:29:02.123456789Z" as Unix seconds (0 if never)."""
43      if not timestamp or timestamp.startswith('0001'):
44          return 0
45      return datetime.strptime(timestamp[:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=timezone.utc).timestamp()
```

| Lines | What it does | Why |
|---|---|---|
| 1-8 | The description at the top: what it does and why cAdvisor isn't used | |
| 9-17 | Parts of Python's standard library: web requests, JSON, threads, times, a small web server | No extra packages |
| 19 | Where the proxy is: `docker-proxy:2375` | |
| 20 | Which project's containers to report (from line 142 of the compose file) | Only the site's own |
| 21 | Every metric name starts with `krushisetu_container_` | Easy to find in Grafana |
| 22 | Asks Docker every 15 seconds | Prometheus reads every 30 seconds, so the numbers are always fresh |
| 23 | If Docker stops answering, the last numbers are still shown for 90 seconds, then dropped | A short hiccup sends no false alarm; a long one isn't hidden |
| 26-27 | `docker(path)`: one request to Docker, through the proxy | |
| 28-29 | Connect, with a 10-second limit | A hanging Docker can't block it forever |
| 30-33 | Send the GET request and read the answer | GET only: the proxy would refuse anything else anyway |
| 34-35 | Any answer except 200 is an error | |
| 36 | Turns the JSON answer into Python data | |
| 37-38 | Always closes the connection | |
| 41-45 | `seconds()`: turns Docker's time text into seconds since 1970; "0001-…" means "never started" | |

### The numbers of one container

```code
48  def container_lines(summary):
49      """The metric lines of one container."""
50      labels = 'service="{}",container="{}"'.format(
51          summary['Labels'].get('com.docker.compose.service', ''), summary['Names'][0].lstrip('/'))
52      try:
53          info = docker(f"/containers/{summary['Id']}/json")
54      except Exception as error:                   # slow or gone: still say whether it runs
55          print(f'error: {labels}: {error}', flush=True)
56          return [f'{PREFIX}running{{{labels}}} {int(summary["State"] == "running")}']
57      state = info['State']
58      running = state['Status'] == 'running'
59      lines = [
60          f'{PREFIX}running{{{labels}}} {int(running)}',
61          f'{PREFIX}restarts_total{{{labels}}} {info["RestartCount"]}',
62          f'{PREFIX}started_timestamp_seconds{{{labels}}} {seconds(state.get("StartedAt"))}',
63          f'{PREFIX}exit_code{{{labels}}} {state.get("ExitCode", 0)}',
64      ]
65      health = (state.get('Health') or {}).get('Status')
66      if health:                                   # only containers that have a health check
67          lines.append(f'{PREFIX}healthy{{{labels}}} {int(health == "healthy")}')
68          lines.append(f'{PREFIX}unhealthy{{{labels}}} {int(health == "unhealthy")}')
69      if running:
70          try:
71              stats = docker(f"/containers/{summary['Id']}/stats?stream=false&one-shot=true")
72          except Exception as error:               # the lines above still count
73              print(f'error: {labels}: {error}', flush=True)
74              return lines
75          memory = stats.get('memory_stats') or {}
76          # Like "docker stats": without the file cache the kernel can drop at any time.
77          used = memory.get('usage', 0) - (memory.get('stats') or {}).get('inactive_file', 0)
78          networks = (stats.get('networks') or {}).values()
79          lines += [
80              f'{PREFIX}memory_bytes{{{labels}}} {max(used, 0)}',
81              f'{PREFIX}memory_limit_bytes{{{labels}}} {memory.get("limit", 0)}',
82              f'{PREFIX}cpu_seconds_total{{{labels}}} {stats["cpu_stats"]["cpu_usage"]["total_usage"] / 1e9}',
83              f'{PREFIX}network_receive_bytes_total{{{labels}}} {sum(n.get("rx_bytes", 0) for n in networks)}',
84              f'{PREFIX}network_transmit_bytes_total{{{labels}}} {sum(n.get("tx_bytes", 0) for n in networks)}',
85          ]
86      return lines
```

| Lines | What it does | Why |
|---|---|---|
| 48-49 | For one container: | |
| 50-51 | Its labels: `service` (Compose name) and `container` (full name), taken from the list Docker already gave | |
| 52-53 | Asks Docker for its details | |
| 54-56 | If that is slow or fails: writes the error to the log, and still reports whether it runs (from the list) | One slow container can't make the others disappear |
| 57-58 | Its state, and whether it is running | |
| 59-64 | Four lines: running (1/0), restarts so far, when it last started, the exit code of its last stop | "Container stopped" and "Container restarting" use these |
| 65-68 | Only for containers with a health check: healthy (1/0) and unhealthy (1/0) | "Container unhealthy" uses this. A container without a check gets no line, not a false 0 |
| 69-71 | If it runs: one snapshot of its usage (`one-shot=true` = quick) | |
| 72-74 | If that fails: the four lines above still count | |
| 75-77 | Memory the same way `docker stats` shows it: total minus file cache the system can free at any time | The numbers match what you'd see by hand |
| 78 | All its networks | |
| 79-85 | Five lines: memory, memory limit, CPU time in seconds (Docker gives nanoseconds, so ÷ 10⁹), bytes received, bytes sent | |
| 86 | Gives the lines back | |

### Collecting in the background

```code
 89  HELP = {
 90      'running': ('gauge', '1 while the container runs.'),
 91      'restarts_total': ('counter', 'Times Docker restarted the container by itself.'),
 92      'started_timestamp_seconds': ('gauge', 'When the container last started.'),
 93      'exit_code': ('gauge', 'Exit code of the last stop.'),
 94      'healthy': ('gauge', '1 while the health check passes.'),
 95      'unhealthy': ('gauge', '1 while the health check fails.'),
 96      'memory_bytes': ('gauge', 'Memory in use (as docker stats shows it).'),
 97      'memory_limit_bytes': ('gauge', 'The memory limit (mem_limit).'),
 98      'cpu_seconds_total': ('counter', 'CPU time used.'),
 99      'network_receive_bytes_total': ('counter', 'Bytes received.'),
100      'network_transmit_bytes_total': ('counter', 'Bytes sent.'),
101  }
102
103  # The result of the last round. Prometheus gets it at once, however slow Docker is.
104  latest = {'lines': [], 'ok': 0, 'duration': 0.0, 'good_at': 0.0}
105  lock = threading.Lock()
106
107
108  def collect():
109      """One round: ask Docker about every container of the project."""
110      started = time.monotonic()
111      query = urllib.parse.quote(json.dumps({'label': [f'com.docker.compose.project={PROJECT}']}))
112      try:
113          containers = docker(f'/containers/json?all=1&filters={query}')
114          with ThreadPoolExecutor(max_workers=4) as pool:
115              lines = [line for one in pool.map(container_lines, containers) for line in one]
116      except Exception as error:                   # Docker or the proxy didn't answer
117          print(f'error: {error}', flush=True)
118          lines = None
119      with lock:
120          if lines is not None:
121              latest.update(lines=lines, ok=1, good_at=time.monotonic())
122          else:
123              latest['ok'] = 0
124              if time.monotonic() - latest['good_at'] > KEEP:
125                  latest['lines'] = []             # too old to trust
126          latest['duration'] = time.monotonic() - started
127
128
129  def collect_forever():
130      while True:
131          collect()
132          time.sleep(EVERY)
```

| Lines | What it does | Why |
|---|---|---|
| 89-101 | The type and a short help text for each metric: **gauge** (goes up and down) or **counter** (only grows) | Prometheus and Grafana show these texts |
| 104 | `latest`: the result of the last round: the lines, whether Docker answered, how long it took, when it last answered | |
| 105 | A lock, so the background round and a Prometheus request never touch `latest` at the same moment | |
| 108-110 | `collect()`: one round; starts a stopwatch | |
| 111 | A filter: only containers with the label `com.docker.compose.project=krushisetu` | Other containers on the server are left out |
| 112-113 | All containers of the project, **stopped ones too** (`all=1`) | A stopped container must show as 0, not disappear |
| 114-115 | Asks about 4 containers at a time and puts all their lines together | About 0.4 s for 17 containers on a quiet server |
| 116-118 | If Docker or the proxy didn't answer at all: write the error to the log | |
| 119-121 | Success: keep the new lines, mark "Docker answered" and the time | |
| 122-125 | Failure: mark "Docker didn't answer"; keep the old lines, but only for 90 seconds (line 23) | |
| 126 | How long the round took | |
| 129-132 | `collect_forever()`: a round every 15 seconds, forever | |

### The answer to Prometheus, and the small web server

```code
135  def metrics():
136      """The text Prometheus reads, built from the last round."""
137      with lock:
138          lines, ok, duration = list(latest['lines']), latest['ok'], latest['duration']
139      out = []
140      for name, (kind, text) in HELP.items():
141          out += [f'# HELP {PREFIX}{name} {text}', f'# TYPE {PREFIX}{name} {kind}']
142          out += [line for line in lines if line.startswith(f'{PREFIX}{name}{{')]
143      out += [
144          '# HELP krushisetu_docker_exporter_up 1 if Docker answered in the last round.',
145          '# TYPE krushisetu_docker_exporter_up gauge',
146          f'krushisetu_docker_exporter_up {ok}',
147          f'krushisetu_docker_exporter_duration_seconds {duration:.3f}',
148      ]
149      return '\n'.join(out) + '\n'
150
151
152  class Handler(BaseHTTPRequestHandler):
153      def do_GET(self):
154          if self.path != '/metrics':
155              self.send_error(404)
156              return
157          body = metrics().encode()
158          try:
159              self.send_response(200)
160              self.send_header('Content-Type', 'text/plain; version=0.0.4')
161              self.send_header('Content-Length', str(len(body)))
162              self.end_headers()
163              self.wfile.write(body)
164          except (BrokenPipeError, ConnectionResetError):
165              pass                                 # Prometheus stopped waiting: nothing to do
166
167      def log_message(self, *args):                # no line per request in the log
168          pass
169
170
171  if __name__ == '__main__':
172      print(f'Container numbers for project "{PROJECT}" on :9417/metrics', flush=True)
173      collect()                                    # the first numbers, before the first request
174      threading.Thread(target=collect_forever, daemon=True).start()
175      ThreadingHTTPServer(('0.0.0.0', 9417), Handler).serve_forever()
```

| Lines | What it does | Why |
|---|---|---|
| 135-138 | `metrics()`: takes a copy of the last result | Instant: no question to Docker here |
| 139-142 | For each metric: its help text and type, then the lines of all containers | The text format Prometheus expects |
| 143-148 | Two more lines: did Docker answer in the last round (1/0), and how long the round took | "Monitoring source not reporting" uses the first, as source `docker` |
| 149 | The answer as one text | |
| 152-153 | The small web server: what to do with a request | |
| 154-156 | Any address other than `/metrics` gets "404 not found" | |
| 157 | Builds the text from the last round | |
| 158-163 | Sends "200 OK", the type and size, and the text | |
| 164-165 | If Prometheus already hung up: do nothing | No long error messages in the log |
| 167-168 | Writes no line per request to its log | Otherwise 2 lines a minute forever |
| 171-172 | At start: a line in the log | |
| 173 | The first round, before answering anyone | Prometheus never gets an empty first answer |
| 174 | Starts the background rounds | |
| 175 | Answers on port 9417, several requests at once | |

---

## 9. The read-only database user: `monitoring/postgres/create-user.sh`

**Goal:** a database user that can read statistics only. The postgres-exporter logs in with it.

```code
 1  #!/bin/bash
 2  # Runs at every start (docker-compose.monitoring.yml, "monitoring-db-user"): makes sure the database
 3  # user "monitoring" exists with the password from .env. It can read statistics only: it can't change
 4  # data, and it is limited to 3 connections.
 5  set -euo pipefail
 6
 7  psql --set ON_ERROR_STOP=1 --quiet \
 8       --set name="$DB_NAME" --set password="$MONITORING_DB_PASSWORD" <<'SQL'
 9  SELECT 'CREATE ROLE monitoring LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'monitoring')
10  \gexec
11  ALTER ROLE monitoring WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 3 PASSWORD :'password';
12  ALTER ROLE monitoring SET default_transaction_read_only = on;
13  GRANT pg_monitor TO monitoring;
14  GRANT CONNECT ON DATABASE :"name" TO monitoring;
15  SQL
16  echo "Database user 'monitoring' is ready."
```

| Lines | What it does | Why |
|---|---|---|
| 1-4 | A bash script; the note says what it does | |
| 5 | Stop at the first error, treat empty settings as errors | A half-done setup is noticed |
| 7-8 | Runs `psql`: stop at any SQL error, quiet; the database name and password are passed as psql variables | psql quotes them safely, so a strange password can't break the SQL |
| 9-10 | Makes the user `monitoring` only if it doesn't exist yet. `\gexec` runs the statement the line built | Safe to run at every start |
| 11 | Sets: may log in, **not** an admin, can't create databases or users, at most 3 connections, the password from `.env` | If the password in `.env` changes, the next start updates it |
| 12 | Every transaction of this user is read-only | It can't change data, even by mistake |
| 13 | `pg_monitor`: PostgreSQL's built-in role for reading statistics | Exactly what the exporter needs |
| 14 | May connect to the site's database | |
| 15 | End of the SQL | |
| 16 | A message in the log | |

---

## 10. Grafana's settings: `monitoring/grafana/provisioning/`

**Goal:** everything Grafana needs comes from these files at every start: where to read data, which dashboards, where to email, when. Nothing depends on clicks in the web page, so a reinstall gives exactly the same Grafana.

### Data sources

```code
 1  # Where Grafana reads from (docker-compose.monitoring.yml). Loaded at every start; can't be changed in
 2  # the web page, so the files here are always the truth.
 3  apiVersion: 1
 4
 5  datasources:
 6    - name: Prometheus
 7      uid: prometheus
 8      type: prometheus
 9      access: proxy
10      url: http://prometheus:9090
11      isDefault: true
12      editable: false
13      jsonData:
14        timeInterval: 15s
15    - name: Loki
16      uid: loki
17      type: loki
18      access: proxy
19      url: http://loki:3100
20      editable: false
21      jsonData:
22        maxLines: 1000
```

| Lines | What it does | Why |
|---|---|---|
| 3 | The file format version | |
| 5-12 | Prometheus: short id `prometheus` (the dashboards and alerts use it), Grafana's server asks it (`proxy`), its address, the default source, can't be changed in the page | |
| 13-14 | New numbers arrive every 15 seconds | Graphs don't try to show finer steps |
| 15-20 | Loki: the same, with id `loki` | |
| 21-22 | At most 1000 log lines per search | The page stays fast |

### The dashboard folder

```code
 1  # The dashboards in monitoring/grafana/dashboards, shown in the folder "Krushisetu". Changes made in
 2  # the web page are not saved: change the JSON files instead (they come back after any reinstall).
 3  apiVersion: 1
 4
 5  providers:
 6    - name: krushisetu
 7      folder: Krushisetu
 8      type: file
 9      disableDeletion: true
10      allowUiUpdates: false
11      updateIntervalSeconds: 60
12      options:
13        path: /etc/grafana/dashboards
```

| Lines | What it does | Why |
|---|---|---|
| 3 | The file format version | |
| 5-8 | The dashboards come from files and appear in the folder "Krushisetu" | |
| 9 | They can't be deleted in the page | |
| 10 | Changes in the page can't be saved | The files in Git stay the truth |
| 11 | Grafana re-reads the files every 60 seconds | A changed file shows up without a restart |
| 12-13 | Where the files are inside the container (line 111 of the compose file) | |

### Where the emails go, and when

```code
 1  # Where alerts go: one email to ALERT_EMAIL_TO (.env), and another when the problem is over.
 2  apiVersion: 1
 3
 4  contactPoints:
 5    - orgId: 1
 6      name: email
 7      receivers:
 8        - uid: email
 9          type: email
10          settings:
11            addresses: ${ALERT_EMAIL_TO}
12            singleEmail: true
13          disableResolveMessage: false
```

| Lines | What it does | Why |
|---|---|---|
| 2 | The file format version | |
| 4-6 | One contact point, named `email` | |
| 7-9 | It sends emails | |
| 10-11 | To `ALERT_EMAIL_TO` from `.env` (Grafana fills in `${…}` from its environment, line 108 of the compose file) | The address is not written in Git |
| 12 | One email to all addresses together | You can put several addresses, separated by commas |
| 13 | Also sends the "resolved" email | You know when it's over |

```code
 1  # When alert emails are sent: 30 s after an alert starts (so alerts that start together come in one
 2  # email), then a reminder every 4 hours while it lasts.
 3  apiVersion: 1
 4
 5  policies:
 6    - orgId: 1
 7      receiver: email
 8      group_by: [alertname]
 9      group_wait: 30s
10      group_interval: 5m
11      repeat_interval: 4h
```

| Lines | What it does | Why |
|---|---|---|
| 3 | The file format version | |
| 5-7 | All alerts go to the contact point `email` | |
| 8 | Grouped by alert name | The same alert for 2 containers comes in one email |
| 9 | Waits 30 seconds before the first email | Alerts that start together arrive together |
| 10 | More alerts in a group that already sent: at most one email every 5 minutes | No flood of emails |
| 11 | A reminder every 4 hours while it lasts | |

---

## 11. The alert rules: `monitoring/grafana/provisioning/alerting/rules.yaml`

**Goal:** the 13 alerts. All rules are built the same way, so the first one is explained line by line, and the table after it explains all 13.

```code
 1  # The alert rules (docs/Monitoring-Plan.md, part 5). Grafana checks them every minute; a rule that
 2  # stays broken for its "for" time sends an email (contact-points.yaml), and another when it is over.
 3  #
 4  # How each rule works: A is the question (to Prometheus or Loki), C the limit. Grafana reads "$" in
 5  # this file as a setting from the environment, so the texts below use none.
 6  apiVersion: 1
 7
 8  groups:
 9    - orgId: 1
10      name: site
11      folder: Krushisetu
12      interval: 1m
13      rules:
14        - uid: site-down
15          title: Site down
16          condition: C
17          data:
18            - refId: A
19              relativeTimeRange: { from: 300, to: 0 }
20              datasourceUid: prometheus
21              model: { refId: A, instant: true, expr: 'min(probe_success)' }
22            - refId: C
23              datasourceUid: __expr__
24              model: { refId: C, type: threshold, expression: A, conditions: [{ evaluator: { type: lt, params: [1] } }] }
25          for: 2m
26          noDataState: Alerting       # no answer from the check at all is just as bad
27          execErrState: Alerting
28          labels: { severity: critical }
29          annotations:
30            summary: The site doesn't answer over HTTPS.
31            description: >-
32              /api/health/ failed for 2 minutes (it also checks the database and Redis). Look at:
33              docker compose ps, then docker compose logs --tail 100 backend web.
```

| Lines | What it does | Why |
|---|---|---|
| 1-5 | Notes: how a rule works. Grafana reads `$` in this file as a setting, so the texts use none | |
| 6 | The file format version | |
| 8-13 | A group named `site`, in the folder Krushisetu, **checked every minute**; its rules follow | |
| 14-15 | The rule's id, and its title (the email subject) | |
| 16 | The alert is decided by step C | |
| 17 | The steps: | |
| 18-21 | **Step A, the question:** asks Prometheus for `min(probe_success)`: 1 if the last HTTPS check passed, 0 if it failed. It looks back at most 5 minutes | |
| 22-24 | **Step C, the limit:** below 1 = broken | |
| 25 | It must stay broken **2 minutes** before an email | One slow moment sends nothing |
| 26 | No answer from the check at all also counts as broken | A dead check is as bad as a failed one |
| 27 | If Grafana can't even run the question: also alert | |
| 28 | The label `severity: critical`, shown in the email | |
| 29-33 | The text of the email: a summary, and what to look at first | |

**All 13 rules, in plain words:**

| Rule | The question (step A) | Limit (step C) | Wait | No data means |
|---|---|---|---|---|
| **Site down** | Did the last HTTPS check pass? | below 1 | 2 min | alert |
| **Many server errors** | % of the site's answers that were 5xx in 5 minutes, only once there are at least 5 of them | above 5 | 5 min | fine (no errors or no visitors) |
| **Site slow** | The typical (median) time of `/api/` requests in the last 10 minutes, read from Caddy's log in Loki | above 2 s | 10 min | fine |
| **Container stopped** | 5 minus the number of running containers among web, backend, scheduler, db, redis (only while the docker-exporter can see Docker) | above 0 | 2 min | fine ("Monitoring source" covers it) |
| **Container unhealthy** | Is any container's health check failing? (per service) | above 0 | 5 min | fine |
| **Container restarting** | Restarts per service in the last 15 minutes | above 2 | at once | fine |
| **Disk filling up** | % of the main disk in use | above 80 | 15 min | no data |
| **Memory low** | % of memory still available | below 10 | 15 min | no data |
| **Swap heavily used** | % of swap in use | above 50 | 15 min | fine |
| **Backup missing** | Hours since the last good backup (quiet until the first backup is made) | above 26 | at once | alert |
| **Certificate expiring** | Days until the HTTPS certificate ends | below 14 | 1 h | fine ("Site down" covers it) |
| **Errors in the backend log** | Lines with `ERROR` or `CRITICAL` from backend and scheduler in 5 minutes | above 20 | at once | fine |
| **Monitoring source not reporting** | Does every Prometheus job answer (`up`)? Plus the source `docker`: does Docker answer the docker-exporter? | below 1 | 5 min | alert |

Flow chart 2, at the start of this section, shows what happens from the check to the email.

---

## 12. The 6 dashboards: `monitoring/grafana/dashboards/`

**Goal:** the pages you look at in Grafana. Each is a JSON file (long and machine-made, so it is explained per panel, not per line). All are in the folder "Krushisetu", with a menu "All Krushisetu dashboards" at the top. The time range (top right) is "last 30 minutes" at first; the page refreshes every minute.

**Site** (`site.json`, 11 panels): is the site working for visitors?

| Panel | Shows |
|---|---|
| Site answers | Up or Down: the HTTPS check of `/api/health/` |
| Requests per minute | How busy the site is |
| Server errors (5xx) | % of answers that are server errors in the last 5 minutes. The alert starts above 5% |
| Typical response time / Slowest 5% | Half of the requests are faster than the first; 95% are faster than the second |
| Certificate: days left | Caddy renews the certificate by itself, well before it ends |
| Requests per minute, by answer | 200 = fine, 3xx = redirect, 4xx = wrong address or not allowed, 5xx = server error |
| Response time | Typical and slowest 5%, over time |
| Server errors per minute (5xx) | 502 or 503: the backend is down or restarting. 500: an error in the code |
| HTTPS check | How long the check took. Spikes: the backend, database or Redis was slow |
| Slowest API addresses | The 10 slowest `/api/` addresses, with their number of requests. Numbers in addresses become `:id` |

**Server** (`server.json`, 12 panels): CPU, memory, swap, disk in use, free disk, running since; graphs of CPU (user = programs, system = the kernel, iowait = waiting for the disk), memory, disk space, disk reads and writes, load (above the number of CPU cores for long = overloaded) and the site's internet traffic.

**Containers** (`containers.json`, 9 panels): site containers running (5 when all is well), unhealthy containers, restarts in the last hour, memory of all containers; a table of every container (running, healthy, restarts, memory, % of its limit; `migrate` and `monitoring-db-user` showing "0" is normal: they run once and stop); graphs of memory, % of each limit (near 100% = it will be stopped by its limit), CPU and network per container.

**Database and Redis** (`data.json`, 13 panels): database up, size, connections (the site uses up to about 13); Redis up, memory (Redis may use 512 MB), keys; graphs of database transactions, connections by state, reads from memory (should stay near 100%), Redis memory, commands and clients; and the 12 biggest tables with their rows.

**Logs** (`logs.json`, 4 panels): choose services at the top and type a word in **Search text** (e.g. `ERROR`, `payments` or a phone number; capital letters don't matter). Below: error lines per service, log lines per service, and the matching lines; click a line for its details.

**Backups** (`backups.json`, 5 panels): hours since the last good backup (normally under 24; the alert starts above 26), when it was, the size of the database copy, its size over time, and a note with the backup and restore commands.

---

## 13. Small changes in the existing files

### Caddy counts the requests: `frontend/Caddyfile`

```code
14      # Request numbers for the monitoring, per site name (read on port 2021, at the end of this file).
15      metrics {
16          per_host
17      }
```

| Lines | What it does | Why |
|---|---|---|
| 15-17 | Caddy counts requests, answers and response times, separately for each site name (`per_host`) | Visits to your domain are told apart from bots asking for the bare IP address |

```code
101  # Request numbers for Prometheus (docker-compose.monitoring.yml). Reachable only on Docker's own
102  # networks: this port is never published.
103  http://:2021 {
104      metrics
105  }
```

| Lines | What it does | Why |
|---|---|---|
| 103-104 | A small page on port 2021 with these numbers. Prometheus reads it every 15 seconds | Port 2021 is never published: only the `monitoring` network reaches it |

### The backup marker: `deploy/backup.sh`

```code
58  (umask 077 && docker compose exec -T db pg_dump -U postgres -d "$(db_name)" -Fc > "$dump.part")
```

| Line | What it does | Why |
|---|---|---|
| 58 | The nightly database copy is now written with `umask 077`: readable only by you | It holds all users' data |

```code
84  # For the monitoring: when the last good backup finished, and how big the database copy was.
85  # Grafana emails you when this is more than 26 hours old (monitoring/grafana/provisioning/alerting).
86  install -d -m 755 "$BACKUP_DIR/metrics"
87  cat > "$BACKUP_DIR/metrics/backup.prom.part" <<EOF
88  # HELP krushisetu_backup_last_success_timestamp_seconds When the last good backup finished.
89  # TYPE krushisetu_backup_last_success_timestamp_seconds gauge
90  krushisetu_backup_last_success_timestamp_seconds $(date +%s)
91  # HELP krushisetu_backup_database_bytes Size of the database copy in the last good backup.
92  # TYPE krushisetu_backup_database_bytes gauge
93  krushisetu_backup_database_bytes $(stat -c %s "$dump")
94  EOF
95  chmod 644 "$BACKUP_DIR/metrics/backup.prom.part"
96  mv "$BACKUP_DIR/metrics/backup.prom.part" "$BACKUP_DIR/metrics/backup.prom"
97
```

| Lines | What it does | Why |
|---|---|---|
| 84-85 | Notes: what the marker is for | |
| 86 | Makes the folder `backups/metrics` if it is missing | |
| 87-94 | Writes the marker: when this good backup finished (seconds since 1970) and how big the database copy is, with a help text for each | node-exporter reads it (compose file lines 124 and 129) |
| 95 | Everyone may read it | node-exporter runs as another user |
| 96 | Written as `.part` first and then renamed | node-exporter never reads a half-written file |

The marker is written only **after** a good backup, so a failed night leaves the old time, and after 26 hours "Backup missing" emails you.

### Two more scripts

```code
54    (umask 077 && docker compose exec -T db pg_dump -U postgres -d "$(db_name)" -Fc > "$file.part")   # yours only
```

| Line | What it does | Why |
|---|---|---|
| 54 | The database copy taken before each update is also readable only by you | Same reason as `backup.sh` line 58 |

```code
109    # The monitoring reads the backup marker from here (docker-compose.monitoring.yml). Made now, or
110    # Docker would make it, owned by root, and backup.sh couldn't write in it.
111    install -d -m 755 "$BACKUP_DIR/metrics"
```

| Lines | What it does | Why |
|---|---|---|
| 109-111 | Before each start, makes `backups/metrics` as your own folder | Otherwise Docker would make it for node-exporter, owned by root, and `backup.sh` couldn't write the marker |

```code
24    (umask 077 && restic_run -- dump "${1:-latest}" /backup/database/krushisetu.dump --host krushisetu > "$out.part")
```

| Line | What it does | Why |
|---|---|---|
| 24 | A database copy fetched from the backup is also readable only by you | |

### The settings: `.env.production.example`

```code
7  # Lets you type "docker compose ..." without "-f docker-compose.prod.yml". The second file is the
8  # monitoring (Grafana, Prometheus, Loki): to run the site without it, keep only the first.
9  COMPOSE_FILE=docker-compose.prod.yml:docker-compose.monitoring.yml
```

| Lines | What it does | Why |
|---|---|---|
| 7-9 | `COMPOSE_FILE` now names both files, so the monitoring starts with the site. To run the site without it, keep only the first | One switch |

```code
41  # Monitoring (docker-compose.monitoring.yml, docs/Server-Guide.md part 12).
42  # Grafana's login (user "admin") and the read-only database user of the monitoring: openssl rand -hex 32
43  GRAFANA_ADMIN_PASSWORD=
44  MONITORING_DB_PASSWORD=
45  # Who receives the alert emails.
46  ALERT_EMAIL_TO=
47  # The account that sends them. Gmail: your address, and an app password (16 letters, without spaces)
48  # from myaccount.google.com -> Security -> App passwords. Other providers: also set SMTP_HOST.
49  SMTP_USER=
50  SMTP_PASSWORD=
51  # SMTP_HOST=smtp.gmail.com:587
```

| Lines | Setting | What to put there |
|---|---|---|
| 41-42 | Notes | |
| 43 | `GRAFANA_ADMIN_PASSWORD` | A new secret (`openssl rand -hex 32`): your Grafana password, user `admin` |
| 44 | `MONITORING_DB_PASSWORD` | Another new secret, for the read-only database user |
| 45-46 | `ALERT_EMAIL_TO` | The address that gets the alerts |
| 47-50 | `SMTP_USER`, `SMTP_PASSWORD` | The sending account. Gmail: the address and a 16-letter app password |
| 51 | `SMTP_HOST` | Only for another email provider; Gmail is the default |

If one of the required settings is empty, the start stops with a message naming it.

### The check on GitHub: `.github/workflows/security.yml`

```code
84        - name: Monitoring settings are valid
85          run: |
86            printf 'GRAFANA_ADMIN_PASSWORD=x\nMONITORING_DB_PASSWORD=x\nALERT_EMAIL_TO=ci@example.com\nSMTP_USER=ci@example.com\nSMTP_PASSWORD=x\n' >> .env
87            docker compose -f docker-compose.prod.yml -f docker-compose.monitoring.yml config --quiet
88            docker run --rm -v "$PWD/monitoring/prometheus:/p:ro" --entrypoint promtool prom/prometheus:v3.17.0 check config /p/prometheus.yml
89            docker run --rm -v "$PWD/monitoring/loki:/l:ro" grafana/loki:3.7.11 -config.file=/l/loki.yaml -verify-config
90            docker run --rm -v "$PWD/monitoring/alloy:/a:ro" grafana/alloy:v1.23.0 fmt /a/config.alloy > /dev/null
91            python3 -c 'import ast, json, pathlib; ast.parse(pathlib.Path("monitoring/docker-exporter/exporter.py").read_text()); [json.loads(p.read_text()) for p in pathlib.Path("monitoring/grafana/dashboards").glob("*.json")]'
```

| Lines | What it does | Why |
|---|---|---|
| 84-85 | A new step in the "Docker images" job | Runs on every push and pull request |
| 86 | Adds dummy monitoring settings to the test `.env` | The compose file requires them |
| 87 | Checks that both compose files together are valid | |
| 88 | Prometheus's own tool checks `prometheus.yml` | |
| 89 | Loki checks `loki.yaml` and stops | |
| 90 | Alloy reads `config.alloy`; a syntax error fails | |
| 91 | Python checks that `exporter.py` is valid code and that all 6 dashboard files are valid JSON | |

A mistake in any monitoring file now shows as a red check on GitHub, before it reaches the server.

---

## 14. How it was tested

Everything was started in WSL with test settings (other ports, a local mail catcher instead of Gmail), one job at a time:

| Test | Result |
|---|---|
| All 8 sources report to Prometheus | Yes |
| Every one of the 54 dashboard panels returns data | Yes, except the 5xx and backup panels before there was an error or a backup (as expected) |
| **Every alert fires and sends an email**: stopped the database, crashed a container 3 times, wrote 25 error lines, made test limits for disk, memory and swap, wrote a 30-hour-old backup marker | All 13 sent their email |
| The "resolved" emails after repairing | Arrived |
| Ports reachable from outside | Only Grafana, and only on `127.0.0.1` |
| Memory of the monitoring | About 0.6–0.65 GB |
| The GitHub check | Passes on the real files; fails on a broken file, as it should |

**Problems found by the tests, and fixed:**

| Problem | Fix |
|---|---|
| cAdvisor saw no containers (it needs Docker's full control socket) | Our own docker-exporter with the read-only gatekeeper |
| Alloy: "permission denied" for its data folder | Runs as its own user, 473 |
| Alloy's container search refused by the gatekeeper | Reading networks allowed (`NETWORKS: 1`) |
| No alert emails in the test | Grafana refuses to send a password unencrypted; the test mail catcher now uses encryption like Gmail |
| Grafana, Alloy and the gatekeeper close to their memory limits | Limits raised to 384, 200 and 48 MB |
| Two tables with half-empty rows | Their queries now join row by row |
| With a very slow Docker (overloaded test computer), the docker-exporter's report failed completely, and "Container stopped" fired although everything ran | It now asks Docker in the background and answers at once; one slow container no longer spoils the rest; "Docker doesn't answer" now comes as "Monitoring source not reporting: docker" |
| Log lines of the web container spread over 30 lines | One line each |

---

## 15. Commands on the server

| Task | Command |
|---|---|
| Open Grafana | On your computer: `ssh -L 3000:localhost:3000 pranav@<server-ip>`, then `http://localhost:3000` |
| Are the monitoring containers running? | `docker compose ps` |
| Grafana's log (e.g. email problems) | `docker compose logs --tail 100 grafana` |
| Test the email | In Grafana: Alerting → Contact points → `email` → Test |
| After changing a monitoring setting in `.env` | `docker compose up -d` |
| After changing a monitoring file | Commit, push, then `bash deploy/deploy.sh` |
| Memory of each container | `docker stats --no-stream` |
| Run the site without the monitoring | Keep only `docker-compose.prod.yml` in `COMPOSE_FILE`, then `docker compose up -d --remove-orphans` |

| Problem | Likely cause | What to do |
|---|---|---|
| No test email arrives | Wrong app password, or 2-Step Verification off | `docker compose logs grafana \| grep -i email` names it; make a new app password |
| A panel says "No data" | Nothing to show yet (no errors, no backup), or a source is down | Check the "Monitoring source not reporting" alert and `docker compose ps` |
| "Site down" but the site works for you | The check inside the server fails: often the certificate or `SITE_DOMAIN` | `docker compose logs --tail 50 alloy` |
| Grafana's page doesn't open | The SSH tunnel window was closed | Open the `ssh -L …` window again |
| All 5 containers "stopped" at once | The docker-exporter can't see Docker | `docker compose logs docker-exporter docker-proxy` |
