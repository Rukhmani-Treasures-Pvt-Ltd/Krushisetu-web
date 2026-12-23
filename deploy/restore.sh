#!/usr/bin/env bash
# Gets data back from the backups.
#
#   bash deploy/restore.sh list                    the backups there are
#   bash deploy/restore.sh test [backup]           restores the database to a side copy, counts rows,
#                                                  and deletes it. The live site is not touched.
#   bash deploy/restore.sh database [backup]       REPLACES the live database with a backup
#   bash deploy/restore.sh file <file.dump>        REPLACES the live database with a copy in backups/
#   bash deploy/restore.sh photos [backup]         puts back photos that were deleted
#   bash deploy/restore.sh settings [backup]       saves the backed-up .env as backups/restored.env
#
# [backup] is an ID from "list"; without it, the newest backup is used.

# shellcheck source=deploy/common.sh
source "$(dirname "$0")/common.sh"

usage() { sed -n '4,12p' "$0" | sed 's/^# \{0,1\}//'; exit 1; }

# Writes the database copy from a backup into a file in backups/.
fetch_dump() {
  mkdir -p "$BACKUP_DIR"
  local out
  out="$BACKUP_DIR/restored-$(date +%Y%m%d-%H%M%S).dump"
  (umask 077 && restic_run -- dump "${1:-latest}" /backup/database/krushisetu.dump --host krushisetu > "$out.part")
  docker compose exec -T db pg_restore -l < "$out.part" > /dev/null || die "That backup's database copy is broken."
  mv "$out.part" "$out"
  keep_newest 3 restored
  echo "$out"
}

# Runs SQL as the database administrator.
psql_admin() { docker compose exec -T -e PGOPTIONS='-c client_min_messages=warning' db psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

# Loads a database copy into database $2, owned by the site's own database user.
load_dump() {
  docker compose exec -T db pg_restore -U postgres -d "$2" --no-owner --no-acl --role "$(db_user)" \
    --exit-on-error < "$1"
}

# Replaces the live database with the copy in file $1.
replace_database() {
  local file=$1 name user answer
  name=$(db_name)
  user=$(db_user)
  echo "This REPLACES the live database '$name' with $file."
  echo "Everything saved since that copy was made (new users, listings, payments) will be gone."
  read -r -p "Type RESTORE to go on: " answer || true
  [ "$answer" = RESTORE ] || die "Stopped. Nothing was changed."

  db_snapshot pre-restore
  step "Stopping the site's backend"
  docker compose stop backend scheduler
  step "Loading the copy"
  psql_admin -v name="$name" -v user="$user" <<'SQL'
DROP DATABASE IF EXISTS :"name" WITH (FORCE);
CREATE DATABASE :"name" OWNER :"user";
REVOKE CONNECT ON DATABASE :"name" FROM PUBLIC;
SQL
  load_dump "$file" "$name"
  step "Starting the backend again"
  docker compose start backend scheduler
  site_healthy || die "The site doesn't answer after the restore. Look at: docker compose logs backend"
  step "Restore done. If it was the wrong copy, the database from just before is in $BACKUP_DIR/pre-restore-*.dump"
}

case ${1:-} in
  # These two work on a new server too, before .env exists (it comes back with "settings").
  list|settings) docker info >/dev/null 2>&1 || die "Docker isn't running, or this user isn't in the docker group." ;;
  test|database|file|photos) need_env ;;
  *) usage ;;
esac
lock

case $1 in
  list)
    restic_run -- snapshots --host krushisetu
    ;;

  test)
    db_running || die "The database isn't running."
    step "Getting the database copy from the backup"
    file=$(fetch_dump "${2:-}")
    step "Loading it into a side database 'restore_test'"
    # Owned by the site's user, like the real database: since PostgreSQL 15 only the owner may add tables.
    psql_admin -v user="$(db_user)" <<'SQL'
DROP DATABASE IF EXISTS restore_test WITH (FORCE);
CREATE DATABASE restore_test OWNER :"user";
SQL
    trap 'psql_admin -c "DROP DATABASE IF EXISTS restore_test WITH (FORCE)" >/dev/null 2>&1; rm -f "$file"' EXIT
    load_dump "$file" restore_test
    step "Rows in the biggest tables of the backup"
    psql_admin -d restore_test -P footer=off <<'SQL'
SELECT table_name AS "table",
       (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name),
                                            false, true, '')))[1]::text::bigint AS "rows"
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY 2 DESC, 1
LIMIT 12;
SQL
    step "The test restore WORKED (the side database is deleted again)"
    ;;

  database)
    db_running || die "The database isn't running."
    step "Getting the database copy from the backup"
    file=$(fetch_dump "${2:-}")
    replace_database "$file"
    ;;

  file)
    [ -f "${2:-}" ] || die "Give a database copy, for example: bash deploy/restore.sh file $(dumps '*' | head -n 1)"
    db_running || die "The database isn't running."
    docker compose exec -T db pg_restore -l < "$2" > /dev/null || die "$2 isn't a readable database copy."
    replace_database "$2"
    ;;

  photos)
    media=$(media_volume)
    [ -n "$media" ] || die "The photos volume wasn't found."
    step "Putting back photos from the backup (photos that are there already are left alone)"
    restic_run -v "$media:/backup/media" -- \
      restore "${2:-latest}" --host krushisetu --include /backup/media --target / --overwrite never
    step "Photos restored"
    ;;

  settings)
    mkdir -p "$BACKUP_DIR"
    (umask 077 && restic_run -- dump "${2:-latest}" /backup/settings/.env --host krushisetu > "$BACKUP_DIR/restored.env")
    step "Saved as $BACKUP_DIR/restored.env (compare it with .env; delete it when done)"
    ;;
esac
