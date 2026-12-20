import test from "node:test";
import assert from "node:assert/strict";
import { canShowInbox, currentInboxPreview } from "../../src/features/messages/inboxPreview.ts";

import { inboxQuietThrough, recordInboxQuiet } from "../../src/features/messages/storage.ts";

test("restart keeps quiet batches muted and still permits newer offline arrivals", t => {
  const values = new Map();
  const original = globalThis.window;
  globalThis.window = { localStorage: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }};
  t.after(() => { if (original) globalThis.window = original; else delete globalThis.window; });
  assert.equal(canShowInbox(80, 220, inboxQuietThrough(200)), true);
  recordInboxQuiet(true, 100);
  assert.equal(canShowInbox(120, 220, inboxQuietThrough(200)), false);
  recordInboxQuiet(false, 200);
  assert.equal(canShowInbox(120, 220, inboxQuietThrough(210)), false);
  assert.equal(canShowInbox(201, 220, inboxQuietThrough(210)), true);
});

test("an alert released after quiet mode cannot replay a muted arrival", () => {
  assert.equal(canShowInbox(100, 200, null), false);
  assert.equal(canShowInbox(100, 200, 150), false);
  assert.equal(canShowInbox(175, 200, 150), true);
});

test("held previews require a current batch from the same inbox", () => {
  const held = { inboxPluginId: "a", receivedAt: 200, body: "one" };
  const live = { pluginId: "a", inbox: { alertAt: 200, summary: "one" } };
  assert.equal(currentInboxPreview(held, [live]), true);
  assert.equal(currentInboxPreview(held, []), false);
  assert.equal(currentInboxPreview(held, [{ ...live, pluginId: "b" }]), false);
  assert.equal(currentInboxPreview(held, [{ ...live, inbox: { alertAt: 0, summary: "one" } }]), false);
  assert.equal(currentInboxPreview(held, [{ ...live, inbox: { alertAt: 200, summary: "two" } }]), false);
});
