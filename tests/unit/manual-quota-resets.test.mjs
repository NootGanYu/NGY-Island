import assert from "node:assert/strict";
import test from "node:test";
import { changeManualResets, normalizeManualResets } from "../../src/features/agent-status/manualQuota.ts";

const record = { id: "one", alias: "Studio", resetsAt: 1_800_000_000_000 };

test("only the seven supported tools keep valid, distinct local reset records", () => {
  for (const bad of [null, undefined, "{}", [], 0, { codex: record }]) {
    assert.deepEqual(normalizeManualResets(bad), {});
  }
  const input = [
    null, {}, { ...record, id: " " }, { ...record, alias: "  " }, { ...record, alias: 1 },
    { ...record, note: {} }, { id: "one", alias: "A" }, { alias: "B", resetsAt: 1 },
    ...[NaN, Infinity, -Infinity, null, "123", 1e30].map((resetsAt) => ({ ...record, resetsAt })),
    { ...record, alias: " Studio ", token: "ignored" }, { ...record, alias: "duplicate" },
    { ...record, id: "two", note: "备用" },
  ];
  assert.deepEqual(normalizeManualResets({ codex: input, minimax: [record], relay: [record], unknown: [record] }),
    { codex: [record, { ...record, id: "two", note: "备用" }] });
  const all = Object.fromEntries(["claudeCode", "codex", "dsh", "workbuddy", "kimiCode", "zcode", "antigravity"]
    .map((id) => [id, [{ ...record, id }]]));
  assert.deepEqual(normalizeManualResets(all), all);
});

test("add, edit and delete validate aliases, preserve other accounts and never revive stale edits", () => {
  const add = (item) => changeManualResets([record], { kind: "add", record: item });
  const two = { id: "two", alias: " Lab ", resetsAt: 1_900_000_000_000, note: "trial" };
  const added = add(two);
  assert.deepEqual(added, [record, { ...two, alias: "Lab" }]);
  for (const bad of [record, { ...two, alias: " " }, { ...two, alias: "X".repeat(41) },
    { ...two, note: "n".repeat(81) }, { ...two, resetsAt: NaN }]) assert.equal(add(bad), null);
  const edited = { id: "two", alias: "New", resetsAt: 1_900_111_111_111 };
  assert.deepEqual(changeManualResets(added, { kind: "edit", record: { ...edited, note: "" } }), [record, edited]);
  assert.equal(changeManualResets([record], { kind: "edit", record: edited }), null);
  assert.deepEqual(changeManualResets(added, { kind: "delete", id: "two" }), [record]);
  assert.deepEqual(changeManualResets([record], { kind: "delete", id: "one" }), []);
  const full = Array.from({ length: 20 }, (_, i) => ({ ...record, id: String(i) }));
  assert.equal(changeManualResets(full, { kind: "add", record }), null);
  assert.equal(added[1].note, "trial");
});

test("+7 days advances exactly 168 hours from a future reset or from the click for past and equal times", () => {
  const now = 1_800_000_000_123;
  const extend = (resetsAt) => changeManualResets([{ ...record, resetsAt }], { kind: "extend", id: "one", now });
  assert.deepEqual(extend(now - 1), [{ ...record, resetsAt: 1_800_604_800_123 }]);
  assert.deepEqual(extend(now), [{ ...record, resetsAt: 1_800_604_800_123 }]);
  assert.deepEqual(extend(now + 1), [{ ...record, resetsAt: 1_800_604_800_124 }]);
  assert.deepEqual(extend(1_810_000_000_000), [{ ...record, resetsAt: 1_810_604_800_000 }]);
});

test("damaged local data recovers on save, rereads preserve another tool and failed I/O never claims success", async (t) => {
  const { loadManualResets, updateManualResets } = await import("../../src/features/agent-status/storage.ts");
  const key = "fly-island-agent-manual-quota-resets";
  const saved = new Map([[key, "{"]]);
  const localStorage = {
    getItem: (name) => saved.get(name) ?? null,
    setItem: (name, value) => saved.set(name, value),
  };
  globalThis.window = { localStorage };
  t.after(() => { delete globalThis.window; });
  assert.deepEqual(loadManualResets(), {});
  assert.deepEqual(updateManualResets("codex", { kind: "add", record }), { codex: [record] });
  assert.deepEqual(JSON.parse(saved.get(key)), { codex: [record] });
  saved.set(key, JSON.stringify({ codex: [record], dsh: [{ ...record, id: "new" }] }));
  assert.deepEqual(updateManualResets("codex", { kind: "delete", id: "one" }), { dsh: [{ ...record, id: "new" }] });
  assert.deepEqual(loadManualResets(), { dsh: [{ ...record, id: "new" }] });
  const before = saved.get(key);
  const read = localStorage.getItem;
  localStorage.getItem = () => { throw new Error("blocked"); };
  assert.deepEqual(loadManualResets(), {});
  assert.equal(updateManualResets("codex", { kind: "add", record }), null);
  assert.equal(saved.get(key), before);
  localStorage.getItem = read;
  localStorage.setItem = () => { throw new Error("full"); };
  assert.equal(updateManualResets("dsh", { kind: "delete", id: "new" }), null);
  assert.equal(saved.get(key), before);
});

