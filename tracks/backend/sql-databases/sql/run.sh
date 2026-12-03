#!/usr/bin/env bash
# Build the ShopWise database, run every chapter query and the assertions.
# Usage: DATABASE_URL=postgres://user:pass@localhost:5432/db ./sql/run.sh [--bulk]
set -euo pipefail
cd "$(dirname "$0")"
URL="${DATABASE_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
PSQL=(psql "$URL" -X -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f 01_schema.sql
"${PSQL[@]}" -f 02_seed.sql
"${PSQL[@]}" -f 04_checks.sql
"${PSQL[@]}" -f 03_queries.sql > /dev/null
echo "schema, seed, checks and chapter queries OK"
if [[ "${1:-}" == "--bulk" ]]; then
  "${PSQL[@]}" -f 05_bulk.sql
  "${PSQL[@]}" -c "SELECT count(*) AS orders FROM shop.orders"
fi
