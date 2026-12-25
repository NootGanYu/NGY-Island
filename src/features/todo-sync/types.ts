import { parsePluginSnapshot, type PluginSnapshot } from "../sync/data/index.ts";
import type { ScheduledTodo, TodoItem } from "../todos/types.ts";

export const TODO_SYNC_VERSION = 1 as const;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type SyncDay = { todos: TodoItem[]; dailyNote: string };
export type SyncRemoved = { days: Record<string, string[]>; scheduled: string[] };
export type TodoSyncSnapshot = {
  v: 1 | 2;
  plugins?: PluginSnapshot;
  days: Record<string, SyncDay>;
  scheduledTodos: ScheduledTodo[];
  removed: SyncRemoved;
};
export type FutureDays = Record<string, SyncDay>;

export type TodoSyncState = {
  status: "idle" | "syncing" | "error";
  lastSyncedAt: number | null;
  errorCode: string | null;
  conflicted?: boolean;
};

export function isSyncDate(value: string) {
  return DATE_PATTERN.test(value);
}

export function stableTodo(todo: TodoItem): TodoItem {
  const remindAt = typeof todo.remindAt === "number" && Number.isFinite(todo.remindAt)
    ? todo.remindAt
    : undefined;
  return {
    id: todo.id,
    title: todo.title,
    completed: Boolean(todo.completed),
    ...(typeof todo.carriedFrom?.id === "string" && typeof todo.carriedFrom.date === "string"
      ? { carriedFrom: { id: todo.carriedFrom.id, date: todo.carriedFrom.date } } : {}),
    ...(remindAt !== undefined ? { remindAt } : {}),
    createdAt: typeof todo.createdAt === "number" && Number.isFinite(todo.createdAt)
      ? todo.createdAt
      : 0,
  };
}

export function stableScheduled(todo: ScheduledTodo): ScheduledTodo {
  const remindAt = typeof todo.remindAt === "number" && Number.isFinite(todo.remindAt)
    ? todo.remindAt
    : undefined;
  return {
    id: todo.id,
    title: todo.title,
    date: todo.date,
    ...(remindAt !== undefined ? { remindAt } : {}),
    createdAt: typeof todo.createdAt === "number" && Number.isFinite(todo.createdAt)
      ? todo.createdAt
      : 0,
  };
}

export function sortScheduledList(todos: ScheduledTodo[]) {
  return [...todos].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
}

export function sortStrings(values: Iterable<string>) {
  return [...new Set(values)].sort();
}

function stableDay(day: SyncDay): SyncDay {
  return { todos: day.todos.map(stableTodo), dailyNote: day.dailyNote };
}

export function canonicalRemoved(removed: SyncRemoved): SyncRemoved {
  const days: Record<string, string[]> = {};
  for (const date of Object.keys(removed.days).sort()) {
    const ids = sortStrings(removed.days[date]);
    if (ids.length > 0) days[date] = ids;
  }
  return { days, scheduled: sortStrings(removed.scheduled) };
}

export function canonicalSnapshot(snapshot: TodoSyncSnapshot): TodoSyncSnapshot {
  const days: Record<string, SyncDay> = {};
  for (const date of Object.keys(snapshot.days).sort()) {
    days[date] = stableDay(snapshot.days[date]);
  }
  return {
    v: snapshot.plugins ? 2 : TODO_SYNC_VERSION,
    ...(snapshot.plugins ? { plugins: snapshot.plugins } : {}),
    days,
    scheduledTodos: sortScheduledList(snapshot.scheduledTodos.map(stableScheduled)),
    removed: canonicalRemoved(snapshot.removed),
  };
}

export function emptyRemoved(): SyncRemoved {
  return { days: {}, scheduled: [] };
}

export function emptySnapshot(): TodoSyncSnapshot {
  return { v: TODO_SYNC_VERSION, days: {}, scheduledTodos: [], removed: emptyRemoved() };
}

