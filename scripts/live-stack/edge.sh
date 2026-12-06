#!/bin/bash
# Serve supabase/functions/cloudinary-sign locally with Deno on :8000 (test secrets only).
# DENO=/path/to/deno bash edge.sh [stop]
cd "$(dirname "$0")"; . ./env.sh; . ./keys.env
pkill -f "cloudinary-sign/index.ts" || true; sleep 1
[ "$1" = "stop" ] && exit 0
DENO=${DENO:-deno}
setsid env SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" \
  CLOUDINARY_CLOUD_NAME=local-test CLOUDINARY_API_KEY=000000000000000 CLOUDINARY_API_SECRET=local-test-secret \
  "$DENO" run --allow-net --allow-env --allow-read ../../supabase/functions/cloudinary-sign/index.ts > edge.log 2>&1 < /dev/null &
for i in $(seq 1 40); do curl -s -o /dev/null -X OPTIONS http://127.0.0.1:8000/ && exit 0; sleep 0.5; done; echo "edge function did not start"; tail -5 edge.log; exit 1
