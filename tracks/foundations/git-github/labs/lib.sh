#!/usr/bin/env bash
# Shared helpers for the Git labs: each lab runs in a throwaway repo under a temp dir.
set -euo pipefail
export GIT_AUTHOR_NAME="Lab User" GIT_AUTHOR_EMAIL="lab@example.com"
export GIT_COMMITTER_NAME="Lab User" GIT_COMMITTER_EMAIL="lab@example.com"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1   # ignore your personal config
new_repo() {
  LAB_DIR="$(mktemp -d)"
  trap 'rm -rf "$LAB_DIR"' EXIT
  cd "$LAB_DIR"
  git init -q -b main
  git config commit.gpgsign false
}
commit_file() { # commit_file <file> <content> <message>
  printf '%s\n' "$2" > "$1"
  git add "$1"
  git commit -q -m "$3"
}
step() { printf '\n\033[1;35m▶ %s\033[0m\n' "$*"; }
check() { # check <description> <command...>
  local desc="$1"; shift
  if "$@"; then printf '  \033[32m✔\033[0m %s\n' "$desc"; else printf '  \033[31m✘\033[0m %s\n' "$desc"; exit 1; fi
}
