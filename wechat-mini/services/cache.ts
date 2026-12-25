import { STORAGE_PREFIX } from "./config";
import type { MobileSession } from "./types";

export interface StorageAdapter {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
  remove(key: string): void;
  keys(): string[];
}

const wxStorageAdapter: StorageAdapter = {
  get<T>(key: string): T | null {
    try {
      const value = wx.getStorageSync<T>(key);
      return value === "" || value === undefined ? null : value;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      wx.setStorageSync(key, value);
    } catch {
      // Ignore quota errors gracefully.
    }
  },
  remove(key: string): void {
    try {
      wx.removeStorageSync(key);
    } catch {
      // Ignore missing keys.
    }
  },
  keys(): string[] {
    try {
      return wx.getStorageInfoSync().keys || [];
    } catch {
      return [];
    }
  },
};

let activeStorage: StorageAdapter = wxStorageAdapter;

export function setStorageAdapter(adapter: StorageAdapter): void {
  activeStorage = adapter;
}

export function storageKey(name: string): string {
  return `${STORAGE_PREFIX}${name}`;
}

const SESSION_KEY = storageKey("session");

export function loadSession(): MobileSession | null {
  const session = activeStorage.get<MobileSession>(SESSION_KEY);
  if (!session || typeof session.token !== "string" || !session.token) return null;
  return session;
}

export function expiredSession(): MobileSession | null {
  const prior = activeStorage.get<MobileSession>(SESSION_KEY);
  return prior?.token === "" && prior.user?.id ? prior : null;
}

export function saveSession(session: MobileSession): void {
  activeStorage.set(SESSION_KEY, session);
}

export function clearSession(): void {
  activeStorage.remove(SESSION_KEY);
}

export function readCache<T>(name: string): T | null {
  return activeStorage.get<T>(storageKey(`cache_${name}`));
}

export function writeCache<T>(name: string, data: T): void {
  activeStorage.set(storageKey(`cache_${name}`), data);
}

// Retire the old unbounded page caches. Leave session, conflicts and unsent edits untouched.
export function pruneExpiredViews(today: string): void {
  const prefix = storageKey("cache_");
  const current = "ledger_month_" + today.slice(0, 7);
  const obsolete = ["home_overview", "todos_yesterday-open", "todos_history", "projects_list"];
  for (const key of activeStorage.keys()) {
    if (key === storageKey("etags")) activeStorage.remove(key);
    if (!key.startsWith(prefix)) continue;
    const name = key.slice(prefix.length);
    const dated = name === "home_today" || name === "todos_today" || name === "todos_scheduled";
    const cached = dated ? readCache<{ today?: string; date?: string }>(name) : null;
    if (obsolete.includes(name) || name.startsWith("ledger_year_") || name.startsWith("project_detail_")
      || (name.startsWith("ledger_month_") && name !== current)
      || (dated && (cached?.today || cached?.date) !== today)) {
      activeStorage.remove(key);
    }
  }
}

/**
 * Wipes session, all cached views, ETags, offline queue, and conflicts.
 * Called on explicit logout or server 401 session revocation.
 */
export function wipeAllAccountData(): void {
  const allKeys = activeStorage.keys();
  for (const key of allKeys) {
    if (key.startsWith(STORAGE_PREFIX)) {
      activeStorage.remove(key);
    }
  }
}

// Retain one complete view of this kind, never the history of visited months or projects.
export function replaceView<T>(prefix: string, name: string, data: T): void {
  const key = storageKey("cache_" + name);
  const stem = storageKey("cache_" + prefix);
  for (const old of activeStorage.keys()) {
    if (old.startsWith(stem) && old !== key) activeStorage.remove(old);
  }
  writeCache(name, data);
}
