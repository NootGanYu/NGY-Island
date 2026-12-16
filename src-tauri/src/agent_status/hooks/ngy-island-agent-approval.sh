#!/bin/sh
# Codex PermissionRequest hook for macOS/POSIX: forwards stdin JSON to NGY-Island's local
# approval endpoint and prints its JSON decision. Prints nothing on error or when the island
# is closed so Codex falls back to its normal terminal prompt.
set -u

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
CONFIG_PATH="$SCRIPT_DIR/agent-approval.json"
[ -f "$CONFIG_PATH" ] || exit 0

CONFIG_FLAT="$(tr '\n\r' '  ' < "$CONFIG_PATH" 2>/dev/null || true)"
PORT="$(printf '%s' "$CONFIG_FLAT" | sed -n 's/.*"port"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -n 1)"
TOKEN="$(printf '%s' "$CONFIG_FLAT" | sed -n 's/.*"token"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)"

[ -n "$PORT" ] && [ -n "$TOKEN" ] || exit 0

ANSWER="$(/usr/bin/curl -sS --noproxy '*' --connect-timeout 1 -m 140 \
  -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @- \
  "http://127.0.0.1:${PORT}/codex/permission-request" 2>/dev/null || true)"

TRIMMED="$(printf '%s' "$ANSWER" | tr -d ' \t\r\n')"
if [ -n "$TRIMMED" ] && [ "$TRIMMED" != "{}" ]; then
  printf '%s' "$ANSWER"
fi

exit 0
