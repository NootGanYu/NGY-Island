import { readJson, readStoredString, writeJson } from "../../lib/storage.ts";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  MAX_AMOUNT_CENTS,
  isValidOccurredAt,
} from "./model.ts";
import type { BookkeepingRecord, BookkeepingState, RecordKind } from "./types.ts";

export const BOOKKEEPING_STORAGE_KEY = "fly-island-bookkeeping";

export function createDefaultBookkeepingState(): BookkeepingState {
  return {
    records: [],
    categories: {
      expense: [...DEFAULT_EXPENSE_CATEGORIES],
      income: [...DEFAULT_INCOME_CATEGORIES],
    },
    showInCollapsed: true,
  };
}

function normalizeCategoryList(value: unknown, fallback: readonly string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  if (value.length > 0 && result.length === 0) return [...fallback];
  return result;
}

function isRecordKind(value: unknown): value is RecordKind {
  return value === "expense" || value === "income";
}

function normalizeRecords(value: unknown): BookkeepingRecord[] {
  if (!Array.isArray(value)) return [];
  const result: BookkeepingRecord[] = [];
  const seenIds = new Set<string>();
  for (const item of value) {
    if (item === null || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!id || seenIds.has(id)) continue;
    if (!isRecordKind(raw.kind)) continue;
    if (
      typeof raw.amountCents !== "number"
      || !Number.isSafeInteger(raw.amountCents)
      || raw.amountCents <= 0
      || raw.amountCents > MAX_AMOUNT_CENTS
    ) continue;
    const category = typeof raw.category === "string" ? raw.category.trim() : "";
    if (!category) continue;
    if (!isValidOccurredAt(raw.occurredAt)) continue;
    const note = typeof raw.note === "string" ? raw.note : "";
    seenIds.add(id);
    result.push({
      id,
      kind: raw.kind,
      amountCents: raw.amountCents,
      category,
      note,
      occurredAt: raw.occurredAt,
    });
  }
  return result;
}

export function normalizeBookkeepingState(value: unknown): BookkeepingState {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return createDefaultBookkeepingState();
  }
  const raw = value as Record<string, unknown>;
  const rawCategories = raw.categories !== null && typeof raw.categories === "object" && !Array.isArray(raw.categories)
    ? raw.categories as Record<string, unknown>
    : null;
  const records = normalizeRecords(raw.records);
  const expense = rawCategories
    ? normalizeCategoryList(rawCategories.expense, DEFAULT_EXPENSE_CATEGORIES)
    : [...DEFAULT_EXPENSE_CATEGORIES];
  const income = rawCategories
    ? normalizeCategoryList(rawCategories.income, DEFAULT_INCOME_CATEGORIES)
    : [...DEFAULT_INCOME_CATEGORIES];
  const showInCollapsed = raw.showInCollapsed !== false;
  return {
    records,
    categories: { expense, income },
    showInCollapsed,
  };
}

export function loadBookkeepingState(): BookkeepingState {
  return normalizeBookkeepingState(readJson(BOOKKEEPING_STORAGE_KEY));
}

export function readBookkeepingForMutation(): BookkeepingState | null {
  const text = readStoredString(BOOKKEEPING_STORAGE_KEY);
  if (text === null) return createDefaultBookkeepingState();
  if (text === undefined) return null;
  const raw = JSON.parse(text);
  if (!Array.isArray(raw?.records) || !Array.isArray(raw.categories?.expense)
      || !Array.isArray(raw.categories?.income)) return null;
  const state = normalizeBookkeepingState(raw);
  return state.records.length === raw.records.length ? state : null;
}

export function saveBookkeepingState(state: BookkeepingState): boolean {
  return writeJson(BOOKKEEPING_STORAGE_KEY, state);
}
