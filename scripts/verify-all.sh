#!/bin/bash
# PasiHai — full local verification (Linux/WSL). Read-only towards any hosted service:
# it only talks to 127.0.0.1 (PG 54329, live stack 54321). Logs go to docs/evidence/<stamp>/.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT"
STAMP=${STAMP:-$(date +%Y%m%d-%H%M%S)}; E=docs/evidence/$STAMP; mkdir -p $E
log() { echo "$*" | tee -a $E/SUMMARY.txt; }
run() { local name=$1; shift; "$@" > $E/$name.log 2>&1; local c=$?; log "$(printf '%-34s exit=%s  %s' "$name" "$c" "$(grep -aiE 'results|passed|zimepita|[0-9]+/[0-9]+' $E/$name.log | tail -1 | cut -c1-90)")"; }
log "PasiHai verify-all  $STAMP  git HEAD $(git rev-parse --short HEAD 2>/dev/null)  node $(node -v)"
log "sha256 of migrations 055+:"; sha256sum supabase/migrations/05[5-9]_*.sql supabase/migrations/0[67][0-9]_*.sql | sed 's/^/  /' >> $E/SUMMARY.txt
run build              npm run build
run smoke              npm run smoke
run db-migrate         node supabase/verify/run-migrations.mjs . pasihai_verify
for t in behavior-test contacts-test groups-test groups-rbac-test messages-security-test storage-rls-test space-posts-security-test block-friendship-integrity-test migration-guard-test default-privileges-test definer-oracle-test community-governance-test; do
  run db-$t node supabase/verify/$t.mjs pasihai_verify
done
run db-private-channel-sql psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_verify -v ON_ERROR_STOP=1 -f scripts/verify-private-channel-phase-c.sql
run db-private-channel-b2-sql psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_verify -v ON_ERROR_STOP=1 -f scripts/verify-private-channel-phase-b2.sql
run db-private-channel-member-read-sql psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_verify -v ON_ERROR_STOP=1 -f scripts/verify-private-channel-member-read.sql
run db-secdef-audit node supabase/verify/secdef-audit.mjs pasihai_verify
bash scripts/live-stack/rebuild.sh > $E/live-stack-rebuild.log 2>&1; log "live-stack rebuild: $(tail -1 $E/live-stack-rebuild.log)"
# Edge Function (Deno) for the signed-upload test; without Deno the test is reported as SKIP, not as a failure.
. scripts/live-stack/keys.env; export SUPABASE_ANON_KEY=$ANON_KEY
if command -v ${DENO:-deno} >/dev/null 2>&1 && bash scripts/live-stack/edge.sh > $E/edge-start.log 2>&1; then EDGE_UP=1; else EDGE_UP=0; log "edge function: SKIP (Deno not available — set DENO=/path/to/deno)"; fi
rm -rf node_modules/.e2e; npx vite build --ssr scripts/e2e-live-stack.mjs --mode e2e --outDir node_modules/.e2e > $E/e2e-build.log 2>&1
run e2e-live-run1      node node_modules/.e2e/e2e-live-stack.js
run e2e-live-run2      node node_modules/.e2e/e2e-live-stack.js
for f in scripts/test-*.mjs; do
  n=$(basename $f .mjs)
  if [ "$n" = test-edge-cloudinary-sign ] && [ $EDGE_UP = 0 ]; then continue; fi
  run script-$n timeout 180 node $f
done
# Real-browser journeys (need Playwright + `vite --mode e2e` on :5173)
if command -v npx >/dev/null; then
  pkill -f "vite --mode e2e" 2>/dev/null; (npx vite --mode e2e --port 5173 --host 127.0.0.1 > $E/vite.log 2>&1 &); sleep 6
  run ui-live      env NODE_PATH=$ROOT/node_modules node scripts/live-stack/ui-live.cjs
  run ui-privacy   env NODE_PATH=$ROOT/node_modules node scripts/live-stack/ui-privacy.cjs
  pkill -f "vite --mode e2e" 2>/dev/null
fi
[ $EDGE_UP = 1 ] && bash scripts/live-stack/edge.sh stop
log "done. Logs: $E"
