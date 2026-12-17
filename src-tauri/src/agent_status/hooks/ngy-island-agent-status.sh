#!/bin/sh
# POSIX hook script for NGY-Island agent status updates (completed/failed/running/idle).
# Installed with ngy-island-agent- prefix; uses only built-in POSIX utilities (zero Xcode CLT / python dependency).
set -eu

PROVIDER="${1:-}"
PHASE="${2:-}"
TASK_ID="${3:-}"

case "$PROVIDER" in
  codex|claudeCode) ;;
  *) exit 2 ;;
esac

case "$PHASE" in
  idle|running|completed|failed) ;;
  *) exit 2 ;;
esac

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if [ -n "${FLY_ISLAND_AGENT_STATUS_PATH:-}" ]; then
  STATUS_PATH="$FLY_ISLAND_AGENT_STATUS_PATH"
elif [ -n "${FLY_ISLAND_AGENT_STATUS_DIR:-}" ]; then
  STATUS_PATH="$FLY_ISLAND_AGENT_STATUS_DIR/agent-status.json"
else
  STATUS_PATH="$SCRIPT_DIR/agent-status.json"
fi

STATUS_DIR="$(dirname "$STATUS_PATH")"
mkdir -p "$STATUS_DIR" 2>/dev/null || true

LOCK_DIR="$STATUS_DIR/.ngy-island-agent-status.lock"
LOCK_HELD=0
LOCK_TRIES=0
while ! mkdir "$LOCK_DIR" 2>/dev/null; do
  LOCK_TRIES=$((LOCK_TRIES + 1))
  if [ "$LOCK_TRIES" -ge 50 ]; then
    rm -rf "$LOCK_DIR" 2>/dev/null || true
    if mkdir "$LOCK_DIR" 2>/dev/null; then
      LOCK_HELD=1
    fi
    break
  fi
  sleep 0.1
done
if [ "$LOCK_TRIES" -lt 50 ]; then
  LOCK_HELD=1
fi
trap 'if [ "$LOCK_HELD" -eq 1 ]; then rm -rf "$LOCK_DIR" 2>/dev/null || true; fi' EXIT

NOW_SEC="$(date +%s)"
NOW_MS="$((NOW_SEC * 1000))"

if [ "$PROVIDER" = "codex" ]; then
  MARKER="$STATUS_DIR/agent-codex-running.flag"
  HOLD="$STATUS_DIR/agent-codex-running-hold.flag"
else
  MARKER="$STATUS_DIR/agent-claudeCode-running.flag"
  HOLD="$STATUS_DIR/agent-claudeCode-running-hold.flag"
fi

if [ "$PHASE" = "running" ]; then
  : > "$MARKER" 2>/dev/null || true
  rm -f "$HOLD" 2>/dev/null || true
else
  rm -f "$MARKER" "$HOLD" 2>/dev/null || true
fi

extract_field() {
  block="$1"
  key="$2"
  printf '%s' "$block" | sed -n "s/.*\"$key\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" | head -n 1
}

extract_num() {
  block="$1"
  key="$2"
  printf '%s' "$block" | sed -n "s/.*\"$key\"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p" | head -n 1
}

escape_json() {
  printf '%s' "$1" | tr '\n\r\t' '   ' | sed 's/\\/\\\\/g; s/"/\\"/g'
}

CODEX_PHASE="idle"
CODEX_AT="0"
CODEX_TASK=""
CLAUDE_PHASE="idle"
CLAUDE_AT="0"
CLAUDE_TASK=""

if [ -f "$STATUS_PATH" ]; then
  FLAT="$(tr '\n\r' '  ' < "$STATUS_PATH" 2>/dev/null || true)"
  CODEX_BLOCK="$(printf '%s' "$FLAT" | sed -n 's/.*"codex"[[:space:]]*:[[:space:]]*{\([^}]*\)}.*/\1/p')"
  CLAUDE_BLOCK="$(printf '%s' "$FLAT" | sed -n 's/.*"claudeCode"[[:space:]]*:[[:space:]]*{\([^}]*\)}.*/\1/p')"
  if [ -n "$CODEX_BLOCK" ]; then
    v="$(extract_field "$CODEX_BLOCK" phase)"
    case "$v" in idle|running|completed|failed) CODEX_PHASE="$v" ;; esac
    v="$(extract_num "$CODEX_BLOCK" updatedAt)"
    [ -n "$v" ] && CODEX_AT="$v"
    CODEX_TASK="$(extract_field "$CODEX_BLOCK" taskId)"
  fi
  if [ -n "$CLAUDE_BLOCK" ]; then
    v="$(extract_field "$CLAUDE_BLOCK" phase)"
    case "$v" in idle|running|completed|failed) CLAUDE_PHASE="$v" ;; esac
    v="$(extract_num "$CLAUDE_BLOCK" updatedAt)"
    [ -n "$v" ] && CLAUDE_AT="$v"
    CLAUDE_TASK="$(extract_field "$CLAUDE_BLOCK" taskId)"
  fi
fi

if [ "$PROVIDER" = "codex" ]; then
  CODEX_PHASE="$PHASE"
  CODEX_AT="$NOW_MS"
  CODEX_TASK="$TASK_ID"
else
  CLAUDE_PHASE="$PHASE"
  CLAUDE_AT="$NOW_MS"
  CLAUDE_TASK="$TASK_ID"
fi

format_task() {
  p="$1"
  at="$2"
  tid="$3"
  if [ -n "$tid" ]; then
    printf '{"phase":"%s","updatedAt":%s,"taskId":"%s"}' "$p" "$at" "$(escape_json "$tid")"
  else
    printf '{"phase":"%s","updatedAt":%s}' "$p" "$at"
  fi
}

TMP_PATH="${STATUS_PATH}.tmp.$$"
printf '{\n  "codex": %s,\n  "claudeCode": %s,\n  "updatedAt": %s\n}\n' \
  "$(format_task "$CODEX_PHASE" "$CODEX_AT" "$CODEX_TASK")" \
  "$(format_task "$CLAUDE_PHASE" "$CLAUDE_AT" "$CLAUDE_TASK")" \
  "$NOW_MS" > "$TMP_PATH"
mv -f "$TMP_PATH" "$STATUS_PATH"
exit 0
