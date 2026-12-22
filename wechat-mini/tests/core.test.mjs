import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// Allow Node to resolve WeChat Mini Program's extensionless TS imports (e.g. "./config").
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && !specifier.endsWith(".ts") && !specifier.endsWith(".js") && !specifier.endsWith(".mjs")) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(candidate))) {
        return { url: candidate.href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  formatCents,
  formatSignedCents,
  sumLedgerCents,
  yuanInputToCents,
} = await import("../services/money.ts");
const { formatIsoDate, shiftMonth, shiftYear } = await import("../services/date.ts");
const {
  getEtag,
  loadSession,
  readCache,
  saveSession,
  setEtag,
  setStorageAdapter,
  wipeAllAccountData,
  writeCache,
} = await import("../services/cache.ts");
const {
  dismissConflict,
  enqueueOperation,
  loadConflicts,
  loadPendingOps,
  orderPendingOps,
  pushConflict,
  removePendingOp,
} = await import("../services/queue.ts");

function createMemoryStorage() {
  const store = new Map();
  return {
    store,
    adapter: {
      get(key) {
        return store.has(key) ? store.get(key) : null;
      },
      set(key, value) {
        store.set(key, value);
      },
      remove(key) {
        store.delete(key);
      },
      keys() {
        return Array.from(store.keys());
      },
    },
  };
}

describe("wechat-mini money helpers (integer cents)", () => {
  it("parses yuan strings without floating-point drift", () => {
    assert.equal(yuanInputToCents("19.99"), 1999);
    assert.equal(yuanInputToCents("0.1"), 10);
    assert.equal(yuanInputToCents("100"), 10000);
    assert.equal(yuanInputToCents("0"), null);
    assert.equal(yuanInputToCents("-5"), null);
    assert.equal(yuanInputToCents("12.345"), null);
    assert.equal(yuanInputToCents("abc"), null);
  });

  it("formats cents and sums expense/income accurately", () => {
    assert.equal(formatCents(1999), "19.99");
    assert.equal(formatCents(-250), "-2.50");
    assert.equal(formatSignedCents("expense", 3500), "-¥35.00");
    assert.equal(formatSignedCents("income", 80000), "+¥800.00");
    const totals = sumLedgerCents([
      { kind: "expense", amountCents: 1250 },
      { kind: "expense", amountCents: 750 },
      { kind: "income", amountCents: 5000 },
    ]);
    assert.deepEqual(totals, { expenseCents: 2000, incomeCents: 5000, netCents: 3000 });
  });
});

describe("wechat-mini date helpers", () => {
  it("shifts months and years across boundaries", () => {
    assert.equal(shiftMonth("2026-01", -1), "2025-12");
    assert.equal(shiftMonth("2026-12", 1), "2027-01");
    assert.equal(shiftYear("2026", -1), "2025");
    assert.equal(shiftYear("2026", 1), "2027");
    assert.equal(formatIsoDate(new Date(2026, 11, 21)), "2026-12-21");
  });
});

describe("wechat-mini offline queue & conflict store", () => {
  it("orders parent project creation ahead of child projectItem creation", () => {
    const ops = [
      {
        operationId: "op_child",
        entity: "projectItem",
        action: "create",
        id: "item_1",
        projectId: "proj_new",
        changes: { projectId: "proj_new", title: "Child task", status: "todo" },
        createdAt: 100,
      },
      {
        operationId: "op_ledger",
        entity: "ledgerRecord",
        action: "create",
        id: "bk_1",
        changes: { kind: "expense", amountCents: 500, category: "餐饮", occurredAt: 100 },
        createdAt: 101,
      },
      {
        operationId: "op_parent",
        entity: "project",
        action: "create",
        id: "proj_new",
        changes: { name: "New Project" },
        createdAt: 102,
      },
    ];
    const ordered = orderPendingOps(ops);
    assert.deepEqual(
      ordered.map((o) => o.operationId),
      ["op_parent", "op_ledger", "op_child"],
    );
  });

  it("enqueues, removes, and tracks conflicts persistently", () => {
    const mem = createMemoryStorage();
    setStorageAdapter(mem.adapter);

    const op = enqueueOperation({
      operationId: "op_1",
      entity: "todo",
      action: "update",
      id: "t1",
      date: "2026-12-21",
      base: { completed: false },
      changes: { completed: true },
      createdAt: 1000,
    });
    assert.equal(loadPendingOps().length, 1);
    assert.equal(loadPendingOps()[0].operationId, op.operationId);

    removePendingOp("op_1");
    assert.equal(loadPendingOps().length, 0);

    pushConflict({
      operation: op,
      reason: "field_conflict",
      revision: 5,
      conflicts: [{ field: "completed", client: true, server: false }],
    });
    assert.equal(loadConflicts().length, 1);
    dismissConflict("op_1");
    assert.equal(loadConflicts().length, 0);
  });
});

describe("wechat-mini cache & revocation wipe", () => {
  it("wipes all account-prefixed keys while preserving unrelated keys", () => {
    const mem = createMemoryStorage();
    setStorageAdapter(mem.adapter);
    mem.store.set("unrelated_key", "keep-me");

    saveSession({
      token: "tok_abc",
      expiresAt: Date.now() + 60_000,
      user: { id: 7, email: "tester@local" },
      timezone: "Asia/Shanghai",
      serverUrl: "https://sync.example.com/ngy-sync",
    });
    writeCache("home_overview", { today: "2026-12-21" });
    setEtag("/api/mobile/v1/home", "\"etag-1\"");
    enqueueOperation({
      operationId: "op_wipe",
      entity: "todo",
      action: "create",
      id: "t9",
      date: "2026-12-21",
      changes: { title: "test" },
      createdAt: 2000,
    });

    assert.ok(loadSession());
    assert.ok(readCache("home_overview"));
    assert.equal(getEtag("/api/mobile/v1/home"), "\"etag-1\"");
    assert.equal(loadPendingOps().length, 1);

    wipeAllAccountData();

    assert.equal(loadSession(), null);
    assert.equal(readCache("home_overview"), null);
    assert.equal(getEtag("/api/mobile/v1/home"), null);
    assert.equal(loadPendingOps().length, 0);
    assert.equal(mem.store.get("unrelated_key"), "keep-me");
  });
});

describe("wechat-mini live session", () => {
  it("maps account to the mine page and persists only the account summary", async (t) => {
    const { loginWithPassword } = await import("../services/api.ts");
    setStorageAdapter(createMemoryStorage().adapter);
    const previous = globalThis.wx;
    let loginData;
    t.after(() => { globalThis.wx = previous; });
    globalThis.wx = { request(options) {
      loginData = options.data;
      if (options.data?.password === "wrong-password") {
        options.success({ statusCode: 401, data: { error: "invalid_credentials" } });
        return;
      }
      options.success({ statusCode: 201, data: {
        account: { id: "acct_7", email: "test@example.com", nickname: "test" },
        token: "test-session", expiresAt: 1800000000000, timezone: "Asia/Shanghai",
      } });
    } };
    await assert.rejects(loginWithPassword("http://example.com", "test@example.com", "password123"), /invalid_server/);
    await assert.rejects(loginWithPassword("https://sync.example.com", "test@example.com", "wrong-password"), /invalid_credentials/);
    await loginWithPassword("https://sync.example.com", " test@example.com ", "password123", "Asia/Shanghai");
    assert.equal(loginData.email, "test@example.com");
    assert.equal(loginData.password, "password123");
    assert.equal(loginData.timezone, "Asia/Shanghai");
    assert.deepEqual(loadSession().user, { id: "acct_7", email: "test@example.com" });
  });

  it("refreshes the visible page and stops on navigation or background", async (t) => {
    const { startForegroundSync, stopForegroundSync, subscribeSyncState } =
      await import("../services/sync.ts");
    setStorageAdapter(createMemoryStorage().adapter);
    saveSession({ token: "session" });
    let poll;
    let count = 0;
    t.mock.method(globalThis, "setInterval", (handler, delay) => {
      assert.equal(delay, 30000);
      poll = handler;
      return 1;
    });
    t.mock.method(globalThis, "clearInterval", () => {});
    const refresh = async () => { count++; };
    const off = subscribeSyncState(() => {}, refresh);
    t.after(() => { stopForegroundSync(); off(); });
    startForegroundSync();
    await poll();
    assert.equal(count, 1);
    off();
    await poll();
    assert.equal(count, 1);
    const off2 = subscribeSyncState(() => {}, refresh);
    stopForegroundSync();
    await poll();
    off2();
    assert.equal(count, 1);
  });
});

function parseWxssRule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) return null;
  const props = {};
  for (const decl of match[2].split(";")) {
    const idx = decl.indexOf(":");
    if (idx === -1) continue;
    props[decl.slice(0, idx).trim()] = decl.slice(idx + 1).trim();
  }
  return props;
}

