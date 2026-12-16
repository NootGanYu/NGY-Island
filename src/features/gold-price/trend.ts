import type { GoldTrend, GoldTrendPoint } from "./api";
import { isMarketOpen, type GoldQuote } from "./quote.ts";

export type GoldTrendSnapshot = {
  trend: GoldTrend | null;
  failed: boolean;
  pending: boolean;
};

const OPEN_REFRESH_MS = 60_000;
const CLOSED_CACHE_MS = 5 * 60_000;
const MAX_RETRY_BACKOFF_MS = 180_000;

/**
 * SGE trading sessions run 20:00..02:30 (night) + 09:00..15:30 (day) in UTC+8.
 * Shifting UTC+8 forward by 4 hours (UTC+12 total) aligns 20:00 to 00:00 of the
 * trading day so night and day bars share one session index.
 */
function tradingSessionDay(timestamp: number) {
  return Math.floor((timestamp + 12 * 3_600_000) / 86_400_000);
}

export function sameTradingSession(a: number, b: number) {
  return tradingSessionDay(a) === tradingSessionDay(b);
}

export function formatTrendTime(timestamp: number) {
  return new Date(timestamp + 8 * 3_600_000).toISOString().slice(11, 16);
}

export function mergeTrendWithQuote(trend: GoldTrend, quote: GoldQuote | null): GoldTrendPoint[] {
  const points = trend.points;
  if (!quote || points.length === 0 || !Number.isFinite(quote.price) || quote.price <= 0) {
    return points;
  }
  const last = points[points.length - 1];
  if (!sameTradingSession(last.at, quote.quotedAt)) return points;
  if (quote.quotedAt > last.at) {
    if (quote.quotedAt - last.at < 60_000) {
      return [...points.slice(0, -1), { at: last.at, price: quote.price }];
    }
    return [...points, { at: quote.quotedAt, price: quote.price }];
  }
  return points;
}

export function createGoldTrendFeed(fetchTrend: () => Promise<GoldTrend>) {
  const listeners = new Set<() => void>();
  let snapshot: GoldTrendSnapshot = { trend: null, failed: false, pending: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fetchedAt = 0;
  let next = 0;
  let failures = 0;

  function update(patch: Partial<GoldTrendSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((notify) => notify());
  }

  function schedule() {
    clearTimeout(timer);
    if (!listeners.size || snapshot.pending) return;
    const now = Date.now();
    if (!isMarketOpen(now) && snapshot.trend && !snapshot.failed) {
      // Closed market already has the latest session curve; avoid idle background polling.
      if (now - fetchedAt < CLOSED_CACHE_MS) return;
    }
    if (next <= now) void refresh();
    else timer = setTimeout(() => { void refresh(); }, next - now);
  }

  async function refresh() {
    if (snapshot.pending || !listeners.size) return;
    clearTimeout(timer);
    update({ pending: true });
    try {
      const trend = await fetchTrend();
      const validPoints = Array.isArray(trend?.points)
        && trend.points.length >= 2
        && trend.points.every((point) =>
          Number.isFinite(point.at) && Number.isFinite(point.price) && point.price > 0);
      if (!trend || !Number.isFinite(trend.prevClose) || trend.prevClose <= 0 || !validPoints) {
        throw new Error("Invalid gold trend payload");
      }
      failures = 0;
      const now = Date.now();
      fetchedAt = now;
      next = now + OPEN_REFRESH_MS;
      update({ trend, failed: false, pending: false });
      if (isMarketOpen(now)) schedule();
    } catch {
      failures = Math.min(failures + 1, 3);
      const now = Date.now();
      next = now + Math.min(MAX_RETRY_BACKOFF_MS, OPEN_REFRESH_MS * failures);
      update({ failed: true, pending: false });
      if (isMarketOpen(now)) schedule();
    }
  }

  return {
    current: () => snapshot,
    refresh,
    subscribe(notify: () => void) {
      listeners.add(notify);
      if (listeners.size === 1) {
        const now = Date.now();
        if (!snapshot.trend || (isMarketOpen(now) && now >= next) || now - fetchedAt >= CLOSED_CACHE_MS) {
          next = 0;
        }
        schedule();
      }
      return () => {
        listeners.delete(notify);
        if (!listeners.size) clearTimeout(timer);
      };
    },
  };
}
