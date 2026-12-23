# shellcheck shell=bash
# Shared by the server scripts in this folder (sourced, not run on its own).
# Every script runs from the main project folder, where docker-compose.prod.yml and .env are.

set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

STATE_DIR=deploy/.state        # which version is live, and the one before (not in Git)
BACKUP_DIR=backups             # database copies on the server (not in Git)
RESTIC_IMAGE=restic/restic:0.20.0

# Colours only on a screen, not in the log of the nightly backup.
if [ -t 2 ]; then G=$'\e[1;32m' Y=$'\e[1;33m' R=$'\e[1;31m' N=$'\e[0m'; else G='' Y='' R='' N=''; fi
step() { printf '\n%s==> %s%s\n' "$G" "$*" "$N"; }
warn() { printf '%sWARNING: %s%s\n' "$Y" "$*" "$N" >&2; }
die()  { printf '%sERROR: %s%s\n' "$R" "$*" "$N" >&2; exit 1; }

# One setting from .env (the file is never run as a script, so a value can't run commands).
env_get() { sed -n "s/^$1=//p" .env | tail -n 1; }
db_name() { local n; n=$(env_get DB_NAME); echo "${n:-krushisetu}"; }
db_user() { local n; n=$(env_get DB_USER); echo "${n:-krushisetu}"; }

need_env() {
  [ -f .env ] || die "No .env here. Copy .env.production.example to .env and fill it in first."
  [ -n "$(env_get SITE_DOMAIN)" ] || die "SITE_DOMAIN is empty in .env."
  docker info >/dev/null 2>&1 || die "Docker isn't running, or this user isn't in the docker group (log out and in again after setup)."
}

# Changed files here would be carried into another version, or end up in the images without being in Git.
need_clean() {
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git status --short --untracked-files=no
    die "Files in this folder were changed by hand (above). Undo that first: git checkout -- ."
  fi
}

state_get() { cat "$STATE_DIR/$1" 2>/dev/null || true; }
state_set() { mkdir -p "$STATE_DIR"; printf '%s\n' "$2" > "$STATE_DIR/$1"; }

# Only one deploy, rollback, backup or restore at a time.
lock() {
  exec 9> /tmp/krushisetu-deploy.lock
  flock -n 9 || die "Another deploy, rollback, backup or restore is running. Try again when it has finished."
}

db_running() { [ -n "$(docker compose ps -q --status running db 2>/dev/null)" ]; }

# A copy of the database in backups/, before anything risky. $1 = a word for the file name.
db_snapshot() {
  db_running || { warn "The database isn't running, so no safety copy was made."; return 0; }
  mkdir -p "$BACKUP_DIR"
  local file
  file="$BACKUP_DIR/$1-$(date +%Y%m%d-%H%M%S).dump"
  (umask 077 && docker compose exec -T db pg_dump -U postgres -d "$(db_name)" -Fc > "$file.part")   # yours only
  mv "$file.part" "$file"
  echo "Safety copy: $file ($(du -h "$file" | cut -f1))"
  keep_newest 5 "$1"
}

# Our own copies in backups/, newest first. $1 = the kind (pre-deploy, nightly, ...), or * for all.
# (The names are made by these scripts, so "ls" is safe here.)
# shellcheck disable=SC2012,SC2086
dumps() { ls -1t "$BACKUP_DIR"/$1-*.dump 2>/dev/null || true; }

# Deletes all but the newest $1 copies of kind $2.
keep_newest() { dumps "$2" | tail -n +$(($1 + 1)) | xargs -r rm -f; }

# The site answers through Caddy with HTTPS, as a visitor would. DEPLOY_HTTPS_PORT and DEPLOY_INSECURE
# exist only for tests on a computer without a real certificate.
site_healthy() {
  local domain port tries=${1:-30}
  domain=$(env_get SITE_DOMAIN)
  port=${DEPLOY_HTTPS_PORT:-443}
  for _ in $(seq "$tries"); do
    if curl -fsS ${DEPLOY_INSECURE:+--insecure} --max-time 10 --resolve "$domain:$port:127.0.0.1" \
        "https://$domain:$port/api/health/" >/dev/null 2>&1; then
      return 0
    fi
    sleep 3
  done
  return 1
}

# The Docker volume that holds the uploaded photos.
media_volume() {
  local project
  project=$(env_get COMPOSE_PROJECT_NAME)
  docker volume ls -q --filter "label=com.docker.compose.project=${project:-krushisetu}" \
    --filter label=com.docker.compose.volume=media | head -n 1
}

# restic (the backup program) in its own container, with the settings from backup.env.
# Extra "docker run" options (folders to mount) go before "--", restic's own after it.
restic_run() {
  [ -f backup.env ] || die "No backup.env here. See docs/Server-Guide.md, part 'Backups'."
  local repo opts=()
  repo=$(sed -n 's/^RESTIC_REPOSITORY=//p' backup.env | tail -n 1)
  case $repo in /*) mkdir -p "$repo"; opts+=(-v "$repo:$repo") ;; esac   # a folder on this computer (tests)
  while [ $# -gt 0 ] && [ "$1" != -- ]; do opts+=("$1"); shift; done
  shift
  docker run --rm --env-file backup.env -v krushisetu-restic-cache:/root/.cache/restic \
    "${opts[@]}" "$RESTIC_IMAGE" "$@"
}

image_prefix() { local p; p=$(env_get IMAGE_PREFIX); echo "${p:-krushisetu}"; }

# Starts the version $1 (a commit) whose images are already built.
start_version() {
  # The monitoring reads the backup marker from here (docker-compose.monitoring.yml). Made now, or
  # Docker would make it, owned by root, and backup.sh couldn't write in it.
  install -d -m 755 "$BACKUP_DIR/metrics"
  IMAGE_TAG=$1 docker compose up -d --remove-orphans --wait --wait-timeout 300
}

# Records $1 as the live version, and names its images "latest" too, so that everyday commands
# without IMAGE_TAG (docker compose up -d, docker compose run ...) use the live version.
mark_live() {
  local p
  p=$(image_prefix)
  [ "$1" = "$(state_get current)" ] || state_set previous "$(state_get current)"
  state_set current "$1"
  docker tag "$p-backend:$1" "$p-backend:latest"
  docker tag "$p-web:$1" "$p-web:latest"
}

# Deletes the images of versions that are neither live nor the one before.
prune_images() {
  local keep_a keep_b
  keep_a=$(state_get current)
  keep_b=$(state_get previous)
  docker image ls --format '{{.Repository}}:{{.Tag}}' \
    | grep -E "^$(image_prefix)-(backend|web):[0-9a-f]{12}\$" \
    | grep -vE ":(${keep_a:-none}|${keep_b:-none})$" \
    | xargs -r docker image rm >/dev/null 2>&1 || true
}
