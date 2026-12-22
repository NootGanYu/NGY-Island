import assert from "node:assert/strict";
import test from "node:test";
import {
  ITEM_FILTERS,
  ITEM_STATUSES,
  addItem,
  addProject,
  deleteItem,
  deleteProject,
  groupItemsByStatus,
  itemsByFilter,
  itemsOfProject,
  projectProgress,
  resolveSelectedProject,
  resolveSelectedProjectId,
  selectProject,
  setItemStatus,
  sortItems,
  sortProjects,
  summarizeItems,
  updateItem,
  updateProject,
} from "../../src/features/projects/model.ts";
import {
  PROJECTS_STORAGE_KEY,
  createDefaultProjectsState,
  loadProjectsState,
  normalizeProjectsState,
  saveProjectsState,
} from "../../src/features/projects/storage.ts";
import {
  PROJECTS_EXPORT_APP,
  PROJECTS_EXPORT_VERSION,
  createProjectsExport,
  parseProjectsExport,
} from "../../src/features/projects/transfer.ts";
import {
  MACOS_V1_PLATFORM_CAPABILITIES,
  WINDOWS_PLATFORM_CAPABILITIES,
  isNativePluginSupported,
  isSettingsCategorySupported,
} from "../../src/lib/platformCapabilities.ts";

const T = (minute) => new Date(2026, 11, 19, 9, minute, 0).getTime();

function seed() {
  let state = createDefaultProjectState();
  const alpha = addProject(state, { name: "  Alpha ", description: " First " }, T(0));
  assert.equal(alpha.ok, true);
  state = alpha.state;
  const beta = addProject(state, { name: "Beta" }, T(1));
  assert.equal(beta.ok, true);
  state = beta.state;
  return { state, alpha: alpha.value, beta: beta.value };
}

function createDefaultProjectState() {
  return createDefaultProjectsState();
}

function addItemTo(state, projectId, title, minute, note = "") {
  const result = addItem(state, projectId, { title, note }, T(minute));
  assert.equal(result.ok, true);
  return { state: result.state, item: result.value };
}

function mockStorage(t, initial = {}, failWrite = false) {
  const map = new Map(Object.entries(initial));
  const previous = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => {
        if (failWrite) throw new Error("QuotaExceededError");
        map.set(key, String(value));
      },
      removeItem: (key) => { map.delete(key); },
    },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  return map;
}

test("default state is empty and projects are validated, trimmed, sorted and selected", () => {
  const empty = createDefaultProjectState();
  assert.deepEqual(empty, { projects: [], items: [], selectedProjectId: null });

  const result = addProject(empty, { name: "  Alpha ", description: " First " }, T(0));
  assert.equal(result.ok, true);
  assert.equal(result.value.name, "Alpha");
  assert.equal(result.value.description, "First");
  assert.equal(result.state.selectedProjectId, result.value.id);
  assert.deepEqual(addProject(empty, { name: "   " }, T(0)), { ok: false, error: "projectNameEmpty" });

  const { state, alpha, beta } = seed();
  assert.deepEqual(sortProjects(state.projects).map((project) => project.name), ["Alpha", "Beta"]);
  assert.equal(resolveSelectedProjectId(state), beta.id);
  const selected = selectProject(state, alpha.id);
  assert.equal(selected.ok, true);
  assert.equal(resolveSelectedProject(selected.state).id, alpha.id);
  assert.deepEqual(selectProject(state, "missing"), { ok: false, error: "projectNotFound" });

  const updated = updateProject(state, alpha.id, { name: "Alpha 2", description: " Updated " }, T(5));
  assert.equal(updated.ok, true);
  assert.equal(updated.value.name, "Alpha 2");
  assert.equal(updated.value.description, "Updated");
  assert.equal(updated.value.createdAt, T(0));
  assert.equal(updated.value.updatedAt, T(5));
  assert.deepEqual(updateProject(state, alpha.id, { name: " " }, T(5)), { ok: false, error: "projectNameEmpty" });
  assert.deepEqual(updateProject(state, "missing", { name: "X" }, T(5)), { ok: false, error: "projectNotFound" });
});

