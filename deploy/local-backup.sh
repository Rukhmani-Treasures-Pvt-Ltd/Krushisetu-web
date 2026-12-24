#!/usr/bin/env bash
# A backup that you keep on your own computer: the database, the uploaded photos and .env in one file.
#
#   bash deploy/local-backup.sh                      make one: backups/local/krushisetu-<date>.tar
#   bash deploy/local-backup.sh restore <file.tar>   put the database and the photos back from one
#
# Usually you don't run it by hand: deploy/get-backup.ps1 on your computer runs it over SSH and
# downloads the file. The newest 2 files are kept here on the server as well.
# The file holds .env, so all the passwords: keep it private.

# shellcheck source=deploy/common.sh
source "$(dirname "$0")/common.sh"

LOCAL_DIR=$BACKUP_DIR/local
work='' file='' dump=''   # not "local": the clean-up on exit needs them

backend_running() { [ -n "$(docker compose ps -q --status running backend 2>/dev/null)" ]; }

make_backup() {
  need_env
  lock
  db_running || die "The database isn't running."
  backend_running || die "The backend isn't running (the photos are read through it)."

  local stamp version
  stamp=$(date +%Y%m%d-%H%M%S)
  work="$LOCAL_DIR/.work-$stamp"
  file="$LOCAL_DIR/krushisetu-$stamp.tar"
  (umask 077 && mkdir -p "$work")
  trap 'rm -rf "$work" "$file.part"' EXIT
  version=$(state_get current)

  step "Copying the database"
  (umask 077 && docker compose exec -T db pg_dump -U postgres -d "$(db_name)" -Fc > "$work/database.dump")
  # A copy that can't be read back is worse than none, because it looks fine.
  docker compose exec -T db pg_restore -l < "$work/database.dump" > /dev/null || die "The database copy is broken."

  step "Copying the photos"
  (umask 077 && docker compose exec -T backend tar -C /app/media -cf - . > "$work/photos.tar")
  tar -tf "$work/photos.tar" > /dev/null || die "The photos copy is broken."

  step "Copying the settings (.env)"
  (umask 077 && cp .env "$work/settings.env")

  cat > "$work/README.txt" <<EOF
Krushisetu backup, made $(date '+%d %B %Y, %H:%M') on $(hostname), version ${version:-unknown}.

  database.dump   the database (PostgreSQL, custom format)
  photos.tar      the uploaded photos
  settings.env    the .env file: ALL THE PASSWORDS. Keep this backup private.

To put it back, see docs/Deployment-Guide.md, section 10.
EOF
  (umask 077 && tar -C "$work" -cf "$file.part" README.txt database.dump photos.tar settings.env)
  mv "$file.part" "$file"

  # Keep the newest 2 here. (The names are made by this script, so "ls" is safe.)
  # shellcheck disable=SC2012
  ls -1t "$LOCAL_DIR"/krushisetu-*.tar | tail -n +3 | xargs -r rm -f

  step "Backup done"
  # deploy/get-backup.ps1 reads this line to know which file to download.
  echo "Saved: $file ($(du -h "$file" | cut -f1))"
}

restore_backup() {
  file=${1:-}
  [ -f "$file" ] || die "Give the backup file, for example: bash deploy/local-backup.sh restore backups/local/krushisetu-20270115-203000.tar"
  need_env
  tar -tf "$file" database.dump photos.tar settings.env > /dev/null 2>&1 || die "$file isn't a Krushisetu backup file."
  db_running || die "The database isn't running."
  backend_running || die "The backend isn't running."

  dump="$BACKUP_DIR/fromlocal-$(date +%Y%m%d-%H%M%S).dump"
  (umask 077 && mkdir -p "$BACKUP_DIR" && tar -xOf "$file" database.dump > "$dump")
  trap 'rm -f "$dump"' EXIT
  # Asks you to type RESTORE, and keeps a copy of the database from just before (backups/pre-restore-*).
  bash deploy/restore.sh file "$dump"

  step "Putting back the photos (photos that are there already are left alone)"
  tar -xOf "$file" photos.tar | docker compose exec -T backend tar -C /app/media -xf - --skip-old-files

  (umask 077 && tar -xOf "$file" settings.env > "$BACKUP_DIR/restored.env")
  step "All done: database and photos are back. The backed-up settings are in $BACKUP_DIR/restored.env (compare them with .env; delete the file when done)"
}

case ${1:-} in
  '') make_backup ;;
  restore) restore_backup "${2:-}" ;;
  *) sed -n '4,5p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
