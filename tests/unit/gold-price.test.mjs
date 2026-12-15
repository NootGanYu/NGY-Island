import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteChange, quoteInterval, quotePosition, quoteTime } from "../../src/features/gold-price/quote.ts";
import { createGoldFeed } from "../../src/features/gold-price/feed.ts";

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
