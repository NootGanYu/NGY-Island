import type { SyncFieldConflict } from "./conflicts.ts";
import { mergeSnapshots } from "./merge.ts";
import {
  canonicalSnapshot,
  emptySnapshot,
  parseRemoteSnapshot,
  snapshotsEqual,
  type TodoSyncSnapshot,
} from "./types.ts";

export type SyncFetchResult = {
  changed: boolean;
  revision: number;
  updatedAt: number | null;
  data: unknown | null;
};

export type SyncPushResult = {
  status: "saved" | "conflict";
  revision: number;
  updatedAt: number | null;
  data?: unknown;
};

export type SyncTransport = {
  fetch: (sinceRevision: number) => Promise<SyncFetchResult>;
  push: (baseRevision: number, data: TodoSyncSnapshot) => Promise<SyncPushResult>;
};

export type SyncBaseline = {
  accountKey: string;
  revision: number;
  snapshot: TodoSyncSnapshot;
};

export type SyncPending = {
  accountKey: string;
  snapshot: TodoSyncSnapshot;
};

export type SyncEngineDeps = {
  accountKey: string;
  transport: SyncTransport;
  buildLocal: (base: TodoSyncSnapshot | null) => TodoSyncSnapshot;
  apply: (snapshot: TodoSyncSnapshot) => Promise<boolean>;
  applyPlugins?: (
    target: NonNullable<TodoSyncSnapshot["plugins"]>,
    expected: NonNullable<TodoSyncSnapshot["plugins"]>,
  ) => Promise<"saved" | "retry">;
  loadBaseline: () => SyncBaseline | null;
  saveBaseline: (baseline: SyncBaseline) => boolean;
  loadPending: () => SyncPending | null;
  savePending: (pending: SyncPending) => boolean;
  clearPending: () => void;
  saveConflicts?: (conflicts: SyncFieldConflict[]) => boolean;
  isEditing?: () => boolean;
  isCancelled?: () => boolean;
  maxPushAttempts?: number;
};

export type SyncRunResult =
  | { status: "synced"; revision: number; conflicted: boolean }
  | { status: "unchanged"; revision: number; conflicted: boolean }
  | { status: "deferred" }
  | { status: "error"; errorCode: string };

function errorCodeOf(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : "";
  return message.startsWith("todo-sync:") ? message : "todo-sync:response";
}

type FinalizeResult =
  | { kind: "done"; applied: boolean; conflicted: boolean }
  | { kind: "deferred" }
  | { kind: "error"; errorCode: string };

function cancelledResult(): FinalizeResult {
  return { kind: "error", errorCode: "todo-sync:cancelled" };
}

function cancelledRun(): SyncRunResult {
  return { status: "error", errorCode: "todo-sync:cancelled" };
}

async function finalizeLocal(
  deps: SyncEngineDeps,
  baseSnapshot: TodoSyncSnapshot | null,
  capturedLocal: TodoSyncSnapshot,
  serverSnapshot: TodoSyncSnapshot,
  revision: number,
  conflicted: boolean,
  collectedConflicts: SyncFieldConflict[],
): Promise<FinalizeResult> {
  const latestLocal = deps.buildLocal(baseSnapshot);
  let target = serverSnapshot;
  let nextConflicted = conflicted;
  const allConflicts = [...collectedConflicts];
  const preferRemote = Boolean(deps.saveConflicts);
  if (!snapshotsEqual(latestLocal, capturedLocal)) {
    // The server result already incorporates capturedLocal. Compare against it so
    // even a deletion during the first upload is recognized as a new local edit.
    const followUp = mergeSnapshots(
      capturedLocal.plugins ? capturedLocal : baseSnapshot,
      latestLocal,
      serverSnapshot,
      true,
      { preferRemoteOnFieldConflict: preferRemote },
    );
    target = followUp.snapshot;
    nextConflicted = nextConflicted || followUp.conflicted;
    if (followUp.conflicts.length) allConflicts.push(...followUp.conflicts);
  }
  let applied = false;
  if (!snapshotsEqual(target, latestLocal)) {
    if (deps.isCancelled?.()) return cancelledResult();
    if (target.plugins) {
      if (!deps.applyPlugins || !latestLocal.plugins) throw new Error("todo-sync:version");
      if (JSON.stringify(target.plugins) !== JSON.stringify(latestLocal.plugins)) {
        const outcome = await deps.applyPlugins(target.plugins, latestLocal.plugins);
        if (deps.isCancelled?.()) return cancelledResult();
        if (outcome === "retry") return { kind: "deferred" };
        applied = true;
      }
    }
    // Only the multi-key todo write needs a recovery log. Re-merge plugin data after
    // interruptions so a stale pending copy cannot overwrite newer local edits.
    const todoOnly = (snapshot: TodoSyncSnapshot) => canonicalSnapshot({ ...snapshot, plugins: undefined });
    if (target.plugins && !snapshotsEqual(todoOnly(latestLocal), todoOnly(deps.buildLocal(baseSnapshot)))) {
      return { kind: "deferred" };
    }
    if (!snapshotsEqual(todoOnly(target), todoOnly(latestLocal))) {
      if (deps.isEditing?.()) return { kind: "deferred" };
      if (!deps.savePending({ accountKey: deps.accountKey, snapshot: todoOnly(target) })) {
        return { kind: "error", errorCode: "todo-sync:storage" };
      }
      const stored = await deps.apply(todoOnly(target));
      if (deps.isCancelled?.()) return cancelledResult();
      if (!stored) return { kind: "error", errorCode: "todo-sync:storage" };
      applied = true;
    }
  }
  if (deps.isCancelled?.()) return cancelledResult();
  // Persist local conflict candidates BEFORE advancing baseline so user choice is never lost.
  if (allConflicts.length > 0 && deps.saveConflicts && !deps.saveConflicts(allConflicts)) {
    return { kind: "error", errorCode: "todo-sync:storage" };
  }
  if (!deps.saveBaseline({
    accountKey: deps.accountKey,
    revision,
    snapshot: serverSnapshot,
  })) {
    return { kind: "error", errorCode: "todo-sync:storage" };
  }
  deps.clearPending();
  return { kind: "done", applied, conflicted: nextConflicted };
}

