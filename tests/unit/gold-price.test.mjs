import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteChange, quoteInterval, quotePosition, quoteRangeModel, quoteTime } from "../../src/features/gold-price/quote.ts";
import { createGoldFeed } from "../../src/features/gold-price/feed.ts";
import { createGoldTrendFeed, formatTrendTime, mergeTrendWithQuote, sameTradingSession } from "../../src/features/gold-price/trend.ts";

const quotedAt = Date.parse("2026-12-15T05:26:58Z");
const quote = { price: 798.11, prevClose: 797.51, high: 801, low: 788, quotedAt };

test("Au99.99 change uses cents, day range and Shanghai quote time", () => {
  assert.equal(quoteTime(quotedAt), "12-15 13:26:58");
  assert.deepEqual(quoteChange(quote), { direction: "up", amount: "+0.60", percent: "+0.08%" });
  assert.deepEqual(quoteChange({ price: 100, prevClose: 125 }), { direction: "down", amount: "-25.00", percent: "-20.00%" });
  assert.deepEqual(quoteChange({ price: 812.13, prevClose: 812.13 }), { direction: "flat", amount: "0.00", percent: "0.00%" });
  assert.equal(quotePosition({ price: 10, high: 10, low: 10 }), 50);
  assert.equal(quotePosition({ price: 10, high: 13, low: 9 }), 25);
});

test("Shanghai day, overnight, Friday night and weekend polling rates", () => {
  const rate = (time) => quoteInterval(Date.parse("2026-12-" + time + ":00+08:00"));
  for (const time of ["14T09:00", "15T15:29", "18T20:00", "19T02:29"]) assert.equal(rate(time), 5_000, time);
  for (const time of ["14T02:00", "15T15:31", "19T12:00", "20T01:00"]) assert.equal(rate(time), 60_000, time);
});

test("no timers without subscribers, one pending request, delayed quote and failure backoff", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: quotedAt });
  let requests = 0;
  let resolve;
  const feed = createGoldFeed(() => {
    requests++;
    if (requests === 1) return new Promise((done) => { resolve = done; });
    if (requests === 2) throw new Error("offline");
    return Promise.resolve({ ...quote, quotedAt: Date.now() - 240_000 });
  });
  await feed.refresh();
  assert.equal(requests, 0);
  const stopBar = feed.subscribe(() => {});
  const stopPage = feed.subscribe(() => {});
  await feed.refresh();
  assert.equal(requests, 1);
  resolve({ ...quote, quotedAt: quotedAt - 300_000 });
  await Promise.resolve();
  assert.equal(feed.current().stale, true);
  const original = feed.current().quote;
  stopBar();
  t.mock.timers.tick(5_000);
  assert.equal(requests, 2);
  assert.equal(feed.current().quote, original);
  assert.equal(feed.current().failed, true);
  t.mock.timers.tick(9_999);
  assert.equal(requests, 2);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(requests, 3);
  assert.equal(feed.current().failed, false);
  assert.equal(feed.current().stale, true);
  stopPage();
  t.mock.timers.tick(60_000);
  assert.equal(requests, 3);
  const stopAgain = feed.subscribe(() => {});
  assert.equal(requests, 4);
  stopAgain();
  await Promise.resolve();
  t.mock.timers.tick(60_000);
  assert.equal(requests, 4);
});

test("Issue #4: quoteRangeModel expands scale for active alerts and hides thresholds when off", () => {
  const day = { price: 796.1, prevClose: 798.46, high: 803.88, low: 791.1, quotedAt };
  const off = quoteRangeModel(day, { enabled: false, lower: 788, upper: 808 });
  assert.equal(off.hasAnyAlert, false);
  assert.equal(off.lower, null);
  assert.equal(off.upper, null);
  assert.equal(off.dayLeftPct, 0);
  assert.equal(off.dayWidthPct, 100);
  assert.ok(Math.abs(off.pricePct - quotePosition(day)) < 1e-9);

  const outside = quoteRangeModel(day, { enabled: true, lower: 788, upper: 808 });
  assert.equal(outside.hasAnyAlert, true);
  assert.equal(outside.lowerPct, 0);
  assert.equal(outside.upperPct, 100);
  assert.equal(outside.lowerHit, false);
  assert.equal(outside.upperHit, false);
  assert.equal(outside.lowerGap?.toFixed(2), "-8.10");
  assert.equal(outside.upperGap?.toFixed(2), "11.90");
  assert.ok(outside.dayLeftPct > 0 && outside.dayLeftPct + outside.dayWidthPct < 100);

  const inside = quoteRangeModel(day, { enabled: true, lower: 793.5, upper: 800.5 });
  assert.ok(inside.lowerPct > 0 && inside.upperPct < 100);
  assert.equal(inside.dayLeftPct, 0);

  const upperOnly = quoteRangeModel(day, { enabled: true, lower: null, upper: 805 });
  assert.equal(upperOnly.hasAnyAlert, true);
  assert.equal(upperOnly.lower, null);
  assert.equal(upperOnly.lowerPct, null);
  assert.equal(upperOnly.upperPct, 100);

  const hitUpper = quoteRangeModel({ ...day, price: 809.2, high: 809.2 }, { enabled: true, lower: 788, upper: 808 });
  assert.equal(hitUpper.upperHit, true);
  assert.equal(hitUpper.lowerHit, false);

  const exactLower = quoteRangeModel({ ...day, price: 788, low: 788 }, { enabled: true, lower: 788, upper: 808 });
  assert.equal(exactLower.lowerHit, true);

  // Cross-side single-sided threshold (upper below today's low) stays in scale instead of clamping on low
  const gapAboveUpper = quoteRangeModel(day, { enabled: true, lower: null, upper: 780 });
  assert.equal(gapAboveUpper.upperPct, 0);
  assert.ok(gapAboveUpper.dayLeftPct > 0);
  assert.equal(gapAboveUpper.upperHit, true);

  // Zero-volatility flat day anchored at right end of alert range never overflows 100%
  const flatRight = quoteRangeModel({ price: 800, prevClose: 800, high: 800, low: 800, quotedAt }, { enabled: true, lower: 780, upper: null });
  assert.ok(flatRight.dayLeftPct + flatRight.dayWidthPct <= 100);

  // Zero-span flat day without alerts centers current price
  const flatNoAlert = quoteRangeModel({ price: 800, prevClose: 800, high: 800, low: 800, quotedAt }, { enabled: false, lower: null, upper: null });
  assert.equal(flatNoAlert.pricePct, 50);
  assert.equal(flatNoAlert.dayLeftPct, 0);
  assert.equal(flatNoAlert.dayWidthPct, 100);
});

