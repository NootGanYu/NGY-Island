import { isDateString, sortScheduledTodos } from "./schedule.ts";
import type { ScheduledTodo, TodoItem } from "./types";
import { withoutUpdateTodo } from "./updateTodo.ts";

export type AgentRow = TodoItem & { date: string };
export type Notebook = { date: string; todos: TodoItem[]; scheduled: ScheduledTodo[] };

export function snapshot({ date, todos, scheduled }: Notebook): AgentRow[] {
  return [
    ...withoutUpdateTodo(todos).map(({ id, title, createdAt, completed, remindAt }) =>
      ({ id, title, createdAt, completed, date, remindAt })),
    ...scheduled.map(({ id, title, createdAt, date, remindAt }) =>
      ({ id, title, createdAt, completed: false, date, remindAt })),
  ];
}

export function readRows(raw: unknown): AgentRow[] {
  if (!Array.isArray(raw)) throw new Error("Missing todo snapshot");
  const ids = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row.id !== "string" || !row.id || ids.has(row.id) || !isDateString(row.date)
      || typeof row.title !== "string" || !row.title.trim() || typeof row.completed !== "boolean"
      || !Number.isFinite(row.createdAt) || (row.remindAt !== undefined && !Number.isSafeInteger(row.remindAt))) {
      throw new Error("Invalid todo snapshot");
    }
    ids.add(row.id);
  }
  return raw;
}

export function fromSnapshot(rows: AgentRow[], notebook: Notebook): Notebook {
  const todos = notebook.todos.filter(item => item.kind === "update");
  const scheduled: ScheduledTodo[] = [];
  for (const { id, title, createdAt, completed, date, remindAt } of rows) {
    if (date > notebook.date) scheduled.push({ id, title, createdAt, date, remindAt });
    else todos.push({ id, title, createdAt, completed, remindAt });
  }
  return { date: notebook.date, todos, scheduled: sortScheduledTodos(scheduled) };
}
