#!/usr/bin/env bash
# Puts a version of the site live, on the server, from the main project folder:
#
#   bash deploy/deploy.sh             the newest commit of main on GitHub
#   bash deploy/deploy.sh 6c70857     a particular commit
#
# Steps: get the code, build the images, save a copy of the database, start the new version,
# check it answers over HTTPS. If it doesn't, the version before is started again by itself.
# The site is down for about 10 to 30 seconds while the containers are replaced.

# shellcheck source=deploy/common.sh
source "$(dirname "$0")/common.sh"
# Everything is inside main(), so bash reads the whole script before "git checkout" swaps
# this file for another version of it.
main() {
  need_env
  lock
  need_clean
  local ref=${1:-origin/main} new current

  step "Getting the code from GitHub"
  git fetch --prune --quiet origin
  new=$(git rev-parse --quiet --verify --short=12 "$ref^{commit}") || die "Unknown version: $ref"
  current=$(state_get current)
  if [ "$new" = "$current" ]; then
    echo "Version $new is already live. Nothing to do."
    exit 0
  fi
  echo "Live now: ${current:-nothing yet}    New: $new  ($(git log -1 --format='%s' "$new"))"

  step "Building the images of $new"
  git checkout --quiet --detach "$new"
  IMAGE_TAG=$new docker compose build --pull

  step "Safety copy of the database"
  db_snapshot pre-deploy

  step "Starting $new"
  if start_version "$new" && site_healthy; then
    mark_live "$new"
    prune_images
    step "Done: $new is live"
    docker compose ps --format 'table {{.Service}}\t{{.Status}}'
    exit 0
  fi

  # The new version didn't come up healthy.
  docker compose ps -a --format 'table {{.Service}}\t{{.Status}}' || true
  docker compose logs --tail 30 migrate backend web 2>/dev/null || true
  if [ -z "$current" ]; then
    die "The first start failed (logs above). If the HTTPS check failed: does the domain's DNS point to this server yet, and are ports 80 and 443 open?"
  fi

  warn "Version $new didn't start healthy (logs above). Going back to $current."
  git checkout --quiet --detach "$current"
  if start_version "$current" && site_healthy; then
    prune_images   # the images of the version that failed
    warn "Version $current is live again. If $new changed the database tables, the old code may misbehave; the copy from before is in $BACKUP_DIR/ (restore: bash deploy/restore.sh file <file>)."
    exit 1
  fi
  die "Going back failed too. Look at: docker compose ps, docker compose logs backend"
}

main "$@"
