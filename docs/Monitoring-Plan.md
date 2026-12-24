# Krushisetu – Monitoring Plan

**Status:** **built and tested** on the computer (WSL), 23 December 2026. It goes live together with the site in step 5.
**Covers:** DevOps step 6, done before the server is bought.
**Tools:** Prometheus, Grafana, Loki, Grafana Alloy. Alerts by **email**.
**Rule:** **free only**: open-source tools on our own server and free plans. No paid plans, no card.
**How to use it:** the Server Guide, part 12 (`docs/Server-Guide.md`, or `KrushiSetu-Server-Guide.pdf`).

## 1. Why monitoring

Without monitoring, you find out about problems when a farmer or buyer complains. With it:

- you get an **email** within minutes when the site gives errors, slows down, runs out of disk or misses a backup,
- you can **see** what happened at any time in the last two weeks (busy hours, slow pages, memory),
- you can **search all logs in one place** instead of logging in and reading each container's log.

## 2. The tools

| Tool | Job | Example question it answers |
| --- | --- | --- |
| **Prometheus** | Collects numbers every 15 seconds, keeps them 15 days | "How busy was the CPU at 9 pm yesterday?" |
| **Loki** | Collects the logs of every container, keeps them 14 days | "Show every error from the backend today" |
| **Grafana** | Dashboards, log search and the alert emails | "Email me when more than 5% of requests fail" |
| **Grafana Alloy** | Reads the container logs and passes them to Loki; also opens the site over HTTPS like a visitor, every minute | "Does the site answer? When does the certificate expire?" |
| **node-exporter** | Reports the server's CPU, memory, disk, network | "Is the disk filling up?" |
| **docker-exporter** (our own small program, about 175 lines of plain Python) | Reports each container: running, healthy, restarts, memory, CPU | "Which container uses the most memory?" |
| **docker-socket-proxy** | A read-only filter in front of Docker, for the docker-exporter and Alloy | (they can read the container list and logs, never change anything) |
| **postgres-exporter, redis-exporter** | Report the database and Redis | "How many database connections are open?" |

**Caddy** (the web container) counts requests, errors and response times itself, so the site needs
**no code change** for this. All tools are official Docker images; **no new Python or npm packages**.

**Changed from the first plan:**

- **cAdvisor was replaced** by our own docker-exporter. With the Docker version on the server, cAdvisor
  needs Docker's full control socket, and that is the same as root access to the server.
- **blackbox-exporter** is not a separate container any more: Alloy has the same check built in.

## 3. How it fits together

The site keeps running exactly as before. The monitoring containers sit beside it, only **read** from it,
and keep their data in their own volumes.

Two things are worth knowing:

- **Numbers** (CPU, requests, errors) go through Prometheus; **text** (log lines) goes through Loki.
  Grafana shows both side by side, so you can jump from "errors went up at 21:05" to the log lines of
  21:05.
- Only **Grafana** sends emails. It checks the alert rules every minute.

## 4. Dashboards

All dashboards are saved as files in the project (`monitoring/grafana/dashboards/`), so they come back
by themselves after a reinstall. 54 panels in all.

| Dashboard | What it shows |
| --- | --- |
| **Site** | Requests per minute, error percentage (4xx and 5xx), response time, the slowest addresses, the HTTPS check |
| **Server** | CPU, memory, swap, disk space, network |
| **Containers** | Running or not, health, restarts, memory and CPU of each container |
| **Database and Redis** | Connections, database size, Redis memory and keys |
| **Logs** | Search all logs: e.g. every `ERROR` of the backend, or every request to `/api/payments/` |
| **Backups** | When the last good backup ran, and its size |

## 5. Alerts

Each alert sends an email when it starts, a reminder every 4 hours while it lasts, and a "resolved"
email when it is over. The wait time stops emails for a short blip.

