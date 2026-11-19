#!/usr/bin/env bash
set -euo pipefail
export PORT="${PORT:-10000}"

(cd /app/ai-service && exec python -m uvicorn app.main:app --host 127.0.0.1 --port 8000) &
processing_pid=$!
(cd /app/backend && exec node src/server.js) &
api_pid=$!

stop_children() {
  kill -TERM "$api_pid" "$processing_pid" 2>/dev/null || true
  wait "$api_pid" "$processing_pid" 2>/dev/null || true
}

trap 'stop_children; exit 143' TERM INT
status=0
wait -n "$api_pid" "$processing_pid" || status=$?
stop_children
exit "$status"
