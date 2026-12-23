# Krushisetu – Server Guide

How to put the site on a server, update it, go back to an older version, back it up and get data back.
Everything runs on one Hostinger KVM 2 server (2 CPU, 8 GB memory) with Ubuntu 24.04, in Docker.

The scripts are in [deploy/](../deploy/). Run them **from the main folder** (`/opt/krushisetu`) and always
with `bash` in front:

| Script | What it does | When |
| --- | --- | --- |
| `setup-server.sh <user>` | Makes the new server safe and installs Docker | Once, as root |
| `deploy.sh [version]` | Puts the newest code (or a chosen version) live; goes back by itself if it breaks | Every update |
| `rollback.sh [version]` | Goes back to the version before (or a chosen one) | When an update is bad |
| `backup.sh` | Database, photos and `.env` to Backblaze B2, encrypted | Every night by itself |
| `restore.sh ...` | Gets data back from a backup | Test monthly; in an emergency |

Contents:
1. [What to buy](#1-what-to-buy)
2. [SSH key on your computer](#2-ssh-key-on-your-computer)
3. [Domain (DNS)](#3-domain-dns)
4. [Prepare the server](#4-prepare-the-server)
5. [Get the code](#5-get-the-code)
6. [Settings (.env)](#6-settings-env)
7. [First start](#7-first-start)
8. [Backups](#8-backups)
9. [Everyday work](#9-everyday-work)
10. [When something goes wrong](#10-when-something-goes-wrong)
11. [Good to know](#11-good-to-know)

---

## 1. What to buy

| What | Where | Notes |
| --- | --- | --- |
| Server | Hostinger, **KVM 2** | Operating system: **Ubuntu 24.04** (plain, no control panel). Data centre: India if offered (closest to the users) |
| Domain | Any registrar (Hostinger is fine) | e.g. `krushisetu.in` |
| Backup storage | [Backblaze B2](https://www.backblaze.com/cloud-storage) | Pay per use; the first 10 GB are free |

## 2. SSH key on your computer

An SSH key is a pair of files: the private one stays on your computer, the public one goes on the server.
With it you log in without a password, and nobody can guess their way in.

In PowerShell on your computer:

```powershell
ssh-keygen -t ed25519 -C "krushisetu server"     # press Enter for the file; DO choose a passphrase
type $env:USERPROFILE\.ssh\id_ed25519.pub         # the public key: one line starting with ssh-ed25519
```

When you buy the server, Hostinger asks for an SSH key: paste that one line. (Or later, in the
Hostinger panel: VPS → Settings → SSH keys.)

Keep `id_ed25519` (without `.pub`) private. Make a copy of it in a safe place: without it you can't log in.

## 3. Domain (DNS)

In the domain's DNS settings, make two **A** records pointing to the server's IP address
(in the Hostinger panel under VPS → Overview):

| Type | Name | Points to |
| --- | --- | --- |
| A | `@` | server IP |
| A | `www` | server IP |

**Delete any AAAA record** for `@` and `www`. Over IPv6 all visitors would share one address, and so one
login limit. Changes take from a few minutes to a few hours. Check with `nslookup krushisetu.in`.

## 4. Prepare the server

From the main folder of the project on your computer (PowerShell), copy the script up and run it
(replace `1.2.3.4` with the server IP and `pranav` with the user name you want):

```powershell
scp deploy/setup-server.sh root@1.2.3.4:
ssh root@1.2.3.4 "bash setup-server.sh pranav"
```

It asks you once to choose a password for `pranav` (`sudo` asks for it).
Then, **without closing that window**, open a new one and check that you get in:

```powershell
ssh pranav@1.2.3.4
sudo reboot          # restarts the server once, with all updates applied
```

If the new login doesn't work, the old root window is still open to fix it. From now on `root` can't log
in over SSH, and passwords aren't accepted: only your key.

What the script did: system updates and automatic security updates (restart at 04:30 when needed), the
user with sudo, SSH key-only, the firewall (only SSH, 80 and 443 open), fail2ban (blocks an address for
an hour after 5 wrong logins), 2 GB swap, Docker with log size limits, time zone India, and the empty
folder `/opt/krushisetu`. It is safe to run again.

## 5. Get the code

The repository is private, so the server gets its own **read-only** key for it (a "deploy key").
On the server (`ssh pranav@1.2.3.4`):

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_krushisetu -N "" -C "krushisetu server"
cat ~/.ssh/github_krushisetu.pub
```

On GitHub: the repository → Settings → Deploy keys → Add deploy key. Title "server", paste the line, and
**leave "Allow write access" off**. Then on the server:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/github_krushisetu
  IdentitiesOnly yes
EOF
git clone git@github.com:Rukhmani-Treasures-Pvt-Ltd/Krushisetu-web.git /opt/krushisetu
cd /opt/krushisetu
```

(Type `yes` when it asks about github.com's fingerprint.) All commands below are run in `/opt/krushisetu`.

## 6. Settings (.env)

```bash
cp .env.production.example .env
chmod 600 .env          # only you can read it
nano .env               # fill it in; save with Ctrl+O, Enter, exit with Ctrl+X
```

Each line has a note in the file. In short:

- `SITE_DOMAIN`: the domain without `https://` or `www`, e.g. `krushisetu.in`
- `ACME_EMAIL`: your email, for certificate warnings
- `DJANGO_SECRET_KEY`, `DB_PASSWORD`, `POSTGRES_ADMIN_PASSWORD`: make each with `openssl rand -hex 32`
  (a different one each time)
- `GOOGLE_CLIENT_ID`, `RAZORPAY_*`: from the Google and Razorpay dashboards
- `SMS_BACKEND`: stays the console sender until the SMS provider (DLT + 2Factor) is ready; until then
  login codes only appear in the log (`docker compose logs backend | grep "SMS to"`)
- `HSTS_SECONDS`: leave it at 3600 for the first week; when everything works, set it to `31536000`
  and run `docker compose up -d`

## 7. First start

```bash
bash deploy/deploy.sh
```

The first time takes 5–10 minutes (it builds everything and gets the HTTPS certificate). At the end it
shows all containers as healthy. Then, once:

```bash
docker compose exec backend python manage.py load_places       # villages, talukas, districts
docker compose exec backend python manage.py createsuperuser   # your admin login (phone number)
```

Open `https://krushisetu.in`. Also check that `http://krushisetu.in` and `https://www.krushisetu.in`
both end up at `https://krushisetu.in`.

If the first start fails at the HTTPS check, it is almost always DNS (part 3) not pointing to the
server yet. Wait, check with `nslookup`, and run `bash deploy/deploy.sh` again.

Razorpay: in the Razorpay dashboard set the webhook URL to `https://krushisetu.in/api/payments/webhook/`
with the same secret as `RAZORPAY_WEBHOOK_SECRET`.

## 8. Backups

Every night at 02:30 the server sends three things to Backblaze B2, encrypted with a password only you
have: the database, the uploaded photos and `.env`. Kept: every day for a week, every week for a
month, every month for 6 months. Every Sunday it also reads back 5% of the stored data to check it.

### Set up (once)

1. On Backblaze: **Create a Bucket**, name e.g. `krushisetu-backup-<random>` (names are global),
   **Private**. Note the **Endpoint** shown with it, e.g. `s3.us-east-005.backblazeb2.com`.
2. **Application Keys** → Add a New Application Key: allow access to **this bucket only**, Read and Write.
   Note the `keyID` and `applicationKey` (shown once).
3. On the server:

   ```bash
   openssl rand -hex 32      # this is the backup password: copy it
   nano backup.env
   ```

   ```ini
   RESTIC_REPOSITORY=s3:https://s3.us-east-005.backblazeb2.com/krushisetu-backup-abc123
   RESTIC_PASSWORD=<the password from openssl>
   AWS_ACCESS_KEY_ID=<keyID>
   AWS_SECRET_ACCESS_KEY=<applicationKey>
   BACKUP_PING_URL=
   ```

   No quotes and no spaces around `=`. Then `chmod 600 backup.env`.

4. **Save `backup.env` somewhere outside the server** (a password manager, and printed on paper).
   Without `RESTIC_PASSWORD` the backups can't be opened by anyone, you included. If the server is lost,
   this file is how you get everything back.
5. Run one backup by hand, test it, and turn on the nightly run:

   ```bash
   bash deploy/backup.sh
   bash deploy/restore.sh test
   sudo bash deploy/backup.sh --install
   ```

6. Optional but useful: a free check on [healthchecks.io](https://healthchecks.io) ("period 1 day, grace
   2 hours"). Put its ping URL in `BACKUP_PING_URL`. If a night's backup doesn't arrive, it emails you.

### Check

```bash
bash deploy/restore.sh list                              # all backups
journalctl -u krushisetu-backup --no-pager | tail -n 30  # the last nightly runs
```

**Once a month, run `bash deploy/restore.sh test`.** It loads the newest backup into a side database,
shows how many rows the biggest tables have, and deletes it again. The live site isn't touched. A
backup is only good if it can be restored.

## 9. Everyday work

All in `/opt/krushisetu`.

| Task | Command |
| --- | --- |
| Put the newest code from GitHub live | `bash deploy/deploy.sh` |
| Put a particular version live | `bash deploy/deploy.sh 6c70857` |
| Go back to the version before | `bash deploy/rollback.sh` |
| Which version is live | `cat deploy/.state/current` and `git log --oneline -5` |
| Are all containers healthy | `docker compose ps` |
| Errors of the site | `docker compose logs --tail 100 backend` (add `-f` to keep watching) |
| Requests to the site | `docker compose logs --tail 100 web` |
| After changing `.env` | `docker compose up -d` |
| Restart one container | `docker compose restart backend` |
| Django commands | `docker compose exec backend python manage.py <command>` |
| Disk space | `df -h /` and `docker system df` |

How an update works: push to `main` on GitHub (after the checks there are green), then on the server
`bash deploy/deploy.sh`. It:

1. refuses if files on the server were changed by hand (undo with `git checkout -- .`),
2. gets the new code and builds the new images while the old version keeps running,
3. saves a copy of the database in `backups/pre-deploy-*.dump`,
4. replaces the containers (the site is away for about 10–30 seconds) and runs the database migrations,
5. checks the site answers over HTTPS. **If it doesn't, it starts the version before again by itself**
   and tells you so.

The images of the live version and the one before are kept, so `rollback.sh` takes seconds.

## 10. When something goes wrong

**The site is down.** `docker compose ps`: which container isn't healthy? Then
`docker compose logs --tail 100 <that one>`. Often `docker compose up -d` fixes it. If it started after
an update: `bash deploy/rollback.sh`.

**An update broke something that the checks didn't catch.** `bash deploy/rollback.sh`. If the update
changed the database and the old version now misbehaves, also restore the copy from just before the
update: `bash deploy/restore.sh file backups/pre-deploy-<date>.dump`.

**Data was deleted or damaged.**

```bash
bash deploy/restore.sh list                    # pick the backup from before the damage
bash deploy/restore.sh database <backup-id>    # asks you to type RESTORE
```

Everything saved after that backup is lost, so be sure. A copy of the database from just before the
restore is saved in `backups/pre-restore-*.dump` in case it was the wrong one.

**Photos were deleted.** `bash deploy/restore.sh photos` (photos that are still there are left alone).

**The server is lost completely.** On a new server:

1. Parts 3 (point DNS to the new IP), 4 and 5.
2. Put your saved `backup.env` in `/opt/krushisetu` (`nano backup.env`, `chmod 600 backup.env`).
3. Get `.env` back: `bash deploy/restore.sh settings`, then `mv backups/restored.env .env` and
   `chmod 600 .env`.
4. `bash deploy/deploy.sh` (starts with an empty database).
5. `bash deploy/restore.sh database`, then `bash deploy/restore.sh photos`.
6. `sudo bash deploy/backup.sh --install`.

## 11. Good to know

- **Going back doesn't undo database changes.** A new version may add tables or columns; the older
  code usually ignores them. Removing or renaming a column is best done in two releases.
- **Docker skips the firewall** for ports it publishes. Only 80 and 443 are published, and those are
  meant to be open. Don't publish the database or Redis ports.
- **Copies on the server itself** in `backups/`: the newest 5 from before updates, 5 from before
  restores, 3 nightly and 3 restored. They are for quick undo, not a backup: B2 is the backup.
- **`docker compose down -v` deletes all data** (database, photos, certificates). Never use `-v` on the
  server.
- The files `.env`, `backup.env`, `backups/` and `deploy/.state/` are not in Git, on purpose.
