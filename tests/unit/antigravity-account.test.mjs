import assert from "node:assert/strict";
import test from "node:test";
import { createDefaultBookkeepingState } from "../../src/features/bookkeeping/data/index.ts";
import { mergePluginSnapshots, parsePluginSnapshot } from "../../src/features/sync/data/index.ts";
import { sortedResets } from "../../src/features/agent-status/manualQuota.ts";
import {
  loadManualResets, MANUAL_RESETS_KEY, storeAntigravityReset, updateManualResets,
} from "../../src/features/agent-status/storage.ts";

const time = Date.UTC(2030, 0, 1);
const account = (name, hours) => ({ id: "agy:" + name.repeat(64), alias: "account-" + name, resetsAt: time + hours * 3600_000 });
const a = account("a", 16);
const b = account("b", 10);
const save = (reading, explicit = false, removed = []) => storeAntigravityReset(reading, explicit, () => removed);

function device(t, initial = {}) {
  const data = new Map([[MANUAL_RESETS_KEY, JSON.stringify(initial)]]);
  let writes = 0;
  const original = globalThis.window;
  globalThis.window = { localStorage: {
    getItem: (k) => data.get(k) ?? null,
    setItem(k, v) { data.set(k, v); writes++; },
  } };
  t.after(() => { globalThis.window = original; });
  return { data, writes: () => writes };
}

function snapshot(records, removed = {}) {
  return parsePluginSnapshot({
    switches: {}, preferences: { manualQuotaResets: { records, removed } },
    projects: [], items: [], bookkeeping: createDefaultBookkeepingState(),
    removed: { projects: [], items: [], records: [] },
  });
}

test("switching accounts keeps both, writes only changed times and preserves edits and unrelated tools", (t) => {
  const manual = { id: "manual", alias: "Studio", resetsAt: time };
  const store = device(t, { codex: [manual], antigravity: [manual] });
  save(a);
  save(b);
  const annotated = { ...a, alias: "Mac home", note: "primary" };
  updateManualResets("antigravity", { kind: "edit", record: annotated });
  const writes = store.writes();
  assert.equal(save(a).changed, false);
  assert.equal(save(a, true).record.alias, "Mac home");
  assert.equal(store.writes(), writes);
  const next = account("a", 8);
  const saved = save(next);
  assert.deepEqual(saved.record, { ...annotated, resetsAt: next.resetsAt });
  assert.deepEqual(saved.all, { codex: [manual], antigravity: [manual, saved.record, b] });
  assert.equal(save({ ...a, cached: true }).record.resetsAt, next.resetsAt);
  assert.equal(store.writes(), writes + 1);
});

test("two Mac and two Windows accounts converge, shared logins remain unique and updates reach the other device", () => {
  const mac = snapshot({ antigravity: [a, b] });
  const windows = snapshot({ antigravity: [account("c", 2), account("d", 7)] });
  const merged = mergePluginSnapshots(undefined, mac, windows);
  assert.equal(merged.conflicted, false);
  const accounts = (s) => s.preferences.manualQuotaResets.records.antigravity;
  assert.deepEqual(sortedResets(accounts(merged.data)).map(r => r.alias), ["account-c", "account-d", "account-b", "account-a"]);
  const macAfter = snapshot({ antigravity: accounts(merged.data).map(r => r.id === a.id ? account("a", 1) : r) });
  const joined = mergePluginSnapshots(merged.data, merged.data, macAfter);
  assert.equal(accounts(joined.data).length, 4);
  assert.equal(sortedResets(accounts(joined.data))[0].id, a.id);
  assert.equal(accounts(mergePluginSnapshots(undefined, mac, mac).data).length, 2);
});

test("concurrent first reads on either side of a reset keep the newer week and the user's note", () => {
  const older = snapshot({ antigravity: [{ ...a, note: "office" }] });
  const current = account("a", 24);
  const newer = snapshot({ antigravity: [current] });
  for (const [left, right] of [[older, newer], [newer, older]]) {
    const merged = mergePluginSnapshots(undefined, left, right);
    assert.equal(merged.conflicted, false);
    assert.deepEqual(merged.data.preferences.manualQuotaResets.records.antigravity, [{ ...current, note: "office" }]);
  }
});

test("deletion suppresses auto-restore locally and after sync, an explicit read can restore once", (t) => {
  device(t);
  save(a);
  updateManualResets("antigravity", { kind: "delete", id: a.id });
  assert.equal(save(a), null);
  const deleted = snapshot({}, { antigravity: [a.id] });
  assert.equal(save(a, false, [a.id]), null);
  const again = save(a, true, [a.id]);
  assert.notEqual(again.record.id, a.id);
  assert.equal(save(account("a", 9)).record.id, again.record.id);
  const next = mergePluginSnapshots(deleted, snapshot(loadManualResets()), deleted).data;
  assert.deepEqual(next.preferences.manualQuotaResets.records.antigravity, [{ ...again.record, resetsAt: account("a", 9).resetsAt }]);
  assert.equal(save(b, false, [b.id]), null);
});

test("storage errors and a full list never overwrite another account", (t) => {
  const records = Array.from({ length: 20 }, (_, i) => ({ ...a, id: String(i) }));
  const store = device(t, { antigravity: records });
  assert.throws(() => save(a), /limit/);
  store.data.set(MANUAL_RESETS_KEY, "{broken");
  assert.throws(() => save(a), /storage/);
  assert.equal(store.writes(), 0);
});
