import {
  saveDailyNote,
  saveScheduledTodos,
  saveTodoArchives,
  saveTodos,
} from "../todos/storage.ts";
import type { SnapshotTargets } from "./applySnapshot.ts";
import { saveSyncFutureDays } from "./storage.ts";

/**
 * Persists remote targets to the existing localStorage keys before React state
 * updates. The sync engine only records the baseline after this returns true;
 * any failed write leaves the pending recovery log in place.
 */
export function persistSnapshotTargets(targets: SnapshotTargets): boolean {
  const results = [
    saveTodos(targets.todos),
    saveDailyNote(targets.dailyNote),
    saveTodoArchives(targets.archives),
    saveScheduledTodos(targets.scheduledTodos),
    saveSyncFutureDays(targets.futureDays),
  ];
  return results.every(Boolean);
}
