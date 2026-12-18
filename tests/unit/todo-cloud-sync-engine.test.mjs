import assert from "node:assert/strict";
import test from "node:test";
import { buildLocalSnapshot } from "../../src/features/todo-sync/snapshot.ts";
import { runTodoSync } from "../../src/features/todo-sync/syncEngine.ts";
import { emptySnapshot, snapshotsEqual } from "../../src/features/todo-sync/types.ts";

const clone = (value) => JSON.parse(JSON.stringify(value));
const todo = (id, title = "task", extra = {}) => ({ id, title, completed: false, createdAt: 100, ...extra });
const day = (todos = [], dailyNote = "") => ({ todos, dailyNote });
const snapshot = (days = {}, extra = {}) => ({
  v: 1,
  days,
  scheduledTodos: [],
  removed: { days: {}, scheduled: [] },
  ...extra,
});
const localInput = (overrides = {}) => ({
  currentDate: "2026-12-17",
  todos: [],
  dailyNote: "",
  archives: [],
  futureDays: {},
  scheduledTodos: [],
  base: null,
  ...overrides,
});

function applySnapshotToState(local, state) {
  const current = state.days[local.currentDate] ?? day();
  local.todos = clone(current.todos);
  local.dailyNote = current.dailyNote;
  local.archives = Object.entries(state.days)
    .filter(([date]) => date < local.currentDate)
    .map(([date, value]) => ({ date, ...clone(value), savedAt: 1, savedToDisk: false }));
  local.futureDays = Object.fromEntries(
    Object.entries(state.days)
      .filter(([date]) => date > local.currentDate)
      .map(([date, value]) => [date, clone(value)]),
  );
  local.scheduledTodos = clone(state.scheduledTodos);
}

function harness(options = {}) {
  const state = {
    local: options.local ?? localInput(),
    baseline: options.baseline ?? null,
    pending: options.pending ?? null,
    remote: options.remote ?? { revision: 0, data: null },
    applied: [],
    pushes: [],
    fetches: [],
    cleared: 0,
  };
  const transport = {
    fetch: async (since) => {
      state.fetches.push(since);
      if (options.onFetch) return options.onFetch(since, state);
      if (state.remote.data == null) {
        return { changed: false, revision: state.remote.revision, updatedAt: null, data: null };
      }
      if (state.remote.revision === since) {
        return { changed: false, revision: since, updatedAt: null, data: null };
      }
      return { changed: true, revision: state.remote.revision, updatedAt: 10, data: clone(state.remote.data) };
    },
    push: async (base, data) => {
      state.pushes.push({ base, data: clone(data) });
      if (options.onPush) return options.onPush(base, data, state);
      state.remote = { revision: state.remote.revision + 1, data: clone(data) };
      return { status: "saved", revision: state.remote.revision, updatedAt: 20 };
    },
  };
  const deps = {
    accountKey: "https://sync.example/ngy-sync#7",
    transport,
    buildLocal: (base) => buildLocalSnapshot({ ...state.local, base }),
    apply: async (value) => {
      state.applied.push(clone(value));
      if (options.failApply) return false;
      applySnapshotToState(state.local, value);
      if (options.onApply) options.onApply(value, state);
      return true;
    },
    loadBaseline: () => state.baseline,
    saveBaseline: (value) => {
      if (options.failBaseline) return false;
      state.baseline = value;
      return true;
    },
    loadPending: () => state.pending,
    savePending: (value) => {
      if (options.failPending) return false;
      state.pending = value;
      return true;
    },
    clearPending: () => {
      state.pending = null;
      state.cleared += 1;
    },
    isEditing: options.isEditing,
    isCancelled: options.isCancelled,
    maxPushAttempts: options.maxPushAttempts,
  };
  return { state, deps, run: () => runTodoSync(deps) };
}

test("engine pushes local data on first sync and stores the server revision", async () => {
  const h = harness({ local: localInput({ todos: [todo("a")] }) });
  const result = await h.run();
  assert.equal(result.status, "synced");
  assert.equal(h.state.pushes.length, 1);
  assert.equal(h.state.pushes[0].base, 0);
  assert.equal(h.state.pushes[0].data.days["2026-12-17"].todos[0].id, "a");
  assert.equal(h.state.baseline.revision, 1);
  assert.deepEqual(h.state.baseline.snapshot, h.state.pushes[0].data);
  assert.equal(h.state.pending, null);
});

