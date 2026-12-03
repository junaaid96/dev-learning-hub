#!/usr/bin/env bash
# backup.sh: timestamped tar.gz backups with rotation (keep the newest N).
# Usage: ./backup.sh <source_dir> <backup_dir> [keep=7]
# Typical cron entry (daily at 02:30):
#   30 2 * * * /opt/scripts/backup.sh /var/www /backups 14 >> /var/log/backup.log 2>&1
set -euo pipefail

log() { printf '%s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

[[ $# -ge 2 ]] || die "usage: $0 <source_dir> <backup_dir> [keep]"
SRC="$1"; DEST="$2"; KEEP="${3:-7}"
[[ -d "$SRC" ]] || die "source '$SRC' is not a directory"
[[ "$KEEP" =~ ^[0-9]+$ && "$KEEP" -ge 1 ]] || die "keep must be a positive integer"
mkdir -p "$DEST"

# Prevent two runs at once (a slow backup + the next cron run): mkdir is atomic.
LOCK="$DEST/.backup.lock"
mkdir "$LOCK" 2>/dev/null || die "another backup is running (lock $LOCK)"
trap 'rmdir "$LOCK"' EXIT

name="$(basename "$SRC")-$(date '+%Y%m%d-%H%M%S')-$$.tar.gz"
tmp="$DEST/.${name}.partial"
log "backing up $SRC -> $DEST/$name"
tar -czf "$tmp" -C "$(dirname "$SRC")" "$(basename "$SRC")"
mv "$tmp" "$DEST/$name"                     # atomic rename: no half-written archive is ever visible
tar -tzf "$DEST/$name" > /dev/null || die "archive verification failed"
log "ok: $(du -h "$DEST/$name" | cut -f1)"

# Rotation: list newest first, delete everything after the first $KEEP.
count=0
for f in $(ls -1t "$DEST"/"$(basename "$SRC")"-*.tar.gz 2>/dev/null); do
  count=$((count + 1))
  if [[ $count -gt $KEEP ]]; then log "rotating out $(basename "$f")"; rm -f -- "$f"; fi
done
log "kept $(( count < KEEP ? count : KEEP )) backup(s)"
