import assert from "node:assert/strict";
import test from "node:test";
import { buildLocalSnapshot } from "../../src/features/todo-sync/snapshot.ts";
import { mergeSnapshots } from "../../src/features/todo-sync/merge.ts";
import { mergeCarriedWithFuture, snapshotTargets } from "../../src/features/todo-sync/applySnapshot.ts";
import { parseRemoteSnapshot } from "../../src/features/todo-sync/types.ts";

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

test("builder gathers today, archives, future days and scheduled todos canonically", () => {
  const built = buildLocalSnapshot(localInput({
    todos: [todo("a", "Today"), { id: "upd", title: "Update", completed: false, createdAt: 1, kind: "update" }],
    dailyNote: "note",
    archives: [{ date: "2026-12-16", todos: [todo("old")], dailyNote: "old note", savedAt: 5, savedToDisk: true, filePath: "/tmp/x" }],
    futureDays: { "2026-12-18": day([todo("future")], "future note") },
    scheduledTodos: [{ id: "s", title: "Later", date: "2026-12-20", createdAt: 9 }],
  }));
  assert.deepEqual(Object.keys(built.days), ["2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.deepEqual(built.days["2026-12-17"].todos.map((item) => item.id), ["a"]);
  assert.equal(built.days["2026-12-17"].todos.some((item) => item.kind), false);
  assert.deepEqual(built.scheduledTodos.map((item) => item.id), ["s"]);
});

test("builder records delete tombstones against the baseline and never resurrects them", () => {
  const base = snapshot({
    "2026-12-17": day([todo("a"), todo("b")]),
    "2026-12-15": day([todo("old")]),
  }, { scheduledTodos: [{ id: "s", title: "Later", date: "2026-12-20", createdAt: 9 }] });
  const built = buildLocalSnapshot(localInput({
    todos: [todo("a")],
    base,
    scheduledTodos: [],
  }));
  assert.deepEqual(built.removed.days, {
    "2026-12-15": ["old"],
    "2026-12-17": ["b"],
  });
  assert.deepEqual(built.removed.scheduled, ["s"]);
  assert.deepEqual(built.days["2026-12-17"].todos.map((item) => item.id), ["a"]);
});

test("merge without a baseline unions both sides without treating missing items as deleted", () => {
  const local = snapshot({ "2026-12-17": day([todo("a")], "local") });
  const remote = snapshot({ "2026-12-17": day([todo("b")], "remote") });
  const result = mergeSnapshots(null, local, remote, true);
  assert.deepEqual(result.snapshot.days["2026-12-17"].todos.map((item) => item.id).sort(), ["a", "b"]);
  assert.equal(result.snapshot.days["2026-12-17"].dailyNote, "local");
  assert.equal(result.conflicted, true);
  assert.deepEqual(result.snapshot.removed, { days: {}, scheduled: [] });
});

test("merge keeps independent field edits and prefers local only on real conflicts", () => {
  const base = snapshot({ "2026-12-17": day([todo("a", "A")], "old") });
  const local = snapshot({ "2026-12-17": day([todo("a", "A", { completed: true })], "local note") });
  const remote = snapshot({ "2026-12-17": day([todo("a", "B")], "remote note") });
  const merged = mergeSnapshots(base, local, remote, true);
  const item = merged.snapshot.days["2026-12-17"].todos[0];
  assert.equal(item.title, "B");
  assert.equal(item.completed, true);
  assert.equal(merged.snapshot.days["2026-12-17"].dailyNote, "local note");
  assert.equal(merged.conflicted, true);

  const localTitle = snapshot({ "2026-12-17": day([todo("a", "Local")], "same") });
  const remoteTitle = snapshot({ "2026-12-17": day([todo("a", "Remote")], "same") });
  const conflict = mergeSnapshots(
    snapshot({ "2026-12-17": day([todo("a", "Base")], "same") }),
    localTitle,
    remoteTitle,
    true,
  );
  assert.equal(conflict.snapshot.days["2026-12-17"].todos[0].title, "Local");
  assert.equal(conflict.conflicted, true);
});

test("delete tombstones win over concurrent edits and scheduled migration stays removed", () => {
  const base = snapshot({
    "2026-12-17": day([todo("a", "A")]),
  }, { scheduledTodos: [{ id: "s", title: "Due", date: "2026-12-17", createdAt: 9 }] });
  const local = snapshot({
    "2026-12-17": day([todo("s", "Due")], ""),
  }, {
    removed: { days: { "2026-12-17": ["a"] }, scheduled: ["s"] },
  });
  const remote = snapshot({
    "2026-12-17": day([todo("a", "Edited remotely")]),
  }, { scheduledTodos: [{ id: "s", title: "Due", date: "2026-12-17", createdAt: 9 }] });
  const merged = mergeSnapshots(base, local, remote, true);
  assert.deepEqual(merged.snapshot.days["2026-12-17"].todos.map((item) => item.id), ["s"]);
  assert.deepEqual(merged.snapshot.removed, {
    days: { "2026-12-17": ["a"] },
    scheduled: ["s"],
  });
  assert.equal(merged.snapshot.scheduledTodos.length, 0);
  assert.equal(merged.conflicted, true);
});

test("merge order and remote-only additions are deterministic", () => {
  const base = snapshot({ "2026-12-17": day([todo("a"), todo("b")]) });
  const local = snapshot({ "2026-12-17": day([todo("b"), todo("a"), todo("c")]) });
  const remote = snapshot({ "2026-12-17": day([todo("a"), todo("b"), todo("d")]) });
  const merged = mergeSnapshots(base, local, remote, true);
  assert.deepEqual(merged.snapshot.days["2026-12-17"].todos.map((item) => item.id), ["b", "a", "c", "d"]);
  assert.equal(merged.conflicted, false);
});

test("parseRemoteSnapshot rejects unknown versions and malformed payloads", () => {
  assert.throws(() => parseRemoteSnapshot({ v: 2, days: {} }), /todo-sync:version/);
  assert.throws(() => parseRemoteSnapshot({ v: "1" }), /todo-sync:response/);
  assert.throws(
    () => parseRemoteSnapshot({
      v: 1,
      days: { bad: day([todo("a")]) },
      scheduledTodos: [],
      removed: { days: {}, scheduled: [] },
    }),
    /todo-sync:response/,
  );
  const valid = parseRemoteSnapshot({
    v: 1,
    days: { "2026-12-17": day([todo("b"), todo("a")]) },
    scheduledTodos: [],
    removed: { days: {}, scheduled: [] },
  });
  assert.deepEqual(valid.days["2026-12-17"].todos.map((item) => item.id), ["b", "a"]);
});

test("builder tombstones migrated or explicitly removed scheduled todos without a baseline", () => {
  const migrated = buildLocalSnapshot(localInput({
    todos: [todo("s", "Due")],
    scheduledTodos: [],
    scheduledTombstones: ["s"],
  }));
  assert.deepEqual(migrated.removed.scheduled, ["s"]);
  assert.deepEqual(migrated.days["2026-12-17"].todos.map((item) => item.id), ["s"]);

  const duplicate = buildLocalSnapshot(localInput({
    todos: [todo("s", "Due")],
    scheduledTodos: [{ id: "s", title: "Due", date: "2026-12-17", createdAt: 9 }],
  }));
  assert.deepEqual(duplicate.removed.scheduled, ["s"]);
  assert.equal(duplicate.scheduledTodos.length, 0);
  assert.deepEqual(duplicate.days["2026-12-17"].todos.map((item) => item.id), ["s"]);
});

test("snapshot targets keep local archive metadata and route future days", () => {
  const remote = snapshot({
    "2026-12-16": day([todo("old")], "past"),
    "2026-12-17": day([todo("a", "A", { completed: true })], "today"),
    "2026-12-18": day([todo("future")], "later"),
  });
  const targets = snapshotTargets(remote, "2026-12-17", [todo("a", "A")], "", [
    { date: "2026-12-16", todos: [todo("old")], dailyNote: "past", savedAt: 123, savedToDisk: true, filePath: "/local/16.md" },
    { date: "2026-12-17", todos: [todo("a", "A")], dailyNote: "", savedAt: 456, savedToDisk: true, filePath: "/local/17.md" },
  ]);
  assert.equal(targets.currentChanged, true);
  assert.equal(targets.todos[0].completed, true);
  assert.deepEqual(targets.archives.find((item) => item.date === "2026-12-16"), {
    date: "2026-12-16", todos: [todo("old")], dailyNote: "past", savedAt: 123, savedToDisk: true, filePath: "/local/16.md",
  });
  assert.equal(targets.archives.find((item) => item.date === "2026-12-17").savedToDisk, false);
  assert.deepEqual(Object.keys(targets.futureDays), ["2026-12-18"]);
  assert.deepEqual(targets.futureDays["2026-12-18"].todos.map((item) => item.id), ["future"]);
});

test("deleting the last archived todo stays deleted across a sync round-trip", () => {
  const base = snapshot({
    "2026-12-15": day([todo("old", "Old")]),
    "2026-12-17": day([]),
  });
  const local = buildLocalSnapshot(localInput({ base, archives: [] }));
  const merged = mergeSnapshots(base, local, base, true);
  assert.equal("2026-12-15" in merged.snapshot.days, false);
  assert.deepEqual(merged.snapshot.removed.days["2026-12-15"], ["old"]);
  const targets = snapshotTargets(merged.snapshot, "2026-12-17", [], "", []);
  assert.equal(targets.archives.some((entry) => entry.date === "2026-12-15"), false);

  const nextLocal = buildLocalSnapshot(localInput({ base: merged.snapshot, archives: targets.archives }));
  const nextMerged = mergeSnapshots(merged.snapshot, nextLocal, merged.snapshot, true);
  assert.deepEqual(nextMerged.snapshot, merged.snapshot);
});

test("snapshot targets never recreate a past day with no todos or note", () => {
  const remote = snapshot({
    "2026-12-16": day([]),
    "2026-12-15": day([], "  "),
    "2026-12-14": day([todo("kept")], "note"),
  });
  const targets = snapshotTargets(remote, "2026-12-17", [], "", []);
  assert.deepEqual(targets.archives.map((entry) => entry.date), ["2026-12-14"]);
});

test("carried todos merge with a future day by id", () => {
  const merged = mergeCarriedWithFuture([todo("keep"), todo("same", "Carried")], {
    todos: [todo("same", "Future", { completed: true }), todo("future")],
    dailyNote: "cloud note",
  });
  assert.deepEqual(merged.todos.map((item) => item.id).sort(), ["future", "keep", "same"]);
  assert.equal(merged.todos.find((item) => item.id === "same").title, "Future");
  assert.equal(merged.dailyNote, "cloud note");
  assert.deepEqual(mergeCarriedWithFuture([todo("keep")], undefined), { todos: [todo("keep")], dailyNote: "" });
});