test("island filters keep newest items first and preserve row order on status change", () => {
  const { state, alpha } = seed();
  const first = addItemTo(state, alpha.id, "first", 10);
  const second = addItemTo(first.state, alpha.id, "second", 11);
  const changed = setItemStatus(second.state, second.item.id, "inProgress", T(12)).state;
  const done = setItemStatus(changed, first.item.id, "done", T(13)).state;
  const lists = itemsByFilter(done.items);
  assert.deepEqual(ITEM_FILTERS, ["all", "todo", "inProgress", "verify", "done"]);
  assert.deepEqual(ITEM_FILTERS.map((status) => lists[status].length), [2, 0, 1, 0, 1]);
  assert.deepEqual(lists.all.map((item) => item.title), ["second", "first"]);
  assert.equal(lists.done[0].id, first.item.id);
  assert.equal(lists.inProgress[0].id, second.item.id);
  const third = addItemTo(done, alpha.id, "third", 14);
  assert.deepEqual(itemsByFilter(third.state.items).all.map((item) => item.title), ["third", "second", "first"]);
});

test("items start as todo and settings group them by status then newest creation time", () => {
  const { state, alpha } = seed();
  let s = state;
  const first = addItemTo(s, alpha.id, " task one ", 10, " note ");
  s = first.state;
  assert.equal(first.item.title, "task one");
  assert.equal(first.item.note, "note");
  assert.equal(first.item.status, "todo");
  assert.equal(first.item.previousStatus, null);
  assert.equal(first.item.completedAt, null);
  assert.deepEqual(addItem(s, alpha.id, { title: "  " }, T(11)), { ok: false, error: "itemTitleEmpty" });
  assert.deepEqual(addItem(s, "missing", { title: "x" }, T(11)), { ok: false, error: "projectNotFound" });

  const second = addItemTo(s, alpha.id, "task two", 11);
  s = setItemStatus(second.state, second.item.id, "verify", T(12)).state;
  const third = addItemTo(s, alpha.id, "task three", 12);
  s = setItemStatus(third.state, third.item.id, "inProgress", T(13)).state;
  const fourth = addItemTo(s, alpha.id, "task four", 14);
  s = fourth.state;
  const sorted = itemsOfProject(s, alpha.id);
  assert.deepEqual(sorted.map((item) => item.title), ["task three", "task two", "task four", "task one"]);
  const groups = groupItemsByStatus(sorted);
  assert.deepEqual(groups.map((group) => group.status), ["inProgress", "verify", "todo"]);
  assert.deepEqual(groups.map((group) => group.items.length), [1, 1, 2]);
  assert.deepEqual(groups[2].items.map((item) => item.title), ["task four", "task one"]);
  assert.deepEqual(sortItems(s.items).map((item) => item.id), sorted.map((item) => item.id));
  assert.deepEqual(summarizeItems(sorted), { total: 4, completed: 0, remaining: 4 });
  assert.deepEqual(projectProgress(s, alpha.id), { total: 4, completed: 0, remaining: 4 });
  assert.equal(ITEM_STATUSES.length, 4);
});

test("the status menu records completion and clears its metadata on a new open status", () => {
  const { state, alpha } = seed();
  const added = addItemTo(state, alpha.id, "task", 10);
  let s = setItemStatus(added.state, added.item.id, "inProgress", T(11)).state;
  let item = s.items.find((entry) => entry.id === added.item.id);
  assert.equal(item.previousStatus, null);

  s = setItemStatus(s, item.id, "done", T(12)).state;
  item = s.items.find((entry) => entry.id === added.item.id);
  assert.equal(item.status, "done");
  assert.equal(item.previousStatus, "inProgress");
  assert.equal(item.completedAt, T(12));
  assert.equal(item.updatedAt, T(12));

  const noop = setItemStatus(s, item.id, "done", T(13));
  assert.equal(noop.ok, true);
  assert.equal(noop.state, s);

  s = setItemStatus(s, item.id, "inProgress", T(14)).state;
  item = s.items.find((entry) => entry.id === added.item.id);
  assert.equal(item.status, "inProgress");
  assert.equal(item.previousStatus, null);
  assert.equal(item.completedAt, null);

  s = setItemStatus(s, item.id, "verify", T(15)).state;
  s = setItemStatus(s, item.id, "done", T(16)).state;
  item = s.items.find((entry) => entry.id === added.item.id);
  assert.equal(item.previousStatus, "verify");
  // Choosing a different open status while done clears the remembered status.
  s = setItemStatus(s, item.id, "todo", T(17)).state;
  item = s.items.find((entry) => entry.id === added.item.id);
  assert.equal(item.status, "todo");
  assert.equal(item.previousStatus, null);
  assert.equal(item.completedAt, null);
});

