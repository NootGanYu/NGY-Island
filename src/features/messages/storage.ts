import { readString, writeString } from "../../lib/storage.ts";

const INBOX_QUIET = "fly-island-inbox-quiet";

/** A shutdown while quiet must also silence batches that survived in the plugin. */
export function inboxQuietThrough(now: number): number {
  const saved = readString(INBOX_QUIET);
  if (saved === "muted") return now;
  const end = Number(saved);
  return Number.isSafeInteger(end) && end > 0 ? Math.min(end, now) : 0;
}

export function recordInboxQuiet(muted: boolean, now: number) {
  if (muted) writeString(INBOX_QUIET, "muted");
  else if (readString(INBOX_QUIET) === "muted") writeString(INBOX_QUIET, String(now));
}
