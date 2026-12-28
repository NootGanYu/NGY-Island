import { invoke } from "@tauri-apps/api/core";

export const DEFAULT_TODO_SYNC_SERVER_URL = "https://fbkjsj.cn/ngy-sync";

export type TodoSyncSessionInfo = {
  serverUrl: string;
  email: string;
  userId: number;
  temporary?: boolean;
};

export type TodoSyncFetchResult = {
  changed: boolean;
  revision: number;
  updatedAt: number | null;
  data: unknown | null;
};

export type TodoSyncPushResult = {
  status: "saved" | "conflict";
  revision: number;
  updatedAt: number | null;
  data?: unknown;
};

export function todoSyncStatus(interactive = false, cachedOnly = false) {
  return invoke<TodoSyncSessionInfo | null>("todo_sync_status", { interactive, cachedOnly });
}

export function todoSyncRegister(
  serverUrl: string,
  email: string,
  password: string,
  inviteCode: string,
) {
  return invoke<TodoSyncSessionInfo>("todo_sync_register", {
    serverUrl,
    email,
    password,
    inviteCode,
  });
}

export function todoSyncLogin(serverUrl: string, email: string, password: string) {
  return invoke<TodoSyncSessionInfo>("todo_sync_login", { serverUrl, email, password });
}

export function todoSyncLogout() {
  return invoke<void>("todo_sync_logout");
}

export function todoSyncFetch(sinceRevision: number, accountKey: string) {
  return invoke<TodoSyncFetchResult>("todo_sync_fetch", { sinceRevision, accountKey });
}

export type MobileAccessStatus = {
  serverEnabled: boolean;
  eligible: boolean;
  enabled: boolean;
  blockReason: string | null;
  activeSessions: number;
  timezone: string;
};

export function todoSyncPush(baseRevision: number, data: unknown, accountKey: string) {
  return invoke<TodoSyncPushResult>("todo_sync_push", { baseRevision, data, accountKey });
}

export type MobileDeviceInstance = {
  installId: string;
  clientType: string;
  deviceLabel: string;
  active: boolean;
  lastSyncAt: number | null;
  permissionState: string;
  revokedAt: number | null;
};

export function todoSyncMobileAccess(accountKey?: string) {
  return invoke<MobileAccessStatus>("todo_sync_mobile_access", { accountKey });
}

export function todoSyncMobileRevokeAccess(accountKey?: string) {
  return invoke<void>("todo_sync_mobile_revoke_access", { accountKey });
}

/** Mirrors todo_cloud_sync/mobile.rs MobileDevicesEnvelope. */
export type MobileDevicesEnvelope = {
  devices: MobileDeviceInstance[];
  plans: { todoId: string; remindAt: number | null; reminderVersion: number; completed: boolean; deleted: boolean }[];
  receipts: { installId: string; todoId: string; confirmedVersion: number; status: string; reason: string | null; confirmedAt: number }[];
};

export function todoSyncMobileDevices(accountKey?: string) {
  return invoke<MobileDevicesEnvelope>("todo_sync_mobile_devices", { accountKey });
}

export function todoSyncMobileRevokeDevice(installId: string, accountKey?: string) {
  return invoke<void>("todo_sync_mobile_revoke_device", { installId, accountKey });
}
