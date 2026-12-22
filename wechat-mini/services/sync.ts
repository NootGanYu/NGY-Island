import { ApiError, submitOperation } from "./api";
import { loadSession } from "./cache";
import { FOREGROUND_POLL_MS } from "./config";
import {
  dismissConflict,
  enqueueOperation,
  loadConflicts,
  loadPendingOps,
  orderPendingOps,
  pushConflict,
  removePendingOp,
} from "./queue";
import type { ConflictItem, FieldConflictDetail, MobileOperation, SyncBadgeState } from "./types";

export type SyncSnapshotState = {
  badge: SyncBadgeState;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: number | null;
};

type Listener = (state: SyncSnapshotState) => void;

const listeners = new Map<Listener, (() => Promise<void>) | undefined>();
let draining = false;
let online = true;
let lastSyncedAt: number | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let networkBound = false;

export function getSyncState(): SyncSnapshotState {
  const pendingCount = loadPendingOps().length;
  const conflictCount = loadConflicts().length;
  let badge: SyncBadgeState = "synced";
  if (conflictCount > 0) badge = "conflict";
  else if (!online) badge = "offline";
  else if (draining) badge = "syncing";
  else if (pendingCount > 0) badge = "pending";
  return { badge, pendingCount, conflictCount, lastSyncedAt };
}

function notify(): void {
  const state = getSyncState();
  for (const fn of listeners.keys()) {
    try {
      fn(state);
    } catch {
      // Ignore individual subscriber errors.
    }
  }
}

export function reportRefresh(success: boolean) {
  online = success;
  if (success) lastSyncedAt = Date.now();
  notify();
}

export function subscribeSyncState(fn: Listener, refresh?: () => Promise<void>): () => void {
  listeners.set(fn, refresh);
  fn(getSyncState());
  return () => {
    listeners.delete(fn);
  };
}

export async function drainQueue(): Promise<{
  flushed: number;
  conflicted: boolean;
  offline: boolean;
}> {
  if (draining || !loadSession()) {
    return { flushed: 0, conflicted: false, offline: !online };
  }
  const ordered = orderPendingOps(loadPendingOps());
  if (!ordered.length) return { flushed: 0, conflicted: false, offline: false };
  draining = true;
  notify();

  let flushed = 0;
  let conflicted = false;
  let hitOffline = false;

  try {
    for (const op of ordered) {
      try {
        await submitOperation(op);
        removePendingOp(op.operationId);
        flushed += 1;
        online = true;
        lastSyncedAt = Date.now();
      } catch (err) {
        if (err instanceof ApiError && err.statusCode === 409) {
          removePendingOp(op.operationId);
          const details: FieldConflictDetail[] = (err.conflicts || []).map((c) => ({
            field: c.field,
            client: op.changes ? op.changes[c.field] : undefined,
            server: c.serverValue !== undefined ? c.serverValue : c.server,
          }));
          pushConflict({
            operation: op,
            reason: err.code === "deleted" ? "deleted" : "field_conflict",
            revision: err.revision ?? 0,
            conflicts: details,
          });
          conflicted = true;
          continue;
        }
        if (err instanceof ApiError && err.statusCode === 0) {
          online = false;
          hitOffline = true;
          break;
        }
        if (err instanceof ApiError && err.statusCode === 401) {
          break;
        }
        break;
      }
    }
  } finally {
    draining = false;
    notify();
  }
  return { flushed, conflicted, offline: hitOffline };
}

export async function queueAndSync(
  input: Omit<MobileOperation, "operationId" | "createdAt">,
): Promise<{ queued: MobileOperation; conflicted: boolean; offline: boolean } | null> {
  const queued = enqueueOperation(input);
  if (!loadPendingOps().some(op => op.operationId === queued.operationId)) {
    wx.showToast({ title: "未能保存，请检查本机存储空间", icon: "none" });
    return null;
  }
  notify();
  const result = await drainQueue();
  return { queued, conflicted: result.conflicted, offline: result.offline };
}

export async function resolveConflict(
  item: ConflictItem,
  choice: "client" | "server",
): Promise<void> {
  dismissConflict(item.operation.operationId);
  if (choice === "client" && item.reason === "field_conflict") {
    const nextBase: Record<string, unknown> = { ...(item.operation.base || {}) };
    for (const c of item.conflicts) {
      nextBase[c.field] = c.server;
    }
    enqueueOperation({
      entity: item.operation.entity,
      action: item.operation.action,
      id: item.operation.id,
      date: item.operation.date,
      projectId: item.operation.projectId,
      base: nextBase,
      changes: item.operation.changes,
      label: item.operation.label,
    });
    notify();
    await drainQueue();
    return;
  }
  notify();
}

async function pollVisiblePage() {
  if (!loadSession() || draining) return;
  const result = await drainQueue();
  if (pollTimer === null || !loadSession() || result.offline || loadPendingOps().length) return;
  for (const refresh of listeners.values()) {
    if (refresh) await refresh();
  }
}

export function startForegroundSync(): void {
  if (!networkBound) {
    networkBound = true;
    try {
      wx.getNetworkType({
        success(res) {
          online = res.networkType !== "none";
          notify();
        },
      });
      wx.onNetworkStatusChange((res) => {
        online = res.isConnected;
        notify();
        if (online) void drainQueue();
      });
    } catch {
      // Non-wx test environment.
    }
  }
  if (loadSession()) {
    void drainQueue();
  }
  if (pollTimer === null) {
    pollTimer = setInterval(() => void pollVisiblePage(), FOREGROUND_POLL_MS);
  }
}

export function stopForegroundSync(): void {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}
