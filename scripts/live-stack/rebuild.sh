#!/bin/bash
# Rebuild the local live stack DB (pasihai_live) from scratch, then start the services.
#   GoTrue auth schema → roles shim → storage schema → numbered migrations → services
# Storage: if STORAGE_API_DIR points at a built supabase/storage checkout, the REAL
# Storage API creates the storage schema (its own migrations); otherwise a stand-in
# schema (shim-storage.sql) is used and /storage/v1 is not available.
set -e
cd "$(dirname "$0")"; . ./env.sh
[ -f keys.env ] || node keys.mjs > keys.env
. ./keys.env
MIG=${1:-$(cd ../../supabase/migrations && pwd)}
P="psql -h 127.0.0.1 -p 54329 -U postgres"
pkill -f "./auth serve" || true; pkill -f "postgrest postgrest.conf" || true; pkill -f "dist/start/server.js" || true; sleep 1
$P -qc "drop database if exists pasihai_live with (force)" -qc "create database pasihai_live"
$P -d pasihai_live -q -c "GRANT anon, authenticated, service_role TO authenticator; CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION supabase_auth_admin;"
./auth migrate > /dev/null 2>&1
$P -d pasihai_live -v ON_ERROR_STOP=1 -q -f shim-live.sql > /dev/null
if [ -n "${STORAGE_API_DIR:-}" ] && [ -f "$STORAGE_API_DIR/dist/start/server.js" ]; then
  bash storage.sh start
  for i in $(seq 1 40); do $P -d pasihai_live -Atc "select 1 from storage.migrations limit 1" >/dev/null 2>&1 && break; sleep 1; done
  $P -d pasihai_live -v ON_ERROR_STOP=1 -q -f storage-grants.sql > /dev/null
  echo "storage: real Storage API ($($P -d pasihai_live -Atc 'select count(*) from storage.migrations') storage migrations)"
else
  $P -d pasihai_live -v ON_ERROR_STOP=1 -q -f shim-storage.sql > /dev/null
  echo "storage: stand-in schema (no Storage API)"
fi
n=0; for f in $(ls $MIG | grep -E '^[0-9]{3}[a-z]?_' | sort); do $P -d pasihai_live -v ON_ERROR_STOP=1 -q -f $MIG/$f > ./migrate.log 2>&1 || { echo "FAIL $f"; grep ERROR ./migrate.log | head -2; exit 1; }; n=$((n+1)); done
echo "migrations applied: $n"
bash up.sh
