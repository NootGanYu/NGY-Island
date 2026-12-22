import { localParts } from "./date";
import { sumLedgerCents } from "./money";
import type { LedgerRecord, LedgerResponse, MobileOperation, TodoItem, TodosResponse } from "./types";

// Derive the UI from the last complete response plus unsent operations.
// Never write optimistic rows back into the server snapshot or its validator.
export function pendingMonth(snapshot: LedgerResponse, zone: string, queue: MobileOperation[]) {
  if (!snapshot.month || !queue.some(op => op.entity === "ledgerRecord")) return snapshot;
  const byId = new Map((snapshot.records || []).map(record => [record.id, record]));
  for (const op of queue) {
    if (op.entity !== "ledgerRecord") continue;
    if (op.action === "delete") byId.delete(op.id);
    else if (op.action === "create" || byId.has(op.id)) {
      byId.set(op.id, { ...byId.get(op.id), ...op.changes, id: op.id } as LedgerRecord);
    }
  }
  const month = snapshot.month;
  const records = [...byId.values()].filter(row => localParts(zone, row.occurredAt).date.startsWith(month));
  const { expenseCents, incomeCents, netCents } = sumLedgerCents(records);
  return {
    ...snapshot, records, totalCount: records.length, expenseCents, incomeCents,
    balanceCents: netCents, daily: undefined,
  };
}

export function pendingTasks(snapshot: TodosResponse, other: TodosResponse | null, today: string,
  queue: MobileOperation[]): TodosResponse {
  if (snapshot.view !== "today" && snapshot.view !== "scheduled") return snapshot;
  if (!queue.some(op => op.entity === "todo" || op.entity === "scheduledTodo")) return snapshot;
  const byId = new Map<string, TodoItem>();
  for (const scope of [other, snapshot]) {
    if (!scope || (scope.today || scope.date) !== today) continue;
    for (const t of scope.items || []) {
      byId.set(t.id, { ...t, date: t.date || today, completed: "completed" in t && t.completed });
    }
  }
  for (const op of queue) {
    if (op.entity !== "todo" && op.entity !== "scheduledTodo") continue;
    if (op.entity === "todo" && op.date !== today) continue;
    const original = byId.get(op.id);
    if (op.action === "delete") byId.delete(op.id);
    else if (original || op.action === "create") {
      byId.set(op.id, {
        id: op.id, title: "", date: op.date, createdAt: op.createdAt, completed: false,
        ...original, ...op.changes,
      });
    }
  }
  const items = [...byId.values()].filter(t => snapshot.view === "today" ? t.date === today : t.date && t.date > today);
  return { ...snapshot, items };
}
