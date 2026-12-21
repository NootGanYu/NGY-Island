import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  MAX_AMOUNT_CENTS,
  addCategory,
  addRecord,
  centsToInputValue,
  deleteCategory,
  deleteRecord,
  formatCents,
  formatDateTimeLocal,
  groupRecordsByDate,
  isValidOccurredAt,
  localMonthOf,
  parseAmountToCents,
  parseDateTimeLocal,
  recentRecords,
  renameCategory,
  resolveCategorySelection,
  resolveEditedOccurredAt,
  shiftMonth,
  shouldShowCollapsedBookkeeping,
  summarizeMonth,
  summarizeTodayAndMonth,
  summarizeYear,
  updateRecord,
} from "../../src/features/bookkeeping/model.ts";
import {
  BOOKKEEPING_STORAGE_KEY,
  createDefaultBookkeepingState,
  loadBookkeepingState,
  normalizeBookkeepingState,
  saveBookkeepingState,
} from "../../src/features/bookkeeping/storage.ts";
import {
  MACOS_V1_PLATFORM_CAPABILITIES,
  WINDOWS_PLATFORM_CAPABILITIES,
  isCollapsedSlotSupported,
  isNativePluginSupported,
  isSettingsCategorySupported,
} from "../../src/lib/platformCapabilities.ts";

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

test("amount parsing, validation boundaries, and formatting use exact integer cents", () => {
  assert.deepEqual(parseAmountToCents("12"), { ok: true, cents: 1200 });
  assert.deepEqual(parseAmountToCents("  38.5 "), { ok: true, cents: 3850 });
  assert.deepEqual(parseAmountToCents("0.01"), { ok: true, cents: 1 });
  assert.deepEqual(parseAmountToCents("99999999.99"), { ok: true, cents: MAX_AMOUNT_CENTS });

  assert.deepEqual(parseAmountToCents(""), { ok: false, error: "amountEmpty" });
  assert.deepEqual(parseAmountToCents("   "), { ok: false, error: "amountEmpty" });
  assert.deepEqual(parseAmountToCents("0"), { ok: false, error: "amountNonPositive" });
  assert.deepEqual(parseAmountToCents("0.00"), { ok: false, error: "amountNonPositive" });
  assert.deepEqual(parseAmountToCents("-5"), { ok: false, error: "amountNonPositive" });
  assert.deepEqual(parseAmountToCents("12.345"), { ok: false, error: "amountTooManyDecimals" });
  assert.deepEqual(parseAmountToCents("abc"), { ok: false, error: "amountInvalid" });
  assert.deepEqual(parseAmountToCents("1e3"), { ok: false, error: "amountInvalid" });
  assert.deepEqual(parseAmountToCents("100000000"), { ok: false, error: "amountTooLarge" });

  assert.equal(formatCents(0), "¥0.00");
  assert.equal(formatCents(3850), "¥38.50");
  assert.equal(formatCents(-125), "-¥1.25");
  assert.equal(centsToInputValue(3850), "38.50");
});

test("default state provides preset categories, empty records, and collapsed display on", () => {
  const state = createDefaultBookkeepingState();
  assert.deepEqual(state.categories.expense, [...DEFAULT_EXPENSE_CATEGORIES]);
  assert.deepEqual(state.categories.income, [...DEFAULT_INCOME_CATEGORIES]);
  assert.deepEqual(state.records, []);
  assert.equal(state.showInCollapsed, true);
});

