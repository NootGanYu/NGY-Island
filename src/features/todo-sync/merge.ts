import { mergePluginSnapshots } from "../sync/data/index.ts";
import type { ScheduledTodo, TodoItem } from "../todos/types.ts";
import { makeConflictId, type SyncConflictEntity, type SyncFieldConflict } from "./conflicts.ts";
import {
  canonicalRemoved,
  canonicalSnapshot,
  sortScheduledList,
  stableScheduled,
  stableTodo,
  type SyncDay,
  type SyncRemoved,
  type TodoSyncSnapshot,
} from "./types.ts";

type MergeValue<T> = { value: T | null; conflicted: boolean };
type FieldResult<T> = { value: T; conflict: boolean };

function optionalRemindAt(todo: { remindAt?: number }) {
  return typeof todo.remindAt === "number" && Number.isFinite(todo.remindAt)
    ? todo.remindAt
    : undefined;
}

function mergeField<T>(base: T, local: T, remote: T, preferLocal: boolean): FieldResult<T> {
  const localChanged = local !== base;
  const remoteChanged = remote !== base;
  if (localChanged && remoteChanged) {
    if (local === remote) return { value: local, conflict: false };
    return { value: preferLocal ? local : remote, conflict: true };
  }
  if (localChanged) return { value: local, conflict: false };
  return { value: remote, conflict: false };
}

function mergeAddedField<T>(local: T, remote: T, preferLocal: boolean): FieldResult<T> {
  if (local === remote) return { value: local, conflict: false };
  return { value: preferLocal ? local : remote, conflict: true };
}

function todoChanged(todo: TodoItem, base: TodoItem) {
  return todo.title !== base.title
    || todo.completed !== base.completed
    || optionalRemindAt(todo) !== optionalRemindAt(base);
}

function scheduledChanged(todo: ScheduledTodo, base: ScheduledTodo) {
  return todo.title !== base.title
    || todo.date !== base.date
    || optionalRemindAt(todo) !== optionalRemindAt(base);
}

function pushConflict(
  list: SyncFieldConflict[], entity: SyncConflictEntity, recordId: string, label: string,
  field: string, baseValue: unknown, localValue: unknown, remoteValue: unknown,
  detectedAt: number, date?: string,
) {
  if (localValue === remoteValue) return;
  if (baseValue !== undefined && (localValue === baseValue || remoteValue === baseValue)) return;
  list.push({
    id: makeConflictId(entity, recordId, field, date),
    entity, recordId, ...(date ? { date } : {}), label, field,
    baseValue, localValue, remoteValue, detectedAt,
  });
}

function buildTodo(id: string, title: string | null, completed: boolean, remindAt: number | undefined, createdAt: number, carriedFrom?: TodoItem["carriedFrom"]): TodoItem {
  return stableTodo({ id, carriedFrom, title: title ?? "", completed, ...(remindAt !== undefined ? { remindAt } : {}), createdAt });
}

function mergeTodo(
  base: TodoItem | undefined,
  local: TodoItem | undefined,
  remote: TodoItem | undefined,
  preferLocal: boolean,
): MergeValue<TodoItem> {
  if (base && (!local || !remote)) {
    const survivor = local ?? remote;
    return { value: null, conflicted: Boolean(survivor && todoChanged(survivor, base)) };
  }
  if (!local && !remote) return { value: null, conflicted: false };
  if (!local || !remote) return { value: local ?? remote ?? null, conflicted: false };
  if (base) {
    const title = mergeField(base.title, local.title, remote.title, preferLocal);
    const completed = mergeField(base.completed, local.completed, remote.completed, preferLocal);
    const remindAt = mergeField(
      optionalRemindAt(base),
      optionalRemindAt(local),
      optionalRemindAt(remote),
      preferLocal,
    );
    const createdAt = local.createdAt === base.createdAt
      ? remote.createdAt
      : remote.createdAt === base.createdAt
        ? local.createdAt
        : local.createdAt === remote.createdAt
          ? local.createdAt
          : preferLocal ? local.createdAt : remote.createdAt;
    return {
      value: buildTodo(base.id, title.value, completed.value, remindAt.value, createdAt, base.carriedFrom ?? local.carriedFrom ?? remote.carriedFrom),
      conflicted: title.conflict || completed.conflict || remindAt.conflict,
    };
  }
  const title = mergeAddedField(local.title, remote.title, preferLocal);
  const completed = mergeAddedField(local.completed, remote.completed, preferLocal);
  const remindAt = mergeAddedField(optionalRemindAt(local), optionalRemindAt(remote), preferLocal);
  return {
    value: buildTodo(
      local.id,
      title.value,
      completed.value,
      remindAt.value,
      preferLocal ? local.createdAt : remote.createdAt,
      local.carriedFrom ?? remote.carriedFrom,
    ),
    conflicted: title.conflict || completed.conflict || remindAt.conflict,
  };
}

