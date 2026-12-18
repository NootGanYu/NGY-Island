import { useEffect, useState, useSyncExternalStore } from "react";
import { useNativePlugins } from "../plugins";
import {
  addCategory,
  addRecord,
  deleteCategory,
  deleteRecord,
  localDateKey,
  renameCategory,
  updateRecord,
} from "./model.ts";
import {
  BOOKKEEPING_STORAGE_KEY,
  createDefaultBookkeepingState,
  loadBookkeepingState,
  saveBookkeepingState,
} from "./storage.ts";
import type {
  BookkeepingMutationResult,
  BookkeepingRecord,
  BookkeepingState,
  RecordDraft,
  RecordKind,
} from "./types.ts";

let current: BookkeepingState | null = null;
const listeners = new Set<() => void>();

function snapshot(): BookkeepingState {
  current ??= loadBookkeepingState();
  return current;
}

function reread() {
  const next = loadBookkeepingState();
  if (current && JSON.stringify(current) === JSON.stringify(next)) return;
  current = next;
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key === BOOKKEEPING_STORAGE_KEY) reread();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", reread);
    document.documentElement.addEventListener("pointerenter", reread);
    reread();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", reread);
      document.documentElement.removeEventListener("pointerenter", reread);
    }
  };
}

function persist(next: BookkeepingState): boolean {
  if (!saveBookkeepingState(next)) return false;
  current = next;
  listeners.forEach((listener) => listener());
  return true;
}

const DISABLED_STATE: BookkeepingState = createDefaultBookkeepingState();
const noSubscription = () => () => {};
const disabledSnapshot = () => DISABLED_STATE;

/** Reactive bookkeeping state with cross-window sync and local-day refresh while enabled. */
export function useBookkeeping() {
  const installed = useNativePlugins().bookkeeping;
  const state = useSyncExternalStore(
    installed ? subscribe : noSubscription,
    installed ? snapshot : disabledSnapshot,
    installed ? snapshot : disabledSnapshot,
  );
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!installed) return;
    const refreshClock = () => {
      const next = new Date();
      setNow((prev) => (localDateKey(prev.getTime()) === localDateKey(next.getTime()) ? prev : next));
    };
    window.addEventListener("focus", refreshClock);
    document.addEventListener("visibilitychange", refreshClock);
    document.documentElement.addEventListener("pointerenter", refreshClock);
    return () => {
      window.removeEventListener("focus", refreshClock);
      document.removeEventListener("visibilitychange", refreshClock);
      document.documentElement.removeEventListener("pointerenter", refreshClock);
    };
  }, [installed]);

  useEffect(() => {
    if (!installed) return;
    let timeout: number | undefined;
    const scheduleNextMidnight = () => {
      const currentTime = new Date();
      const nextMidnight = new Date(currentTime);
      nextMidnight.setHours(24, 0, 0, 0);
      const delay = Math.max(1_000, nextMidnight.getTime() - currentTime.getTime() + 100);
      timeout = window.setTimeout(() => {
        setNow((prev) => {
          const next = new Date();
          return localDateKey(prev.getTime()) === localDateKey(next.getTime()) ? prev : next;
        });
        scheduleNextMidnight();
      }, delay);
    };
    scheduleNextMidnight();
    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [installed]);

  return { installed, state, now };
}

export function addBookkeepingRecord(draft: RecordDraft): BookkeepingMutationResult<BookkeepingRecord> {
  const result = addRecord(snapshot(), draft, Date.now());
  if (!result.ok) return result;
  if (!persist(result.state)) return { ok: false, error: "saveFailed" };
  return result;
}

export function updateBookkeepingRecord(id: string, draft: RecordDraft): BookkeepingMutationResult<BookkeepingRecord> {
  const result = updateRecord(snapshot(), id, draft);
  if (!result.ok) return result;
  if (!persist(result.state)) return { ok: false, error: "saveFailed" };
  return result;
}

export function deleteBookkeepingRecord(id: string): BookkeepingMutationResult {
  const result = deleteRecord(snapshot(), id);
  if (!result.ok) return result;
  if (!persist(result.state)) return { ok: false, error: "saveFailed" };
  return result;
}

export function addBookkeepingCategory(kind: RecordKind, name: string): BookkeepingMutationResult {
  const result = addCategory(snapshot(), kind, name);
  if (!result.ok) return result;
  if (!persist(result.state)) return { ok: false, error: "saveFailed" };
  return result;
}

export function renameBookkeepingCategory(
  kind: RecordKind,
  oldName: string,
  newName: string,
): BookkeepingMutationResult {
  const result = renameCategory(snapshot(), kind, oldName, newName);
  if (!result.ok) return result;
  if (!persist(result.state)) return { ok: false, error: "saveFailed" };
  return result;
}

export function deleteBookkeepingCategory(kind: RecordKind, name: string): BookkeepingMutationResult {
  const result = deleteCategory(snapshot(), kind, name);
  if (!result.ok) return result;
  if (!persist(result.state)) return { ok: false, error: "saveFailed" };
  return result;
}

export function setBookkeepingShowInCollapsed(showInCollapsed: boolean): BookkeepingMutationResult {
  const next: BookkeepingState = { ...snapshot(), showInCollapsed };
  if (!persist(next)) return { ok: false, error: "saveFailed" };
  return { ok: true, state: next };
}
