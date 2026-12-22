import type {
  AmountParseResult,
  BookkeepingMutationResult,
  BookkeepingRecord,
  BookkeepingState,
  CategoryTotal,
  DailyRecordGroup,
  MonthKey,
  MonthlySummary,
  RecordDraft,
  RecordKind,
  TodayAndMonthSummary,
  YearlySummary,
} from "./types.ts";

export const DEFAULT_EXPENSE_CATEGORIES: readonly string[] = [
  "餐饮", "交通", "购物", "娱乐", "居住", "医疗", "其他",
];

export const DEFAULT_INCOME_CATEGORIES: readonly string[] = [
  "工资", "奖金", "理财", "其他",
];

/** Maximum single record amount in cents (99,999,999.99 CNY), safely inside JS safe integers. */
export const MAX_AMOUNT_CENTS = 99_999_999_99;

const pad2 = (value: number) => String(value).padStart(2, "0");

/** A non-negative Unix millisecond value inside the range JavaScript Date can represent. */
export function isValidOccurredAt(value: unknown): value is number {
  return typeof value === "number"
    && Number.isSafeInteger(value)
    && value >= 0
    && Number.isFinite(new Date(value).getTime());
}

export function parseAmountToCents(input: string): AmountParseResult {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: "amountEmpty" };
  if (/^-\d+(?:\.\d+)?$/.test(trimmed)) return { ok: false, error: "amountNonPositive" };
  const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) return { ok: false, error: "amountInvalid" };
  const [, wholePart, fracPart = ""] = match;
  if (fracPart.length > 2) return { ok: false, error: "amountTooManyDecimals" };
  const whole = Number(wholePart);
  if (!Number.isSafeInteger(whole)) return { ok: false, error: "amountTooLarge" };
  const frac = Number(fracPart.padEnd(2, "0"));
  const cents = whole * 100 + frac;
  if (!Number.isSafeInteger(cents) || cents > MAX_AMOUNT_CENTS) {
    return { ok: false, error: "amountTooLarge" };
  }
  if (cents <= 0) return { ok: false, error: "amountNonPositive" };
  return { ok: true, cents };
}

export function formatCents(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = pad2(abs % 100);
  return `${negative ? "-" : ""}¥${whole}.${frac}`;
}

export function centsToInputValue(cents: number): string {
  const abs = Math.max(0, Math.trunc(Number.isFinite(cents) ? cents : 0));
  return `${Math.floor(abs / 100)}.${pad2(abs % 100)}`;
}