test("editing an item can change title, note and status; deleting removes only that item", () => {
  const { state, alpha, beta } = seed();
  let s = addItemTo(state, alpha.id, "first", 10, "old").state;
  const added = addItemTo(s, alpha.id, "second", 11);
  s = added.state;
  const updated = updateItem(s, added.item.id, { title: " second edited ", note: " new ", status: "done" }, T(20));
  assert.equal(updated.ok, true);
  assert.equal(updated.value.title, "second edited");
  assert.equal(updated.value.note, "new");
  assert.equal(updated.value.status, "done");
  assert.equal(updated.value.previousStatus, "todo");
  assert.equal(updated.value.completedAt, T(20));
  assert.equal(updated.value.createdAt, T(11));
  assert.deepEqual(updateItem(s, added.item.id, { title: " " }, T(21)), { ok: false, error: "itemTitleEmpty" });
  assert.deepEqual(updateItem(s, "missing", { title: "x" }, T(21)), { ok: false, error: "itemNotFound" });

  s = addItemTo(s, beta.id, "beta task", 12).state;
  const removed = deleteItem(s, added.item.id);
  assert.equal(removed.ok, true);
  assert.equal(removed.state.items.some((item) => item.id === added.item.id), false);
  assert.equal(removed.state.items.length, 2);
  assert.deepEqual(deleteItem(removed.state, "missing"), { ok: false, error: "itemNotFound" });
});

test("deleting a project removes its items and moves selection to the next project", () => {
  const { state, alpha, beta } = seed();
  let s = addItemTo(state, alpha.id, "alpha task", 10).state;
  s = addItemTo(s, beta.id, "beta task", 11).state;
  s = selectProject(s, beta.id).state;
  const removed = deleteProject(s, beta.id);
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.state.projects.map((project) => project.id), [alpha.id]);
  assert.deepEqual(removed.state.items.map((item) => item.title), ["alpha task"]);
  assert.equal(removed.state.selectedProjectId, alpha.id);

  const last = deleteProject(removed.state, alpha.id);
  assert.equal(last.ok, true);
  assert.deepEqual(last.state, { projects: [], items: [], selectedProjectId: null });
  assert.deepEqual(deleteProject(state, "missing"), { ok: false, error: "projectNotFound" });
});

