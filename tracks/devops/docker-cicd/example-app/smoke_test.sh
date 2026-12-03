#!/usr/bin/env bash
# Build and start the stack with Compose, exercise the API, then tear down.
# Usage: ./smoke_test.sh        (needs Docker with the compose plugin)
set -euo pipefail
cd "$(dirname "$0")"
PROJECT=notes-smoke
export API_PORT="${API_PORT:-18080}"
cleanup() { docker compose -p "$PROJECT" down -v --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker compose -p "$PROJECT" up -d --build --wait
base="http://localhost:${API_PORT}"

for i in $(seq 1 30); do
  if curl -fsS "$base/healthz/ready" >/dev/null; then break; fi
  sleep 1
done

curl -fsS "$base/healthz/ready" | grep -q '"ready"'
curl -fsS -X POST "$base/api/notes" -H 'Content-Type: application/json' -d '{"text":"from smoke test"}' | grep -q '"id"'
curl -fsS "$base/api/notes" | grep -q 'from smoke test'
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/api/notes" -H 'Content-Type: application/json' -d '{}')
[ "$code" = 422 ]

# Data survives an API restart because it lives in the cache volume
docker compose -p "$PROJECT" restart api >/dev/null
for i in $(seq 1 30); do curl -fsS "$base/healthz/ready" >/dev/null 2>&1 && break; sleep 1; done
curl -fsS "$base/api/notes" | grep -q 'from smoke test'

user=$(docker compose -p "$PROJECT" exec -T api id -un)
[ "$user" = app ]
echo "smoke test passed (runs as non-root user: $user)"
