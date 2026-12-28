import assert from "node:assert/strict";
import test from "node:test";
import { MANUAL_QUOTA_SOURCES, MANUAL_RESETS_KEY, MAX_MANUAL_RESETS } from "../../src/features/agent-status/index.ts";
import { changeManualResets } from "../../src/features/agent-status/manualQuota.ts";
import { createDefaultBookkeepingState } from "../../src/features/bookkeeping/data/index.ts";
import { mergePluginSnapshots, parsePluginSnapshot } from "../../src/features/sync/data/index.ts";
import { loadSyncConflicts, mergeSyncConflicts, resolveSyncConflict } from "../../src/features/todo-sync/conflicts.ts";
import { runTodoSync } from "../../src/features/todo-sync/syncEngine.ts";
import { canonicalSnapshot, emptySnapshot, parseRemoteSnapshot } from "../../src/features/todo-sync/types.ts";

const account = { id: "one", alias: "Studio", resetsAt: 1_950_000_000_123, note: "备用" };
const quota = (plugins) => plugins.preferences.manualQuotaResets;
const snapshot = (plugins) => canonicalSnapshot({ ...emptySnapshot(), plugins });
function plugins(records, removed = {}) {
  return parsePluginSnapshot({
    switches: {}, preferences: records ? { manualQuotaResets: { records, removed } } : {},
    projects: [], items: [], bookkeeping: createDefaultBookkeepingState(),
    removed: { projects: [], items: [], records: [] },
  });
}

test("manual resets round-trip for every tool and merge into old snapshots without changing empty accounts", () => {
  const old = plugins();
  const records = Object.fromEntries(MANUAL_QUOTA_SOURCES.map((source) => [source, [account]]));
  const here = plugins(records);
  assert.deepEqual(parseRemoteSnapshot(JSON.parse(JSON.stringify(snapshot(here)))), snapshot(here));
  assert.deepEqual(mergePluginSnapshots(undefined, old, old).data, old);
  assert.deepEqual(mergePluginSnapshots(old, here, old).data, here);
  assert.deepEqual(mergePluginSnapshots(undefined, old, here).data, here);
  assert.deepEqual(mergePluginSnapshots(here, here, old).data, here);
  assert.deepEqual(mergePluginSnapshots(here, old, here).data, here);
});

test("different accounts survive first sync, a cleared note merges with +7 days and stale drafts cannot overwrite it", () => {
  const second = { ...account, id: "two" };
  const first = mergePluginSnapshots(undefined, plugins({ codex: [second] }), plugins({ codex: [account] }));
  assert.deepEqual(quota(first.data).records.codex, [account, second]);
  const extended = changeManualResets([account], { kind: "extend", id: account.id, now: 100 })[0];
  const edited = { id: account.id, alias: "Work", resetsAt: account.resetsAt };
  const merged = mergePluginSnapshots(first.data, plugins({ codex: [edited, second] }), plugins({ codex: [extended, second] }));
  assert.equal(merged.conflicted, false);
  const result = quota(merged.data).records.codex;
  assert.deepEqual(result, [{ ...edited, resetsAt: account.resetsAt + 604_800_000 }, second]);
  assert.equal(changeManualResets(result, { kind: "edit", record: edited, original: account }), null);
});

test("deleting the last account wins over a concurrent edit and blocks stale re-import only for that tool", () => {
  const base = plugins({ antigravity: [account] });
  const updated = plugins({ antigravity: [{ ...account, resetsAt: account.resetsAt + 1 }] });
  const deleted = mergePluginSnapshots(base, plugins({}), updated);
  assert.equal(deleted.conflicted, true);
  assert.deepEqual(quota(deleted.data), { records: {}, removed: { antigravity: ["one"] } });
  const oldDevice = plugins({ antigravity: [account], codex: [account] });
  const rejoined = mergePluginSnapshots(undefined, oldDevice, deleted.data).data;
  assert.deepEqual(quota(rejoined).records, { codex: [account] });
  assert.deepEqual(mergePluginSnapshots(rejoined, rejoined, rejoined).data, rejoined);
});

