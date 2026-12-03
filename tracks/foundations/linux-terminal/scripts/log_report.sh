#!/usr/bin/env bash
# log_report.sh: summarize an nginx/apache "combined + response time" access log.
# Usage: ./log_report.sh [logfile]     (reads stdin when no file is given)
# Demonstrates: set -euo pipefail, functions, awk, sort | uniq -c, here-docs, exit codes.
set -euo pipefail

usage() { echo "usage: $0 [access.log]" >&2; exit 64; }   # 64 = EX_USAGE
[[ $# -le 1 ]] || usage
LOG="${1:-/dev/stdin}"
[[ "$LOG" == /dev/stdin || -r "$LOG" ]] || { echo "error: cannot read $LOG" >&2; exit 66; }  # EX_NOINPUT

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT        # always clean up, even on error or Ctrl-C
cat "$LOG" > "$TMP"             # allow reading stdin several times

total=$(wc -l < "$TMP" | tr -d ' ')
errors=$(awk '$9 >= 500' "$TMP" | wc -l | tr -d ' ')
client_errors=$(awk '$9 >= 400 && $9 < 500' "$TMP" | wc -l | tr -d ' ')

section() { printf '\n== %s ==\n' "$1"; }

printf 'Requests: %s   4xx: %s   5xx: %s   5xx rate: %s%%\n' \
  "$total" "$client_errors" "$errors" "$(awk -v e="$errors" -v t="$total" 'BEGIN { printf "%.2f", t ? 100*e/t : 0 }')"

section "Status codes"
awk '{ print $9 }' "$TMP" | sort | uniq -c | sort -rn | awk '{ printf "%5s  %s\n", $2, $1 }'

section "Top 5 client IPs"
awk '{ print $1 }' "$TMP" | sort | uniq -c | sort -rn | head -5 | awk '{ printf "%-16s %s\n", $2, $1 }'

section "Top 5 paths (query string removed)"
awk '{ split($7, p, "?"); print p[1] }' "$TMP" | sort | uniq -c | sort -rn | head -5 | awk '{ printf "%-22s %s\n", $2, $1 }'

section "Latency (seconds, last field)"
awk '{ print $NF }' "$TMP" | sort -n | awk '
  { v[NR] = $1; sum += $1 }
  END {
    p50 = v[int(NR * 0.50 + 0.5)]; p95 = v[int(NR * 0.95 + 0.5)]; p99 = v[int(NR * 0.99 + 0.5)]
    printf "avg %.3f  p50 %.3f  p95 %.3f  p99 %.3f  max %.3f\n", sum / NR, p50, p95, p99, v[NR]
  }'

section "Slowest endpoints (avg latency)"
awk '{ split($7, p, "?"); key = $6 " " p[1]; gsub(/"/, "", key); sum[key] += $NF; n[key]++ }
     END { for (k in sum) printf "%.3f  %s  (%d req)\n", sum[k] / n[k], k, n[k] }' "$TMP" | sort -rn | head -3

section "Requests per hour"
awk '{ split($4, t, ":"); print t[2] ":00" }' "$TMP" | sort | uniq -c | awk '{ printf "%s  %4d  ", $2, $1; for (i = 0; i < $1 / 4; i++) printf "#"; print "" }'

# exit non-zero when the 5xx rate is above a threshold: handy in cron jobs / CI smoke tests
THRESHOLD="${MAX_5XX_PERCENT:-5}"
awk -v e="$errors" -v t="$total" -v max="$THRESHOLD" 'BEGIN { exit (t && 100*e/t > max) ? 1 : 0 }'