test("storage normalization keeps valid projects and items, drops invalid data, and handles save failure", (t) => {
  const { state, alpha } = seed();
  let s = addItemTo(state, alpha.id, "kept", 10).state;
  const done = addItemTo(s, alpha.id, "done", 11);
  s = setItemStatus(done.state, done.item.id, "done", T(15)).state;
  const raw = {
    projects: [
      ...s.projects,
      { id: "bad-time", name: "Bad", description: "", createdAt: -1, updatedAt: 0 },
      { id: alpha.id, name: "Dup", description: "", createdAt: 0, updatedAt: 0 },
      { id: "blank", name: "  ", description: "", createdAt: 0, updatedAt: 0 },
    ],
    items: [
      ...s.items,
      { id: "orphan", projectId: "missing", title: "x", note: "", status: "todo", previousStatus: null, createdAt: 0, updatedAt: 0, completedAt: null },
      { id: "bad-status", projectId: alpha.id, title: "x", note: "", status: "blocked", previousStatus: null, createdAt: 0, updatedAt: 0, completedAt: null },
      { id: "dup-item", projectId: alpha.id, title: "x", note: "", status: "todo", previousStatus: null, createdAt: 0, updatedAt: 0, completedAt: null },
      { id: "dup-item", projectId: alpha.id, title: "y", note: "", status: "todo", previousStatus: null, createdAt: 0, updatedAt: 0, completedAt: null },
    ],
    selectedProjectId: "gone",
  };
  const normalized = normalizeProjectsState(raw);
  assert.deepEqual(normalized.projects.map((project) => project.id), s.projects.map((project) => project.id));
  assert.deepEqual(normalized.items.map((item) => item.id), [...s.items.map((item) => item.id), "dup-item"]);
  assert.equal(normalized.selectedProjectId, alpha.id);
  assert.equal(normalized.items.find((item) => item.id === done.item.id).previousStatus, "todo");
  assert.equal(normalized.items.find((item) => item.id === done.item.id).completedAt, T(15));
  assert.deepEqual(normalizeProjectsState("{broken"), createDefaultProjectState());

  const map = mockStorage(t);
  assert.equal(saveProjectsState(normalized), true);
  const stored = JSON.parse(map.get(PROJECTS_STORAGE_KEY));
  assert.equal(stored.projects.length, 2);
  assert.deepEqual(loadProjectsState(), normalized);

  mockStorage(t, {}, true);
  assert.equal(saveProjectsState(normalized), false);
  assert.equal(PROJECTS_STORAGE_KEY, "fly-island-projects");
});

test("export/import round trip is strict about app, version, references and status consistency", () => {
  const { state, alpha } = seed();
  let s = addItemTo(state, alpha.id, "task", 10, "note").state;
  const second = addItemTo(s, alpha.id, "done task", 11);
  s = setItemStatus(second.state, second.item.id, "done", T(15)).state;
  const { exportedAt, content } = createProjectsExport(s, T(0));
  assert.equal(exportedAt, new Date(T(0)).toISOString());
  const parsed = parseProjectsExport(content);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.exportedAt, exportedAt);
  assert.deepEqual(parsed.state, s);

  const file = JSON.parse(content);
  assert.equal(file.app, PROJECTS_EXPORT_APP);
  assert.equal(file.version, PROJECTS_EXPORT_VERSION);
  assert.deepEqual(parseProjectsExport("{oops"), { ok: false, error: "invalidJson" });
  assert.deepEqual(parseProjectsExport(JSON.stringify({ ...file, app: "other" })), { ok: false, error: "wrongApp" });
  assert.deepEqual(parseProjectsExport(JSON.stringify({ ...file, version: 2 })), { ok: false, error: "unsupportedVersion" });
  const invalid = (mutate) => {
    const copy = structuredClone(file);
    mutate(copy);
    return parseProjectsExport(JSON.stringify(copy));
  };
  assert.deepEqual(invalid((draft) => { draft.data.selectedProjectId = "missing"; }), { ok: false, error: "invalidStructure" });
  assert.deepEqual(invalid((draft) => { draft.data.items[0].status = "bad"; }), { ok: false, error: "invalidStructure" });
  assert.deepEqual(invalid((draft) => { draft.data.items[0].projectId = "missing"; }), { ok: false, error: "invalidStructure" });
  assert.deepEqual(invalid((draft) => { draft.data.projects.push({ ...draft.data.projects[0] }); }), { ok: false, error: "invalidStructure" });
  assert.deepEqual(invalid((draft) => { draft.data.items[1].completedAt = null; }), { ok: false, error: "invalidStructure" });
  assert.deepEqual(invalid((draft) => { draft.data.items[0].previousStatus = "todo"; }), { ok: false, error: "invalidStructure" });
  assert.deepEqual(invalid((draft) => { delete draft.exportedAt; }), { ok: false, error: "invalidStructure" });
});

test("projects plugin is available on both platforms with its standalone settings page", () => {
  for (const capabilities of [WINDOWS_PLATFORM_CAPABILITIES, MACOS_V1_PLATFORM_CAPABILITIES]) {
    assert.equal(isNativePluginSupported("projects", capabilities), true);
    assert.equal(isSettingsCategorySupported("plugin:projects", capabilities), true);
  }
});