/** Runs one serialized sync pass: fetch, three-way merge, optional push with conflict retries. */
export async function runTodoSync(deps: SyncEngineDeps): Promise<SyncRunResult> {
  const maxAttempts = Math.max(1, deps.maxPushAttempts ?? 3);
  const cancelled = () => Boolean(deps.isCancelled?.());
  try {
    if (cancelled()) return cancelledRun();
    const pending = deps.loadPending();
    if (pending) {
      if (pending.accountKey === deps.accountKey) {
        if (deps.isEditing?.()) return { status: "deferred" };
        const stored = await deps.apply(pending.snapshot);
        if (cancelled()) return cancelledRun();
        if (!stored) return { status: "error", errorCode: "todo-sync:storage" };
      }
      deps.clearPending();
    }
    const loaded = deps.loadBaseline();
    const baseline = loaded && loaded.accountKey === deps.accountKey ? loaded : null;
    const baseSnapshot = baseline?.snapshot ?? null;
    const knownRevision = baseline?.revision ?? 0;
    const fetched = await deps.transport.fetch(knownRevision);
    if (cancelled()) return cancelledRun();
    let remoteSnapshot: TodoSyncSnapshot;
    let revision: number;
    let remoteChanged = false;
    if (fetched.changed) {
      if (fetched.data == null) throw new Error("todo-sync:response");
      remoteSnapshot = parseRemoteSnapshot(fetched.data);
      revision = fetched.revision;
      remoteChanged = true;
    } else {
      if (fetched.revision !== knownRevision) throw new Error("todo-sync:response");
      remoteSnapshot = baseSnapshot ?? emptySnapshot();
      revision = fetched.revision;
    }
    let conflicted = false;
    const collectedConflicts: SyncFieldConflict[] = [];
    const preferRemote = Boolean(deps.saveConflicts);
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (cancelled()) return cancelledRun();
      const localSnapshot = deps.buildLocal(baseSnapshot);
      const merged = mergeSnapshots(baseSnapshot, localSnapshot, remoteSnapshot, true, {
        preferRemoteOnFieldConflict: preferRemote,
      });
      conflicted = conflicted || merged.conflicted;
      if (merged.conflicts.length) collectedConflicts.push(...merged.conflicts);
      const mergedSnapshot = merged.snapshot;
      if (snapshotsEqual(mergedSnapshot, remoteSnapshot)) {
        const finalized = await finalizeLocal(
          deps,
          baseSnapshot,
          localSnapshot,
          mergedSnapshot,
          revision,
          conflicted,
          collectedConflicts,
        );
        if (finalized.kind === "deferred") return { status: "deferred" };
        if (finalized.kind === "error") return { status: "error", errorCode: finalized.errorCode };
        const changed = remoteChanged
          || finalized.applied
          || !snapshotsEqual(localSnapshot, mergedSnapshot);
        return {
          status: changed ? "synced" : "unchanged",
          revision,
          conflicted: finalized.conflicted,
        };
      }
      const pushed = await deps.transport.push(revision, mergedSnapshot);
      if (cancelled()) return cancelledRun();
      if (pushed.status === "saved") {
        const finalized = await finalizeLocal(
          deps,
          baseSnapshot,
          localSnapshot,
          mergedSnapshot,
          pushed.revision,
          conflicted,
          collectedConflicts,
        );
        if (finalized.kind === "deferred") return { status: "deferred" };
        if (finalized.kind === "error") return { status: "error", errorCode: finalized.errorCode };
        return {
          status: "synced",
          revision: pushed.revision,
          conflicted: finalized.conflicted,
        };
      }
      revision = pushed.revision;
      remoteSnapshot = pushed.data == null
        ? emptySnapshot()
        : parseRemoteSnapshot(pushed.data);
      remoteChanged = true;
    }
    return { status: "error", errorCode: "todo-sync:conflict" };
  } catch (error) {
    return { status: "error", errorCode: errorCodeOf(error) };
  }
}