export function snapshotsEqual(left: TodoSyncSnapshot, right: TodoSyncSnapshot) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTodo(value: unknown): TodoItem | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || typeof value.title !== "string") {
    return null;
  }
  const remindAt = typeof value.remindAt === "number" && Number.isFinite(value.remindAt)
    ? value.remindAt
    : undefined;
  return {
    id: value.id,
    title: value.title,
    completed: Boolean(value.completed),
    ...(isRecord(value.carriedFrom) && typeof value.carriedFrom.id === "string" && typeof value.carriedFrom.date === "string"
      ? { carriedFrom: { id: value.carriedFrom.id, date: value.carriedFrom.date } } : {}),
    ...(remindAt !== undefined ? { remindAt } : {}),
    createdAt: typeof value.createdAt === "number" && Number.isFinite(value.createdAt)
      ? value.createdAt
      : 0,
  };
}

function parseScheduled(value: unknown): ScheduledTodo | null {
  if (
    !isRecord(value)
    || typeof value.id !== "string"
    || !value.id
    || typeof value.title !== "string"
    || typeof value.date !== "string"
    || !isSyncDate(value.date)
  ) {
    return null;
  }
  const remindAt = typeof value.remindAt === "number" && Number.isFinite(value.remindAt)
    ? value.remindAt
    : undefined;
  return {
    id: value.id,
    title: value.title,
    date: value.date,
    ...(remindAt !== undefined ? { remindAt } : {}),
    createdAt: typeof value.createdAt === "number" && Number.isFinite(value.createdAt)
      ? value.createdAt
      : 0,
  };
}

function parseRemoved(value: unknown): SyncRemoved {
  if (!isRecord(value) || !isRecord(value.days) || !Array.isArray(value.scheduled)) {
    throw new Error("todo-sync:response");
  }
  const days: Record<string, string[]> = {};
  for (const [date, ids] of Object.entries(value.days)) {
    if (!isSyncDate(date) || !Array.isArray(ids) || !ids.every((id) => typeof id === "string" && id)) {
      throw new Error("todo-sync:response");
    }
    days[date] = ids as string[];
  }
  if (!value.scheduled.every((id) => typeof id === "string" && id)) {
    throw new Error("todo-sync:response");
  }
  return { days, scheduled: value.scheduled as string[] };
}

/** Validates a remote snapshot; an unknown newer schema stops sync instead of being trimmed. */
export function parseRemoteSnapshot(value: unknown): TodoSyncSnapshot {
  if (!isRecord(value)) throw new Error("todo-sync:response");
  if (value.v !== TODO_SYNC_VERSION && !(value.v === 2 && isRecord(value.plugins))) {
    if (typeof value.v === "number") throw new Error("todo-sync:version");
    throw new Error("todo-sync:response");
  }
  if (!isRecord(value.days) || !Array.isArray(value.scheduledTodos)) {
    throw new Error("todo-sync:response");
  }
  const days: Record<string, SyncDay> = {};
  for (const [date, day] of Object.entries(value.days)) {
    if (!isSyncDate(date) || !isRecord(day) || !Array.isArray(day.todos) || typeof day.dailyNote !== "string") {
      throw new Error("todo-sync:response");
    }
    const todos: TodoItem[] = [];
    for (const todoValue of day.todos) {
      const todo = parseTodo(todoValue);
      if (!todo) throw new Error("todo-sync:response");
      todos.push(todo);
    }
    days[date] = { todos, dailyNote: day.dailyNote };
  }
  const scheduledTodos: ScheduledTodo[] = [];
  for (const item of value.scheduledTodos) {
    const todo = parseScheduled(item);
    if (!todo) throw new Error("todo-sync:response");
    scheduledTodos.push(todo);
  }
  if (value.v === 1 && value.plugins !== undefined) throw new Error("todo-sync:version");
  return canonicalSnapshot({
    v: value.v,
    ...(value.v === 2 ? { plugins: parsePluginSnapshot(value.plugins) } : {}),
    days,
    scheduledTodos,
    removed: parseRemoved(value.removed),
  });
}

export function parseFutureDays(value: unknown): FutureDays {
  if (!isRecord(value)) return {};
  const result: FutureDays = {};
  for (const [date, day] of Object.entries(value)) {
    if (!isSyncDate(date) || !isRecord(day) || !Array.isArray(day.todos) || typeof day.dailyNote !== "string") {
      continue;
    }
    const todos = day.todos.map(parseTodo).filter((todo): todo is TodoItem => todo !== null);
    result[date] = { todos, dailyNote: day.dailyNote };
  }
  return result;
}
