import { readJson, removeItem, writeJson } from "../../lib/storage.ts";
import {
  isManualQuotaSource, readManualResetsForMutation, updateManualResets, type ManualQuotaSource,
} from "../agent-status/index.ts";
import { BOOKKEEPING_STORAGE_KEY, normalizeBookkeepingState } from "../bookkeeping/data/index.ts";
import { PROJECTS_STORAGE_KEY, normalizeProjectsState } from "../projects/data/index.ts";
import {
  loadScheduledTodos,
  loadTodoArchives,
  loadTodos,
  saveScheduledTodos,
  saveTodoArchives,
  saveTodos,
} from "../todos/storage.ts";
import { loadSyncFutureDays, requestTodoSyncNow, saveSyncFutureDays } from "./storage.ts";

export type SyncConflictEntity =
  | "manualReset"
  | "ledgerRecord"
  | "todo"
  | "scheduledTodo"
  | "project"
  | "projectItem";

export type SyncFieldConflict = {
  id: string;
  entity: SyncConflictEntity;
  recordId: string;
  source?: ManualQuotaSource;
  date?: string;
  label: string;
  field: string;
  baseValue: unknown;
  localValue: unknown;
  remoteValue: unknown;
  detectedAt: number;
};

type StoredConflicts = {
  accountKey: string;
  items: SyncFieldConflict[];
};

export const TODO_SYNC_CONFLICTS_KEY = "fly-island-todo-sync-conflicts";
export const TODO_SYNC_CONFLICTS_CHANGED_EVENT = "fly-island-todo-sync-conflicts-changed";

export function makeConflictId(
  entity: SyncConflictEntity,
  recordId: string,
  field: string,
  scope?: string,
) {
  return scope ? `${entity}:${scope}:${recordId}:${field}` : `${entity}:${recordId}:${field}`;
}

function isConflictItem(value: unknown): value is SyncFieldConflict {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string"
    && typeof item.entity === "string"
    && (item.entity !== "manualReset" || (typeof item.source === "string" && isManualQuotaSource(item.source)
      && (item.field === "alias" || item.field === "resetsAt" || item.field === "note")))
    && typeof item.recordId === "string"
    && typeof item.label === "string"
    && typeof item.field === "string"
    && typeof item.detectedAt === "number";
}

function readStoredConflicts(): StoredConflicts | null {
  const raw = readJson(TODO_SYNC_CONFLICTS_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.accountKey !== "string" || !Array.isArray(record.items)) return null;
  return {
    accountKey: record.accountKey,
    items: record.items.filter(isConflictItem),
  };
}

export function loadSyncConflicts(accountKey: string): SyncFieldConflict[] {
  const stored = readStoredConflicts();
  if (!stored || stored.accountKey !== accountKey) return [];
  return stored.items;
}

export function saveSyncConflicts(accountKey: string, items: SyncFieldConflict[]): boolean {
  const deduped = new Map<string, SyncFieldConflict>();
  for (const item of items) {
    deduped.set(item.id, item);
  }
  const next = [...deduped.values()].sort((a, b) => b.detectedAt - a.detectedAt);
  const ok = next.length === 0
    ? removeItem(TODO_SYNC_CONFLICTS_KEY)
    : writeJson(TODO_SYNC_CONFLICTS_KEY, { accountKey, items: next });
  if (ok && typeof window !== "undefined") {
    window.dispatchEvent(new Event(TODO_SYNC_CONFLICTS_CHANGED_EVENT));
  }
  return ok;
}

export function mergeSyncConflicts(accountKey: string, incoming: SyncFieldConflict[]): boolean {
  if (incoming.length === 0) return true;
  const existing = loadSyncConflicts(accountKey);
  return saveSyncConflicts(accountKey, [...existing, ...incoming]);
}

export function removeSyncConflict(accountKey: string, conflictId: string): boolean {
  const remaining = loadSyncConflicts(accountKey).filter((item) => item.id !== conflictId);
  return saveSyncConflicts(accountKey, remaining);
}

export function clearSyncConflicts(): boolean {
  const ok = removeItem(TODO_SYNC_CONFLICTS_KEY);
  if (ok && typeof window !== "undefined") {
    window.dispatchEvent(new Event(TODO_SYNC_CONFLICTS_CHANGED_EVENT));
  }
  return ok;
}

function patchObjectField<T extends Record<string, unknown>>(
  target: T,
  field: string,
  value: unknown,
): T {
  const next = { ...target };
  if (value === undefined) {
    delete next[field];
  } else {
    (next as Record<string, unknown>)[field] = value;
  }
  return next;
}

/**
 * Applies a user's conflict resolution choice for a single field.
 * - "remote": cloud value is already in local storage; simply dismiss the conflict.
 * - "local": re-applies the preserved local candidate value to local storage and triggers a sync.
 */
