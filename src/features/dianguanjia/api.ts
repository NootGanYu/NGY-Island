import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { EMPTY_DIANGUANJIA_SNAPSHOT, type DianguanjiaStateSnapshot } from "./types";

/** Event name emitted by `src-tauri/src/system/dianguanjia_push/types.rs`. */
export const DIANGUANJIA_STATE_CHANGED_EVENT = "dianguanjia-state-changed";

function normalizeSnapshot(raw: unknown, fallbackEnabled = false): DianguanjiaStateSnapshot {
  if (!raw || typeof raw !== "object") {
    return { ...EMPTY_DIANGUANJIA_SNAPSHOT, enabled: fallbackEnabled };
  }
  const value = raw as Partial<DianguanjiaStateSnapshot>;
  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : fallbackEnabled,
    status: typeof value.status === "string" ? value.status : "disabled",
    email: typeof value.email === "string" ? value.email : null,
    serverUrl: typeof value.serverUrl === "string" ? value.serverUrl : null,
    cursor: typeof value.cursor === "number" ? value.cursor : 0,
    panel: value.panel && typeof value.panel === "object" ? value.panel : null,
    events: Array.isArray(value.events) ? value.events : [],
    lastConnectedAt: typeof value.lastConnectedAt === "number" ? value.lastConnectedAt : null,
    errorCode: typeof value.errorCode === "string" ? value.errorCode : null,
    isLive: value.isLive === true,
    liveEvent: value.liveEvent && typeof value.liveEvent === "object" ? value.liveEvent : null,
  };
}

export async function dianguanjiaSnapshot(): Promise<DianguanjiaStateSnapshot> {
  if (!isTauri()) return EMPTY_DIANGUANJIA_SNAPSHOT;
  return normalizeSnapshot(await invoke<unknown>("dianguanjia_snapshot"));
}

export async function dianguanjiaSetEnabled(enabled: boolean): Promise<DianguanjiaStateSnapshot> {
  if (!isTauri()) return { ...EMPTY_DIANGUANJIA_SNAPSHOT, enabled };
  return normalizeSnapshot(await invoke<unknown>("dianguanjia_set_enabled", { enabled }), enabled);
}

export async function dianguanjiaReconnect(): Promise<DianguanjiaStateSnapshot> {
  if (!isTauri()) return EMPTY_DIANGUANJIA_SNAPSHOT;
  return normalizeSnapshot(await invoke<unknown>("dianguanjia_reconnect"));
}

export function dianguanjiaOpenUrl(url: string): Promise<void> {
  if (!isTauri()) return Promise.resolve();
  return invoke<void>("dianguanjia_open_url", { url });
}

export function listenDianguanjiaStateChanged(
  handler: (snapshot: DianguanjiaStateSnapshot) => void,
): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(() => {});
  return listen<unknown>(DIANGUANJIA_STATE_CHANGED_EVENT, (event) => {
    handler(normalizeSnapshot(event.payload));
  });
}
