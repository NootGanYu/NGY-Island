import test from "node:test";
import assert from "node:assert/strict";
import { mergeSnapshots } from "../../src/features/todo-sync/merge.ts";
import { runTodoSync } from "../../src/features/todo-sync/syncEngine.ts";
import {
  clearSyncConflicts,
  loadSyncConflicts,
  mergeSyncConflicts,
  resolveSyncConflict,
} from "../../src/features/todo-sync/conflicts.ts";
import { BOOKKEEPING_STORAGE_KEY, normalizeBookkeepingState } from "../../src/features/bookkeeping/data/index.ts";

function installMemoryStorage() {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  globalThis.localStorage = storage;
  globalThis.window = {
    localStorage: storage,
    dispatchEvent: () => true,
  };
  return store;
}

function makePlugins(records = []) {
  return {
    switches: {},
    preferences: {},
    projects: [],
    items: [],
    bookkeeping: normalizeBookkeepingState({
      records,
      categories: { expense: ["餐饮"], income: ["工资"] },
      showInCollapsed: true,
    }),
    removed: { projects: [], items: [], records: [] },
  };
}

function makeSnapshot(overrides = {}) {
  return {
    v: 2,
    days: {},
    scheduledTodos: [],
    removed: { days: {}, scheduled: [] },
    ...overrides,
  };
}

test("field-level 3-way merge auto-merges non-overlapping fields on ledger and todos", () => {
  const base = makeSnapshot({
    days: {
      "2026-12-21": {
        todos: [{ id: "t1", title: "Buy milk", completed: false, createdAt: 100 }],
        dailyNote: "",
      },
    },
    plugins: makePlugins([
      {
        id: "r1",
        kind: "expense",
        amountCents: 2500,
        category: "餐饮",
        note: "午饭",
        occurredAt: 1_766_300_000_000,
        createdAt: 1_766_300_000_000,
        updatedAt: 1_766_300_000_000,
      },
    ]),
  });

  const local = makeSnapshot({
    days: {
      "2026-12-21": {
        todos: [{ id: "t1", title: "Buy oat milk", completed: false, createdAt: 100 }],
        dailyNote: "",
      },
    },
    plugins: makePlugins([
      {
        id: "r1",
        kind: "expense",
        amountCents: 2800,
        category: "餐饮",
        note: "午饭",
        occurredAt: 1_766_300_000_000,
        createdAt: 1_766_300_000_000,
        updatedAt: 1_766_300_001_000,
      },
    ]),
  });

  const remote = makeSnapshot({
    days: {
      "2026-12-21": {
        todos: [{ id: "t1", title: "Buy milk", completed: true, createdAt: 100 }],
        dailyNote: "",
      },
    },
    plugins: makePlugins([
      {
        id: "r1",
        kind: "expense",
        amountCents: 2500,
        category: "餐饮",
        note: "公司午饭",
        occurredAt: 1_766_300_000_000,
        createdAt: 1_766_300_000_000,
        updatedAt: 1_766_300_002_000,
      },
    ]),
  });

  const merged = mergeSnapshots(base, local, remote, true, { preferRemoteOnFieldConflict: true });
  assert.equal(merged.conflicts.length, 0);
  assert.equal(merged.snapshot.days["2026-12-21"].todos[0].title, "Buy oat milk");
  assert.equal(merged.snapshot.days["2026-12-21"].todos[0].completed, true);
  assert.equal(merged.snapshot.plugins.bookkeeping.records[0].amountCents, 2800);
  assert.equal(merged.snapshot.plugins.bookkeeping.records[0].note, "公司午饭");
});