export function resolveSyncConflict(
  accountKey: string,
  conflict: SyncFieldConflict,
  choice: "local" | "remote",
): boolean {
  if (choice === "remote") {
    return removeSyncConflict(accountKey, conflict.id);
  }
  let applied = false;
  if (conflict.entity === "manualReset") {
    const { source, field, localValue } = conflict;
    if (!source || !isManualQuotaSource(source) || !["alias", "resetsAt", "note"].includes(field)) return false;
    const all = readManualResetsForMutation();
    if (!all) return false;
    const current = all[source]?.find((record) => record.id === conflict.recordId);
    applied = !current || Boolean(updateManualResets(source, {
      kind: "edit", original: current, record: patchObjectField(current, field, localValue),
    }));
  } else if (conflict.entity === "ledgerRecord") {
    const raw = readJson(BOOKKEEPING_STORAGE_KEY);
    const state = normalizeBookkeepingState(raw);
    const idx = state.records.findIndex((r) => r.id === conflict.recordId);
    if (idx >= 0) {
      const updated = patchObjectField(
        state.records[idx] as unknown as Record<string, unknown>,
        conflict.field,
        conflict.localValue,
      );
      const nextRecords = [...state.records];
      nextRecords[idx] = updated as unknown as (typeof state.records)[number];
      applied = writeJson(
        BOOKKEEPING_STORAGE_KEY,
        normalizeBookkeepingState({ ...state, records: nextRecords }),
      );
    } else {
      applied = true;
    }
  } else if (conflict.entity === "project" || conflict.entity === "projectItem") {
    const raw = readJson(PROJECTS_STORAGE_KEY);
    const state = normalizeProjectsState(raw);
    const now = Date.now();
    if (conflict.entity === "project") {
      const idx = state.projects.findIndex((p) => p.id === conflict.recordId);
      if (idx >= 0) {
        const updated = patchObjectField(
          state.projects[idx] as unknown as Record<string, unknown>,
          conflict.field,
          conflict.localValue,
        );
        updated.updatedAt = now;
        const nextProjects = [...state.projects];
        nextProjects[idx] = updated as unknown as (typeof state.projects)[number];
        applied = writeJson(
          PROJECTS_STORAGE_KEY,
          normalizeProjectsState({ ...state, projects: nextProjects }),
        );
      } else {
        applied = true;
      }
    } else {
      const idx = state.items.findIndex((it) => it.id === conflict.recordId);
      if (idx >= 0) {
        const updated = patchObjectField(
          state.items[idx] as unknown as Record<string, unknown>,
          conflict.field,
          conflict.localValue,
        );
        updated.updatedAt = now;
        const nextItems = [...state.items];
        nextItems[idx] = updated as unknown as (typeof state.items)[number];
        applied = writeJson(
          PROJECTS_STORAGE_KEY,
          normalizeProjectsState({ ...state, items: nextItems }),
        );
      } else {
        applied = true;
      }
    }
  } else if (conflict.entity === "scheduledTodo") {
    const scheduled = loadScheduledTodos();
    const idx = scheduled.findIndex((t) => t.id === conflict.recordId);
    if (idx >= 0) {
      const next = [...scheduled];
      next[idx] = patchObjectField(
        scheduled[idx] as unknown as Record<string, unknown>,
        conflict.field,
        conflict.localValue,
      ) as unknown as (typeof scheduled)[number];
      applied = saveScheduledTodos(next);
    } else {
      applied = true;
    }
  } else if (conflict.entity === "todo") {
    const todayTodos = loadTodos();
    const todayIdx = todayTodos.findIndex((t) => t.id === conflict.recordId);
    if (todayIdx >= 0) {
      const next = [...todayTodos];
      next[todayIdx] = patchObjectField(
        todayTodos[todayIdx] as unknown as Record<string, unknown>,
        conflict.field,
        conflict.localValue,
      ) as unknown as (typeof todayTodos)[number];
      applied = saveTodos(next);
    } else {
      const archives = loadTodoArchives();
      let foundInArchives = false;
      const nextArchives = archives.map((arch) => {
        if (conflict.date && arch.date !== conflict.date) return arch;
        const idx = arch.todos.findIndex((t) => t.id === conflict.recordId);
        if (idx < 0) return arch;
        foundInArchives = true;
        const todos = [...arch.todos];
        todos[idx] = patchObjectField(
          todos[idx] as unknown as Record<string, unknown>,
          conflict.field,
          conflict.localValue,
        ) as unknown as (typeof todos)[number];
        return { ...arch, todos };
      });
      if (foundInArchives) {
        applied = saveTodoArchives(nextArchives);
      } else if (conflict.date) {
        const future = loadSyncFutureDays();
        const day = future[conflict.date];
        if (day) {
          const idx = day.todos.findIndex((t) => t.id === conflict.recordId);
          if (idx >= 0) {
            const todos = [...day.todos];
            todos[idx] = patchObjectField(
              todos[idx] as unknown as Record<string, unknown>,
              conflict.field,
              conflict.localValue,
            ) as unknown as (typeof todos)[number];
            applied = saveSyncFutureDays({ ...future, [conflict.date]: { ...day, todos } });
          } else {
            applied = true;
          }
        } else {
          applied = true;
        }
      } else {
        applied = true;
      }
    }
  }

  if (!applied) return false;
  removeSyncConflict(accountKey, conflict.id);
  if (typeof window !== "undefined") {
    requestTodoSyncNow();
  }
  return true;
}
