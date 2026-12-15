import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_ALERTS, alertError, priceBand, readAlerts, thresholdValue } from "../../src/features/gold-price/alerts.ts";

const both = { enabled: true, upper: 800.25, lower: 780.01, popup: true, sound: true };

test("gold alert input accepts either side and validates precision, direction and channels", () => {
  for (const amount of ["0", "-1", "1.123", "1e3", "NaN", ".", "0.00", "100001"]) assert.ok(Number.isNaN(thresholdValue(amount)));
  assert.equal(thresholdValue(" 798,05 "), 798.05);
  assert.equal(thresholdValue(""), null);
  assert.equal(alertError({ ...both, lower: null, sound: false }), null);
  assert.equal(alertError({ ...both, upper: null, popup: false }), null);
  assert.equal(alertError({ ...both, lower: null, upper: null }), "missingPrice");
  assert.equal(alertError({ ...both, lower: 801 }), "invalidRange");
  assert.equal(alertError({ ...both, upper: both.lower }), "invalidRange");
  assert.equal(alertError({ ...both, sound: false, popup: false }), "missingChannel");
  for (const data of [null, {}, { ...both, upper: "800" }, { ...both, upper: NaN }, { ...both, lower: undefined }]) {
    assert.deepEqual(readAlerts(data), DEFAULT_ALERTS);
  }
});

test("only fresh quotes can hit or rearm a threshold, inclusive in both directions", () => {
  const now = Date.now();
  const band = (price, age = 0, settings = both) => priceBand(settings, { price, quotedAt: now - age }, now);
  assert.equal(band(800.25), "upper");
  assert.equal(band(780.01), "lower");
  assert.equal(band(780.02), null);
  assert.equal(band(880, 0, { ...both, upper: null }), null);
  assert.equal(band(700, 0, { ...both, lower: null }), null);
  assert.equal(band(800, 181_000), undefined);
  assert.equal(band(850, 181_000), undefined);
  assert.equal(band(770, -120_000), undefined);
  assert.equal(band(900, 0, { ...both, enabled: false }), undefined);
  assert.equal(priceBand(both, null, now), undefined);
});

test("restart, repeated quotes and changes of channel do not replay a delivered price alert", async (t) => {
  const items = new Map();
  const localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  const original = globalThis.window;
  globalThis.window = { localStorage };
  t.after(() => { globalThis.window = original; });
  const first = await import("../../src/features/gold-price/storage.ts?first");
  assert.equal(first.loadGoldAlerts().enabled, false);
  assert.equal(first.saveGoldAlerts(both), true);
  assert.equal(first.setGoldBand("upper"), true);
  assert.equal(first.setGoldBand("upper"), false);
  const next = await import("../../src/features/gold-price/storage.ts?next");
  assert.deepEqual(next.loadGoldAlerts(), both);
  assert.equal(next.setGoldBand("upper"), false);
  assert.equal(next.saveGoldAlerts({ ...both, popup: false }), true);
  assert.equal(next.setGoldBand("upper"), false);
  assert.equal(next.setGoldBand(null), true);
  assert.equal(next.setGoldBand("upper"), true);
  assert.equal(next.setGoldBand("lower"), true);
  assert.equal(next.saveGoldAlerts({ ...both, lower: 781 }), true);
  assert.equal(next.setGoldBand("lower"), true);
  localStorage.setItem = () => { throw new Error("quota exceeded"); };
  assert.equal(next.saveGoldAlerts(both), false);
  assert.equal(next.loadGoldAlerts().lower, 781);
  assert.equal(next.setGoldBand("lower"), false);
});
