import { readCache, writeCache } from "./cache";
import { generateClientId } from "./date";
import type { ConflictItem, MobileOperation } from "./types";

const QUEUE_CACHE = "pending_ops";
const CONFLICTS_CACHE = "conflicts";

export function loadPendingOps(): MobileOperation[] {
  const list = readCache<MobileOperation[]>(QUEUE_CACHE);
  return Array.isArray(list) ? list : [];
}

export function savePendingOps(ops: MobileOperation[]): void {
  writeCache(QUEUE_CACHE, ops);
}

/**
 * Ensures parent `project` creations always precede child `projectItem` ops
 * referencing the same `projectId`, while preserving FIFO order otherwise.
 */
export function orderPendingOps(ops: MobileOperation[]): MobileOperation[] {
  const indexed = ops.map((op, index) => ({ op, index }));
  const projectCreateIds = new Set(
    ops
      .filter((op) => op.entity === "project" && op.action === "create")
      .map((op) => op.id),
  );

  function priorityOf(op: MobileOperation): number {
    if (op.entity === "project" && op.action === "create") return 0;
    if (op.entity === "projectItem") {
      const pid = op.projectId
        || (typeof op.changes?.projectId === "string" ? op.changes.projectId : "");
      if (pid && projectCreateIds.has(pid)) return 2;
    }
    return 1;
  }

  return indexed
    .sort((a, b) => {
      const pa = priorityOf(a.op);
      const pb = priorityOf(b.op);
      if (pa !== pb) return pa - pb;
      if (a.op.createdAt !== b.op.createdAt) return a.op.createdAt - b.op.createdAt;
      return a.index - b.index;
    })
    .map((entry) => entry.op);
}

export function enqueueOperation(
  input: Omit<MobileOperation, "operationId" | "createdAt"> & {
    operationId?: string;
    createdAt?: number;
  },
): MobileOperation {
  const op: MobileOperation = {
    ...input,
    operationId: input.operationId || generateClientId("op"),
    createdAt: input.createdAt ?? Date.now(),
  };
  const next = orderPendingOps([...loadPendingOps(), op]);
  savePendingOps(next);
  return op;
}

export function removePendingOp(operationId: string): MobileOperation[] {
  const next = loadPendingOps().filter((op) => op.operationId !== operationId);
  savePendingOps(next);
  return next;
}

export function loadConflicts(): ConflictItem[] {
  const list = readCache<ConflictItem[]>(CONFLICTS_CACHE);
  return Array.isArray(list) ? list : [];
}

export function saveConflicts(items: ConflictItem[]): void {
  writeCache(CONFLICTS_CACHE, items);
}

export function pushConflict(item: ConflictItem): ConflictItem[] {
  const existing = loadConflicts().filter(
    (c) => c.operation.operationId !== item.operation.operationId,
  );
  const next = [item, ...existing];
  saveConflicts(next);
  return next;
}

export function dismissConflict(operationId: string): ConflictItem[] {
  const next = loadConflicts().filter((c) => c.operation.operationId !== operationId);
  saveConflicts(next);
  return next;
}
