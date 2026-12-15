import type { GoldQuote } from "./quote";

export type GoldBand = "upper" | "lower" | null;
export type GoldAlerts = {
  enabled: boolean;
  upper: number | null;
  lower: number | null;
  popup: boolean;
  sound: boolean;
};
export const DEFAULT_ALERTS: GoldAlerts = {
  enabled: false, upper: null, lower: null, popup: true, sound: false,
};

export function thresholdValue(text: string) {
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return null;
  const value = Number(trimmed);
  return /^\d+(?:\.\d{1,2})?$/.test(trimmed) && value > 0 && value <= 100_000
    ? value : NaN;
}

export function alertError({ upper, lower, popup, sound }: GoldAlerts) {
  if ([upper, lower].some((x) => x !== null && (typeof x !== "number" || thresholdValue(String(x)) !== x))) return "invalidPrice";
  if (upper === null && lower === null) return "missingPrice";
  if (upper !== null && lower !== null && upper <= lower) return "invalidRange";
  if (!popup && !sound) return "missingChannel";
  return null;
}

export function readAlerts(data: unknown): GoldAlerts {
  if (!data || typeof data !== "object") return DEFAULT_ALERTS;
  const { upper, lower, popup, sound, enabled } = data as GoldAlerts;
  const settings = { upper, lower, popup: popup === true, sound: sound === true, enabled: enabled === true };
  return alertError(settings) ? DEFAULT_ALERTS : settings;
}

// undefined means no observation. It must not reset a previous crossing during an outage.
export function priceBand(settings: GoldAlerts, quote: GoldQuote | null, now: number): GoldBand | undefined {
  if (!settings.enabled || !quote || now - quote.quotedAt > 180_000 || quote.quotedAt > now + 60_000) return undefined;
  if (settings.upper !== null && quote.price >= settings.upper) return "upper";
  if (settings.lower !== null && quote.price <= settings.lower) return "lower";
  return null;
}
