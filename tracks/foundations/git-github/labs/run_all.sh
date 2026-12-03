#!/usr/bin/env bash
# Run every Git lab. Each one is self-checking and exits non-zero on failure.
set -euo pipefail
cd "$(dirname "$0")"
for lab in [0-9][0-9]_*.sh; do
  printf '\n\033[1m=== %s ===\033[0m\n' "$lab"
  bash "$lab"
done
printf '\nAll Git labs passed.\n'