export function localDateKey(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function localTimeLabel(ms: number): string {
  const date = new Date(ms);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDateTimeLocal(ms: number): string {
  const date = new Date(ms);
  return `${localDateKey(ms)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function parseDateTimeLocal(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  const date = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
    || date.getHours() !== hour
    || date.getMinutes() !== minute
    || date.getSeconds() !== second
  ) {
    return null;
  }
  const time = date.getTime();
  return isValidOccurredAt(time) ? time : null;
}

/** Keeps the record's exact timestamp when the minute-precision field was not changed. */
export function resolveEditedOccurredAt(value: string, originalOccurredAt: number): number | null {
  if (value.trim() === formatDateTimeLocal(originalOccurredAt)) return originalOccurredAt;
  return parseDateTimeLocal(value);
}

export function localMonthOf(date: Date | number): MonthKey {
  const resolved = date instanceof Date ? date : new Date(date);
  return { year: resolved.getFullYear(), month: resolved.getMonth() + 1 };
}

export function shiftMonth(target: MonthKey, delta: number): MonthKey {
  const shifted = new Date(target.year, target.month - 1 + delta, 1);
  return { year: shifted.getFullYear(), month: shifted.getMonth() + 1 };
}

export function resolveCategorySelection(current: string, categories: readonly string[]): string {
  if (categories.includes(current)) return current;
  return categories[0] ?? "";
}

export function shouldShowCollapsedBookkeeping(
  installedAndEnabled: boolean,
  showInCollapsed: boolean,
  hiddenInAppearance: boolean,
): boolean {
  return installedAndEnabled && showInCollapsed && !hiddenInAppearance;
}

function compareRecordsDesc(left: BookkeepingRecord, right: BookkeepingRecord): number {
  if (right.occurredAt !== left.occurredAt) return right.occurredAt - left.occurredAt;
  return right.id.localeCompare(left.id);
}

export function sortRecordsDesc(records: readonly BookkeepingRecord[]): BookkeepingRecord[] {
  return [...records].sort(compareRecordsDesc);
}

export function recentRecords(records: readonly BookkeepingRecord[], limit = 5): BookkeepingRecord[] {
  return sortRecordsDesc(records).slice(0, Math.max(0, limit));
}

export function groupRecordsByDate(records: readonly BookkeepingRecord[]): DailyRecordGroup[] {
  const sorted = sortRecordsDesc(records);
  const groups = new Map<string, BookkeepingRecord[]>();
  for (const record of sorted) {
    const key = localDateKey(record.occurredAt);
    const list = groups.get(key);
    if (list) list.push(record);
    else groups.set(key, [record]);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([dateKey, items]) => ({ dateKey, records: items }));
}

export function summarizeTodayAndMonth(
  records: readonly BookkeepingRecord[],
  now: Date = new Date(),
): TodayAndMonthSummary {
  const todayKey = localDateKey(now.getTime());
  const { year, month } = localMonthOf(now);
  let todayExpenseCents = 0;
  let todayIncomeCents = 0;
  let monthExpenseCents = 0;
  let monthIncomeCents = 0;
  for (const record of records) {
    const date = new Date(record.occurredAt);
    const isToday = localDateKey(record.occurredAt) === todayKey;
    const isThisMonth = date.getFullYear() === year && date.getMonth() + 1 === month;
    if (isToday) {
      if (record.kind === "expense") todayExpenseCents += record.amountCents;
      else todayIncomeCents += record.amountCents;
    }
    if (isThisMonth) {
      if (record.kind === "expense") monthExpenseCents += record.amountCents;
      else monthIncomeCents += record.amountCents;
    }
  }
  return { todayExpenseCents, todayIncomeCents, monthExpenseCents, monthIncomeCents };
}

function sortCategoryTotals(totals: Map<string, number>): CategoryTotal[] {
  return [...totals.entries()]
    .map(([category, amountCents]) => ({ category, amountCents }))
    .sort((left, right) => right.amountCents - left.amountCents || left.category.localeCompare(right.category));
}

export function summarizeMonth(records: readonly BookkeepingRecord[], target: MonthKey): MonthlySummary {
  let expenseCents = 0;
  let incomeCents = 0;
  let recordCount = 0;
  const expenseMap = new Map<string, number>();
  const incomeMap = new Map<string, number>();
  for (const record of records) {
    const date = new Date(record.occurredAt);
    if (date.getFullYear() !== target.year || date.getMonth() + 1 !== target.month) continue;
    recordCount += 1;
    if (record.kind === "expense") {
      expenseCents += record.amountCents;
      expenseMap.set(record.category, (expenseMap.get(record.category) ?? 0) + record.amountCents);
    } else {
      incomeCents += record.amountCents;
      incomeMap.set(record.category, (incomeMap.get(record.category) ?? 0) + record.amountCents);
    }
  }
  return {
    expenseCents,
    incomeCents,
    balanceCents: incomeCents - expenseCents,
    expenseByCategory: sortCategoryTotals(expenseMap),
    incomeByCategory: sortCategoryTotals(incomeMap),
    recordCount,
  };
}

/** Buckets a year's records into 12 ordered monthly summaries and yearly totals in a single pass. */
export function summarizeYear(records: readonly BookkeepingRecord[], year: number): YearlySummary {
  const yearStart = new Date(year, 0, 1).getTime();
  const nextYearStart = new Date(year + 1, 0, 1).getTime();
  const buckets = Array.from({ length: 12 }, () => ({
    expenseCents: 0, incomeCents: 0, recordCount: 0,
    expenseMap: new Map<string, number>(), incomeMap: new Map<string, number>(),
  }));
  for (const record of records) {
    if (record.occurredAt < yearStart || record.occurredAt >= nextYearStart) continue;
    const bucket = buckets[new Date(record.occurredAt).getMonth()];
    bucket.recordCount += 1;
    if (record.kind === "expense") {
      bucket.expenseCents += record.amountCents;
      bucket.expenseMap.set(record.category, (bucket.expenseMap.get(record.category) ?? 0) + record.amountCents);
    } else {
      bucket.incomeCents += record.amountCents;
      bucket.incomeMap.set(record.category, (bucket.incomeMap.get(record.category) ?? 0) + record.amountCents);
    }
  }
  let expenseCents = 0;
  let incomeCents = 0;
  let recordCount = 0;
  const months: MonthlySummary[] = buckets.map((b) => {
    expenseCents += b.expenseCents;
    incomeCents += b.incomeCents;
    recordCount += b.recordCount;
    return {
      expenseCents: b.expenseCents, incomeCents: b.incomeCents, balanceCents: b.incomeCents - b.expenseCents,
      expenseByCategory: sortCategoryTotals(b.expenseMap), incomeByCategory: sortCategoryTotals(b.incomeMap),
      recordCount: b.recordCount,
    };
  });
  return { year, expenseCents, incomeCents, balanceCents: incomeCents - expenseCents, recordCount, months };
}

export function createRecordId(existing: readonly BookkeepingRecord[], now = Date.now()): string {
  const taken = new Set(existing.map((record) => record.id));
  const randomUuid = typeof globalThis.crypto?.randomUUID === "function"
    ? () => {
        try {
          return globalThis.crypto.randomUUID();
        } catch {
          return null;
        }
      }
    : () => null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = randomUuid() ?? `bk_${now}_${Math.random().toString(36).slice(2, 10)}`;
    if (!taken.has(candidate)) return candidate;
  }
  let suffix = existing.length + 1;
  while (taken.has(`bk_${now}_${suffix}`)) suffix += 1;
  return `bk_${now}_${suffix}`;
}

export function addRecord(
  state: BookkeepingState,
  draft: RecordDraft,
  now = Date.now(),
): BookkeepingMutationResult<BookkeepingRecord> {
  const parsed = parseAmountToCents(draft.amount);
  if (!parsed.ok) return parsed;
  const category = draft.category.trim();
  const categories = state.categories[draft.kind];
  if (!category || !categories.includes(category)) {
    return { ok: false, error: "categoryRequired" };
  }
  const occurredAt = draft.occurredAt ?? now;
  if (!isValidOccurredAt(occurredAt)) {
    return { ok: false, error: "dateInvalid" };
  }
  const record: BookkeepingRecord = {
    id: createRecordId(state.records, occurredAt),
    kind: draft.kind,
    amountCents: parsed.cents,
    category,
    note: draft.note.trim(),
    occurredAt,
  };
  return {
    ok: true,
    value: record,
    state: { ...state, records: [record, ...state.records] },
  };
}

export function updateRecord(
  state: BookkeepingState,
  id: string,
  draft: RecordDraft,
): BookkeepingMutationResult<BookkeepingRecord> {
  const index = state.records.findIndex((item) => item.id === id);
  if (index < 0) return { ok: false, error: "recordNotFound" };
  const parsed = parseAmountToCents(draft.amount);
  if (!parsed.ok) return parsed;
  const category = draft.category.trim();
  const categories = state.categories[draft.kind];
  const original = state.records[index];
  // An edit can retain its historical category even after a rename or removal.
  const unchanged = original.kind === draft.kind && original.category === category;
  if (!category || (!unchanged && !categories.includes(category))) {
    return { ok: false, error: "categoryRequired" };
  }
  const occurredAt = draft.occurredAt ?? original.occurredAt;
  if (!isValidOccurredAt(occurredAt)) {
    return { ok: false, error: "dateInvalid" };
  }
  const updated: BookkeepingRecord = {
    id,
    kind: draft.kind,
    amountCents: parsed.cents,
    category,
    note: draft.note.trim(),
    occurredAt,
  };
  const records = state.records.slice();
  records[index] = updated;
  return { ok: true, value: updated, state: { ...state, records } };
}

export function deleteRecord(state: BookkeepingState, id: string): BookkeepingMutationResult {
  const next = state.records.filter((item) => item.id !== id);
  if (next.length === state.records.length) return { ok: false, error: "recordNotFound" };
  return { ok: true, state: { ...state, records: next } };
}

export function addCategory(state: BookkeepingState, kind: RecordKind, rawName: string): BookkeepingMutationResult {
  const name = rawName.trim();
  if (!name) return { ok: false, error: "categoryEmpty" };
  const list = state.categories[kind];
  if (list.includes(name)) return { ok: false, error: "categoryDuplicate" };
  return {
    ok: true,
    state: {
      ...state,
      categories: { ...state.categories, [kind]: [...list, name] },
    },
  };
}

export function renameCategory(
  state: BookkeepingState,
  kind: RecordKind,
  oldName: string,
  rawNewName: string,
): BookkeepingMutationResult {
  const list = state.categories[kind];
  const index = list.indexOf(oldName);
  if (index < 0) return { ok: false, error: "categoryNotFound" };
  const newName = rawNewName.trim();
  if (!newName) return { ok: false, error: "categoryEmpty" };
  if (newName !== oldName && list.includes(newName)) return { ok: false, error: "categoryDuplicate" };
  const nextList = list.slice();
  nextList[index] = newName;
  // Historical records intentionally keep their category name snapshot unchanged.
  return {
    ok: true,
    state: { ...state, categories: { ...state.categories, [kind]: nextList } },
  };
}

export function deleteCategory(state: BookkeepingState, kind: RecordKind, name: string): BookkeepingMutationResult {
  const list = state.categories[kind];
  if (!list.includes(name)) return { ok: false, error: "categoryNotFound" };
  // Historical records intentionally keep their category name snapshot unchanged.
  return {
    ok: true,
    state: {
      ...state,
      categories: { ...state.categories, [kind]: list.filter((item) => item !== name) },
    },
  };
}