function mergeScheduled(
  base: ScheduledTodo | undefined,
  local: ScheduledTodo | undefined,
  remote: ScheduledTodo | undefined,
  preferLocal: boolean,
): MergeValue<ScheduledTodo> {
  if (base && (!local || !remote)) {
    const survivor = local ?? remote;
    return { value: null, conflicted: Boolean(survivor && scheduledChanged(survivor, base)) };
  }
  if (!local && !remote) return { value: null, conflicted: false };
  if (!local || !remote) return { value: local ?? remote ?? null, conflicted: false };
  const title = base
    ? mergeField(base.title, local.title, remote.title, preferLocal)
    : mergeAddedField(local.title, remote.title, preferLocal);
  const date = base
    ? mergeField(base.date, local.date, remote.date, preferLocal)
    : mergeAddedField(local.date, remote.date, preferLocal);
  const remindAt = base
    ? mergeField(optionalRemindAt(base), optionalRemindAt(local), optionalRemindAt(remote), preferLocal)
    : mergeAddedField(optionalRemindAt(local), optionalRemindAt(remote), preferLocal);
  const createdAt = base
    ? local.createdAt === base.createdAt
      ? remote.createdAt
      : remote.createdAt === base.createdAt
        ? local.createdAt
        : preferLocal ? local.createdAt : remote.createdAt
    : preferLocal ? local.createdAt : remote.createdAt;
  return {
    value: stableScheduled({
      id: local.id,
      title: title.value,
      date: date.value,
      ...(remindAt.value !== undefined ? { remindAt: remindAt.value } : {}),
      createdAt,
    }),
    conflicted: title.conflict || date.conflict || remindAt.conflict,
  };
}

function isEmptyDay(day: SyncDay | undefined) {
  return Boolean(day && day.todos.length === 0 && !day.dailyNote.trim());
}

function tombstoneMap(sources: Array<SyncRemoved | undefined>) {
  const days = new Map<string, Set<string>>();
  const scheduled = new Set<string>();
  const addDay = (date: string, ids: Iterable<string>) => {
    const bucket = days.get(date) ?? new Set<string>();
    for (const id of ids) bucket.add(id);
    days.set(date, bucket);
  };
  for (const source of sources) {
    if (!source) continue;
    for (const [date, ids] of Object.entries(source.days)) addDay(date, ids);
    for (const id of source.scheduled) scheduled.add(id);
  }
  return { days, scheduled, addDay, addScheduled: (id: string) => scheduled.add(id) };
}

function orderTodos(
  merged: Map<string, TodoItem>,
  baseOrder: string[],
  localOrder: string[],
  remoteOrder: string[],
  preferLocal: boolean,
) {
  const localSet = new Set(localOrder);
  const remoteSet = new Set(remoteOrder);
  const common = baseOrder.filter((id) => localSet.has(id) && remoteSet.has(id) && merged.has(id));
  const localCommon = localOrder.filter((id) => common.includes(id));
  const remoteCommon = remoteOrder.filter((id) => common.includes(id));
  const localReordered = common.join("\n") !== localCommon.join("\n");
  const remoteReordered = common.join("\n") !== remoteCommon.join("\n");
  const conflicted = localReordered && remoteReordered && localCommon.join("\n") !== remoteCommon.join("\n");
  let primary = preferLocal ? localOrder : remoteOrder;
  let secondary = preferLocal ? remoteOrder : localOrder;
  if (localReordered && (!remoteReordered || preferLocal)) {
    primary = localOrder;
    secondary = remoteOrder;
  } else if (remoteReordered && (!localReordered || !preferLocal)) {
    primary = remoteOrder;
    secondary = localOrder;
  }
  const ordered: TodoItem[] = [];
  const seen = new Set<string>();
  for (const order of [primary, secondary, baseOrder]) {
    for (const id of order) {
      if (seen.has(id)) continue;
      const todo = merged.get(id);
      if (!todo) continue;
      seen.add(id);
      ordered.push(todo);
    }
  }
  for (const id of [...merged.keys()].sort()) {
    if (seen.has(id)) continue;
    const todo = merged.get(id);
    if (todo) ordered.push(todo);
  }
  return { ordered, conflicted };
}

