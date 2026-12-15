export interface GoldQuote {
  price: number;
  prevClose: number;
  high: number;
  low: number;
  quotedAt: number;
}

// Shanghai has a fixed UTC+8 offset. This is a polling schedule, not a holiday calendar.
function shanghai(timestamp: number) {
  return new Date(timestamp + 8 * 3600_000);
}

export function quoteInterval(now: number) {
  const time = shanghai(now);
  const day = time.getUTCDay();
  const minute = time.getUTCHours() * 60 + time.getUTCMinutes();
  const weekday = day >= 1 && day <= 5;
  const open = weekday && ((minute >= 540 && minute <= 930) || minute >= 1200)
    || (day >= 2 && day <= 6 && minute <= 150);
  return open ? 5_000 : 60_000;
}

export function quoteTime(timestamp: number) {
  const iso = shanghai(timestamp).toISOString();
  return iso.slice(5, 10) + " " + iso.slice(11, 19);
}

export function quoteChange({ price, prevClose }: GoldQuote) {
  const previous = Math.round(prevClose * 100);
  const delta = Math.round(price * 100) - previous;
  const prefix = delta > 0 ? "+" : "";
  return {
    direction: delta > 0 ? "up" : delta < 0 ? "down" : "flat",
    amount: prefix + (delta / 100).toFixed(2),
    percent: prefix + (100 * delta / previous).toFixed(2) + "%",
  };
}

export function quotePosition({ price, high, low }: GoldQuote) {
  return high === low ? 50 : (price - low) * 100 / (high - low);
}