describe("wechat-mini input styling", () => {
  it("overrides default input height so border-box padding cannot clip characters", () => {
    const wxss = readFileSync(new URL("../app.wxss", import.meta.url), "utf8");
    const base = parseWxssRule(wxss, ".input-box");
    const input = parseWxssRule(wxss, "input.input-box");
    assert.ok(base, "missing .input-box rule");

    const merged = { ...base, ...(input ?? {}) };
    const fontSize = Number.parseFloat(merged["font-size"] ?? "");
    const height = Number.parseFloat(merged.height ?? "");
    const minHeight = Number.parseFloat(merged["min-height"] ?? "");
    const padParts = (merged.padding ?? "0").split(/\s+/).map((v) => Number.parseFloat(v) || 0);
    const padTop = padParts[0] ?? 0;
    const padBottom = padParts.length >= 3 ? padParts[2] : padTop;

    assert.ok(Number.isFinite(fontSize) && fontSize > 0, "input font-size must be set in rpx");
    assert.ok(Number.isFinite(height), "input must declare explicit height to override WeChat default 1.4rem");
    assert.ok(Number.isFinite(minHeight), "input must declare explicit min-height to override WeChat default 1.4rem");
    assert.ok(height >= minHeight && height - padTop - padBottom >= fontSize * 1.4, "input content height must fit font line-height without clipping");

    // Ensure shared .input-box does not force single-line height onto textarea elements.
    assert.equal(base.height, undefined, ".input-box should not hardcode single-line height that affects textarea");
    assert.ok(input && input.height, "single-line height override should be scoped to input.input-box");
  });
});
