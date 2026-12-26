import { readStoredString, writeJson } from "../../lib/storage.ts";
import {
  changeManualResets, normalizeManualResets, type ManualQuotaSource, type ManualResetChange, type ManualResets,
} from "./manualQuota.ts";

export const MANUAL_RESETS_KEY = "fly-island-agent-manual-quota-resets";

function parseResets(raw: string | null | undefined): ManualResets | null {
  if (raw === undefined) return null;
  if (raw === null) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? normalizeManualResets(value) : null;
  } catch {
    return null;
  }
}

export function readManualResetsForMutation(): ManualResets | null {
  return parseResets(readStoredString(MANUAL_RESETS_KEY));
}

export function loadManualResets(): ManualResets {
  return readManualResetsForMutation() ?? {};
}

export function updateManualResets(source: ManualQuotaSource, change: ManualResetChange): ManualResets | null {
  // Re-read before each action so a dialog left open doesn't overwrite another tool's edits.
  const raw = readStoredString(MANUAL_RESETS_KEY);
  if (raw === undefined) return null;
  const all = parseResets(raw) ?? {};
  const next = changeManualResets(all[source] ?? [], change);
  if (!next) return null;
  if (next.length) all[source] = next;
  else delete all[source];
  return writeJson(MANUAL_RESETS_KEY, all) ? all : null;
}