test("compact UTF-8 project backups round-trip near the native 5 MiB limit", () => {
  const date = 1797646800000;
  const timestamps = { createdAt: date, updatedAt: date };
  const state = {
    projects: [{ id: "p", name: "P", description: "", ...timestamps }],
    items: Array.from({ length: 1000 }, (_, i) => ({
      id: "i" + i, title: "Test", projectId: "p", note: "测".repeat(1670), status: "todo",
      previousStatus: null, ...timestamps, completedAt: null,
    })),
    selectedProjectId: "p",
  };
  const file = { app: PROJECTS_EXPORT_APP, version: 1, exportedAt: new Date(date).toISOString(), data: state };
  const input = JSON.stringify(file);
  const limit = 5 * 1024 * 1024;
  assert.ok(Buffer.byteLength(input) <= limit && Buffer.byteLength(JSON.stringify(file, null, 2)) > limit);
  const imported = parseProjectsExport(input);
  assert.ok(imported.ok);
  const output = createProjectsExport({ ...imported.state, importId: "local" }, date).content;
  assert.ok(Buffer.byteLength(output) <= limit);
  assert.deepEqual(parseProjectsExport(output), imported);
  state.items[0].note += "x".repeat(limit - Buffer.byteLength(input));
  assert.equal(Buffer.byteLength(createProjectsExport(state, date).content), limit);
  state.items[0].note += "x";
  assert.throws(() => createProjectsExport(state, date), RangeError);
  assert.deepEqual(parseProjectsExport(JSON.stringify(file)), { ok: false, error: "tooLarge" });
});

test("import rejects noncanonical dates and inverted project and item timelines", () => {
  const { state, alpha } = seed();
  const task = addItemTo(state, alpha.id, "task", 10);
  const done = setItemStatus(task.state, task.item.id, "done", T(15)).state;
  const file = JSON.parse(createProjectsExport(done).content);
  for (const change of [
    (f) => { f.exportedAt = "1"; },
    (f) => { f.exportedAt = "2026-02-30T00:00:00.000Z"; },
    (f) => { f.data.projects[0].updatedAt = T(0) - 1; },
    (f) => { f.data.items[0].updatedAt = T(9); },
    (f) => { f.data.items[0].completedAt = T(9); },
    (f) => { f.data.items[0].completedAt = T(16); },
  ]) {
    const bad = structuredClone(file);
    change(bad);
    assert.deepEqual(parseProjectsExport(JSON.stringify(bad)), { ok: false, error: "invalidStructure" });
    const repaired = normalizeProjectsState(bad.data);
    assert.ok(parseProjectsExport(createProjectsExport(repaired).content).ok);
  }
  const rollback = setItemStatus(task.state, task.item.id, "done", T(8)).state;
  assert.equal(rollback.items[0].completedAt, T(10));
  assert.ok(parseProjectsExport(createProjectsExport(rollback).content).ok);
});

test("item index visits each item once and keeps counts independent of project and status order", async () => {
  const { indexProjectItems } = await import("../../src/features/projects/model.ts");
  let visits = 0;
  const items = Array.from({ length: 10000 }, (_, i) => ({
    get projectId() { visits++; return "p" + (i % 5000); },
    status: i < 5000 ? "done" : "todo", createdAt: i,
  }));
  const index = indexProjectItems(items);
  assert.equal(visits, items.length);
  assert.equal(index.size, 5000);
  assert.equal(index.get("p0").remaining, 1);
  assert.deepEqual(index.get("p0").items, [items[0], items[5000]]);
});

test("disabling the last island page returns Projects to Settings", async () => {
  const { islandPageFor } = await import("../../src/windows/island/features.ts");
  assert.equal(islandPageFor("projects", { projects: true }, false), "projects");
  assert.equal(islandPageFor("projects", { projects: false, music: true }, false), "music");
  assert.equal(islandPageFor("projects", { projects: false }, false), "settings");
  assert.equal(islandPageFor("projects", { clipboard: true }, true), "settings");
  assert.equal(islandPageFor("projects", { clipboard: true }, false), "clipboard");
  for (const page of ["battery", "forecast"]) assert.equal(islandPageFor(page, {}, false), "settings");
  assert.equal(islandPageFor("todo", {}, false), null);
});
