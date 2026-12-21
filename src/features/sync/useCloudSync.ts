import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { clearLastSavedSignature, notebookIsEditing, type ScheduledTodo, type TodoArchive, type TodoItem } from "../todos";
import { useNativePlugins, loadNativePluginStates } from "../plugins";
import { pluginStore, pluginSyncAllowed, SYNC_INPUT_KEYS } from "./storage.ts";
import {
  todoSyncFetch, todoSyncPush, todoSyncStatus, type TodoSyncSessionInfo,
  buildLocalSnapshot, canonicalSnapshot, snapshotTargets, persistSnapshotTargets,
  runTodoSync, type SyncTransport, type FutureDays, type TodoSyncSnapshot,
  accountKeyFor,
  clearSyncPending,
  loadScheduledTombstones,
  loadSyncBaseline,
  loadSyncPending,
  loadTodoSyncEnabled,
  loadTodoSyncState,
  mergeSyncConflicts,
  saveSyncBaseline,
  saveSyncPending,
  saveTodoSyncState,
  signalTodoSyncSessionChanged,
  TODO_SYNC_REQUEST_EVENT,
  TODO_SYNC_REQUEST_KEY,
  TODO_SYNC_SESSION_EVENT,
  TODO_SYNC_SESSION_KEY,
  TODO_SYNC_SETTING_CHANGED_EVENT,
  TODO_SYNC_SETTING_KEY,
} from "../todo-sync";

export type EnqueueExternalWrite = <T>(task: () => T | Promise<T>) => Promise<T>;

export type TodoCloudSyncOptions = {
  currentDate: string;
  todos: TodoItem[];
  dailyNote: string;
  archives: TodoArchive[];
  futureDays: FutureDays;
  scheduledTodos: ScheduledTodo[];
  setTodos: Dispatch<SetStateAction<TodoItem[]>>;
  setDailyNote: Dispatch<SetStateAction<string>>;
  setArchives: Dispatch<SetStateAction<TodoArchive[]>>;
  setScheduledTodos: Dispatch<SetStateAction<ScheduledTodo[]>>;
  setFutureDays: Dispatch<SetStateAction<FutureDays>>;
  enqueueExternalWrite: EnqueueExternalWrite;
};

const POLL_INTERVAL_MS = 30_000;
const CHANGE_DEBOUNCE_MS = 1_500;
const DEFER_RETRY_MS = 2_000;