test("engine pulls remote changes, applies them, and does not push back", async () => {
  const base = snapshot({}, {});
  const remote = snapshot({ "2026-12-17": day([todo("r")], "from remote") });
  const h = harness({
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
  });
  const result = await h.run();
  assert.equal(result.status, "synced");
  assert.equal(h.state.pushes.length, 0);
  assert.equal(h.state.applied.length, 1);
  assert.deepEqual(h.state.local.todos.map((item) => item.id), ["r"]);
  assert.equal(h.state.local.dailyNote, "from remote");
  assert.equal(h.state.baseline.revision, 2);
});

test("engine merges, pushes with the fetched revision, and retries a 409 conflict", async () => {
  const base = snapshot({ "2026-12-17": day([todo("a", "A"), todo("b", "B")]) });
  const conflictedRemote = snapshot({
    "2026-12-17": day([todo("a", "A", { completed: true }), todo("b", "B")]),
  });
  const latestRemote = snapshot({
    "2026-12-17": day([
      todo("a", "A", { completed: true }),
      todo("b", "B"),
      todo("c", "From other device"),
    ]),
  });
  let pushCount = 0;
  const h = harness({
    local: localInput({ todos: [todo("a", "Local A"), todo("b", "B")] }),
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    onFetch: () => ({ changed: true, revision: 2, updatedAt: 10, data: clone(conflictedRemote) }),
    onPush: () => {
      pushCount += 1;
      if (pushCount === 1) {
        return { status: "conflict", revision: 3, updatedAt: 15, data: clone(latestRemote) };
      }
      return { status: "saved", revision: 4, updatedAt: 20 };
    },
  });
  const result = await h.run();
  assert.equal(result.status, "synced");
  assert.equal(result.revision, 4);
  assert.equal(h.state.pushes.length, 2);
  assert.equal(h.state.pushes[0].base, 2);
  assert.equal(h.state.pushes[1].base, 3);
  const finalTodos = h.state.applied.at(-1).days["2026-12-17"].todos;
  assert.deepEqual(finalTodos.map((item) => item.id).sort(), ["a", "b", "c"]);
  const itemA = finalTodos.find((item) => item.id === "a");
  assert.equal(itemA.title, "Local A");
  assert.equal(itemA.completed, true);
  assert.equal(h.state.baseline.revision, 4);
});

test("engine defers applying remote changes while editing and preserves pending recovery", async () => {
  const base = snapshot({});
  const remote = snapshot({ "2026-12-17": day([todo("r")]) });
  const h = harness({
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
    isEditing: () => true,
  });
  const result = await h.run();
  assert.equal(result.status, "deferred");
  assert.equal(h.state.applied.length, 0);
  assert.equal(h.state.baseline.revision, 1);

  const pending = { accountKey: "https://sync.example/ngy-sync#7", snapshot: remote };
  const replay = harness({
    pending,
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
  });
  const replayed = await replay.run();
  assert.equal(replayed.status, "synced");
  assert.ok(replay.state.applied.length >= 1);
  assert.equal(replay.state.pending, null);
});

test("engine preserves local edits made while a push is in flight and reports unknown versions", async () => {
  const base = snapshot({});
  const remote = snapshot({ "2026-12-17": day([todo("b", "Remote B")]) });
  const h = harness({
    local: localInput({ todos: [todo("a", "A")] }),
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
    onPush: (baseRevision, data, state) => {
      state.local.todos = [todo("a", "Edited during push")];
      return { status: "saved", revision: baseRevision + 1, updatedAt: 20 };
    },
  });
  const result = await h.run();
  assert.equal(result.status, "synced");
  const applied = h.state.applied.at(-1);
  const titles = applied.days["2026-12-17"].todos.map((item) => item.title).sort();
  assert.deepEqual(titles, ["Edited during push", "Remote B"]);
  assert.equal(h.state.baseline.snapshot.days["2026-12-17"].todos.some((item) => item.title === "Edited during push"), false);

  const bad = harness({
    onFetch: () => ({ changed: true, revision: 2, updatedAt: 1, data: { v: 2, days: {}, scheduledTodos: [], removed: { days: {}, scheduled: [] } } }),
  });
  const failed = await bad.run();
  assert.deepEqual(failed, { status: "error", errorCode: "todo-sync:version" });
  assert.equal(bad.state.pushes.length, 0);
});

