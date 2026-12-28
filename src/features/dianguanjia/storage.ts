import { readJson, writeJson } from "../../lib/storage";
import { appendReadIds, MAX_READ_EVENT_IDS } from "./model.ts";

// Kept for backwards compatibility. New clients leave the old preview filter untouched.
export const DIANGUANJIA_SETTINGS_KEY = "fly-island-dianguanjia-settings";
export const DIANGUANJIA_READ_IDS_KEY = "fly-island-dianguanjia-read-ids";
export const DIANGUANJIA_READ_CHANGED_EVENT = "fly-island:dianguanjia-read-changed";

export function normalizeReadIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return appendReadIds(
    [],
    raw.filter((item): item is string => typeof item === "string" && item.length > 0),
    MAX_READ_EVENT_IDS,
  );
}

export function loadDianguanjiaReadIds(): string[] {
  return normalizeReadIds(readJson(DIANGUANJIA_READ_IDS_KEY));
}

export function saveDianguanjiaReadIds(ids: readonly string[]): boolean {
  const normalized = appendReadIds([], ids, MAX_READ_EVENT_IDS);
  const saved = writeJson(DIANGUANJIA_READ_IDS_KEY, normalized);
  if (saved) window.dispatchEvent(new Event(DIANGUANJIA_READ_CHANGED_EVENT));
  return saved;
}

export function markDianguanjiaEventsRead(adding: readonly string[]): string[] {
  const next = appendReadIds(loadDianguanjiaReadIds(), adding, MAX_READ_EVENT_IDS);
  saveDianguanjiaReadIds(next);
  return next;
}
