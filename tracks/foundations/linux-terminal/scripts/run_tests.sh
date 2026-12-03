#!/usr/bin/env bash
# Self-checking tests for the Linux track scripts. Runs on Linux (GNU) and macOS (BSD) tools.
set -euo pipefail
cd "$(dirname "$0")"
pass=0
ok() { printf '  \033[32m✔\033[0m %s\n' "$1"; pass=$((pass + 1)); }
fail() { printf '  \033[31m✘\033[0m %s\n' "$1"; exit 1; }
expect() { if grep -qE -- "$2" <<<"$3"; then ok "$1"; else echo "$3"; fail "$1 (missing /$2/)"; fi; }

echo "log_report.sh"
out="$(./log_report.sh data/access.log)"
expect "counts all 300 requests" '^Requests: 300 +4xx: 33 +5xx: 5 +5xx rate: 1\.67%' "$out"
expect "status 200 appears 234 times" '^ +200 +234$' "$out"
expect "top IP is 103.4.145.2 with 91 requests" '^103\.4\.145\.2 +91$' "$out"
expect "query strings are stripped" '/api/products +81' "$out"
expect "p95 latency is 0.368 s" 'p95 0\.368' "$out"
expect "checkout is the slowest endpoint" '^2\.051 +POST /api/checkout' "$out"
same="$(./log_report.sh < data/access.log)"
[[ "$same" == "$out" ]] && ok "reads stdin as well as a file" || fail "stdin output differs"
if MAX_5XX_PERCENT=1 ./log_report.sh data/access.log > /dev/null; then fail "threshold should fail at 1%"; else ok "exits 1 when 5xx rate > MAX_5XX_PERCENT"; fi
set +e; ./log_report.sh /nope 2>/dev/null; code=$?; set -e
[[ $code -eq 66 ]] && ok "missing file exits with 66 (EX_NOINPUT)" || fail "expected 66, got $code"

echo "backup.sh"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir -p "$work/site/css" && echo "<h1>hi</h1>" > "$work/site/index.html" && echo "body{}" > "$work/site/css/app.css"
for i in 1 2 3 4; do ./backup.sh "$work/site" "$work/backups" 3 > /dev/null; sleep 1; done
n=$(ls "$work/backups"/site-*.tar.gz | wc -l | tr -d ' ')
[[ $n -eq 3 ]] && ok "rotation keeps the newest 3 of 4 backups" || fail "expected 3 backups, found $n"
latest=$(ls -1t "$work/backups"/site-*.tar.gz | head -1)
tar -tzf "$latest" | grep -q 'site/css/app.css' && ok "archive contains nested files" || fail "archive content"
mkdir "$work/backups/.backup.lock"
if ./backup.sh "$work/site" "$work/backups" 3 > /dev/null 2>&1; then fail "lock was ignored"; else ok "refuses to run while locked"; fi
rmdir "$work/backups/.backup.lock"
if ./backup.sh "$work/nope" "$work/backups" > /dev/null 2>&1; then fail "missing source accepted"; else ok "rejects a missing source directory"; fi

printf '\n%d checks passed\n' "$pass"