/** Runs the sync plugin in the island window; the settings window only changes credentials. */
export function useCloudSync(options: TodoCloudSyncOptions) {
  const latest = useRef(options);
  latest.current = options;
  const [requested, setEnabled] = useState(loadTodoSyncEnabled);
  const enabled = useNativePlugins().sync && requested;
  const [session, setSession] = useState<TodoSyncSessionInfo | null | undefined>(undefined);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const mountedRef = useRef(true);
  const runningRef = useRef(false);
  const rerunRef = useRef(false);
  const retryTimerRef = useRef<number | null>(null);
  const syncNowRef = useRef<(() => Promise<void>) | null>(null);
  const wasActiveRef = useRef(false);
  const epochRef = useRef(0);
  const sessionRequest = useRef(0);
  const lastAccountRef = useRef<string | null | undefined>(undefined);

  const cancelInFlight = useCallback(() => {
    epochRef.current += 1;
    rerunRef.current = false;
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const request = ++sessionRequest.current;
    if (!enabledRef.current || !isTauri()) {
      if (mountedRef.current) setSession(null);
      return;
    }
    try {
      const next = await todoSyncStatus();
      if (!mountedRef.current || request !== sessionRequest.current || !enabledRef.current) return;
      const nextKey = next ? accountKeyFor(next.serverUrl, next.userId) : null;
      if (lastAccountRef.current !== undefined && lastAccountRef.current !== nextKey) {
        cancelInFlight();
        signalTodoSyncSessionChanged();
        if (nextKey && enabledRef.current) {
          window.setTimeout(() => void syncNowRef.current?.(), 0);
        }
      }
      lastAccountRef.current = nextKey;
      setSession(next);
    } catch {
      if (mountedRef.current && request === sessionRequest.current) {
        cancelInFlight();
        lastAccountRef.current = undefined;
        setSession(null);
      }
    }
  }, [cancelInFlight]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const reloadEnabled = () => {
      const next = loadTodoSyncEnabled();
      enabledRef.current = next && loadNativePluginStates().enabled.sync;
      if (!enabledRef.current) {
        sessionRequest.current += 1;
        cancelInFlight();
        lastAccountRef.current = undefined;
        setSession(null);
      }
      setEnabled(next);
    };
    const reloadSession = () => {
      if (enabledRef.current) void refreshSession();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === TODO_SYNC_SETTING_KEY) reloadEnabled();
      if (event.key === null || event.key === TODO_SYNC_SESSION_KEY) reloadSession();
    };
    window.addEventListener(TODO_SYNC_SETTING_CHANGED_EVENT, reloadEnabled);
    window.addEventListener(TODO_SYNC_SESSION_EVENT, reloadSession);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(TODO_SYNC_SETTING_CHANGED_EVENT, reloadEnabled);
      window.removeEventListener(TODO_SYNC_SESSION_EVENT, reloadSession);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshSession, cancelInFlight]);

  useEffect(() => {
    if (!enabled) {
      sessionRequest.current += 1;
      cancelInFlight();
      lastAccountRef.current = undefined;
      setSession(null);
      return;
    }
    void refreshSession();
  }, [enabled, refreshSession, cancelInFlight]);

  const applySnapshot = useCallback((snapshot: TodoSyncSnapshot, epoch: number): Promise<boolean> => {
    return latest.current.enqueueExternalWrite(() => {
      if (!mountedRef.current || epochRef.current !== epoch) return false;
      const current = latest.current;
      const targets = snapshotTargets(
        snapshot,
        current.currentDate,
        current.todos,
        current.dailyNote,
        current.archives,
      );
      if (!persistSnapshotTargets(targets)) return false;
      if (targets.currentChanged) clearLastSavedSignature();
      latest.current = {
        ...current,
        todos: targets.todos,
        dailyNote: targets.dailyNote,
        archives: targets.archives,
        futureDays: targets.futureDays,
        scheduledTodos: targets.scheduledTodos,
      };
      current.setTodos(targets.todos);
      current.setDailyNote(targets.dailyNote);
      current.setArchives(targets.archives);
      current.setScheduledTodos(targets.scheduledTodos);
      current.setFutureDays(targets.futureDays);
      return true;
    });
  }, []);

  const syncNow = useCallback(async () => {
    if (!enabledRef.current || !isTauri()) return;
    const currentSession = sessionRef.current;
    if (!currentSession) return;
    if (runningRef.current) {
      rerunRef.current = true;
      return;
    }
    runningRef.current = true;
    const epoch = epochRef.current;
    const previousState = loadTodoSyncState();
    let deferred = false;
    let cancelled = false;
    try {
      saveTodoSyncState({
        status: "syncing",
        lastSyncedAt: previousState.lastSyncedAt,
        errorCode: null,
        ...(previousState.conflicted ? { conflicted: true } : {}),
      });
      const accountKey = accountKeyFor(currentSession.serverUrl, currentSession.userId);
      const extended = pluginSyncAllowed(accountKey);
      const isCancelled = () => !mountedRef.current || epochRef.current !== epoch || !enabledRef.current
        || !loadTodoSyncEnabled() || !loadNativePluginStates().enabled.sync || extended !== pluginSyncAllowed(accountKey);
      const plugins = extended ? await pluginStore(isCancelled) : undefined;
      const transport: SyncTransport = {
        fetch: (sinceRevision) => todoSyncFetch(sinceRevision, accountKey),
        push: (baseRevision, data) => todoSyncPush(baseRevision, data, accountKey),
      };
      const result = await runTodoSync({
        accountKey,
        transport,
        buildLocal: (base) => canonicalSnapshot({
          ...buildLocalSnapshot({
            currentDate: latest.current.currentDate,
            todos: latest.current.todos,
            dailyNote: latest.current.dailyNote,
            archives: latest.current.archives,
            futureDays: latest.current.futureDays,
            scheduledTodos: latest.current.scheduledTodos,
            scheduledTombstones: loadScheduledTombstones(),
            base,
          }),
          plugins: plugins?.capture(base?.plugins),
        }),
        applyPlugins: plugins?.apply,
        apply: (snapshot) => applySnapshot(snapshot, epoch),
        loadBaseline: loadSyncBaseline,
        saveBaseline: saveSyncBaseline,
        loadPending: loadSyncPending,
        savePending: saveSyncPending,
        clearPending: clearSyncPending,
        saveConflicts: (conflicts) => mergeSyncConflicts(accountKey, conflicts),
        isEditing: notebookIsEditing,
        isCancelled,
      });
      if (!mountedRef.current) return;
      if (result.status === "error" && result.errorCode === "todo-sync:cancelled") {
        cancelled = true;
        const stored = loadTodoSyncState();
        if (stored.status === "syncing") {
          saveTodoSyncState({ ...stored, status: "idle" });
        }
        return;
      }
      if (result.status === "synced" || result.status === "unchanged") {
        saveTodoSyncState({
          status: "idle",
          lastSyncedAt: Date.now(),
          errorCode: null,
          ...(result.conflicted ? { conflicted: true } : {}),
        });
      } else if (result.status === "deferred") {
        deferred = true;
        saveTodoSyncState({ ...previousState, status: "idle" });
      } else {
        saveTodoSyncState({
          status: "error",
          lastSyncedAt: previousState.lastSyncedAt,
          errorCode: result.errorCode,
          ...(previousState.conflicted ? { conflicted: true } : {}),
        });
        if (
          result.errorCode === "todo-sync:unauthorized"
          || result.errorCode === "todo-sync:not_signed_in"
          || result.errorCode === "todo-sync:credential_access"
        ) {
          void refreshSession();
        }
      }
    } catch (error) {
      if (mountedRef.current && epochRef.current === epoch) {
        saveTodoSyncState({
          status: "error",
          lastSyncedAt: loadTodoSyncState().lastSyncedAt,
          errorCode: error instanceof Error ? error.message : "todo-sync:response",
        });
      }
    } finally {
      runningRef.current = false;
      if (cancelled) {
        if (rerunRef.current && enabledRef.current) window.setTimeout(() => void syncNowRef.current?.(), 0);
        rerunRef.current = false;
      } else if (deferred && mountedRef.current && epochRef.current === epoch) {
        if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          void syncNowRef.current?.();
        }, DEFER_RETRY_MS);
      } else if (rerunRef.current) {
        rerunRef.current = false;
        if (enabledRef.current && sessionRef.current && epochRef.current === epoch) {
          window.setTimeout(() => void syncNowRef.current?.(), 0);
        }
      }
    }
  }, [applySnapshot, refreshSession]);
  syncNowRef.current = syncNow;

  useEffect(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, [enabled]);

  useEffect(() => () => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const active = enabled && Boolean(session);
  useEffect(() => {
    if (!active) {
      wasActiveRef.current = false;
      return;
    }
    if (!wasActiveRef.current) {
      wasActiveRef.current = true;
      void syncNowRef.current?.();
    }
  }, [active]);

  const localSignature = active && JSON.stringify({
    date: options.currentDate,
    todos: options.todos,
    dailyNote: options.dailyNote,
    archives: options.archives,
    futureDays: options.futureDays,
    scheduledTodos: options.scheduledTodos,
  });
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => void syncNowRef.current?.(), CHANGE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [active, localSignature]);

  useEffect(() => {
    if (!active) return;
    const trigger = () => void syncNowRef.current?.();
    const interval = window.setInterval(trigger, POLL_INTERVAL_MS);
    let debounce: number | undefined;
    const onVisibility = () => {
      if (document.visibilityState === "visible") trigger();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key && SYNC_INPUT_KEYS.has(event.key)) {
        window.clearTimeout(debounce);
        debounce = window.setTimeout(trigger, CHANGE_DEBOUNCE_MS);
      }
      if (
        event.key === null
        || event.key === TODO_SYNC_REQUEST_KEY
        || event.key === TODO_SYNC_SETTING_KEY
        || event.key === TODO_SYNC_SESSION_KEY
      ) {
        trigger();
      }
    };
    window.addEventListener("focus", trigger);
    window.addEventListener("online", trigger);
    window.addEventListener(TODO_SYNC_REQUEST_EVENT, trigger);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(debounce);
      window.removeEventListener("focus", trigger);
      window.removeEventListener("online", trigger);
      window.removeEventListener(TODO_SYNC_REQUEST_EVENT, trigger);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);
}