test("concurrent reset times are resolved per tool and account without recreating deleted records", (t) => {
  const both = (resetsAt) => plugins({ codex: [{ ...account, resetsAt }], antigravity: [{ ...account, resetsAt }] });
  const local = account.resetsAt + 1000;
  const remote = account.resetsAt + 2000;
  const merged = mergePluginSnapshots(both(account.resetsAt), both(local), both(remote), { preferRemoteOnFieldConflict: true });
  assert.deepEqual(merged.data, both(remote));
  assert.equal(merged.conflicts.length, 2);
  const store = new Map([[MANUAL_RESETS_KEY, JSON.stringify(quota(merged.data).records)]]);
  globalThis.window = {
    localStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key) },
    dispatchEvent() {},
  };
  t.after(() => { delete globalThis.window; });
  assert.ok(mergeSyncConflicts("a", merged.conflicts));
  assert.deepEqual(loadSyncConflicts("b"), []);
  const conflicts = loadSyncConflicts("a");
  assert.equal(conflicts.length, 2);
  const one = conflicts.find((row) => row.source === "antigravity");
  assert.equal(one.field, "resetsAt");
  assert.ok(resolveSyncConflict("a", one, "local"));
  assert.deepEqual(JSON.parse(store.get(MANUAL_RESETS_KEY)), {
    antigravity: [{ ...account, resetsAt: local }], codex: [{ ...account, resetsAt: remote }],
  });
  store.set(MANUAL_RESETS_KEY, "{");
  assert.equal(resolveSyncConflict("a", loadSyncConflicts("a")[0], "local"), false);
  assert.equal(loadSyncConflicts("a").length, 1);
  store.set(MANUAL_RESETS_KEY, "{}");
  assert.ok(resolveSyncConflict("a", loadSyncConflicts("a")[0], "local"));
  assert.equal(store.get(MANUAL_RESETS_KEY), "{}");
  assert.deepEqual(loadSyncConflicts("a"), []);
});

test("sync rejects invalid records, unsupported fields and overflow instead of truncating or forwarding them", () => {
  for (const row of [{ ...account, token: "secret" }, { ...account, resetsAt: "bad" }, { ...account, alias: "" }]) {
    assert.throws(() => plugins({ codex: [row] }), /todo-sync:response/);
  }
  assert.throws(() => plugins({ codex: [account, account] }), /todo-sync:response/);
  assert.throws(() => plugins({ relay: [account] }), /todo-sync:response/);
  assert.throws(() => plugins({}, { codex: [null] }), /todo-sync:response/);
  const full = Array.from({ length: MAX_MANUAL_RESETS }, (_, i) => ({ ...account, id: String(i) }));
  assert.throws(() => plugins({ codex: [...full, account] }), /todo-sync:response/);
  assert.throws(() => mergePluginSnapshots(undefined, plugins({ codex: full }), plugins({ codex: [account] })),
    /todo-sync:manual_quota_limit/);
});

test("a deletion during the first upload reaches the next revision, then sync is idle", async () => {
  let baseline = null;
  let local = plugins({ antigravity: [account] });
  let cloud = snapshot(plugins());
  let revision = 1;
  const deps = {
    accountKey: "server#1", loadBaseline: () => baseline, loadPending: () => null,
    saveBaseline(value) { baseline = value; return true; },
    clearPending() {}, savePending() { assert.fail("no todo changes"); },
    buildLocal: (base) => snapshot(plugins(quota(local).records, base?.plugins?.preferences.manualQuotaResets?.removed)),
    transport: {
      async fetch(since) { return { changed: since !== revision, revision, data: cloud }; },
      async push(since, data) {
        assert.equal(since, revision);
        cloud = data;
        if (revision === 1) local = plugins({});
        return { status: "saved", revision: ++revision };
      },
    },
    async apply() { assert.fail("no todo changes"); },
    async applyPlugins(target) { local = target; return "saved"; },
  };
  assert.equal((await runTodoSync(deps)).status, "synced");
  assert.deepEqual(quota(local).records, {});
  assert.equal((await runTodoSync(deps)).status, "synced");
  assert.deepEqual(quota(cloud.plugins), { records: {}, removed: { antigravity: ["one"] } });
  assert.equal((await runTodoSync(deps)).status, "unchanged");
  assert.equal(revision, 3);
});
