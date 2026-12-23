#!/bin/bash
# Runs at every start (docker-compose.monitoring.yml, "monitoring-db-user"): makes sure the database
# user "monitoring" exists with the password from .env. It can read statistics only: it can't change
# data, and it is limited to 3 connections.
set -euo pipefail

psql --set ON_ERROR_STOP=1 --quiet \
     --set name="$DB_NAME" --set password="$MONITORING_DB_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE monitoring LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'monitoring')
\gexec
ALTER ROLE monitoring WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 3 PASSWORD :'password';
ALTER ROLE monitoring SET default_transaction_read_only = on;
GRANT pg_monitor TO monitoring;
GRANT CONNECT ON DATABASE :"name" TO monitoring;
SQL
echo "Database user 'monitoring' is ready."
