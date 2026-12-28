import { getLocalDateString } from "../../utils/date.ts";
import type { Translations } from "../../i18n/types";
import { untilReset } from "./usage.ts";
import type { AgentQuotaSource } from "../appearance/types";

export const MANUAL_QUOTA_SOURCES = ["claudeCode", "codex", "dsh", "workbuddy", "kimiCode", "zcode", "antigravity"] as const satisfies readonly AgentQuotaSource[];
export type ManualQuotaSource = typeof MANUAL_QUOTA_SOURCES[number];
export function isManualQuotaSource(value: string): value is ManualQuotaSource {
  return (MANUAL_QUOTA_SOURCES as readonly string[]).includes(value);
}
export type ManualReset = { id: string; alias: string; resetsAt: number; note?: string };
export type ManualResets = Partial<Record<ManualQuotaSource, ManualReset[]>>;

export function isAntigravityAccount(id: string) {
  return /^agy:[0-9a-f]{64}(?::[1-9]\d*)?$/.test(id);
}

export const MAX_MANUAL_RESETS = 20;
export const MAX_ALIAS_LENGTH = 40;
export const MAX_NOTE_LENGTH = 80;

function normalizeReset(value: unknown): ManualReset | null {
  if (!value || typeof value !== "object") return null;
  const { id, alias, resetsAt, note } = value as Record<string, unknown>;
  if (typeof id !== "string" || !id.trim() || typeof alias !== "string" || !alias.trim()
    || alias.trim().length > MAX_ALIAS_LENGTH || (note !== undefined && (typeof note !== "string" || note.length > MAX_NOTE_LENGTH))
    || typeof resetsAt !== "number" || !Number.isSafeInteger(resetsAt)) return null;
  const year = new Date(resetsAt).getFullYear();
  if (!(year >= 1 && year <= 9999)) return null;
  return { id: id.trim(), alias: alias.trim(), resetsAt, ...(note?.trim() ? { note } : {}) };
}

export function normalizeManualResets(value: unknown): ManualResets {
  const result: ManualResets = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  for (const source of MANUAL_QUOTA_SOURCES) {
    const input = (value as Record<string, unknown>)[source];
    if (!Array.isArray(input)) continue;
    const records: ManualReset[] = [];
    for (const item of input) {
      const record = normalizeReset(item);
      if (record && !records.some(({ id }) => id === record.id)) records.push(record);
      if (records.length === MAX_MANUAL_RESETS) break;
    }
    if (records.length) result[source] = records;
  }
  return result;
}

export type ManualResetChange =
  | { kind: "add"; record: ManualReset }
  | { kind: "edit"; record: ManualReset; original?: ManualReset }
  | { kind: "extend"; id: string; now: number }
  | { kind: "delete"; id: string };

/** A missing edit target means another window already removed it. */
export function changeManualResets(records: readonly ManualReset[], change: ManualResetChange): ManualReset[] | null {
  const id = ("record" in change ? change.record.id : change.id).trim();
  const current = records.find((record) => record.id === id);
  if (change.kind === "add") {
    const added = normalizeReset(change.record);
    return added && !current && records.length < MAX_MANUAL_RESETS ? [...records, added] : null;
  }
  if (!current) return null;
  if (change.kind === "delete") return records.filter((record) => record !== current);
  // A sync may have replaced this record while its editor was open.
  if (change.kind === "edit" && change.original && (current.alias !== change.original.alias
    || current.resetsAt !== change.original.resetsAt || current.note !== change.original.note)) return null;
  const next = normalizeReset(change.kind === "extend"
    ? { ...current, resetsAt: Math.max(current.resetsAt, change.now) + 7 * 86_400_000 }
    : change.record);
  if (!next) return null;
  return records.map((record) => record === current ? next : record);
}

export function formatResetMask(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}/${digits.slice(4)}`;
  if (digits.length <= 8) return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6)}`;
  if (digits.length <= 10) return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6, 8)} ${digits.slice(8)}`;
  if (digits.length <= 12) return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6, 8)} ${digits.slice(8, 10)}:${digits.slice(10)}`;
  return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6, 8)} ${digits.slice(8, 10)}:${digits.slice(10, 12)}:${digits.slice(12)}`;
}

export function resetInputValue(ms: number): string {
  const date = new Date(ms);
  return `${getLocalDateString(date).padStart(10, "0").replace(/-/g, "/")} ${date.toTimeString().slice(0, 8)}`;
}

export function parseResetInput(value: string, original?: number): number | null {
  const normalized = value.trim().replace(/^(\d{4})-(\d{2})-(\d{2})[T ]/, "$1/$2/$3 ");
  if (original !== undefined) {
    const orig = resetInputValue(original);
    if (orig === normalized || orig.slice(0, 16) === normalized) return original;
  }
  if (!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}(:\d{2})?$/.test(normalized) || normalized.startsWith("0000")) return null;
  const full = normalized.length === 16 ? `${normalized}:00` : normalized;
  // Round-trip to reject impossible dates and skipped local times at a DST transition.
  const ms = Date.parse(full.replace(/\//g, "-").replace(" ", "T"));
  return Number.isFinite(ms) && resetInputValue(ms) === full ? ms : null;
}

type ManualText = Translations["agent"]["usage"]["manual"];
export type ManualQuotaSummary = {
  count: number;
  expired: boolean;
  label: string;
  lines: { text: string; muted?: boolean; note?: string }[];
};

export function sortedResets(records: readonly ManualReset[]) {
  return [...records].sort((a, b) => a.resetsAt - b.resetsAt);
}

export function quotaResetSummary(
  records: readonly ManualReset[] | undefined, now: number, locale: string, text: ManualText,
): ManualQuotaSummary | undefined {
  if (!records?.length) return undefined;
  const sorted = sortedResets(records);
  // Under a minute is already due for display. Moving a reset always uses the exact timestamp.
  const due = (ms: number) => ms - now < 60_000;
  const expired = due(sorted[0].resetsAt);
  const dates = expired && locale !== "zh-CN" ? new Intl.DateTimeFormat(locale, {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }) : null;
  const datesWithSeconds = expired && locale !== "zh-CN" ? new Intl.DateTimeFormat(locale, {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }) : null;
  const lines: ManualQuotaSummary["lines"] = [{ text: text.heading, muted: true }];
  for (const { alias, resetsAt, note } of sorted) {
    const left = due(resetsAt) ? null : untilReset(resetsAt, now);
    // untilReset rounds a partial minute up. Keep the minute unit until a full hour remains.
    if (left && resetsAt - now < 3_600_000 && left.hours === 1) {
      left.hours = 0;
      left.minutes = 60;
    }
    const hasSeconds = new Date(resetsAt).getSeconds() !== 0;
    const status = left ? text.remaining(left)
      : `${text.expired} · ${(hasSeconds ? datesWithSeconds : dates)?.format(resetsAt) ?? resetInputValue(resetsAt).slice(5, hasSeconds ? 19 : 16).replace(/\//g, "-")}`;
    lines.push({ text: `${alias} · ${status}`, ...(note ? { note } : {}) });
  }
  return { count: records.length, expired, label: text.badge(records.length, expired), lines };
}
