# KrushiSetu – Complete Deployment Guide

**From buying the server to an open site, step by step:** the server, the domain, Docker, the settings, the first start, Google sign-in, Razorpay, backups, monitoring and the final checks.
**For:** the person who sets up the live site. Follow it top to bottom; every step says where to type it (your computer or the server).
**Time:** about 3 hours of work. Waiting times on top: DNS (minutes to hours), Razorpay's KYC (days), the SMS sender registration (DLT, days to weeks: start it first).
**Background reading (not needed to follow this guide):** Server Guide (everyday work), Docker guide (every Docker file explained), Monitoring Explained (every monitoring file explained). All in `docs/`.

---

## 1. The big picture

At the end you will have **one server** (Hostinger KVM 2: 2 CPU, 8 GB memory, Ubuntu 24.04) running everything in Docker:

| Part | Containers | What it does |
| --- | --- | --- |
| **The site** | `web` (Caddy), `backend` (Django), `scheduler`, `db` (PostgreSQL), `redis`; `migrate` runs once per start | The website and API over HTTPS, with a free certificate renewed by itself |
| **The monitoring** | `prometheus`, `loki`, `alloy`, `grafana`, `node-exporter`, `docker-exporter`, `docker-proxy`, `postgres-exporter`, `redis-exporter`; `monitoring-db-user` runs once per start | Dashboards, log search and **alert emails** |
| **Backups** | (a nightly job, not a container) | Database, photos and settings to Backblaze B2 every night, encrypted |

**Where the Docker images come from:** nothing is uploaded from your computer. `deploy.sh` downloads the code from GitHub and **builds the two images of the site on the server** (`backend` from `backend/Dockerfile`, `web` from `frontend/Dockerfile`, which also builds the React website). All other images (PostgreSQL, Redis, Grafana, …) are official images downloaded from Docker Hub, at fixed versions written in the compose files. No image registry or extra account is needed.

**What it costs:**

