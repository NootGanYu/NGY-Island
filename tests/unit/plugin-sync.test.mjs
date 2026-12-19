import assert from "node:assert/strict";
import test from "node:test";
import { createDefaultBookkeepingState } from "../../src/features/bookkeeping/data/index.ts";
import { restoreProjectIds } from "../../src/features/projects/transfer.ts";
import { parsePluginSnapshot, mergePluginSnapshots } from "../../src/features/sync/data/index.ts";
import { canonicalSnapshot, emptySnapshot, parseRemoteSnapshot } from "../../src/features/todo-sync/types.ts";
import { mergeSnapshots } from "../../src/features/todo-sync/merge.ts";
import { runTodoSync } from "../../src/features/todo-sync/syncEngine.ts";

const project = { id: "store", name: "店管家", description: "", createdAt: 1, updatedAt: 1 };
const task = { id: "item", projectId: "store", title: "验证", status: "verify", note: "mac",
  previousStatus: null, completedAt: null, createdAt: 1, updatedAt: 1 };
const cost = { id: "fee", kind: "expense", amountCents: 101, category: "其他", note: "", occurredAt: 1234 };
const fresh = () => parsePluginSnapshot({
  switches: { projects: "absent", bookkeeping: "absent", "base-todo": "absent" },
  preferences: {}, projects: [], items: [], bookkeeping: createDefaultBookkeepingState(),
  removed: { projects: [], items: [], records: [] },
});
function populated() {
  const data = fresh();
  data.projects.push(project);
  data.items.push(task);
  data.bookkeeping.records.push(cost);
  data.bookkeeping.categories.expense = ["其他", "自定义"];
  data.switches = { ...data.switches, "base-todo": "on", projects: "on", bookkeeping: "off", screenshot: "on" };
  data.preferences = { rotateTodos: true };
  return parsePluginSnapshot(data);
}
const document = (plugins) => canonicalSnapshot({ ...emptySnapshot(), plugins });

test("first sign-in fetches first, restores enabled and paused plugins, and does not push defaults", async () => {
  let local = fresh();
  const remote = document(populated());
  const calls = [];
  let baseline;
  const outcome = await runTodoSync({
    accountKey: "server#1",
    loadBaseline: () => null, loadPending: () => null,
    saveBaseline(value) { baseline = value; return true; },
    clearPending() {}, savePending() { assert.fail("no todo recovery needed"); },
    buildLocal: () => document(local),
    transport: {
      async fetch(since) { calls.push("fetch"); assert.equal(since, 0); return { changed: true, revision: 9, data: remote }; },
      async push() { assert.fail("an empty computer must not overwrite cloud state"); },
    },
    async apply() { assert.fail("todos unchanged"); },
    async applyPlugins(target, expected) {
      calls.push("apply");
      assert.deepEqual(expected, fresh());
      local = target;
      return "saved";
    },
  });
  assert.equal(outcome.status, "synced");
  assert.deepEqual(calls, ["fetch", "apply"]);
  assert.deepEqual(local, remote.plugins);
  assert.equal(baseline.revision, 9);
  assert.deepEqual(mergePluginSnapshots(local, local, populated()).data, local);
});

test("v1 todos survive upgrade and clients without expanded scope cannot discard v2 plugins", () => {
  const legacy = emptySnapshot();
  legacy.days["2026-12-19"] = { dailyNote: "记录", todos: [{ id: "t", title: "写文档", createdAt: 3, completed: false }] };
  const upgraded = mergeSnapshots(null, document(populated()), parseRemoteSnapshot(legacy)).snapshot;
  assert.equal(upgraded.v, 2);
  assert.deepEqual(upgraded.days, legacy.days);
  assert.deepEqual(parseRemoteSnapshot(upgraded), upgraded);
  assert.throws(() => mergeSnapshots(null, emptySnapshot(), upgraded), /todo-sync:version/);
  assert.throws(() => parseRemoteSnapshot({ ...upgraded, v: 3 }), /todo-sync:version/);
});

test("cross-device changes merge per plugin and row, with cascaded deletion and no resurrection", () => {
  const base = populated();
  const here = populated();
  here.switches.bookkeeping = "on";
  here.projects = [];
  here.items = [];
  const there = populated();
  there.switches.projects = "off";
  there.items[0] = { ...task, updatedAt: 5, title: "新标题" };
  there.items.push({ ...task, id: "late" });
  there.bookkeeping.records = [{ ...cost, id: "other" }];
  const merged = mergePluginSnapshots(base, here, there);
  assert.equal(merged.conflicted, true);
  assert.deepEqual(merged.data.switches, { ...base.switches, bookkeeping: "on", projects: "off" });
  assert.deepEqual(merged.data.removed, { projects: ["store"], items: ["item", "late"], records: ["fee"] });
  const offline = mergePluginSnapshots(undefined, populated(), merged.data).data;
  assert.deepEqual(offline.projects, []);
  assert.deepEqual(offline.items, []);
  assert.deepEqual(offline.bookkeeping.records.map(({ id }) => id), ["other"]);
});

