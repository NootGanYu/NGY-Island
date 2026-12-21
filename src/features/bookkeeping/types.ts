export type RecordKind = "expense" | "income";

export type BookkeepingRecord = {
  id: string;
  kind: RecordKind;
  /** Positive integer amount in fen (1/100 CNY). */
  amountCents: number;
  /** Category name snapshot captured when the record was created or edited. */
  category: string;
  note: string;
  /** Local occurrence timestamp in Unix milliseconds. */
  occurredAt: number;
};

export type BookkeepingCategories = {
  expense: string[];
  income: string[];
};

export type BookkeepingState = {
  records: BookkeepingRecord[];
  categories: BookkeepingCategories;
  showInCollapsed: boolean;
};

export type MonthKey = {
  year: number;
  /** 1-based month (1..12). */
  month: number;
};

export type AmountError = "amountEmpty" | "amountInvalid" | "amountNonPositive" | "amountTooManyDecimals" | "amountTooLarge";

export type BookkeepingError =
  | AmountError
  | "categoryRequired"
  | "dateInvalid"
  | "categoryEmpty"
  | "categoryDuplicate"
  | "conflict"
  | "recordNotFound"
  | "categoryNotFound"
  | "saveFailed";

export type AmountParseResult =
  | { ok: true; cents: number }
  | { ok: false; error: AmountError };

export type BookkeepingMutationResult<T = void> =
  | ({ ok: true; state: BookkeepingState } & (T extends void ? object : { value: T }))
  | { ok: false; error: BookkeepingError };

export type RecordDraft = {
  kind: RecordKind;
  amount: string;
  category: string;
  note: string;
  occurredAt?: number;
};

export type TodayAndMonthSummary = {
  todayExpenseCents: number;
  todayIncomeCents: number;
  monthExpenseCents: number;
  monthIncomeCents: number;
};

export type CategoryTotal = {
  category: string;
  amountCents: number;
};

export type MonthlySummary = {
  expenseCents: number;
  incomeCents: number;
  balanceCents: number;
  expenseByCategory: CategoryTotal[];
  incomeByCategory: CategoryTotal[];
  recordCount: number;
};

export type YearlySummary = {
  year: number;
  expenseCents: number;
  incomeCents: number;
  balanceCents: number;
  recordCount: number;
  /** Ordered 12 monthly summaries for months 1..12 (index 0 = January). */
  months: MonthlySummary[];
};

export type DailyRecordGroup = {
  dateKey: string;
  records: BookkeepingRecord[];
};
