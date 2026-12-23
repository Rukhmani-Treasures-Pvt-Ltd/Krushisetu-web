#!/usr/bin/env bash
# Copies the database, the uploaded photos and .env to Backblaze B2, encrypted, with restic.
#
#   bash deploy/backup.sh                  make a backup now
#   sudo bash deploy/backup.sh --install   run it by itself every night at 02:30
#
# Kept: one backup a day for 7 days, one a week for 4 weeks, one a month for 6 months.
# Settings (where to and the passwords) are in backup.env, which is not in Git.

# shellcheck source=deploy/common.sh
source "$(dirname "$0")/common.sh"

if [ "${1:-}" = --install ]; then
  [ "$(id -u)" = 0 ] || die "Run it with sudo: sudo bash deploy/backup.sh --install"
  owner=${SUDO_USER:-}
  [ -n "$owner" ] && [ "$owner" != root ] || die "Run it with sudo from your own user, not as root."
  cat > /etc/systemd/system/krushisetu-backup.service <<EOF
[Unit]
Description=Krushisetu backup to Backblaze B2
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
User=$owner
WorkingDirectory=$PWD
ExecStart=/bin/bash $PWD/deploy/backup.sh
EOF
  cat > /etc/systemd/system/krushisetu-backup.timer <<'EOF'
[Unit]
Description=Krushisetu backup every night

[Timer]
OnCalendar=*-*-* 02:30:00
RandomizedDelaySec=10m
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now krushisetu-backup.timer
  systemctl list-timers krushisetu-backup.timer --no-pager
  echo "Installed. See the last runs with: journalctl -u krushisetu-backup --no-pager | tail -n 50"
  exit 0
fi

need_env
[ -f backup.env ] || die "No backup.env here. See docs/Server-Guide.md, part 'Backups'."
[ "$(stat -c %a backup.env)" = 600 ] || die "backup.env must be readable by you only: chmod 600 backup.env"
lock
trap 'warn "The backup FAILED (see above)."' ERR

step "Copying the database"
db_running || die "The database isn't running."
mkdir -p "$BACKUP_DIR"
dump="$BACKUP_DIR/nightly-$(date +%Y%m%d-%H%M%S).dump"
(umask 077 && docker compose exec -T db pg_dump -U postgres -d "$(db_name)" -Fc > "$dump.part")
# A copy that can't be read back is worse than none, because it looks fine.
docker compose exec -T db pg_restore -l < "$dump.part" > /dev/null || die "The new database copy is broken."
mv "$dump.part" "$dump"
keep_newest 3 nightly   # keep the newest 3 here as well
echo "$dump ($(du -h "$dump" | cut -f1))"

media=$(media_volume)
[ -n "$media" ] || die "The photos volume wasn't found."

step "Sending the copy to the backup store"
restic_run -- cat config > /dev/null 2>&1 || restic_run -- init
restic_run \
  -v "$PWD/$dump:/backup/database/krushisetu.dump:ro" \
  -v "$media:/backup/media:ro" \
  -v "$PWD/.env:/backup/settings/.env:ro" \
  -- backup /backup --host krushisetu --tag nightly --no-scan

step "Removing old backups"
restic_run -- forget --host krushisetu --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune

if [ "$(date +%u)" = 7 ]; then
  step "Sunday: reading back 5% of the stored data to check it"
  restic_run -- check --read-data-subset 5%
fi

# For the monitoring: when the last good backup finished, and how big the database copy was.
# Grafana emails you when this is more than 26 hours old (monitoring/grafana/provisioning/alerting).
install -d -m 755 "$BACKUP_DIR/metrics"
cat > "$BACKUP_DIR/metrics/backup.prom.part" <<EOF
# HELP krushisetu_backup_last_success_timestamp_seconds When the last good backup finished.
# TYPE krushisetu_backup_last_success_timestamp_seconds gauge
krushisetu_backup_last_success_timestamp_seconds $(date +%s)
# HELP krushisetu_backup_database_bytes Size of the database copy in the last good backup.
# TYPE krushisetu_backup_database_bytes gauge
krushisetu_backup_database_bytes $(stat -c %s "$dump")
EOF
chmod 644 "$BACKUP_DIR/metrics/backup.prom.part"
mv "$BACKUP_DIR/metrics/backup.prom.part" "$BACKUP_DIR/metrics/backup.prom"

# Tells an outside watcher (a heartbeat check, e.g. healthchecks.io) that the backup worked. If this ping
# doesn't come, it emails you.
ping_url=$(sed -n 's/^BACKUP_PING_URL=//p' backup.env | tail -n 1)
if [ -n "$ping_url" ]; then
  curl -fsS --max-time 10 --retry 3 "$ping_url" > /dev/null || warn "The heartbeat ping didn't go through."
fi
step "Backup done"
