#!/bin/bash
# Start the real Supabase Storage API (file backend) against pasihai_live on :5000.
cd "$(dirname "$0")"; . ./env.sh; . ./keys.env
pkill -f "dist/start/server.js" || true; sleep 1
[ "$1" = "stop" ] && exit 0
mkdir -p "${STORAGE_FILES:-/tmp/pasihai-storage-files}"
LOG="$PWD/storage.log"
# The whole background group is redirected: a bare `cd … && setsid … &` keeps a subshell
# holding the caller's stdout, so `rebuild.sh | …` would never finish.
( cd "$STORAGE_API_DIR" && exec setsid env SERVER_HOST=127.0.0.1 SERVER_PORT=5000 AUTH_JWT_SECRET="$JWT_SECRET" AUTH_JWT_ALGORITHM=HS256 \
  ANON_KEY="$ANON_KEY" SERVICE_KEY="$SERVICE_KEY" DATABASE_URL=postgres://postgres@127.0.0.1:54329/pasihai_live \
  DB_INSTALL_ROLES=false DB_ANON_ROLE=anon DB_SERVICE_ROLE=service_role DB_AUTHENTICATED_ROLE=authenticated DB_SUPER_USER=postgres \
  STORAGE_BACKEND=file STORAGE_FILE_BACKEND_PATH="${STORAGE_FILES:-/tmp/pasihai-storage-files}" FILE_STORAGE_BACKEND_PATH="${STORAGE_FILES:-/tmp/pasihai-storage-files}" \
  DATABASE_SEARCH_PATH=storage,public TENANT_ID=pasihai-local REGION=local GLOBAL_S3_BUCKET=local UPLOAD_FILE_SIZE_LIMIT=52428800 IMAGE_TRANSFORMATION_ENABLED=false \
  node dist/start/server.js ) > "$LOG" 2>&1 < /dev/null &