test("record creation, editing, deletion, date grouping and recent 5 ordering", () => {
  let state = createDefaultBookkeepingState();
  const base = new Date(2026, 11, 17, 9, 0, 0).getTime();
  const times = [
    base,
    new Date(2026, 11, 16, 18, 30, 0).getTime(),
    new Date(2026, 11, 17, 12, 15, 0).getTime(),
    new Date(2026, 11, 15, 8, 0, 0).getTime(),
    new Date(2026, 11, 17, 19, 45, 0).getTime(),
    new Date(2026, 11, 14, 21, 0, 0).getTime(),
  ];

  const createdIds = [];
  for (let i = 0; i < times.length; i++) {
    const res = addRecord(state, {
      kind: i % 2 === 0 ? "expense" : "income",
      amount: `${i + 1}.50`,
      category: i % 2 === 0 ? "餐饮" : "工资",
      note: `note-${i}`,
    }, times[i]);
    assert.equal(res.ok, true);
    state = res.state;
    createdIds.push(res.value.id);
  }

  const latest = recentRecords(state.records, 5);
  assert.equal(latest.length, 5);
  assert.deepEqual(latest.map((r) => r.occurredAt), [
    times[4], times[2], times[0], times[1], times[3],
  ]);

  const groups = groupRecordsByDate(state.records);
  assert.deepEqual(groups.map((g) => g.dateKey), [
    "2026-12-17", "2026-12-16", "2026-12-15", "2026-12-14",
  ]);
  assert.deepEqual(groups[0].records.map((r) => r.occurredAt), [times[4], times[2], times[0]]);

  // Edit record fields
  const editedTime = new Date(2026, 11, 17, 20, 0, 0).getTime();
  const updated = updateRecord(state, createdIds[0], {
    kind: "income",
    amount: "99.90",
    category: "奖金",
    note: "updated",
    occurredAt: editedTime,
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.value.amountCents, 9990);
  assert.equal(updated.value.category, "奖金");
  assert.equal(updated.value.occurredAt, editedTime);

  // Invalid edits rejected without mutation
  assert.deepEqual(updateRecord(updated.state, createdIds[0], {
    kind: "expense",
    amount: "0",
    category: "餐饮",
    note: "",
    occurredAt: editedTime,
  }), { ok: false, error: "amountNonPositive" });

  // Out-of-range timestamps are rejected even though they are safe integers.
  const outOfRange = 9_000_000_000_000_000;
  assert.equal(isValidOccurredAt(outOfRange), false);
  assert.deepEqual(addRecord(updated.state, {
    kind: "expense", amount: "10", category: "餐饮", note: "", occurredAt: outOfRange,
  }, times[0]), { ok: false, error: "dateInvalid" });
  assert.deepEqual(updateRecord(updated.state, createdIds[0], {
    kind: "expense", amount: "10", category: "餐饮", note: "", occurredAt: outOfRange,
  }), { ok: false, error: "dateInvalid" });

  // Delete immediately removes record
  const deleted = deleteRecord(updated.state, createdIds[0]);
  assert.equal(deleted.ok, true);
  assert.equal(deleted.state.records.length, 5);
  assert.equal(deleted.state.records.some((r) => r.id === createdIds[0]), false);
});

test("category snapshot is preserved when categories are renamed or deleted", () => {
  let state = createDefaultBookkeepingState();
  const t1 = new Date(2026, 11, 17, 10, 0, 0).getTime();
  const added = addRecord(state, { kind: "expense", amount: "25", category: "餐饮", note: "午饭" }, t1);
  assert.equal(added.ok, true);
  state = added.state;

  // Empty & duplicate category validation
  assert.deepEqual(addCategory(state, "expense", "   "), { ok: false, error: "categoryEmpty" });
  assert.deepEqual(addCategory(state, "expense", "餐饮"), { ok: false, error: "categoryDuplicate" });

  const custom = addCategory(state, "expense", "咖啡");
  assert.equal(custom.ok, true);
  state = custom.state;
  assert.ok(state.categories.expense.includes("咖啡"));
  assert.deepEqual(renameCategory(state, "expense", "咖啡", "   "), { ok: false, error: "categoryEmpty" });
  assert.deepEqual(renameCategory(state, "expense", "咖啡", "餐饮"), { ok: false, error: "categoryDuplicate" });

  // Rename preset category does not mutate historical record
  const renamed = renameCategory(state, "expense", "餐饮", "美食");
  assert.equal(renamed.ok, true);
  state = renamed.state;
  assert.equal(state.records[0].category, "餐饮");
  assert.ok(state.categories.expense.includes("美食"));
  assert.ok(!state.categories.expense.includes("餐饮"));

  // Delete preset category does not mutate historical record
  const removed = deleteCategory(state, "expense", "美食");
  assert.equal(removed.ok, true);
  state = removed.state;
  assert.equal(state.records[0].category, "餐饮");

  // Selection fallback & empty category guard
  assert.equal(resolveCategorySelection("美食", state.categories.expense), state.categories.expense[0]);
  assert.equal(resolveCategorySelection("不存在", []), "");
  const emptyCats = { ...state, categories: { ...state.categories, expense: [] } };
  const edit = { kind: "expense", amount: "26", category: "餐饮", note: "午饭" };
  const retained = updateRecord(emptyCats, added.value.id, edit);
  assert.equal(retained.ok, true);
  assert.equal(retained.value.category, "餐饮");
  assert.equal(retained.value.amountCents, 2600);
  assert.deepEqual(retained.state.categories.expense, []);
  assert.deepEqual(updateRecord(emptyCats, added.value.id, { ...edit, category: "美食" }),
    { ok: false, error: "categoryRequired" });
  assert.deepEqual(updateRecord(emptyCats, added.value.id, { ...edit, kind: "income" }),
    { ok: false, error: "categoryRequired" });
  assert.deepEqual(addRecord(emptyCats, edit, t1), { ok: false, error: "categoryRequired" });
  assert.deepEqual(addRecord(emptyCats, { kind: "expense", amount: "10", category: "", note: "" }, t1), {
    ok: false,
    error: "categoryRequired",
  });
});

test("today, current month, and monthly summaries respect local day and month boundaries", () => {
  let state = createDefaultBookkeepingState();
  const entries = [
    // Previous day in same month
    { kind: "expense", amount: "10", category: "交通", time: new Date(2026, 11, 16, 23, 59, 59).getTime() },
    // Today start of day
    { kind: "expense", amount: "20.50", category: "餐饮", time: new Date(2026, 11, 17, 0, 0, 0).getTime() },
    // Today income (excluded from collapsed today's expense)
    { kind: "income", amount: "100", category: "工资", time: new Date(2026, 11, 17, 9, 0, 0).getTime() },
    // Today another expense
    { kind: "expense", amount: "30", category: "餐饮", time: new Date(2026, 11, 17, 13, 0, 0).getTime() },
    // Previous month
    { kind: "expense", amount: "50", category: "购物", time: new Date(2026, 10, 30, 23, 59, 59).getTime() },
  ];
  for (const item of entries) {
    const res = addRecord(state, { kind: item.kind, amount: item.amount, category: item.category, note: "" }, item.time);
    assert.equal(res.ok, true);
    state = res.state;
  }

  const dec17 = summarizeTodayAndMonth(state.records, new Date(2026, 11, 17, 15, 0, 0));
  assert.equal(dec17.todayExpenseCents, 5050);
  assert.equal(dec17.todayIncomeCents, 10000);
  assert.equal(dec17.monthExpenseCents, 6050);
  assert.equal(dec17.monthIncomeCents, 10000);

  // Crossing local midnight resets today totals while keeping month totals
  const dec18 = summarizeTodayAndMonth(state.records, new Date(2026, 11, 18, 0, 0, 0));
  assert.equal(dec18.todayExpenseCents, 0);
  assert.equal(dec18.todayIncomeCents, 0);
  assert.equal(dec18.monthExpenseCents, 6050);

  // Monthly summary & category sorting descending
  const decSummary = summarizeMonth(state.records, { year: 2026, month: 12 });
  assert.equal(decSummary.expenseCents, 6050);
  assert.equal(decSummary.incomeCents, 10000);
  assert.equal(decSummary.balanceCents, 3950);
  assert.deepEqual(decSummary.expenseByCategory, [
    { category: "餐饮", amountCents: 5050 },
    { category: "交通", amountCents: 1000 },
  ]);
  assert.deepEqual(decSummary.incomeByCategory, [{ category: "工资", amountCents: 10000 }]);

  // Empty month produces zeros and no fabricated category rows
  const janSummary = summarizeMonth(state.records, { year: 2027, month: 1 });
  assert.equal(janSummary.recordCount, 0);
  assert.equal(janSummary.expenseCents, 0);
  assert.equal(janSummary.incomeCents, 0);
  assert.equal(janSummary.balanceCents, 0);
  assert.deepEqual(janSummary.expenseByCategory, []);
  assert.deepEqual(janSummary.incomeByCategory, []);

  assert.deepEqual(shiftMonth(localMonthOf(new Date(2026, 11, 17)), 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth({ year: 2026, month: 1 }, -1), { year: 2025, month: 12 });
});

test("storage normalization tolerates missing/corrupt data and save failures return false", (t) => {
  const fallback = createDefaultBookkeepingState();
  assert.deepEqual(normalizeBookkeepingState(undefined), fallback);
  assert.deepEqual(normalizeBookkeepingState(null), fallback);
  assert.deepEqual(normalizeBookkeepingState("corrupt"), fallback);
  assert.deepEqual(normalizeBookkeepingState([]), fallback);

  const normalized = normalizeBookkeepingState({
    records: [
      { id: "r1", kind: "expense", amountCents: 1500, category: "餐饮", note: "ok", occurredAt: 1700000000000 },
      { id: "r1", kind: "expense", amountCents: 2000, category: "餐饮", note: "dup", occurredAt: 1700000000001 },
      { id: "r2", kind: "invalid", amountCents: 1500, category: "餐饮", note: "", occurredAt: 1700000000000 },
      { id: "r3", kind: "expense", amountCents: 0, category: "餐饮", note: "", occurredAt: 1700000000000 },
      { id: "r4", kind: "expense", amountCents: 12.5, category: "餐饮", note: "", occurredAt: 1700000000000 },
      { id: "r5", kind: "expense", amountCents: 100, category: "   ", note: "", occurredAt: 1700000000000 },
      { id: "r6", kind: "expense", amountCents: 100, category: "餐饮", note: "", occurredAt: -1 },
      { id: "r7", kind: "expense", amountCents: 100, category: "餐饮", note: "", occurredAt: 9_000_000_000_000_000 },
    ],
    categories: {
      expense: [" 餐饮 ", "餐饮", "", 123, "出行"],
      income: ["工资", "工资"],
    },
    showInCollapsed: false,
  });
  assert.equal(normalized.records.length, 1);
  assert.equal(normalized.records[0].id, "r1");
  assert.deepEqual(normalized.categories.expense, ["餐饮", "出行"]);
  assert.deepEqual(normalized.categories.income, ["工资"]);
  assert.equal(normalized.showInCollapsed, false);

  const corruptCategories = normalizeBookkeepingState({ categories: { expense: ["", null, 123], income: [] } });
  assert.deepEqual(corruptCategories.categories.expense, [...DEFAULT_EXPENSE_CATEGORIES]);
  assert.deepEqual(corruptCategories.categories.income, []);

  const values = mockStorage(t, { [BOOKKEEPING_STORAGE_KEY]: "{broken" });
  assert.deepEqual(loadBookkeepingState(), fallback);
  assert.equal(saveBookkeepingState(normalized), true);
  assert.deepEqual(loadBookkeepingState(), normalized);
  assert.ok(values.has(BOOKKEEPING_STORAGE_KEY));

  // Save failure returns false without throwing
  mockStorage(t, {}, true);
  assert.equal(saveBookkeepingState(normalized), false);
});

test("datetime-local formatting, collapsed display visibility and cross-platform support", () => {
  const sample = new Date(2026, 11, 17, 8, 5, 0).getTime();
  const formatted = formatDateTimeLocal(sample);
  assert.equal(formatted, "2026-12-17T08:05");
  assert.equal(parseDateTimeLocal(formatted), sample);
  assert.equal(parseDateTimeLocal("2026-02-31T10:00"), null);
  assert.equal(parseDateTimeLocal("invalid"), null);

  const withSeconds = new Date(2026, 11, 17, 8, 5, 42, 123).getTime();
  const minuteValue = formatDateTimeLocal(withSeconds);
  assert.equal(resolveEditedOccurredAt(minuteValue, withSeconds), withSeconds);
  assert.equal(resolveEditedOccurredAt("2026-12-18T09:30", withSeconds), new Date(2026, 11, 18, 9, 30, 0, 0).getTime());

  assert.equal(shouldShowCollapsedBookkeeping(true, true, false), true);
  assert.equal(shouldShowCollapsedBookkeeping(false, true, false), false);
  assert.equal(shouldShowCollapsedBookkeeping(true, false, false), false);
  assert.equal(shouldShowCollapsedBookkeeping(true, true, true), false);

  for (const capabilities of [WINDOWS_PLATFORM_CAPABILITIES, MACOS_V1_PLATFORM_CAPABILITIES]) {
    assert.equal(isNativePluginSupported("bookkeeping", capabilities), true);
    assert.equal(isSettingsCategorySupported("plugin:bookkeeping", capabilities), true);
    assert.equal(isCollapsedSlotSupported("bookkeeping", capabilities), true);
  }
});

test("summarizeYear buckets 12 months in one pass and matches summarizeMonth across boundaries", () => {
  let state = createDefaultBookkeepingState();
  const entries = [
    { kind: "expense", amount: "99.99", category: "购物", time: new Date(2025, 11, 31, 23, 59, 59, 999).getTime() },
    { kind: "expense", amount: "12.50", category: "交通", time: new Date(2026, 0, 1, 0, 0, 0, 0).getTime() },
    { kind: "income", amount: "12000.00", category: "工资", time: new Date(2026, 4, 15, 9, 0, 0).getTime() },
    { kind: "income", amount: "500.00", category: "理财", time: new Date(2026, 4, 20, 10, 0, 0).getTime() },
    { kind: "income", amount: "500.00", category: "奖金", time: new Date(2026, 4, 21, 10, 0, 0).getTime() },
    { kind: "expense", amount: "888.00", category: "餐饮", time: new Date(2025, 4, 15, 12, 0, 0).getTime() },
    { kind: "expense", amount: "35.25", category: "餐饮", time: new Date(2026, 11, 10, 12, 0, 0).getTime() },
    { kind: "income", amount: "200.00", category: "其他", time: new Date(2026, 11, 31, 23, 59, 59, 999).getTime() },
    { kind: "expense", amount: "40.00", category: "餐饮", time: new Date(2027, 0, 1, 0, 0, 0, 0).getTime() },
    { kind: "expense", amount: "29.00", category: "餐饮", time: new Date(2024, 1, 29, 18, 0, 0).getTime() },
  ];
  for (const item of entries) {
    const res = addRecord(state, { kind: item.kind, amount: item.amount, category: item.category, note: "" }, item.time);
    assert.equal(res.ok, true);
    state = res.state;
  }

  for (const year of [2024, 2025, 2026, 2027, 2028]) {
    const yearly = summarizeYear(state.records, year);
    assert.equal(yearly.year, year);
    assert.equal(yearly.months.length, 12);
    let expectedExpense = 0;
    let expectedIncome = 0;
    let expectedCount = 0;
    for (let month = 1; month <= 12; month += 1) {
      const expected = summarizeMonth(state.records, { year, month });
      assert.deepEqual(yearly.months[month - 1], expected);
      expectedExpense += expected.expenseCents;
      expectedIncome += expected.incomeCents;
      expectedCount += expected.recordCount;
    }
    assert.equal(yearly.expenseCents, expectedExpense);
    assert.equal(yearly.incomeCents, expectedIncome);
    assert.equal(yearly.balanceCents, expectedIncome - expectedExpense);
    assert.equal(yearly.recordCount, expectedCount);
  }

  const y2026 = summarizeYear(state.records, 2026);
  assert.equal(y2026.months[4].expenseCents, 0);
  assert.equal(y2026.months[4].incomeCents, 1300000);
  assert.equal(y2026.months[4].recordCount, 3);
  assert.deepEqual(y2026.months[4].incomeByCategory.map((c) => c.category), ["工资", "奖金", "理财"]);
  assert.equal(summarizeYear(state.records, 2024).months[1].expenseCents, 2900);
  assert.equal(summarizeYear(state.records, 2028).recordCount, 0);
});
