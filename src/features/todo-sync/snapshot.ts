import type { ScheduledTodo, TodoArchive, TodoItem } from "../todos/types.ts";
import { withoutUpdateTodo } from "../todos/updateTodo.ts";
import {
  canonicalRemoved,
  canonicalSnapshot,
  sortScheduledList,
  stableScheduled,
  stableTodo,
  type FutureDays,
  type SyncDay,
  type SyncRemoved,
  type TodoSyncSnapshot,
} from "./types.ts";

export type LocalSnapshotInput = {
  currentDate: string;
  todos: TodoItem[];
  dailyNote: string;
  archives: TodoArchive[];
  futureDays: FutureDays;
  scheduledTodos: ScheduledTodo[];
  /** Local tombstones from due migration or scheduled deletion. */
  scheduledTombstones?: string[];
  /** Last synced baseline; supplies prior tombstones and detects local deletions. */
  base: TodoSyncSnapshot | null;
};

/** Builds the canonical snapshot sent to the server from the device's local state. */
export function buildLocalSnapshot(input: LocalSnapshotInput): TodoSyncSnapshot {
  const removed: SyncRemoved = { days: {}, scheduled: [] };
  const addRemoved = (date: string, ids: Iterable<string>) => {
    const bucket = removed.days[date] ?? [];
    bucket.push(...ids);
    removed.days[date] = bucket;
  };
  if (input.base) {
    for (const [date, ids] of Object.entries(input.base.removed.days)) addRemoved(date, ids);
    removed.scheduled.push(...input.base.removed.scheduled);
  }
  if (input.scheduledTombstones) removed.scheduled.push(...input.scheduledTombstones);

  const days: Record<string, SyncDay> = {};
  for (const archive of input.archives) {
    if (!archive.date) continue;
    days[archive.date] = {
      todos: withoutUpdateTodo(archive.todos).map(stableTodo),
      dailyNote: archive.dailyNote ?? "",
    };
  }
  for (const [date, day] of Object.entries(input.futureDays)) {
    if (date === input.currentDate) continue;
    days[date] = { todos: day.todos.map(stableTodo), dailyNote: day.dailyNote };
  }
  days[input.currentDate] = {
    todos: withoutUpdateTodo(input.todos).map(stableTodo),
    dailyNote: input.dailyNote ?? "",
  };
  const scheduled = input.scheduledTodos.map(stableScheduled);
  // A scheduled todo that already moved into a day keeps its id; tombstone it
  // even without a baseline so another device cannot resurrect it as scheduled.
  const dayTodoIds = new Set<string>();
  for (const day of Object.values(days)) {
    for (const todo of day.todos) dayTodoIds.add(todo.id);
  }
  for (const todo of scheduled) {
    if (dayTodoIds.has(todo.id)) removed.scheduled.push(todo.id);
  }

  if (input.base) {
    for (const [date, baseDay] of Object.entries(input.base.days)) {
      const currentIds = new Set((days[date]?.todos ?? []).map((todo) => todo.id));
      for (const todo of baseDay.todos) {
        if (!currentIds.has(todo.id)) addRemoved(date, [todo.id]);
      }
    }
    const currentScheduledIds = new Set(scheduled.map((todo) => todo.id));
    for (const todo of input.base.scheduledTodos) {
      if (!currentScheduledIds.has(todo.id)) removed.scheduled.push(todo.id);
    }
  }

  const normalizedRemoved = canonicalRemoved(removed);
  for (const [date, ids] of Object.entries(normalizedRemoved.days)) {
    const day = days[date];
    if (!day) continue;
    const tombstones = new Set(ids);
    days[date] = { ...day, todos: day.todos.filter((todo) => !tombstones.has(todo.id)) };
  }
  const scheduledTombstones = new Set(normalizedRemoved.scheduled);
  const scheduledTodos = sortScheduledList(
    scheduled.filter((todo) => !scheduledTombstones.has(todo.id)),
  );
  return canonicalSnapshot({
    v: 1,
    days,
    scheduledTodos,
    removed: normalizedRemoved,
  });
}
