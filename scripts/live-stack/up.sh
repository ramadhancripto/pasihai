#!/bin/bash
# Starts GoTrue (:9999), PostgREST (:3000), Storage API (:5000, optional) and the gateway (:54321). Linux/WSL.
cd "$(dirname "$0")"; . ./env.sh
pkill -f "./auth serve"; pkill -f "postgrest postgrest.conf"; pkill -f "node gateway.mjs"; sleep 1
nohup ./auth serve > auth.log 2>&1 &
nohup ./postgrest postgrest.conf > postgrest.log 2>&1 &
if [ -n "${STORAGE_API_DIR:-}" ] && ! pgrep -f "dist/start/server.js" >/dev/null; then bash storage.sh start; fi
nohup node gateway.mjs > gateway.log 2>&1 &
sleep 3
