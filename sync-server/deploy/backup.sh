#!/bin/sh
# Run on the host (e.g. from cron) after the compose stack is up.
set -eu
STACK_DIR="${STACK_DIR:-/opt/stacks/ngy-sync}"
KEEP_DAYS="${KEEP_DAYS:-14}"
BACKUP_DIR="$STACK_DIR/data/backups"
STAMP="$(date +%F)"
mkdir -p "$BACKUP_DIR"
# The container runs as uid/gid 10001; make sure the host-created directory is writable by it.
if [ "$(id -u)" = "0" ]; then
  chown 10001:10001 "$BACKUP_DIR"
fi
chmod 750 "$BACKUP_DIR"
docker exec ngy-sync /app/ngy-sync-server backup "/data/backups/ngy-sync-$STAMP.sqlite"
find "$BACKUP_DIR" -maxdepth 1 -name 'ngy-sync-*.sqlite' -mtime +"$KEEP_DAYS" -delete
