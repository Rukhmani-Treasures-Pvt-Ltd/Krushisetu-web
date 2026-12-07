#!/usr/bin/env bash
# Installs PostgreSQL and Redis in WSL Ubuntu and creates the Krushisetu database.
# Run it once from an Ubuntu terminal:
#   sudo bash /mnt/c/Users/Pranav/Documents/GitHub/Krushisetu-web/backend/scripts/setup-wsl-services.sh
# It is safe to run again: it skips what already exists and updates the password.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run with sudo." >&2
  exit 1
fi

ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env"
if [ ! -f "$ENV_FILE" ]; then
  echo "Missing $ENV_FILE (copy .env.example to .env first)." >&2
  exit 1
fi

# Read one KEY=value line from .env (ignores Windows line endings).
read_env() {
  grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '\r'
}

DB_NAME="$(read_env DB_NAME)"
DB_USER="$(read_env DB_USER)"
DB_PASSWORD="$(read_env DB_PASSWORD)"

for value in "$DB_NAME" "$DB_USER" "$DB_PASSWORD"; do
  if ! [[ "$value" =~ ^[A-Za-z0-9_-]+$ ]]; then
    echo "DB_NAME, DB_USER and DB_PASSWORD in .env must use only letters, numbers, - and _." >&2
    exit 1
  fi
done

echo "==> Installing PostgreSQL and Redis"
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y postgresql redis-server

echo "==> Starting both services and enabling them at boot"
systemctl enable --now postgresql redis-server

echo "==> Creating database user '$DB_USER' and database '$DB_NAME'"
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" | grep -q 1; then
  sudo -u postgres psql -qc "ALTER ROLE \"$DB_USER\" WITH LOGIN PASSWORD '$DB_PASSWORD'"
else
  sudo -u postgres psql -qc "CREATE ROLE \"$DB_USER\" WITH LOGIN PASSWORD '$DB_PASSWORD'"
fi
# CREATEDB lets Django's test runner create its temporary test database.
sudo -u postgres psql -qc "ALTER ROLE \"$DB_USER\" CREATEDB"
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1; then
  sudo -u postgres createdb -O "$DB_USER" "$DB_NAME"
fi

echo "==> Checking"
PGPASSWORD="$DB_PASSWORD" psql -h localhost -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT 'PostgreSQL: ' || version()"
echo "Redis: $(redis-cli ping)"

echo
echo "Done. PostgreSQL is on localhost:5432 and Redis on localhost:6379."
echo "Keep this Ubuntu window open while you work so WSL keeps running."