| Alert | Fires when | Wait | Why it matters |
| --- | --- | --- | --- |
| **Site down** | The HTTPS check fails | 2 min | Nobody can use the site |
| **Many server errors** | More than 5% of requests get a 5xx answer (and at least 5 of them) | 5 min | Something in the code or database is broken |
| **Site slow** | Most API requests take more than 2 seconds (read from Caddy's log) | 10 min | Users give up; often memory or database trouble |
| **Container stopped** | web, backend, scheduler, db or redis isn't running | 2 min | Part of the site is missing |
| **Container unhealthy** | A container's health check keeps failing | 5 min | Part of the site keeps failing |
| **Container restarting** | A container restarted 3 times in 15 minutes | at once | Part of the site keeps crashing |
| **Disk filling up** | Disk more than 80% full | 15 min | A full disk stops the database |
| **Memory low** | Less than 10% memory free | 15 min | The server slows down or kills a container |
| **Swap heavily used** | More than half of the swap in use | 15 min | The server is short of memory |
| **Backup missing** | No good backup for more than 26 hours | at once | Data could be lost without anyone noticing |
| **Certificate expiring** | HTTPS certificate expires in less than 14 days | 1 h | Caddy renews by itself; this catches a failed renewal |
| **Errors in the backend log** | More than 20 `ERROR` lines from the backend in 5 minutes | at once | Catches errors that don't show as 5xx (e.g. a failed payment webhook) |
| **Monitoring source not reporting** | One of the monitoring's own sources stopped, or Docker doesn't answer the docker-exporter | 5 min | Otherwise a broken part of the monitoring would stay silent |

The "Backup missing" alert reads a small marker file that `deploy/backup.sh` writes after each good
backup (`backups/metrics/backup.prom`).

## 6. Alert emails

Grafana needs an email account to send from (an "SMTP" account). The settings go in `.env` on the
server (never in Git, never in chat).

| Option | Cost | Notes |
| --- | --- | --- |
| **Gmail with an app password** | Free | Easiest to start. Needs 2-step verification on the Google account; make the 16-letter app password at myaccount.google.com → Security → App passwords |
| **Brevo** (or a similar mail service) | Free up to 300 emails a day | Sends from your domain, e.g. `alerts@krushisetu.in`, after adding a few DNS records |
| **The domain's own mailbox** (Hostinger email) | Often included | Also from your own address; depends on the plan bought |

**Recommended:** start with Gmail, move to the domain's address after launch (a few lines in `.env`).
The connection to the mail server is always encrypted (STARTTLS).

## 7. Safety

- **Nothing of the monitoring is reachable from the internet.** Grafana listens only on the server
  itself (`127.0.0.1:3000`). You open it from your computer through SSH:
  `ssh -L 3000:localhost:3000 pranav@<server-ip>`, then `http://localhost:3000` in the browser.
  No new open port, no new login page for attackers to try.
- Grafana's admin password is in `.env`; anonymous access and sign-up are off; Grafana's usage
  reports and update checks are off.
- **No container gets Docker's control socket.** Alloy and the docker-exporter talk to a read-only
  filter (docker-socket-proxy) that refuses every change. Honest limit: reading includes each
  container's settings, and these contain its passwords from `.env`. Only those two containers can
  reach the filter, on a network with no internet access.
- The exporters only read. The database exporter uses its own read-only database user.
- **Every monitoring container has a memory limit**, so monitoring can never take memory from the site.
  All of them run read-only, with no extra rights.
- Passwords in the logs stay hidden: the site already writes `Authorization` headers as `REDACTED`.

## 8. What it costs

**Money: ₹0.** All tools are free and run on the KVM 2 server you are buying anyway.
**Not used:** Grafana Cloud (Grafana's paid hosted service; we run Grafana ourselves) and any paid upgrade of UptimeRobot or Sentry. None of the sign-ups needs a card.

**Memory** (KVM 2 has 8 GB; the site itself uses about 1.5–2 GB), measured in the test:

| Container | Memory limit | Used in the test |
| --- | --- | --- |
| Prometheus | 300 MB | 75–105 MB |
| Loki | 256 MB | 80–125 MB |
| Grafana | 384 MB | 210–215 MB |
| Alloy | 200 MB | 97–115 MB |
| node-exporter, docker-exporter, postgres-exporter, redis-exporter | 50 MB each | 12–27 MB each |
| docker-socket-proxy | 48 MB | 25–28 MB |
| **Total** | **about 1.4 GB (upper limit)** | **about 0.6–0.65 GB** |

**Disk:** about 2–5 GB for 15 days of numbers and 14 days of logs (KVM 2 has 100 GB). Old data is
deleted by itself.

## 9. Still needed from outside

Monitoring on the server cannot tell you the **server** is down: if the server dies, Grafana dies with
it. So two outside services stay in the plan:

| Service | Cost | Job | When |
| --- | --- | --- | --- |
| **UptimeRobot** | Free | Checks the site from outside every 5 minutes and emails you | Step 5, once the domain exists (2 minutes to set up) |
| **Sentry** | Free plan | Groups the same code error together, with the exact line and the user who hit it | Later, after launch (optional) |

## 10. Files added

| File | What it is |
| --- | --- |
| `docker-compose.monitoring.yml` | The monitoring containers; switched on by `COMPOSE_FILE` in `.env` |
| `monitoring/prometheus/` | What to collect, and how often |
| `monitoring/loki/` | Log storage and the 14-day limit |
| `monitoring/alloy/` | Which logs to read, and the HTTPS check |
| `monitoring/docker-exporter/` | Our small program that reports the containers |
| `monitoring/postgres/` | Creates the read-only database user |
| `monitoring/grafana/` | Data sources, the 6 dashboards, the 13 alerts, the email settings |
| Small changes | Caddy's numbers on an internal port (`frontend/Caddyfile`), the backup marker in `deploy/backup.sh`, the settings in `.env.production.example`, part 12 of the server guide, the Docker guide's line numbers |

## 11. How it was tested (in WSL, one job at a time)

1. Started the site and the monitoring with test settings; sent test traffic to the site.
   All 8 sources report.
2. Every dashboard panel was run against the test data: all show real numbers, except the backup and
   5xx panels, which stay empty until there is a backup or a server error (as expected).
3. **Made the alerts fire on purpose** (stopped the database, crashed a container, wrote error lines,
   set test limits for disk, memory and swap) and checked that the alert emails and the "resolved"
   emails arrive. A local mail catcher stood in for Gmail.
4. Measured the memory (section 8). Only Grafana's port is published, and only on `127.0.0.1`.

## 12. Order of work

**Done:** steps 1–4 (tests, Docker, GitHub Actions, server scripts) and step 6, the monitoring.
**Next:** step 5: buy the server and domain; first deploy together with the monitoring and UptimeRobot.
**Later:** step 7: a staging copy and one-click releases.
