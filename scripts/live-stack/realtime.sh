#!/bin/bash
# Start the REAL Supabase Realtime server for the local stack (Linux/WSL with Docker).
# Requires network access to ONE of: registry-1.docker.io | ghcr.io | public.ecr.aws (image),
# or github.com + hex.pm + repo.hex.pm (build from source). In the 2026-11-28 sandbox all were
# refused by the egress proxy — see docs/PASIHAI_REALTIME_INFRASTRUCTURE.md.
set -e
cd "$(dirname "$0")"; . ./env.sh
P="psql -h 127.0.0.1 -p 54329 -U postgres -X -At"
IMAGE=${REALTIME_IMAGE:-supabase/realtime:v2.34.47}
# 1. Postgres prerequisites: logical replication + publication (065 then adds the tables)
if [ "$($P -c 'show wal_level')" != "logical" ]; then
  $P -c "ALTER SYSTEM SET wal_level = 'logical'"; echo "wal_level=logical set — RESTART Postgres, then run this script again"; exit 3
fi
$P -d pasihai_live -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN CREATE PUBLICATION supabase_realtime; END IF; END \$\$"
$P -d pasihai_live -f ../../supabase/migrations/065_realtime_publication.sql
$P -d pasihai_live -c "CREATE SCHEMA IF NOT EXISTS _realtime; CREATE SCHEMA IF NOT EXISTS realtime"
# 2. Realtime container (tenant 'realtime-dev' is seeded; JWT secret = local stack secret)
command -v docker >/dev/null || { echo "BLOCKED: docker not installed"; exit 2; }
docker pull "$IMAGE" || { echo "BLOCKED: cannot pull $IMAGE (registry not reachable)"; exit 2; }
docker rm -f pasihai-realtime >/dev/null 2>&1 || true
docker run -d --name pasihai-realtime --network host \
  -e PORT=4000 -e DB_HOST=127.0.0.1 -e DB_PORT=54329 -e DB_USER=postgres -e DB_PASSWORD="${PGPASSWORD:-postgres}" -e DB_NAME=pasihai_live \
  -e DB_AFTER_CONNECT_QUERY='SET search_path TO _realtime' -e DB_ENC_KEY=supabaserealtime \
  -e API_JWT_SECRET="$JWT_SECRET" -e SECRET_KEY_BASE="$(head -c 48 /dev/urandom | base64)" \
  -e ERL_AFLAGS='-proto_dist inet_tcp' -e DNS_NODES="''" -e RLIMIT_NOFILE=10000 -e APP_NAME=realtime \
  -e SEED_SELF_HOST=true -e RUN_JANITOR=true "$IMAGE"
for i in $(seq 1 60); do curl -sf http://127.0.0.1:4000/ >/dev/null 2>&1 && { echo "realtime :4000 up"; exit 0; }; sleep 1; done
echo "realtime did not start"; docker logs --tail 30 pasihai-realtime; exit 1
