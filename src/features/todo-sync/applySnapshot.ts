import { getTodoSignature } from "../todos/markdown.ts";
import type { ScheduledTodo, TodoArchive, TodoItem } from "../todos/types.ts";
import {
  stableScheduled,
  stableTodo,
  type FutureDays,
  type SyncDay,
  type TodoSyncSnapshot,
} from "./types.ts";

/** A carried-over day or a synced future day, merged by stable todo id. */
export function mergeCarriedWithFuture(carried: TodoItem[], future: SyncDay | undefined) {
  if (!future) return { todos: carried, dailyNote: "" };
  const futureIds = new Set(future.todos.map((todo) => todo.id));
  return {
    todos: [
      ...carried.filter((todo) => !futureIds.has(todo.id)),
      ...future.todos.map((todo) => stableTodo({ ...todo })),
    ],
    dailyNote: future.dailyNote,
  };
}

export type SnapshotTargets = {
  todos: TodoItem[];
  dailyNote: string;
  archives: TodoArchive[];
  futureDays: FutureDays;
  scheduledTodos: ScheduledTodo[];
  currentChanged: boolean;
};

/** Converts a merged snapshot back into the local todo state while keeping local-only archives metadata. */
export function snapshotTargets(
  snapshot: TodoSyncSnapshot,
  currentDate: string,
  currentTodos: TodoItem[],
  currentNote: string,
  currentArchives: TodoArchive[],
): SnapshotTargets {
  const currentDay = snapshot.days[currentDate] ?? { todos: [], dailyNote: "" };
  const todos = currentDay.todos.map((todo) => stableTodo({ ...todo }));
  const currentChanged = getTodoSignature(currentDate, currentTodos, currentNote)
    !== getTodoSignature(currentDate, todos, currentDay.dailyNote);
  const existing = new Map(currentArchives.map((archive) => [archive.date, archive]));
  const archives: TodoArchive[] = [];
  for (const [date, day] of Object.entries(snapshot.days)) {
    if (date >= currentDate) continue;
    if (day.todos.length === 0 && !day.dailyNote.trim()) continue;
    const prior = existing.get(date);
    archives.push({
      date,
      todos: day.todos.map((todo) => stableTodo({ ...todo })),
      dailyNote: day.dailyNote,
      savedAt: prior?.savedAt ?? 0,
      savedToDisk: prior?.savedToDisk ?? false,
      ...(prior?.filePath ? { filePath: prior.filePath } : {}),
    });
  }
  const currentArchive = existing.get(currentDate);
  if (currentArchive) {
    archives.push({
      ...currentArchive,
      savedToDisk: currentChanged ? false : currentArchive.savedToDisk,
    });
  }
  archives.sort((left, right) => right.date.localeCompare(left.date));
  const futureDays: FutureDays = {};
  for (const [date, day] of Object.entries(snapshot.days)) {
    if (date <= currentDate) continue;
    futureDays[date] = {
      todos: day.todos.map((todo) => stableTodo({ ...todo })),
      dailyNote: day.dailyNote,
    };
  }
  return {
    todos,
    dailyNote: currentDay.dailyNote,
    archives,
    futureDays,
    scheduledTodos: snapshot.scheduledTodos.map((todo) => stableScheduled({ ...todo })),
    currentChanged,
  };
}
