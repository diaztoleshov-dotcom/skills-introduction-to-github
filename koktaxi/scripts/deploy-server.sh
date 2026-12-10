#!/usr/bin/env bash
set -euo pipefail

ROOT="${KOKTAXI_ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}"
APP="$ROOT/koktaxi"
PID_FILE="${PID_FILE:-/tmp/koktaxi.pid}"
STATUS_FILE="${DEPLOY_STATUS_FILE:-/tmp/koktaxi-deploy-status.json}"
PORT="${PORT:-12000}"
SHA="${KOKTAXI_DEPLOY_SHA:-}"

write_status() {
  local status="$1"
  local message="$2"
  printf '{"status":"%s","sha":"%s","message":"%s","finishedAt":"%s"}\n' \
    "$status" "$SHA" "$message" "$(date -u +%FT%TZ)" > "$STATUS_FILE"
}

on_error() {
  write_status "failed" "Deploy failed. See /tmp/koktaxi-deploy.log"
}
trap on_error ERR

write_status "running" "Fetching origin/main"
cd "$ROOT"
git fetch --prune origin main
if ! git cat-file -e origin/main:koktaxi/package.json 2>/dev/null; then
  write_status "failed" "origin/main does not contain koktaxi/package.json"
  exit 1
fi
git reset --hard origin/main

cd "$APP"
write_status "running" "Installing dependencies"
npm ci --omit=dev --no-audit --no-fund

write_status "running" "Restarting KokTaxi"
if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID"
    sleep 1
  fi
fi

nohup node server/index.js >> server.log 2>&1 &
echo "$!" > "$PID_FILE"

for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    write_status "success" "KokTaxi is live"
    exit 0
  fi
  sleep 1
done

write_status "failed" "Health check did not pass"
exit 1
