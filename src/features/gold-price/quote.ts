export interface GoldQuote {
  price: number;
  prevClose: number;
  high: number;
  low: number;
  quotedAt: number;
}

export interface GoldAlertBounds {
  enabled: boolean;
  upper: number | null;
  lower: number | null;
}

export interface GoldRangeModel {
  minVal: number;
  maxVal: number;
  low: number;
  high: number;
  lower: number | null;
  upper: number | null;
  dayLeftPct: number;
  dayWidthPct: number;
  pricePct: number;
  prevPct: number | null;
  lowerPct: number | null;
  upperPct: number | null;
  lowerHit: boolean;
  upperHit: boolean;
  lowerGap: number | null;
  upperGap: number | null;
  hasAnyAlert: boolean;
}

// Shanghai has a fixed UTC+8 offset. This is a polling schedule, not a holiday calendar.
function shanghai(timestamp: number) {
  return new Date(timestamp + 8 * 3600_000);
}

export function isMarketOpen(now: number) {
  const time = shanghai(now);
  const day = time.getUTCDay();
  const minute = time.getUTCHours() * 60 + time.getUTCMinutes();
  const weekday = day >= 1 && day <= 5;
  return weekday && ((minute >= 540 && minute <= 930) || minute >= 1200)
    || (day >= 2 && day <= 6 && minute <= 150);
}

export function quoteInterval(now: number) {
  return isMarketOpen(now) ? 5_000 : 60_000;
}

export function quoteTime(timestamp: number) {
  const iso = shanghai(timestamp).toISOString();
  return iso.slice(5, 10) + " " + iso.slice(11, 19);
}

export function quoteChange({ price, prevClose }: Pick<GoldQuote, "price" | "prevClose">) {
  const previous = Math.round(prevClose * 100);
  const delta = Math.round(price * 100) - previous;
  const prefix = delta > 0 ? "+" : "";
  return {
    direction: delta > 0 ? "up" : delta < 0 ? "down" : "flat",
    amount: prefix + (delta / 100).toFixed(2),
    percent: prefix + (100 * delta / previous).toFixed(2) + "%",
  } as const;
}

export function quotePosition({ price, high, low }: Pick<GoldQuote, "price" | "high" | "low">) {
  return high === low ? 50 : (price - low) * 100 / (high - low);
}

export function quoteRangeModel(quote: GoldQuote, alerts: GoldAlertBounds): GoldRangeModel {
  const low = Math.min(quote.low, quote.price);
  const high = Math.max(quote.high, quote.price);
  const lower = alerts.enabled ? alerts.lower : null;
  const upper = alerts.enabled ? alerts.upper : null;
  const minVal = Math.min(low, lower ?? low, upper ?? low);
  const maxVal = Math.max(high, upper ?? high, lower ?? high);
  const span = maxVal - minVal;
  const pct = (value: number) => span <= 0 ? 50 : Math.min(100, Math.max(0, (value - minVal) * 100 / span));

  const rawDayLeftPct = span <= 0 ? 0 : pct(low);
  const dayRightPct = span <= 0 ? 100 : pct(high);
  const dayWidthPct = Math.max(1.5, dayRightPct - rawDayLeftPct);
  const dayLeftPct = Math.min(rawDayLeftPct, 100 - dayWidthPct);
  return {
    minVal,
    maxVal,
    low,
    high,
    lower,
    upper,
    dayLeftPct,
    dayWidthPct,
    pricePct: pct(quote.price),
    prevPct: quote.prevClose >= minVal && quote.prevClose <= maxVal ? pct(quote.prevClose) : null,
    lowerPct: lower !== null ? pct(lower) : null,
    upperPct: upper !== null ? pct(upper) : null,
    lowerHit: lower !== null && quote.price <= lower,
    upperHit: upper !== null && quote.price >= upper,
    lowerGap: lower !== null ? lower - quote.price : null,
    upperGap: upper !== null ? upper - quote.price : null,
    hasAnyAlert: lower !== null || upper !== null,
  };
}
