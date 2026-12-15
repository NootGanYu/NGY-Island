import { readJson, writeJson } from "../../lib/storage.ts";
import { alertError, readAlerts, type GoldAlerts, type GoldBand } from "./alerts.ts";

export const GOLD_ALERTS_KEY = "fly-island-gold-alerts";
const listeners = new Set<() => void>();
let current: GoldAlerts | undefined;
let band: GoldBand = null;

export function loadGoldAlerts() {
  if (!current) {
    const value = readJson(GOLD_ALERTS_KEY) as { band?: unknown } | undefined;
    current = readAlerts(value);
    band = current.enabled && (value?.band === "upper" || value?.band === "lower") ? value.band : null;
  }
  return current;
}

function reload(event: StorageEvent) {
  if (event.key !== GOLD_ALERTS_KEY && event.key !== null) return;
  // Same-window storage events also echo our own writes. Persisting a crossing must
  // not replace the settings object and cancel an in-flight island visibility check.
  const previous = current;
  current = undefined;
  const next = loadGoldAlerts();
  if (previous && previous.enabled === next.enabled && previous.upper === next.upper
    && previous.lower === next.lower && previous.popup === next.popup && previous.sound === next.sound) {
    current = previous;
    return;
  }
  listeners.forEach((notify) => notify());
}

export function subscribeGoldAlerts(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) window.addEventListener("storage", reload);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", reload);
  };
}

export function saveGoldAlerts(next: GoldAlerts) {
  if (alertError(next)) return false;
  const old = loadGoldAlerts();
  const nextBand = next.enabled && old.upper === next.upper && old.lower === next.lower ? band : null;
  if (!writeJson(GOLD_ALERTS_KEY, { ...next, band: nextBand })) return false;
  band = nextBand;
  current = next;
  listeners.forEach((notify) => notify());
  return true;
}

// Only a change of side needs to be persisted. Keep deduplicating in memory if storage fills up.
export function setGoldBand(next: GoldBand) {
  const settings = loadGoldAlerts();
  if (next === band) return false;
  band = next;
  writeJson(GOLD_ALERTS_KEY, { ...settings, band });
  return true;
}
