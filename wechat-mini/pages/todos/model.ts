import { generateClientId, localParts, longDate, timestamp } from "../../services/date";
import { edits } from "../../services/editor";
import type { MobileOperation, ScheduledTodo, TodoItem, TodosResponse } from "../../services/types";

export type View = "today" | "scheduled" | "history";
export type Row = TodoItem & { date: string; time: string; readOnly: boolean };
export type Group = { name: string; rows: Row[] };
export const tabs = [
  { id: "today", label: "今日" }, { id: "scheduled", label: "已安排" }, { id: "history", label: "历史" },
];

export function todoGroups(data: TodosResponse, zone: string, today: string, yesterday?: TodosResponse) {
  const groups: Group[] = [];
  const rows = (items: (TodoItem | ScheduledTodo)[], date: string, readOnly = false) =>
    items.map(t => ({
      ...t, date: t.date || date, readOnly,
      completed: "completed" in t && t.completed, time: t.remindAt ? localParts(zone, t.remindAt).time : "",
    }));
  const add = (name: string, entries: Row[]) => {
    if (entries.length) groups.push({ name, rows: entries });
  };
  let total = 0;
  let done = 0;
  if (data.view === "today") {
    const items = rows(data.items || [], today);
    total = items.length;
    done = items.filter(t => t.completed).length;
    add("待完成", items.filter(t => !t.completed));
    add("已完成", items.filter(t => t.completed));
    if (yesterday?.date) add("昨日未完成", rows(yesterday.items || [], yesterday.date, true));
  } else if (data.view === "scheduled") {
    const dates = new Map<string, Row[]>();
    for (const item of rows(data.items || [], today)) {
      if (item.date <= today) continue;
      if (!dates.has(item.date)) dates.set(item.date, []);
      dates.get(item.date)!.push(item);
    }
    for (const date of [...dates.keys()].sort()) add(longDate(date), dates.get(date)!);
  } else {
    for (const day of data.days || []) add(longDate(day.date), rows(day.todos, day.date, true));
  }
  return {
    groups, done, total, progress: Math.round(100 * done / (total || 1)),
    today, dateLabel: longDate(today).replace(" ", " · "), next: data.nextCursor ?? null,
  };
}

export function todoEdit(editing: Row | null, today: string, zone: string, title: string, date: string, time: string)
  : Omit<MobileOperation, "createdAt" | "operationId"> | null {
  if (editing?.readOnly || (editing && editing.date < today) || date < today || !title.trim()) return null;
  const scheduled = (editing?.date || date) > today;
  const remindAt = time ? (editing?.time === time && editing.date === date
    ? editing.remindAt : timestamp(zone, date, time)) : null;
  const op = {
    entity: scheduled ? "scheduledTodo" as const : "todo" as const,
    id: editing?.id || generateClientId(scheduled ? "sched" : "todo"),
    date: scheduled ? undefined : today, label: title.trim(),
  };
  if (!editing) return {
    ...op, action: "create",
    changes: { title: op.label, ...(scheduled ? { date } : {}), ...(remindAt ? { remindAt } : {}) },
  };
  const { base, changes } = edits({ ...editing, remindAt: editing.remindAt ?? null },
    { title: op.label, date, remindAt });
  // Today's records live under a date key, without a date field of their own.
  if (!scheduled && "date" in changes) base.date = null;
  if (!Object.keys(changes).length) return null;
  return { ...op, action: "update", base, changes };
}