test("new projects, concurrent edits and unsupported-platform switches converge without dropping rows", () => {
  const base = populated();
  const mac = populated();
  delete mac.switches.screenshot;
  mac.items[0] = { ...task, updatedAt: 9, title: "新" };
  mac.projects.push({ ...project, id: "ngy" });
  const win = populated();
  win.items[0] = { ...task, updatedAt: 3, title: "旧" };
  win.bookkeeping.records.push({ ...cost, id: "lunch" });
  const outcome = mergePluginSnapshots(base, mac, win);
  assert.equal(outcome.data.switches.screenshot, "on");
  assert.equal(outcome.data.items[0].title, "新");
  assert.equal(outcome.data.projects.length, 2);
  assert.equal(outcome.data.bookkeeping.records.length, 2);
});

test("invalid rows, broken references and a remote sync switch fail closed", () => {
  const data = populated();
  assert.throws(() => parsePluginSnapshot({ ...data, switches: { sync: "off" } }));
  assert.throws(() => parsePluginSnapshot({ ...data, projects: [] }));
  assert.throws(() => parsePluginSnapshot({ ...data, items: [task, task] }));
  assert.throws(() => parsePluginSnapshot({ ...data, bookkeeping: { ...data.bookkeeping, records: [{}] } }));
});

test("explicit project restore survives prior deletion without resurrecting stale device copies", () => {
  const original = populated();
  const deleted = mergePluginSnapshots(original, fresh(), original).data;
  const restored = restoreProjectIds({ ...original, selectedProjectId: "store" }, deleted.removed, "backup");
  const local = { ...deleted, projects: restored.projects, items: restored.items };
  const synced = mergePluginSnapshots(deleted, local, deleted).data;
  const afterOffline = mergePluginSnapshots(undefined, original, synced).data;
  assert.equal(afterOffline.projects.length, 1);
  assert.notEqual(afterOffline.projects[0].id, "store");
  assert.equal(afterOffline.projects[0].id, restored.selectedProjectId);
  assert.equal(afterOffline.items.length, 1);
  assert.notEqual(afterOffline.items[0].id, "item");
  assert.equal(afterOffline.items[0].projectId, restored.selectedProjectId);
  assert.deepEqual(afterOffline.removed, deleted.removed);
});

test("independent changes to the same plugin's settings survive a three-way merge", () => {
  const base = fresh();
  base.preferences.clockWeather = { rainAlerts: false, location: { name: "A", latitude: 1, longitude: 1 } };
  const here = structuredClone(base);
  const there = structuredClone(base);
  here.preferences.clockWeather.rainAlerts = true;
  there.preferences.clockWeather.location = { name: "B", latitude: 2, longitude: 2 };
  const merged = mergePluginSnapshots(base, here, there);
  assert.equal(merged.conflicted, false);
  assert.deepEqual(merged.data.preferences.clockWeather, { ...there.preferences.clockWeather, rainAlerts: true });
});

test("deleting an entry during upload while editing todos is preserved across the next sync", async () => {
  let local = fresh();
  local.bookkeeping.records.push(cost);
  let baseline = null;
  let cloud = document(fresh());
  let revision = 0;
  const deps = {
    accountKey: "server#1", loadBaseline: () => baseline, loadPending: () => null,
    saveBaseline(value) { baseline = value; return true; },
    clearPending() {}, savePending() { assert.fail("no todo edits to persist"); },
    isEditing: () => true,
    buildLocal: () => document(structuredClone(local)),
    transport: {
      async fetch() { return { changed: true, revision, data: cloud }; },
      async push(_, data) {
        cloud = data;
        if (!revision) local.bookkeeping.records = [];
        return { status: "saved", revision: ++revision };
      },
    },
    async apply() { assert.fail("no todo edits"); },
    async applyPlugins(target) {
      local = structuredClone(target);
      return "saved";
    },
  };
  assert.equal((await runTodoSync(deps)).status, "synced");
  assert.equal((await runTodoSync(deps)).status, "synced");
  assert.deepEqual(cloud.plugins.bookkeeping.records, []);
  assert.deepEqual(cloud.plugins.removed.records, ["fee"]);
});
