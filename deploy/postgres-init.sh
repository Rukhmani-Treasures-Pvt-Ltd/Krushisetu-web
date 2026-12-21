#!/bin/bash
# Runs once, when the database volume is new: the site signs in to PostgreSQL as an ordinary user
# that owns only its own database, not as the "postgres" administrator.
set -euo pipefail

psql --username postgres --set ON_ERROR_STOP=1 \
     --set name="$DB_NAME" --set user="$DB_USER" --set password="$DB_PASSWORD" <<'SQL'
CREATE ROLE :"user" LOGIN PASSWORD :'password';
CREATE DATABASE :"name" OWNER :"user";
REVOKE CONNECT ON DATABASE :"name" FROM PUBLIC;
SQL
