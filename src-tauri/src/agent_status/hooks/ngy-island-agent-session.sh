#!/bin/sh
# POSIX SessionStart / SessionEnd hook for NGY-Island.
# Records session metadata under agent-sessions/<session_id>.json; prints nothing and always exits 0.
set -u

PROVIDER="${1:-}"
EVENT="${2:-}"

case "$PROVIDER" in
  codex|claudeCode) ;;
  *) exit 0 ;;
esac

case "$EVENT" in
  start|end) ;;
  *) exit 0 ;;
esac

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if [ -n "${FLY_ISLAND_AGENT_STATUS_DIR:-}" ]; then
  STATUS_DIR="$FLY_ISLAND_AGENT_STATUS_DIR"
else
  STATUS_DIR="$SCRIPT_DIR"
fi

STDIN_JSON="$(cat 2>/dev/null | tr '\n\r' '  ' || true)"

# Non-greedy JSON string field extractor supporting escaped quotes and backslashes.
extract_str() {
  printf '%s' "$STDIN_JSON" | awk -v key="$1" '
    {
      s = $0
      pat = "\"" key "\"[[:space:]]*:[[:space:]]*\""
      if (match(s, pat)) {
        rest = substr(s, RSTART + RLENGTH)
        out = ""
        esc = 0
        for (i = 1; i <= length(rest); i++) {
          ch = substr(rest, i, 1)
          if (esc) {
            out = out ch
            esc = 0
          } else if (ch == "\\") {
            esc = 1
          } else if (ch == "\"") {
            print out
            exit
          } else {
            out = out ch
          }
        }
      }
    }
  '
}

escape_json() {
  printf '%s' "$1" | tr '\n\r\t' '   ' | sed 's/\\/\\\\/g; s/"/\\"/g'
}

SESSION_ID="$(extract_str session_id)"
case "$SESSION_ID" in
  ""|*[!A-Za-z0-9_-]*) exit 0 ;;
esac

SESSIONS_DIR="$STATUS_DIR/agent-sessions"
mkdir -p "$SESSIONS_DIR" 2>/dev/null || exit 0
RECORD_PATH="$SESSIONS_DIR/${SESSION_ID}.json"
NOW_MS="$(($(date +%s) * 1000))"

find_agent_pid() {
  cur="$$"
  depth=0
  while [ "$depth" -lt 6 ] && [ -n "$cur" ] && [ "$cur" -gt 1 ] 2>/dev/null; do
    ppid="$(ps -o ppid= -p "$cur" 2>/dev/null | tr -d ' ')"
    [ -z "$ppid" ] && break
    comm="$(ps -o comm= -p "$ppid" 2>/dev/null | awk -F/ '{print tolower($NF)}')"
    case "$PROVIDER:$comm" in
      codex:codex|codex:node|claudeCode:claude|claudeCode:node)
        printf '%s' "$ppid"
        return 0
        ;;
    esac
    cur="$ppid"
    depth=$((depth + 1))
  done
}

if [ "$EVENT" = "start" ]; then
  SOURCE="$(extract_str source)"
  CWD="$(extract_str cwd)"
  AGENT_PID="$(find_agent_pid || true)"
  if [ -n "$AGENT_PID" ]; then
    PID_JSON="$AGENT_PID"
  else
    PID_JSON="null"
  fi
  ORCA_JSON="null"
  [ -n "${ORCA_TERMINAL_HANDLE:-}" ] && ORCA_JSON="\"$(escape_json "$ORCA_TERMINAL_HANDLE")\""
  TERM_JSON="null"
  [ -n "${TERM_PROGRAM:-}" ] && TERM_JSON="\"$(escape_json "$TERM_PROGRAM")\""

  TMP_PATH="${RECORD_PATH}.tmp.$$"
  printf '{"provider":"%s","sessionId":"%s","source":"%s","cwd":"%s","startedAt":%s,"pid":%s,"pidStarted":null,"orcaHandle":%s,"wtSession":null,"termProgram":%s}' \
    "$PROVIDER" \
    "$SESSION_ID" \
    "$(escape_json "$SOURCE")" \
    "$(escape_json "$CWD")" \
    "$NOW_MS" \
    "$PID_JSON" \
    "$ORCA_JSON" \
    "$TERM_JSON" > "$TMP_PATH" 2>/dev/null || exit 0
  mv -f "$TMP_PATH" "$RECORD_PATH" 2>/dev/null || true
  find "$SESSIONS_DIR" -maxdepth 1 -name '*.json' -mtime +7 -delete 2>/dev/null || true
elif [ -f "$RECORD_PATH" ]; then
  REASON="$(extract_str reason)"
  EXISTING="$(cat "$RECORD_PATH" 2>/dev/null || true)"
  # Strip any prior endedAt/endReason suffix so repeated SessionEnd events stay valid JSON.
  STRIPPED="$(printf '%s' "$EXISTING" | sed 's/,"endedAt":[0-9]*,"endReason":"[^"]*"[[:space:]]*}[[:space:]]*$//; s/}[[:space:]]*$//')"
  if [ -n "$STRIPPED" ]; then
    TMP_PATH="${RECORD_PATH}.tmp.$$"
    printf '%s,"endedAt":%s,"endReason":"%s"}' \
      "$STRIPPED" \
      "$NOW_MS" \
      "$(escape_json "$REASON")" > "$TMP_PATH" 2>/dev/null || exit 0
    mv -f "$TMP_PATH" "$RECORD_PATH" 2>/dev/null || true
  fi
fi

exit 0
