import { readJson, readString, removeItem, writeJson, writeString } from "../../lib/storage.ts";
import {
  parseFutureDays,
  parseRemoteSnapshot,
  type FutureDays,
  type TodoSyncSnapshot,
  type TodoSyncState,
} from "./types.ts";
import type { SyncBaseline, SyncPending } from "./syncEngine.ts";

export const TODO_SYNC_SETTING_KEY = "fly-island-todo-sync";
export const TODO_SYNC_SETTING_CHANGED_EVENT = "fly-island-todo-sync-changed";
export const TODO_SYNC_STATE_KEY = "fly-island-todo-sync-state";
export const TODO_SYNC_STATE_CHANGED_EVENT = "fly-island-todo-sync-state-changed";
export const TODO_SYNC_BASELINE_KEY = "fly-island-todo-sync-baseline";
export const TODO_SYNC_PENDING_KEY = "fly-island-todo-sync-pending";
export const TODO_SYNC_FUTURE_KEY = "fly-island-todo-sync-future";
export const TODO_SYNC_TOMBSTONES_KEY = "fly-island-todo-sync-tombstones";
export const TODO_SYNC_REQUEST_KEY = "fly-island-todo-sync-request";
export const TODO_SYNC_REQUEST_EVENT = "fly-island-todo-sync-requested";
export const TODO_SYNC_SESSION_KEY = "fly-island-todo-sync-session";
export const TODO_SYNC_SESSION_EVENT = "fly-island-todo-sync-session-changed";

export const EMPTY_SYNC_STATE: TodoSyncState = {
  status: "idle",
  lastSyncedAt: null,
  errorCode: null,
};

export function accountKeyFor(serverUrl: string, userId: number) {
  return `${serverUrl}#${userId}`;
}

export function loadTodoSyncEnabled() {
  return readString(TODO_SYNC_SETTING_KEY) === "true";
}

export function saveTodoSyncEnabled(enabled: boolean) {
  const saved = writeString(TODO_SYNC_SETTING_KEY, String(enabled));
  if (saved) window.dispatchEvent(new Event(TODO_SYNC_SETTING_CHANGED_EVENT));
  return saved;
}

export function loadTodoSyncState(): TodoSyncState {
  const raw = readJson(TODO_SYNC_STATE_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_SYNC_STATE };
  const record = raw as Record<string, unknown>;
  const status = record.status === "syncing" || record.status === "error" ? record.status : "idle";
  return {
    status,
    lastSyncedAt: typeof record.lastSyncedAt === "number" ? record.lastSyncedAt : null,
    errorCode: typeof record.errorCode === "string" ? record.errorCode : null,
    ...(record.conflicted === true ? { conflicted: true } : {}),
  };
}

export function saveTodoSyncState(state: TodoSyncState) {
  const saved = writeJson(TODO_SYNC_STATE_KEY, state);
  if (saved) window.dispatchEvent(new Event(TODO_SYNC_STATE_CHANGED_EVENT));
  return saved;
}

function parseBaseline(value: unknown): SyncBaseline | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.accountKey !== "string" || typeof record.revision !== "number") return null;
  try {
    return {
      accountKey: record.accountKey,
      revision: Math.max(0, Math.trunc(record.revision)),
      snapshot: parseRemoteSnapshot(record.snapshot),
    };
  } catch {
    return null;
  }
}

export function loadSyncBaseline() {
  return parseBaseline(readJson(TODO_SYNC_BASELINE_KEY));
}

export function saveSyncBaseline(baseline: SyncBaseline) {
  return writeJson(TODO_SYNC_BASELINE_KEY, baseline);
}

export function clearSyncBaseline() {
  return removeItem(TODO_SYNC_BASELINE_KEY);
}

function parsePending(value: unknown): SyncPending | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.accountKey !== "string") return null;
  try {
    return { accountKey: record.accountKey, snapshot: parseRemoteSnapshot(record.snapshot) };
  } catch {
    return null;
  }
}

export function loadSyncPending() {
  return parsePending(readJson(TODO_SYNC_PENDING_KEY));
}

export function saveSyncPending(pending: SyncPending) {
  return writeJson(TODO_SYNC_PENDING_KEY, pending);
}

export function clearSyncPending() {
  return removeItem(TODO_SYNC_PENDING_KEY);
}

export function saveSyncFutureDays(days: FutureDays) {
  const empty = Object.keys(days).length === 0;
  const saved = empty ? removeItem(TODO_SYNC_FUTURE_KEY) : writeJson(TODO_SYNC_FUTURE_KEY, days);
  if (saved) window.dispatchEvent(new Event("fly-island-todo-sync-future-changed"));
  return saved;
}

export function loadSyncFutureDays(): FutureDays {
  return parseFutureDays(readJson(TODO_SYNC_FUTURE_KEY));
}

/** Explicit scheduled-todo tombstones recorded on this device (due migration and deletion). */
export function loadScheduledTombstones(): string[] {
  const raw = readJson(TODO_SYNC_TOMBSTONES_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === "string" && id.length > 0);
}

export function addScheduledTombstones(ids: string[]) {
  if (ids.length === 0) return true;
  const merged = [...new Set([...loadScheduledTombstones(), ...ids])].sort();
  return writeJson(TODO_SYNC_TOMBSTONES_KEY, merged);
}

export function requestTodoSyncNow() {
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  writeString(TODO_SYNC_REQUEST_KEY, nonce);
  window.dispatchEvent(new Event(TODO_SYNC_REQUEST_EVENT));
}

export function signalTodoSyncSessionChanged() {
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  writeString(TODO_SYNC_SESSION_KEY, nonce);
  window.dispatchEvent(new Event(TODO_SYNC_SESSION_EVENT));
}

export type { TodoSyncSnapshot };
