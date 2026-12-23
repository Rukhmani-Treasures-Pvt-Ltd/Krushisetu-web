#!/usr/bin/env bash
# Goes back to an earlier version of the site, on the server, from the main project folder:
#
#   bash deploy/rollback.sh           the version that was live before this one
#   bash deploy/rollback.sh 69c9525   a particular commit
#
# The database is not changed back. If the newer version added tables or columns, the older code
# usually still works; if it doesn't, restore the copy deploy.sh made (bash deploy/restore.sh file ...).

# shellcheck source=deploy/common.sh
source "$(dirname "$0")/common.sh"
# Everything is inside main(), so bash reads the whole script before "git checkout" swaps
# this file for another version of it.
main() {
  need_env
  lock
  need_clean
  local current target wanted
  current=$(state_get current)
  wanted=${1:-$(state_get previous)}
  [ -n "$wanted" ] || die "No earlier version is known. Give one: bash deploy/rollback.sh <commit>"
  target=$(git rev-parse --quiet --verify --short=12 "$wanted^{commit}") || die "Unknown version: $wanted (see them with: git log --oneline)"
  [ "$target" != "$current" ] || die "Version $target is already live."

  echo "Live now: ${current:-unknown}    Going back to: $target  ($(git log -1 --format='%s' "$target"))"
  git checkout --quiet --detach "$target"

  # Images are kept for the live version and the one before; an older one is built again.
  if ! docker image inspect "$(image_prefix)-backend:$target" "$(image_prefix)-web:$target" >/dev/null 2>&1; then
    step "Building the images of $target (they were deleted)"
    IMAGE_TAG=$target docker compose build --pull
  fi

  step "Starting $target"
  start_version "$target" || die "Version $target didn't start. Look at: docker compose logs backend"
  site_healthy || die "Version $target started, but the site doesn't answer over HTTPS. Look at: docker compose logs web backend"

  mark_live "$target"
  step "Done: $target is live (the version before, $current, can be put back with: bash deploy/rollback.sh)"
}

main "$@"