test("same-field conflict keeps remote value and persists local candidate before baseline", async () => {
  const events = [];
  const base = makeSnapshot({
    plugins: makePlugins([
      {
        id: "r1",
        kind: "expense",
        amountCents: 2000,
        category: "餐饮",
        note: "午饭",
        occurredAt: 1_766_300_000_000,
        createdAt: 1_766_300_000_000,
        updatedAt: 1_766_300_000_000,
      },
    ]),
  });
  const local = makeSnapshot({
    plugins: makePlugins([
      {
        id: "r1",
        kind: "expense",
        amountCents: 3500,
        category: "餐饮",
        note: "午饭",
        occurredAt: 1_766_300_000_000,
        createdAt: 1_766_300_000_000,
        updatedAt: 1_766_300_001_000,
      },
    ]),
  });
  const remote = makeSnapshot({
    plugins: makePlugins([
      {
        id: "r1",
        kind: "expense",
        amountCents: 4200,
        category: "餐饮",
        note: "午饭",
        occurredAt: 1_766_300_000_000,
        createdAt: 1_766_300_000_000,
        updatedAt: 1_766_300_002_000,
      },
    ]),
  });

  let savedConflicts = [];
  let appliedPlugins = null;

  const result = await runTodoSync({
    accountKey: "sync-account#1",
    transport: {
      fetch: async () => ({ changed: true, revision: 2, updatedAt: 200, data: remote }),
      push: async () => ({ status: "saved", revision: 3, updatedAt: 300 }),
    },
    buildLocal: () => local,
    apply: async () => {
      events.push("apply");
      return true;
    },
    applyPlugins: async (target) => {
      appliedPlugins = target;
      events.push("applyPlugins");
      return "saved";
    },
    loadBaseline: () => ({ accountKey: "sync-account#1", revision: 1, snapshot: base }),
    saveBaseline: () => {
      events.push("saveBaseline");
      return true;
    },
    saveConflicts: (conflicts) => {
      savedConflicts = conflicts;
      events.push("saveConflicts");
      return true;
    },
    loadPending: () => null,
    savePending: () => true,
    clearPending: () => true,
  });

  assert.equal(result.status, "synced");
  assert.equal(result.conflicted, true);
  assert.equal(savedConflicts.length, 1);
  assert.equal(savedConflicts[0].field, "amountCents");
  assert.equal(savedConflicts[0].localValue, 3500);
  assert.equal(savedConflicts[0].remoteValue, 4200);
  assert.equal(appliedPlugins.bookkeeping.records[0].amountCents, 4200);
  assert.ok(events.indexOf("saveConflicts") < events.indexOf("saveBaseline"));
});

test("conflicts are account-isolated and resolveSyncConflict applies local choice", () => {
  installMemoryStorage();
  clearSyncConflicts();

  globalThis.localStorage.setItem(
    BOOKKEEPING_STORAGE_KEY,
    JSON.stringify({
      records: [
        {
          id: "r1",
          kind: "expense",
          amountCents: 4200,
          category: "餐饮",
          note: "午饭",
          occurredAt: 1_766_300_000_000,
          createdAt: 1_766_300_000_000,
          updatedAt: 1_766_300_002_000,
        },
      ],
      categories: { expense: ["餐饮"], income: ["工资"] },
      showInCollapsed: true,
    }),
  );

  const conflict = {
    id: "ledgerRecord:r1:amountCents",
    entity: "ledgerRecord",
    recordId: "r1",
    label: "餐饮 · 午饭",
    field: "amountCents",
    baseValue: 2000,
    localValue: 3500,
    remoteValue: 4200,
    detectedAt: 1000,
  };

  assert.equal(mergeSyncConflicts("account-a#1", [conflict]), true);
  assert.equal(loadSyncConflicts("account-a#1").length, 1);
  assert.equal(loadSyncConflicts("account-b#2").length, 0);

  assert.equal(resolveSyncConflict("account-a#1", conflict, "local"), true);
  assert.equal(loadSyncConflicts("account-a#1").length, 0);

  const updated = JSON.parse(globalThis.localStorage.getItem(BOOKKEEPING_STORAGE_KEY));
  assert.equal(updated.records[0].amountCents, 3500);
});
