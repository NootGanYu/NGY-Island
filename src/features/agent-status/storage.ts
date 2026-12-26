import { readJson, readStoredString, writeJson } from "../../lib/storage.ts";
import {
  changeManualResets, normalizeManualResets, isAntigravityAccount, MAX_MANUAL_RESETS, type ManualReset, type ManualQuotaSource, type ManualResetChange, type ManualResets,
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
  if (!writeJson(MANUAL_RESETS_KEY, all)) return null;
  if (source === "antigravity" && change.kind === "delete" && isAntigravityAccount(change.id)) {
    writeJson(DISMISSED_ACCOUNTS, [...new Set([...dismissedAccounts(), change.id])]);
  }
  return all;
}

// A deletion must survive the next automatic check, including before the first sync.
const DISMISSED_ACCOUNTS = "fly-island-antigravity-dismissed-accounts";
function dismissedAccounts(): string[] {
  const ids = readJson(DISMISSED_ACCOUNTS);
  return Array.isArray(ids) ? ids.filter((id) => typeof id === "string" && isAntigravityAccount(id)) : [];
}

export function storeAntigravityReset(
  reading: ManualReset & { cached?: boolean }, force: boolean, removedIds: () => readonly string[],
): { record: ManualReset; all: ManualResets; changed: boolean } | null {
  const all = readManualResetsForMutation();
  if (!all || !isAntigravityAccount(reading.id)) throw new Error("storage");
  const records = all.antigravity ?? [];
  const matches = (id: string) => id === reading.id || id.startsWith(reading.id + ":");
  const existing = records.find(({ id }) => matches(id) && isAntigravityAccount(id));
  // A cached result can identify the local login, but a peer may have synced a fresher reset.
  if (existing && (reading.cached || existing.resetsAt === reading.resetsAt)) return { record: existing, all, changed: false };
  let change: ManualResetChange;
  if (existing) {
    change = { kind: "edit", record: { ...existing, resetsAt: reading.resetsAt }, original: existing };
  } else {
    const dismissed = dismissedAccounts();
    const removed = new Set(removedIds().filter(matches));
    if (!force && (removed.size || dismissed.some(matches))) return null;
    if (records.length >= MAX_MANUAL_RESETS) throw new Error("limit");
    // Deliberate re-imports use the same next generation on both devices.
    let id = reading.id;
    for (let i = 1; removed.has(id); i++) id = reading.id + ":" + i;
    change = { kind: "add", record: { id, alias: reading.alias, resetsAt: reading.resetsAt } };
  }
  const next = updateManualResets("antigravity", change);
  if (!next) throw new Error("storage");
  if (force) {
    const dismissed = dismissedAccounts();
    if (dismissed.some(matches)) writeJson(DISMISSED_ACCOUNTS, dismissed.filter((id) => !matches(id)));
  }
  return { record: change.record, all: next, changed: true };
}