test("the masked second-precision editor formats digits sequentially, rejects rollovers and keeps unedited times", async () => {
  const { formatResetMask, resetInputValue, parseResetInput, isManualQuotaSource } =
    await import("../../src/features/agent-status/manualQuota.ts");
  assert.equal(formatResetMask("2026"), "2026");
  assert.equal(formatResetMask("202612"), "2026/12");
  assert.equal(formatResetMask("20261210"), "2026/12/10");
  assert.equal(formatResetMask("2026121009"), "2026/12/10 09");
  assert.equal(formatResetMask("202612100908"), "2026/12/10 09:08");
  assert.equal(formatResetMask("20261210090800"), "2026/12/10 09:08:00");
  assert.equal(formatResetMask("2026-12-10T09:08:00.999"), "2026/12/10 09:08:00");
  const original = new Date(2028, 1, 29, 9, 4, 10, 25).getTime();
  assert.equal(resetInputValue(original), "2028/02/29 09:04:10");
  assert.equal(parseResetInput("2028/02/29 09:04:10", original), original);
  assert.equal(parseResetInput("2028-02-29T09:04", original), original);
  assert.equal(parseResetInput("2028/02/29 09:05:42"), new Date(2028, 1, 29, 9, 5, 42).getTime());
  assert.equal(parseResetInput("2028/02/29 09:05"), new Date(2028, 1, 29, 9, 5, 0).getTime());
  assert.equal(isManualQuotaSource("antigravity"), true);
  assert.equal(isManualQuotaSource("minimax"), false);
  for (const bad of ["", "2026/12/10", "2027/02/29 09:04:00", "2028/02/30 08:23:00", "2028/01/01 24:00:00", "2028/01/01 00:00:60", "invalid"]) {
    assert.equal(parseResetInput(bad), null);
  }
});

test("manual ring summaries put overdue records first, keep notes separate and show the right countdown unit", async () => {
  const { quotaResetSummary } = await import("../../src/features/agent-status/manualQuota.ts");
  const { zhCN, en } = await import("../../src/i18n/sections/agent.ts");
  const now = new Date(2030, 0, 9, 8, 15).getTime();
  const at = (alias, minutes) => ({ id: alias, alias, resetsAt: now + minutes * 60_000 });
  const items = [at("D", 1500), at("B", 0), { ...at("C", 20), note: "测试" }, at("A", -30)];
  const summary = quotaResetSummary(items, now, "zh-CN", zhCN.usage.manual);
  assert.equal(summary.count, 4);
  assert.equal(summary.expired, true);
  assert.deepEqual(summary.lines, [
    { text: "手动记录", muted: true },
    { text: "A · 已到期 · 01-09 07:45" },
    { text: "B · 已到期 · 01-09 08:15" },
    { text: "C · 剩余 20 分钟", note: "测试" },
    { text: "D · 剩余 1 天 1 小时" },
  ]);
  assert.deepEqual(items.map((item) => item.alias), ["D", "B", "C", "A"]);
  assert.equal(quotaResetSummary([], now, "en", en.usage.manual), undefined);
  const english = quotaResetSummary([at("Work", 74), at("Home", 1)], now, "en", en.usage.manual);
  assert.equal(english.expired, false);
  assert.equal(english.lines[1].text, "Home · 1m left");
  assert.equal(english.lines[2].text, "Work · 1h 14m left");
  const lastMinute = quotaResetSummary([at("Soon", 1)], now + 1, "en", en.usage.manual);
  assert.equal(lastMinute.expired, true);
  assert.match(lastMinute.lines[1].text, /Soon · Due · .*08:16/);
  const withSec = quotaResetSummary([{ id: "s", alias: "Sec", resetsAt: now - 60_000 + 42_000 }], now, "zh-CN", zhCN.usage.manual);
  assert.equal(withSec.lines[1].text, "Sec · 已到期 · 01-09 08:14:42");
});

test("less than an hour always uses minutes, including the final partial minute of that hour", async () => {
  const { quotaResetSummary } = await import("../../src/features/agent-status/manualQuota.ts");
  const { zhCN } = await import("../../src/i18n/sections/agent.ts");
  const nearHour = quotaResetSummary([record], record.resetsAt - 3_599_999, "zh-CN", zhCN.usage.manual);
  assert.match(nearHour.lines[1].text, /^Studio · 剩余 \d+ 分钟$/);
});

test("an enabled manual-only source reserves one dim quota row without adding automatic usage or firing alerts", async () => {
  const { EMPTY_USAGES, filterQuotaUsages, usageLineCount } = await import("../../src/features/agent-status/usage.ts");
  const { emptyQuotaState, takeQuotaAlerts } = await import("../../src/features/agent-status/quotaAlerts.ts");
  const manual = normalizeManualResets({ antigravity: [record], workbuddy: [record] });
  const enabled = filterQuotaUsages(EMPTY_USAGES, Object.keys(manual));
  assert.equal(usageLineCount(enabled), 1);
  assert.equal(enabled.antigravity, undefined);
  assert.equal(enabled.workbuddy, undefined);
  assert.equal(usageLineCount(filterQuotaUsages(enabled, [])), 0);
  assert.deepEqual(takeQuotaAlerts(emptyQuotaState(), enabled, 80, record.resetsAt + 1), []);
});