test("Issue #4: intraday trend merges same-session live quote and ignores cross-session quotes", () => {
  const night = Date.parse("2026-12-15T20:00:00+08:00");
  const morning = Date.parse("2026-12-16T10:55:00+08:00");
  const nextNight = Date.parse("2026-12-16T20:00:00+08:00");
  assert.equal(sameTradingSession(night, morning), true);
  assert.equal(sameTradingSession(morning, nextNight), false);
  assert.equal(formatTrendTime(morning), "10:55");

  const trend = {
    prevClose: 798.46,
    points: [
      { at: night, price: 798.46 },
      { at: morning, price: 796.1 },
    ],
  };
  const appended = mergeTrendWithQuote(trend, { ...quote, price: 796.8, quotedAt: morning + 65_000 });
  assert.equal(appended.length, 3);
  assert.equal(appended[2].price, 796.8);

  const updated = mergeTrendWithQuote(trend, { ...quote, price: 796.4, quotedAt: morning + 20_000 });
  assert.equal(updated.length, 2);
  assert.equal(updated[1].price, 796.4);

  const crossDay = mergeTrendWithQuote(trend, { ...quote, price: 801.0, quotedAt: nextNight });
  assert.equal(crossDay.length, 2);
});

test("Issue #4: gold trend feed polls every 60s when open, stops when closed or unsubscribed", async (t) => {
  const openTime = Date.parse("2026-12-16T10:00:00+08:00");
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: openTime });
  let calls = 0;
  const sample = {
    prevClose: 798.46,
    points: [
      { at: openTime - 60_000, price: 797.5 },
      { at: openTime, price: 796.1 },
    ],
  };
  const feed = createGoldTrendFeed(async () => {
    calls++;
    if (calls === 2) throw new Error("eastmoney offline");
    return sample;
  });

  const stop = feed.subscribe(() => {});
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(feed.current().trend?.points.length, 2);
  assert.equal(feed.current().failed, false);

  t.mock.timers.tick(59_999);
  assert.equal(calls, 1);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(calls, 2);
  assert.equal(feed.current().failed, true);
  assert.equal(feed.current().trend?.points.length, 2);

  stop();
  t.mock.timers.tick(300_000);
  assert.equal(calls, 2);

  // Market closed (Saturday noon): fetches once on open, then schedules no periodic polling
  const closedTime = Date.parse("2026-12-19T12:00:00+08:00");
  t.mock.timers.setTime(closedTime);
  let closedCalls = 0;
  const closedFeed = createGoldTrendFeed(async () => {
    closedCalls++;
    return sample;
  });
  const stopClosed = closedFeed.subscribe(() => {});
  await Promise.resolve();
  assert.equal(closedCalls, 1);
  t.mock.timers.tick(600_000);
  assert.equal(closedCalls, 1);
  stopClosed();

  // Unsubscribed refresh is a no-op and malformed/short payloads surface as failed
  let invalidCalls = 0;
  const badFeed = createGoldTrendFeed(async () => {
    invalidCalls++;
    return { prevClose: 798.46, points: [{ at: openTime, price: Number.NaN }, { at: openTime + 60_000, price: 799 }] };
  });
  await badFeed.refresh();
  assert.equal(invalidCalls, 0);
  const stopBad = badFeed.subscribe(() => {});
  await Promise.resolve();
  assert.equal(invalidCalls, 1);
  assert.equal(badFeed.current().failed, true);
  assert.equal(badFeed.current().trend, null);
  stopBad();
});