test("engine pushes deletion of an emptied archived day without reapplying", async () => {
  const base = snapshot({
    "2026-12-15": day([todo("old", "Old")]),
    "2026-12-17": day([]),
  });
  const h = harness({
    local: localInput({ archives: [] }),
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 1, data: clone(base) },
  });
  const first = await h.run();
  assert.equal(first.status, "synced");
  assert.equal(h.state.pushes.length, 1);
  assert.equal("2026-12-15" in h.state.pushes[0].data.days, false);
  assert.deepEqual(h.state.pushes[0].data.removed.days["2026-12-15"], ["old"]);
  assert.equal(h.state.applied.length, 0);
  assert.deepEqual(h.state.local.archives, []);

  const second = await h.run();
  assert.equal(second.status, "unchanged");
  assert.equal(h.state.pushes.length, 1);
  assert.equal(h.state.applied.length, 0);
  assert.deepEqual(h.state.local.archives, []);
});

test("engine drops an emptied archived day when another device deleted its last todo", async () => {
  const base = snapshot({
    "2026-12-15": day([todo("old", "Old")]),
    "2026-12-17": day([]),
  });
  const remote = snapshot({
    "2026-12-17": day([]),
  }, {
    removed: { days: { "2026-12-15": ["old"] }, scheduled: [] },
  });
  const h = harness({
    local: localInput({
      archives: [{ date: "2026-12-15", todos: [todo("old", "Old")], dailyNote: "", savedAt: 1, savedToDisk: false }],
    }),
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: clone(remote) },
  });
  const result = await h.run();
  assert.equal(result.status, "synced");
  assert.equal(h.state.pushes.length, 0);
  assert.equal(h.state.applied.length, 1);
  assert.deepEqual(h.state.local.archives, []);

  const second = await h.run();
  assert.equal(second.status, "unchanged");
  assert.equal(h.state.applied.length, 1);
});

test("engine surfaces storage failures without applying remote changes", async () => {
  const base = snapshot({});
  const remote = snapshot({ "2026-12-17": day([todo("r")]) });
  const h = harness({
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
    failPending: true,
  });
  const result = await h.run();
  assert.deepEqual(result, { status: "error", errorCode: "todo-sync:storage" });
  assert.equal(h.state.applied.length, 0);
  assert.equal(h.state.baseline.revision, 1);
  assert.equal(snapshotsEqual(emptySnapshot(), h.deps.buildLocal(base)), false);
});

test("engine keeps the baseline and pending log when applying failed to persist", async () => {
  const base = snapshot({});
  const remote = snapshot({ "2026-12-17": day([todo("r")]) });
  const h = harness({
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
    failApply: true,
  });
  const result = await h.run();
  assert.deepEqual(result, { status: "error", errorCode: "todo-sync:storage" });
  assert.equal(h.state.baseline.revision, 1);
  assert.equal(h.state.cleared, 0);
  assert.deepEqual(h.state.pending.snapshot.days["2026-12-17"].todos.map((item) => item.id), ["r"]);
  assert.deepEqual(h.state.local.todos, []);

  const replay = harness({
    pending: { accountKey: "https://sync.example/ngy-sync#7", snapshot: remote },
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
    failApply: true,
  });
  const replayed = await replay.run();
  assert.deepEqual(replayed, { status: "error", errorCode: "todo-sync:storage" });
  assert.notEqual(replay.state.pending, null);
  assert.equal(replay.state.cleared, 0);
  assert.equal(replay.state.baseline.revision, 1);
});

test("engine reports cancellation after account or toggle changes without writing state", async () => {
  const base = snapshot({});
  const remote = snapshot({ "2026-12-17": day([todo("r")]) });
  let cancelled = false;
  const h = harness({
    baseline: { accountKey: "https://sync.example/ngy-sync#7", revision: 1, snapshot: base },
    remote: { revision: 2, data: remote },
    onFetch: () => {
      cancelled = true;
      return { changed: true, revision: 2, updatedAt: 10, data: clone(remote) };
    },
    isCancelled: () => cancelled,
  });
  const result = await h.run();
  assert.deepEqual(result, { status: "error", errorCode: "todo-sync:cancelled" });
  assert.equal(h.state.applied.length, 0);
  assert.equal(h.state.pushes.length, 0);
  assert.equal(h.state.baseline.revision, 1);
  assert.equal(h.state.pending, null);
});
