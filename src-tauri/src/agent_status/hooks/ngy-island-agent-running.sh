#!/bin/sh
# POSIX hook script for NGY-Island agent running markers & notifications.
# Installed with ngy-island-agent- prefix; never touches upstream or user hooks.
set -eu

PROVIDER="${1:-}"
MODE="${2:-}"

case "$PROVIDER" in
  codex)
    MARKER="agent-codex-running.flag"
    HOLD="agent-codex-running-hold.flag"
    ;;
  claudeCode)
    MARKER="agent-claudeCode-running.flag"
    HOLD="agent-claudeCode-running-hold.flag"
    ;;
  *)
    exit 2
    ;;
esac

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if [ -n "${FLY_ISLAND_AGENT_STATUS_DIR:-}" ]; then
  STATUS_DIR="$FLY_ISLAND_AGENT_STATUS_DIR"
else
  STATUS_DIR="$SCRIPT_DIR"
fi

mkdir -p "$STATUS_DIR" 2>/dev/null || true

if [ "$MODE" = "notification" ]; then
  SAVED_DIR="$STATUS_DIR/agent-notifications"
  mkdir -p "$SAVED_DIR" 2>/dev/null || true
  STAMP="$(date +%Y%m%d%H%M%S)"
  SAVED="$SAVED_DIR/${PROVIDER}-${STAMP}-$$"
  cat > "${SAVED}.tmp" 2>/dev/null || true
  mv -f "${SAVED}.tmp" "${SAVED}.json" 2>/dev/null || true
  exit 0
fi

if [ "$MODE" = "session" ]; then
  HANDLE="${ORCA_TERMINAL_HANDLE:-}"
  case "$HANDLE" in
    ""|*[!A-Za-z0-9._-]*|*..*)
      exit 0
      ;;
  esac
  TERMINALS_DIR="$STATUS_DIR/agent-terminals"
  mkdir -p "$TERMINALS_DIR" 2>/dev/null || true
  cat > "$TERMINALS_DIR/${HANDLE}.tmp" 2>/dev/null || true
  mv -f "$TERMINALS_DIR/${HANDLE}.tmp" "$TERMINALS_DIR/${HANDLE}.json" 2>/dev/null || true
  exit 0
fi

: > "$STATUS_DIR/$MARKER" 2>/dev/null || true
rm -f "$STATUS_DIR/$HOLD" 2>/dev/null || true
exit 0