export type SnapshotMergeResult = {
  snapshot: TodoSyncSnapshot;
  conflicted: boolean;
  conflicts: SyncFieldConflict[];
};

export type MergeSnapshotsOptions = {
  preferRemoteOnFieldConflict?: boolean;
};

export function mergeSnapshots(
  base: TodoSyncSnapshot | null,
  local: TodoSyncSnapshot,
  remote: TodoSyncSnapshot,
  preferLocal = true,
  options?: MergeSnapshotsOptions,
): SnapshotMergeResult {
  let conflicted = false;
  const conflicts: SyncFieldConflict[] = [];
  const preferRemote = Boolean(options?.preferRemoteOnFieldConflict);
  const fieldPreferLocal = preferRemote ? false : preferLocal;
  const detectedAt = Date.now();
  const tombstones = tombstoneMap([base?.removed, local.removed, remote.removed]);
  const baseDays = base?.days ?? {};

  for (const [date, baseDay] of Object.entries(baseDays)) {
    const localIds = new Set((local.days[date]?.todos ?? []).map((todo) => todo.id));
    const remoteIds = new Set((remote.days[date]?.todos ?? []).map((todo) => todo.id));
    for (const todo of baseDay.todos) {
      if (!localIds.has(todo.id) || !remoteIds.has(todo.id)) tombstones.addDay(date, [todo.id]);
    }
  }
  const localScheduledIds = new Set(local.scheduledTodos.map((todo) => todo.id));
  const remoteScheduledIds = new Set(remote.scheduledTodos.map((todo) => todo.id));
  for (const todo of base?.scheduledTodos ?? []) {
    if (!localScheduledIds.has(todo.id) || !remoteScheduledIds.has(todo.id)) {
      tombstones.addScheduled(todo.id);
    }
  }

  const dates = [...new Set([
    ...Object.keys(baseDays),
    ...Object.keys(local.days),
    ...Object.keys(remote.days),
  ])].sort();
  const days: Record<string, SyncDay> = {};
  for (const date of dates) {
    const baseDay = baseDays[date] ?? { todos: [], dailyNote: "" };
    const localDay = local.days[date] ?? { todos: [], dailyNote: "" };
    const remoteDay = remote.days[date] ?? { todos: [], dailyNote: "" };
    const removedForDay = tombstones.days.get(date) ?? new Set<string>();
    const baseMap = new Map(baseDay.todos.map((todo) => [todo.id, todo]));
    const localMap = new Map(localDay.todos.map((todo) => [todo.id, todo]));
    const remoteMap = new Map(remoteDay.todos.map((todo) => [todo.id, todo]));
    const mergedTodos = new Map<string, TodoItem>();
    const ids = [...new Set([
      ...baseDay.todos.map((todo) => todo.id),
      ...localDay.todos.map((todo) => todo.id),
      ...remoteDay.todos.map((todo) => todo.id),
    ])];
    for (const id of ids) {
      const baseTodo = baseMap.get(id);
      const localTodo = localMap.get(id);
      const remoteTodo = remoteMap.get(id);
      if (removedForDay.has(id) || tombstones.days.get(date)?.has(id)) {
        const localEdit = Boolean(baseTodo && localTodo && todoChanged(localTodo, baseTodo));
        const remoteEdit = Boolean(baseTodo && remoteTodo && todoChanged(remoteTodo, baseTodo));
        if (localEdit || remoteEdit) conflicted = true;
        continue;
      }
      const result = mergeTodo(baseTodo, localTodo, remoteTodo, fieldPreferLocal);
      if (result.conflicted) {
        conflicted = true;
        if (localTodo && remoteTodo) {
          const label = remoteTodo.title || localTodo.title;
          pushConflict(conflicts, "todo", id, label, "title", baseTodo?.title, localTodo.title, remoteTodo.title, detectedAt, date);
          pushConflict(conflicts, "todo", id, label, "completed", baseTodo?.completed, localTodo.completed, remoteTodo.completed, detectedAt, date);
          pushConflict(conflicts, "todo", id, label, "remindAt", baseTodo ? optionalRemindAt(baseTodo) : undefined, optionalRemindAt(localTodo), optionalRemindAt(remoteTodo), detectedAt, date);
        }
      }
      if (result.value) {
        mergedTodos.set(id, result.value);
      } else if (baseTodo) {
        tombstones.addDay(date, [id]);
      }
    }
    const ordering = orderTodos(
      mergedTodos,
      baseDay.todos.map((todo) => todo.id),
      localDay.todos.map((todo) => todo.id),
      remoteDay.todos.map((todo) => todo.id),
      preferLocal,
    );
    if (ordering.conflicted) conflicted = true;
    const note = mergeField(baseDay.dailyNote, localDay.dailyNote, remoteDay.dailyNote, preferLocal);
    if (note.conflict) conflicted = true;
    days[date] = { todos: ordering.ordered, dailyNote: note.value };
  }

  const baseScheduledMap = new Map((base?.scheduledTodos ?? []).map((todo) => [todo.id, todo]));
  const localScheduledMap = new Map(local.scheduledTodos.map((todo) => [todo.id, todo]));
  const remoteScheduledMap = new Map(remote.scheduledTodos.map((todo) => [todo.id, todo]));
  const mergedScheduled: ScheduledTodo[] = [];
  const scheduledIds = [...new Set([
    ...baseScheduledMap.keys(),
    ...localScheduledMap.keys(),
    ...remoteScheduledMap.keys(),
  ])];
  for (const id of scheduledIds) {
    const baseTodo = baseScheduledMap.get(id);
    const localTodo = localScheduledMap.get(id);
    const remoteTodo = remoteScheduledMap.get(id);
    if (tombstones.scheduled.has(id)) {
      const localEdit = Boolean(baseTodo && localTodo && scheduledChanged(localTodo, baseTodo));
      const remoteEdit = Boolean(baseTodo && remoteTodo && scheduledChanged(remoteTodo, baseTodo));
      if (localEdit || remoteEdit) conflicted = true;
      continue;
    }
    const result = mergeScheduled(baseTodo, localTodo, remoteTodo, fieldPreferLocal);
    if (result.conflicted) {
      conflicted = true;
      if (localTodo && remoteTodo) {
        const label = remoteTodo.title || localTodo.title;
        pushConflict(conflicts, "scheduledTodo", id, label, "title", baseTodo?.title, localTodo.title, remoteTodo.title, detectedAt);
        pushConflict(conflicts, "scheduledTodo", id, label, "date", baseTodo?.date, localTodo.date, remoteTodo.date, detectedAt);
        pushConflict(conflicts, "scheduledTodo", id, label, "remindAt", baseTodo ? optionalRemindAt(baseTodo) : undefined, optionalRemindAt(localTodo), optionalRemindAt(remoteTodo), detectedAt);
      }
    }
    if (result.value) {
      mergedScheduled.push(result.value);
    } else if (baseTodo) {
      tombstones.addScheduled(id);
    }
  }

  const removed: SyncRemoved = { days: {}, scheduled: [] };
  for (const [date, ids] of tombstones.days) removed.days[date] = [...ids];
  removed.scheduled = [...tombstones.scheduled];
  const canonical = canonicalRemoved(removed);
  const filteredDays: Record<string, SyncDay> = {};
  for (const [date, day] of Object.entries(days)) {
    const dead = new Set(canonical.days[date] ?? []);
    const todos = day.todos.filter((todo) => !dead.has(todo.id));
    if (todos.length === 0 && !day.dailyNote.trim()
      && !isEmptyDay(local.days[date]) && !isEmptyDay(remote.days[date])) {
      continue;
    }
    filteredDays[date] = { todos, dailyNote: day.dailyNote };
  }
  const deadScheduled = new Set(canonical.scheduled);
  if (!local.plugins && (remote.plugins || base?.plugins)) throw new Error("todo-sync:version");
  const plugins = local.plugins
    ? mergePluginSnapshots(base?.plugins, local.plugins, remote.plugins, { preferRemoteOnFieldConflict: preferRemote })
    : undefined;
  if (plugins?.conflicted) conflicted = true;
  if (plugins?.conflicts.length) conflicts.push(...plugins.conflicts);
  return {
    snapshot: canonicalSnapshot({
      v: plugins ? 2 : 1,
      ...(plugins ? { plugins: plugins.data } : {}),
      days: filteredDays,
      scheduledTodos: sortScheduledList(mergedScheduled.filter((todo) => !deadScheduled.has(todo.id))),
      removed: canonical,
    }),
    conflicted,
    conflicts,
  };
}
