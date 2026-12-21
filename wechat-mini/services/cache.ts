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
const ETAGS_KEY = storageKey("etags");

export function loadSession(): MobileSession | null {
  const session = activeStorage.get<MobileSession>(SESSION_KEY);
  if (!session || typeof session.token !== "string" || !session.token) return null;
  return session;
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

export function getEtag(path: string): string | null {
  const map = activeStorage.get<Record<string, string>>(ETAGS_KEY) || {};
  return map[path] || null;
}

export function setEtag(path: string, etag: string): void {
  const map = activeStorage.get<Record<string, string>>(ETAGS_KEY) || {};
  map[path] = etag;
  activeStorage.set(ETAGS_KEY, map);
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