| Item | Cost |
| --- | --- |
| Hostinger KVM 2 | Hostinger's price (a longer plan is cheaper per month) |
| Domain | About one year's registration, renewed yearly |
| Backblaze B2 (backups) | Free up to 10 GB, then pay per use |
| Razorpay | A fee per successful payment, no monthly cost |
| SMS (2Factor, with DLT) | Per message sent (see the OTP/SMS quotation) |
| Everything else (Docker, monitoring, Gmail alerts, UptimeRobot, Let's Encrypt) | **Free** |

The order of the work is the flow chart at the start of this section (in the PDF); section 15 has the same order as a short list.

---

## 2. Prepare on your computer

### 2.1 Put the newest code on GitHub

The server gets its code from the `main` branch on GitHub, so everything must be merged first, the monitoring included.

1. Commit the open changes on a new branch and push it; open a pull request to `main`.
2. Wait until both checks are green: **CI** and **Security** (GitHub → the pull request → Checks).
3. Merge the pull request.

### 2.2 An SSH key

The SSH key is how you log in to the server, without a password. In **PowerShell on your computer**:

```powershell
ssh-keygen -t ed25519 -C "krushisetu server"     # press Enter for the file; DO choose a passphrase
type $env:USERPROFILE\.ssh\id_ed25519.pub         # the public key: one line starting with ssh-ed25519
```

Keep the file `id_ed25519` (without `.pub`) private, and make a safe copy of it: without it you can't log in.

### 2.3 A safe place for the passwords

You will make about 12 secrets in this guide. Keep them in a **password manager** (for example Bitwarden, free). They never go into Git, chat or email. The full list is in section 15.

---

## 3. Open the accounts

Do this first: some of them take days to approve.

| Account | Needed for | Notes |
| --- | --- | --- |
| **SMS provider: 2Factor + DLT** | Login codes by text message | **Start now: it takes the longest.** DLT is the Indian registration of the sender and the message text (on a telecom operator's DLT portal; needs the company documents). See the OTP/SMS quotation. Until it is connected, nobody receives a login code (section 9.3) |
| **Razorpay** (live mode) | Real payments | Sign up, finish the **KYC** (business documents, bank account). Test keys work at once; live keys after approval |
| **Hostinger** | The server (and the domain, if bought there) | Section 4 |
| **Domain** | The site's address, e.g. `krushisetu.in` | Any registrar; Hostinger is simplest |
| **Backblaze B2** | Backups | backblaze.com → Cloud Storage. Free up to 10 GB |
| **Google Cloud** | "Continue with Google" | console.cloud.google.com; a project and an OAuth client (section 9.1) |
| **A Gmail address for the alerts** | Alert emails from the monitoring | A new one just for this is fine. Turn on **2-Step Verification**; later you make an app password (section 7) |
| **UptimeRobot** | A check of the site from outside | uptimerobot.com, free plan, no card (section 11.4) |

---

## 4. Buy the server and point the domain

### 4.1 Buy the server

On Hostinger: **VPS → KVM 2**.

| Choice | Pick |
| --- | --- |
| Operating system | **Ubuntu 24.04**, plain (no control panel, no "application") |
| Data centre | **India** if offered (closest to the users) |
| SSH key | Paste the one line from section 2.2 |
| Root password | A strong one; save it in the password manager |
| Extra features (malware scanner and so on) | Not needed |

After a few minutes the panel shows the server's **IP address** (VPS → Overview). It is written `1.2.3.4` in this guide.

If the Hostinger panel has a **firewall** for the VPS switched on, allow ports **22, 80 and 443** in it. (The server gets its own firewall in section 5.)

### 4.2 Point the domain at the server

In the domain's **DNS settings** (Hostinger: Domains → your domain → DNS / Nameservers):

| Type | Name | Points to | TTL |
| --- | --- | --- | --- |
| A | `@` | `1.2.3.4` | default |
| A | `www` | `1.2.3.4` | default |

**Delete any AAAA record** for `@` and `www`, and any old A record pointing elsewhere (for example a parking page). Check from your computer, it can take from minutes to a few hours:

```powershell
nslookup krushisetu.in
nslookup www.krushisetu.in
```

Both must show `1.2.3.4` before the first start (section 8).

---

## 5. Make the server safe

One script does the whole setup. In **PowerShell on your computer**, from the project's main folder (replace the IP and the user name):

```powershell
scp deploy/setup-server.sh root@1.2.3.4:
ssh root@1.2.3.4 "bash setup-server.sh pranav"
```

It asks you once to choose a password for `pranav` (`sudo` asks for it later; save it). It takes about 5 minutes and does:

| Step | What | Why |
| --- | --- | --- |
| 1 | System updates; automatic security updates (restart at 04:30 when needed); time zone India | Holes are closed by themselves |
| 2 | Your own user `pranav` with `sudo`, with your SSH key | You don't work as root |
| 3 | SSH: no root login, no passwords, at most 3 tries | Only your key gets in |
| 4 | Firewall: only SSH, 80 and 443 come in; fail2ban blocks an address for an hour after 5 wrong logins | Everything else is closed |
| 5 | 2 GB swap | Slows down instead of crashing when memory is short |
| 6 | Docker with log size limits, and the empty folder `/opt/krushisetu` | Ready for the site |

**Without closing that window**, open a new PowerShell window and check you get in:

```powershell
ssh pranav@1.2.3.4
sudo reboot          # restarts once, with all updates applied
```

If the new login doesn't work, fix it from the old root window. From now on root can't log in over SSH, and only your key works.

After a minute, log in again (`ssh pranav@1.2.3.4`) and check Docker:

```bash
docker run --rm hello-world      # prints "Hello from Docker!"
```

---

## 6. Put the code on the server

The repository is private, so the server gets its own **read-only** key for it (a "deploy key"). **On the server**:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_krushisetu -N "" -C "krushisetu server"
cat ~/.ssh/github_krushisetu.pub
```

On GitHub: the repository → **Settings → Deploy keys → Add deploy key**. Title "server", paste the line, **leave "Allow write access" off**. Then **on the server**:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/github_krushisetu
  IdentitiesOnly yes
EOF
git clone git@github.com:Rukhmani-Treasures-Pvt-Ltd/Krushisetu-web.git /opt/krushisetu
cd /opt/krushisetu
```

Type `yes` when it asks about github.com's fingerprint. **Every command from here on is run in `/opt/krushisetu`.**

---

## 7. Fill in the settings (`.env`)

All settings of the live site are in one file, `.env`. It stays on the server and never goes to GitHub. **On the server**:

```bash
cp .env.production.example .env
chmod 600 .env          # only you can read it
```

**The five secrets** are made by the server itself and written straight into `.env` (each is 64 random letters and digits; nothing is shown on the screen):

```bash
for n in DJANGO_SECRET_KEY DB_PASSWORD POSTGRES_ADMIN_PASSWORD GRAFANA_ADMIN_PASSWORD MONITORING_DB_PASSWORD; do
  sed -i "s/^$n=\$/$n=$(openssl rand -hex 32)/" .env
done
grep -c '=[0-9a-f]\{64\}$' .env      # shows 5
```

**The Gmail app password** for the alert emails: on the alert Gmail account (2-Step Verification on), go to myaccount.google.com → Security → **App passwords**, make one named "krushisetu", and copy the 16 letters **without the spaces**.

Now open the file and fill in the rest (save with Ctrl+O, Enter; exit with Ctrl+X):

```bash
nano .env
```

| Setting | What to put there | Notes |
| --- | --- | --- |
| `COMPOSE_FILE` | Leave as it is | Starts the site **and** the monitoring |
| `SITE_DOMAIN` | `krushisetu.in` | No `https://`, no `www` |
| `ACME_EMAIL` | Your email | Let's Encrypt writes here if a certificate has a problem |
| `HSTS_SECONDS` | Leave `3600` | Set to `31536000` after one good week (section 13.3) |
| `DJANGO_SECRET_KEY` | (made above) | Changing it later signs everyone out |
| `DB_NAME`, `DB_USER` | Leave as they are | |
| `DB_PASSWORD`, `POSTGRES_ADMIN_PASSWORD` | (made above) | Set when the database is first created; **don't change them later** |
| `SMS_BACKEND` | Leave the console sender for now | Section 9.3 |
| `GOOGLE_CLIENT_ID` | From Google Cloud (section 9.1) | Empty: the Google button is hidden. Can be added later |
| `PAYMENT_GATEWAY` | `razorpay` | Never `simulator` on the live site: it gives everything away free |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | First the **test** keys (`rzp_test_…`), later the live keys | Razorpay dashboard → Account & Settings → API Keys |
| `RAZORPAY_WEBHOOK_SECRET` | Make one: `openssl rand -hex 32` | You type the same one in Razorpay (section 9.2) |
| `GRAFANA_ADMIN_PASSWORD`, `MONITORING_DB_PASSWORD` | (made above) | |
| `ALERT_EMAIL_TO` | Your own address | Where the alert emails arrive |
| `SMTP_USER` | The alert Gmail address | |
| `SMTP_PASSWORD` | The 16 letters of the app password | |

Rules for the file: no quotes, no spaces around `=`, and only letters, digits, `-` and `_` in secrets.

**Save a copy of the filled-in `.env` in the password manager.** (The nightly backup also keeps an encrypted copy.)

---

## 8. First start

**On the server:**

```bash
bash deploy/deploy.sh
```

The first time takes **10–15 minutes**. What happens (the same every update, only faster later):

| Step | What you see | What happens |
| --- | --- | --- |
| 1 | "Getting the code from GitHub" | The newest commit of `main` |
| 2 | "Building the images of …" | **Docker builds the two images on the server:** the backend (Python and the packages) and web (the React website is built, then put into Caddy). Each image is named after the commit, e.g. `krushisetu-backend:6c70857a1b2c` |
| 3 | "Safety copy of the database" | Skipped the first time (no database yet) |
| 4 | "Starting …" | Downloads PostgreSQL, Redis and the monitoring images; creates the database and its users; `migrate` makes the tables; then backend, scheduler, web and the monitoring start, each only when the one before is healthy |
| 5 | (waiting) | Caddy gets the HTTPS certificate from Let's Encrypt (this is why DNS must be ready) |
| 6 | "Done: … is live" | It opened `https://krushisetu.in/api/health/` like a visitor and got "OK"; a table of all containers follows |

Then, **once**:

```bash
docker compose exec backend python manage.py load_places       # villages, talukas, districts (about a minute)
docker compose exec backend python manage.py createsuperuser   # your Super Admin login (phone number)
```

**Check:**

```bash
docker compose ps
```

All should show `Up` and `(healthy)` where they have a health check; `migrate` and `monitoring-db-user` show `Exited (0)`: they ran once, which is normal. In your browser:

| Open | Should show |
| --- | --- |
| `https://krushisetu.in` | The site, with the padlock |
| `http://krushisetu.in` | Moves to `https://krushisetu.in` |
| `https://www.krushisetu.in` | Moves to `https://krushisetu.in` |
| `https://krushisetu.in/api/health/` | `{"status": "ok", …}` |

**If the first start fails** at the HTTPS check, it is almost always DNS not pointing to the server yet (section 4.2): wait, check with `nslookup`, and run `bash deploy/deploy.sh` again. The end of the output shows the logs of the containers that failed.

Your login as Super Admin: on the site, log in with the phone number you gave `createsuperuser`. Until SMS is connected, the code is only in the log: `docker compose logs backend | grep "SMS to"`.

---

## 9. Connect Google, Razorpay and SMS

### 9.1 Google sign-in

1. console.cloud.google.com → a project "Krushisetu" → **APIs & Services → OAuth consent screen**: app name, support email, the domain; **Publish app** (in "Testing" only listed test users can sign in).
2. **Credentials → Create credentials → OAuth client ID** → type **Web application**.
3. **Authorized JavaScript origins:** `https://krushisetu.in`.
4. Copy the **Client ID** (ending in `.apps.googleusercontent.com`) into `GOOGLE_CLIENT_ID` in `.env`, then:

   ```bash
   docker compose up -d
   ```

5. Check: the login page shows "Continue with Google", and signing in works.

### 9.2 Razorpay payments

The webhook tells the site when a payment succeeded or failed. Its settings:

| Field | Value |
| --- | --- |
| Webhook URL | `https://krushisetu.in/api/payments/webhook/` |
| Secret | The same as `RAZORPAY_WEBHOOK_SECRET` in `.env` |
| Events | `payment.captured`, `order.paid`, `payment.failed` |

1. Razorpay dashboard (**Test mode** first) → **Account & Settings → Webhooks → Add new webhook**, with the settings above.
2. On the site, buy a pack with Razorpay's test card or UPI. The credits must appear, and the admin panel must show the payment.
3. When the KYC is approved: switch the dashboard to **Live mode**, make the live API keys, add the **same webhook again in Live mode** (webhooks are separate per mode), put the live keys in `.env`, then `docker compose up -d`.
4. One small real payment, then refund it from the admin panel (Super Admin) to check both directions.

### 9.3 SMS (login codes)

`SMS_BACKEND` is still the console sender: login codes only go to the log, so **ordinary users can't log in by phone** yet (Google sign-in works). The site warns about this at every start (`accounts.W001`).

When DLT is approved and the 2Factor account has its API key and the approved template:

1. The 2Factor sender has to be added to the code (`backend/accounts/sms.py`): a small change, made and tested then, through a pull request.
2. After deploying it: set `SMS_BACKEND` and the 2Factor settings in `.env`, then `docker compose up -d`.
3. Check: log in with your own phone number; the code arrives by text message.

**Don't open the site to the public before this step.**

---

## 10. Backups

Every night at 02:30 the server sends the database, the uploaded photos and `.env` to Backblaze B2, encrypted with a password only you have. Kept: daily for a week, weekly for a month, monthly for 6 months.

1. **On Backblaze:** **Create a Bucket**, name e.g. `krushisetu-backup-<random>`, **Private**. Note its **Endpoint**, e.g. `s3.us-east-005.backblazeb2.com`.
2. **Application Keys → Add a New Application Key:** access to **this bucket only**, Read and Write. Note `keyID` and `applicationKey` (shown once).
3. **On the server:**

   ```bash
   openssl rand -hex 32      # this is the backup password: copy it into the password manager
   nano backup.env
   ```

   ```ini
   RESTIC_REPOSITORY=s3:https://s3.us-east-005.backblazeb2.com/krushisetu-backup-abc123
   RESTIC_PASSWORD=<the password from openssl>
   AWS_ACCESS_KEY_ID=<keyID>
   AWS_SECRET_ACCESS_KEY=<applicationKey>
   BACKUP_PING_URL=
   ```

   No quotes, no spaces around `=`. Then `chmod 600 backup.env`.

4. **Save `backup.env` outside the server:** in the password manager **and printed on paper**. Without `RESTIC_PASSWORD` nobody can open the backups, you included. If the server is lost, this file is how you get everything back.
5. **First backup, a restore test, and the nightly run:**

   ```bash
   bash deploy/backup.sh                    # about a minute; ends with "Backup done"
   bash deploy/restore.sh test              # loads it into a side database, shows row counts, deletes it
   sudo bash deploy/backup.sh --install     # every night at 02:30 from now on
   ```

After the first backup, the monitoring's Backups dashboard shows "0.0 hours" and the "Backup missing" alert stays quiet.

---

## 11. Monitoring

The monitoring started together with the site in section 8. Now check it and test the email.

### 11.1 Open Grafana

Grafana can't be reached from the internet, on purpose. In **PowerShell on your computer**:

```powershell
ssh -L 3000:localhost:3000 pranav@1.2.3.4
```

Keep that window open and go to `http://localhost:3000`. Log in as `admin`; the password is `GRAFANA_ADMIN_PASSWORD` (to see it, **on the server**: `grep GRAFANA_ADMIN_PASSWORD .env`).

### 11.2 Check the dashboards

**Dashboards → Krushisetu** has six dashboards. Open each once:

| Dashboard | Should show now |
| --- | --- |
| **Site** | "Up", requests per minute, certificate days left (about 89) |
| **Server** | CPU, memory, disk in use (a few %) |
| **Containers** | "Site containers running: 5", "Unhealthy: 0", a table of all containers |
| **Database and Redis** | Both "Up", the database size |
| **Logs** | The newest log lines; pick `backend` and type `ERROR` to search |
| **Backups** | The backup of section 10 |

### 11.3 Test the alert email

**Alerting → Contact points → `email` → Test.** The email must arrive within a minute (look in spam too, and mark it "not spam"). If not:

```bash
docker compose logs --tail 50 grafana | grep -i -E "smtp|email"
```

It usually names the problem: a wrong app password, spaces left in it, or 2-Step Verification off.

Then **Alerting → Alert rules**: all 13 rules should be **Normal**.

### 11.4 A check from outside

If the whole server stops, the monitoring stops with it. UptimeRobot covers that, for free: **Add New Monitor** → type **HTTP(s)** → URL `https://krushisetu.in/api/health/` → every 5 minutes → alert to your email.

---

## 12. Final checks before opening

Tick each one before you tell people about the site.

| # | Check | How |
| --- | --- | --- |
| 1 | Site opens with the padlock; http and www move to `https://krushisetu.in` | Browser |
| 2 | All containers healthy | `docker compose ps` |
| 3 | Places load in the sign-up form (district → taluka → village) | Sign-up page |
| 4 | Super Admin login works; the admin panel opens | Site |
| 5 | **SMS login codes arrive** | Section 9.3 |
| 6 | Google sign-in works | Section 9.1 |
| 7 | A real payment works and gives the credits; a refund works | Section 9.2, live keys |
| 8 | `PAYMENT_GATEWAY=razorpay` (not `simulator`) | `grep PAYMENT_GATEWAY .env` |
| 9 | Photo upload works (a listing with photos) | Site |
| 10 | First backup done; restore test passed; nightly run installed | `bash deploy/restore.sh list`; `systemctl list-timers krushisetu-backup.timer` |
| 11 | `backup.env` and `.env` saved outside the server | Password manager, paper |
| 12 | Grafana opens; the test email arrived; all 13 alerts Normal | Section 11 |
| 13 | UptimeRobot monitor is green | uptimerobot.com |
| 14 | `docker compose logs backend` shows no warnings except while SMS is still the console sender | Server |

---

## 13. After the launch

### 13.1 Putting a new version live

1. On your computer: change, commit, push a branch, open a pull request.
2. Wait for the green checks (CI and Security), then merge to `main`.
3. **On the server:**

   ```bash
   cd /opt/krushisetu
   bash deploy/deploy.sh
   ```

It builds the new images while the old version keeps running, saves a copy of the database, swaps the containers (the site is away for 10–30 seconds), and checks HTTPS. **If the new version doesn't come up healthy, it starts the version before again by itself.** The images of the live version and the one before are kept, so going back takes seconds:

```bash
bash deploy/rollback.sh
```

### 13.2 Everyday commands

| Task | Command |
| --- | --- |
| Which version is live | `cat deploy/.state/current` |
| Are all containers healthy | `docker compose ps` |
| Errors of the site | `docker compose logs --tail 100 backend` (or the Logs dashboard) |
| After changing `.env` | `docker compose up -d` |
| Restart one container | `docker compose restart backend` |
| Django commands | `docker compose exec backend python manage.py <command>` |
| Disk space | `df -h /` and `docker system df` |
| Make a backup now | `bash deploy/backup.sh` |

### 13.3 After one good week

Set `HSTS_SECONDS=31536000` in `.env` (browsers then always use HTTPS for a year), then `docker compose up -d`.

### 13.4 Every month

- `bash deploy/restore.sh test`: a backup is only good if it can be restored.
- Look at the Server dashboard: disk and memory over the month.

---

## 14. When something goes wrong

| What you notice | First look | Usually |
| --- | --- | --- |
| An alert email | The email names the problem and what to check; Server Guide part 12 explains each of the 13 | |
| The site is down | `docker compose ps`, then `docker compose logs --tail 100 <the unhealthy one>` | `docker compose up -d`; after an update: `bash deploy/rollback.sh` |
| An update broke something | `bash deploy/rollback.sh` | If it changed the tables: `bash deploy/restore.sh file backups/pre-deploy-<date>.dump` |
| Data was deleted | `bash deploy/restore.sh list`, then `bash deploy/restore.sh database <id>` | Asks you to type RESTORE; a copy from just before is kept |
| Photos were deleted | `bash deploy/restore.sh photos` | Existing photos are left alone |
| The first start fails at HTTPS | `nslookup krushisetu.in` | DNS not ready yet |
| No alert emails | `docker compose logs grafana \| grep -i email` | Wrong or spaced app password |
| Can't log in over SSH | Hostinger panel → VPS → **Browser terminal** (or the root window) | Wrong key file; fail2ban blocked your address for an hour |
| The server is lost completely | Server Guide part 10: a new server, `backup.env`, `restore.sh settings`, `deploy.sh`, `restore.sh database` and `photos` | About an hour |

---

## 15. Quick reference

### All secrets, and where each one lives

| Secret | Made by | Lives in | Also save in |
| --- | --- | --- | --- |
| SSH key `id_ed25519` and its passphrase | You (section 2.2) | Your computer | A safe copy |
| Root password, `pranav`'s password | You (sections 4, 5) | Hostinger / the server | Password manager |
| `DJANGO_SECRET_KEY`, `DB_PASSWORD`, `POSTGRES_ADMIN_PASSWORD`, `GRAFANA_ADMIN_PASSWORD`, `MONITORING_DB_PASSWORD` | The server (section 7) | `.env` | Password manager |
| Gmail app password (`SMTP_PASSWORD`) | Google | `.env` | Password manager |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Razorpay / you | `.env` | Password manager |
| `GOOGLE_CLIENT_ID` | Google Cloud | `.env` | (not secret) |
| `RESTIC_PASSWORD`, B2 `keyID` and `applicationKey` | You / Backblaze (section 10) | `backup.env` | Password manager **and paper** |

### What is on the server

| Path | What | In Git? |
| --- | --- | --- |
| `/opt/krushisetu` | The project | Yes |
| `/opt/krushisetu/.env` | All settings and secrets | **No** |
| `/opt/krushisetu/backup.env` | Backup settings and password | **No** |
| `/opt/krushisetu/backups/` | Local database copies (before updates and restores) and the backup marker | **No** |
| `/opt/krushisetu/deploy/.state/` | Which version is live, and the one before | **No** |
| Docker volumes | The database, photos, certificates, monitoring data | **No** (in the B2 backup: database, photos, `.env`) |

**Never run `docker compose down -v` on the server:** `-v` deletes all volumes, which means the database, the photos and the certificates.

### The order, in one list

1. Merge to `main`, checks green
2. SSH key
3. Accounts (start SMS/DLT and Razorpay KYC early)
4. Buy KVM 2 (Ubuntu 24.04, your SSH key)
5. DNS: two A records, no AAAA
6. `setup-server.sh`, check login, reboot
7. Deploy key, clone to `/opt/krushisetu`
8. `.env`: the five secrets, then the rest
9. `bash deploy/deploy.sh`
10. `load_places`, `createsuperuser`
11. Google sign-in, Razorpay webhook (test, then live)
12. `backup.env`, first backup, `restore.sh test`, `--install`
13. Grafana: dashboards, test email; UptimeRobot
14. SMS provider connected
15. Final checks (section 12), then open the site
16. After a week: `HSTS_SECONDS=31536000`
