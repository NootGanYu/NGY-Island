import {
  expiredSession,
  loadSession,
  saveSession,
  wipeAllAccountData,
} from "./cache";
import { normalizeServerUrl, REQUEST_TIMEOUT_MS } from "./config";
import type {
  HomeOverview,
  LedgerResponse,
  MobileOperation,
  MobileSession,
  ProjectDetailResponse,
  ProjectsResponse,
  TodosResponse,
} from "./types";

export type RawConflictEntry = {
  field: string;
  serverValue?: unknown;
  server?: unknown;
};

export class ApiError extends Error {
  statusCode: number;
  code: string;
  revision?: number;
  conflicts?: RawConflictEntry[];

  constructor(
    statusCode: number,
    code: string,
    extra?: {
      revision?: number;
      conflicts?: RawConflictEntry[];
    },
  ) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
    this.revision = extra?.revision;
    this.conflicts = extra?.conflicts;
  }
}

export type FetchResult<T> = {
  notModified: boolean;
  data: T | null;
};

function findHeader(headers: Record<string, string> | undefined, target: string): string | null {
  if (!headers) return null;
  const lower = target.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return null;
}

function rawRequest<T>(options: {
  serverUrl: string;
  path: string;
  method?: "GET" | "POST" | "DELETE";
  data?: unknown;
  token?: string;
  etag?: string;
}): Promise<{ statusCode: number; data: T; headers: Record<string, string> }> {
  return new Promise((resolve, reject) => {
    const header: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (options.token) {
      header.Authorization = `Bearer ${options.token}`;
    }
    if (options.etag) header["If-None-Match"] = options.etag;

    wx.request({
      url: `${normalizeServerUrl(options.serverUrl)}${options.path}`,
      method: options.method || "GET",
      data: options.data,
      header,
      timeout: REQUEST_TIMEOUT_MS,
      success(res) {
        resolve({
          statusCode: res.statusCode,
          data: res.data as T,
          headers: res.header || {},
        });
      },
      fail() {
        reject(new ApiError(0, "network_error"));
      },
    });
  });
}

function requireSession(): MobileSession {
  const session = loadSession();
  if (!session) {
    throw new ApiError(401, "unauthorized");
  }
  return session;
}

function handleUnauthorized(session: MobileSession, data: unknown): never {
  const expired = parseErrorBody(data).error === "session_expired";
  if (expired) saveSession({ ...session, token: "" });
  else wipeAllAccountData();
  try {
    wx.reLaunch({ url: expired ? "/pages/login/index?reason=expired" : "/pages/login/index?reason=revoked" });
  } catch {
    // Ignore navigation errors outside mini program runtime.
  }
  throw new ApiError(401, "unauthorized");
}

function parseErrorBody(data: unknown): {
  error: string;
  revision?: number;
  conflicts?: RawConflictEntry[];
} {
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    return {
      error: typeof obj.error === "string" ? obj.error : "request_failed",
      revision: typeof obj.revision === "number" ? obj.revision : undefined,
      conflicts: Array.isArray(obj.conflicts) ? (obj.conflicts as RawConflictEntry[]) : undefined,
    };
  }
  return { error: "request_failed" };
}

async function authedGet<T extends object>(path: string, previous?: T): Promise<FetchResult<T>> {
  const session = requireSession();
  const res = await rawRequest<T>({
    serverUrl: session.serverUrl,
    path,
    method: "GET",
    token: session.token,
    etag: (previous as { _etag?: string } | undefined)?._etag,
  });
  if (loadSession()?.token !== session.token) throw new ApiError(401, "session_changed");
  if (res.statusCode === 304) {
    return { notModified: true, data: null };
  }
  if (res.statusCode === 401) {
    handleUnauthorized(session, res.data);
  }
  if (res.statusCode < 200 || res.statusCode >= 300) {
    const err = parseErrorBody(res.data);
    throw new ApiError(res.statusCode, err.error, err);
  }
  const etag = findHeader(res.headers, "etag");
  // Keep validators with the exact snapshot, so an evicted or partial cache cannot cause a 304.
  if (etag) Object.assign(res.data, { _etag: etag });
  return { notModified: false, data: res.data };
}

export async function loginWithPassword(
  serverUrl: string,
  email: string,
  password: string,
  timezone?: string,
): Promise<MobileSession> {
  const normalized = normalizeServerUrl(serverUrl);
  if (!/^https:\/\/[^/?#@\s]+(?:\/[^?#\s]*)?$/i.test(normalized)
      && !/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/[^?#\s]*)?$/i.test(normalized)) {
    throw new ApiError(400, "invalid_server");
  }
  const locked = expiredSession();
  if (locked && (locked.serverUrl !== normalized || locked.user.email.toLowerCase() !== email.trim().toLowerCase())) {
    throw new ApiError(409, "resume_original_account");
  }
  const res = await rawRequest<{
    token: string;
    expiresAt: number;
    account?: MobileSession["user"];
    user?: MobileSession["user"];
    timezone: string;
  }>({
    serverUrl: normalized,
    path: "/api/mobile/v1/session",
    method: "POST",
    data: {
      email: email.trim(),
      password,
      ...(timezone ? { timezone } : {}),
    },
  });
  if (res.statusCode < 200 || res.statusCode >= 300) {
    const err = parseErrorBody(res.data);
    throw new ApiError(res.statusCode, err.error, err);
  }
  const account = res.data.account ?? res.data.user;
  if (!account || !account.id || typeof account.email !== "string" || !account.email) {
    throw new ApiError(502, "invalid_session");
  }
  const session: MobileSession = {
    token: res.data.token,
    expiresAt: res.data.expiresAt,
    user: { id: account.id, email: account.email },
    timezone: res.data.timezone || "Asia/Shanghai",
    serverUrl: normalized,
  };
  if (locked && locked.user.id !== account.id) throw new ApiError(409, "resume_original_account");
  if (!locked) wipeAllAccountData();
  saveSession(session);
  return session;
}

export async function logoutSession(): Promise<void> {
  const session = loadSession();
  if (session) {
    try {
      await rawRequest({
        serverUrl: session.serverUrl,
        path: "/api/mobile/v1/session",
        method: "DELETE",
        token: session.token,
      });
    } catch {
      // Always wipe local state even if offline.
    }
  }
  wipeAllAccountData();
}

export function fetchHome(previous?: HomeOverview): Promise<FetchResult<HomeOverview>> {
  return authedGet<HomeOverview>("/api/mobile/v1/home", previous);
}

// A first-page validator cannot vouch for subsequent pages. Only publish a complete snapshot.
async function fetchPages<T extends { nextCursor?: number | null }>(
  path: string, rows: (data: T) => { id: string }[], total: (data: T) => number,
  previous?: T,
): Promise<FetchResult<T>> {
  const result = await authedGet<T>(path, previous);
  const first = result.data;
  if (!first) return result;
  const account = loadSession()?.token;
  const items = rows(first);
  let cursor = first.nextCursor;
  if (cursor != null) Reflect.deleteProperty(first, "_etag");
  while (cursor != null) {
    if (cursor !== items.length || !cursor || cursor >= total(first) || account !== loadSession()?.token) {
      throw new ApiError(409, "stale_page");
    }
    const { data } = await authedGet<T>(path + "&cursor=" + cursor);
    if (!data || total(data) !== total(first) || !rows(data).length) throw new ApiError(409, "stale_page");
    items.push(...rows(data));
    cursor = data.nextCursor;
  }
  if (items.length !== total(first) || new Set(items.map(item => item.id)).size !== items.length) {
    throw new ApiError(409, "stale_page");
  }
  first.nextCursor = null;
  return result;
}

export function fetchLedgerMonth(month: string, previous?: LedgerResponse) {
  return fetchPages<LedgerResponse>("/api/mobile/v1/ledger?month=" + encodeURIComponent(month) + "&limit=50",
    data => data.records || [], data => data.totalCount ?? 0, previous);
}

export function fetchLedgerYear(year: string, previous?: LedgerResponse) {
  return authedGet<LedgerResponse>("/api/mobile/v1/ledger?year=" + encodeURIComponent(year), previous);
}

export function fetchTodos(view: TodosResponse["view"], cursor?: number, previous?: TodosResponse) {
  const page = cursor === undefined ? "" : "&cursor=" + cursor + "&limit=20";
  return authedGet<TodosResponse>("/api/mobile/v1/todos?view=" + encodeURIComponent(view) + page, previous);
}

export function fetchProjects(previous?: ProjectsResponse) {
  return fetchPages<ProjectsResponse>("/api/mobile/v1/projects?limit=50",
    data => data.projects, data => data.totalCount, previous);
}

export function fetchProjectDetail(projectId: string, previous?: ProjectDetailResponse) {
  return fetchPages<ProjectDetailResponse>("/api/mobile/v1/projects/" + encodeURIComponent(projectId) + "?limit=50",
    data => data.items, data => data.project.totalCount, previous);
}

export async function submitOperation(op: MobileOperation): Promise<{
  revision: number;
  updatedAt: number;
  entity: string;
}> {
  const session = requireSession();
  const res = await rawRequest<{
    revision: number;
    updatedAt: number;
    entity: string;
  }>({
    serverUrl: session.serverUrl,
    path: "/api/mobile/v1/operations",
    method: "POST",
    token: session.token,
    data: {
      operationId: op.operationId,
      entity: op.entity,
      action: op.action,
      id: op.id,
      ...(op.date ? { date: op.date } : {}),
      ...(op.projectId ? { projectId: op.projectId } : {}),
      base: op.base || {},
      changes: op.changes || {},
    },
  });
  if (loadSession()?.token !== session.token) throw new ApiError(401, "session_changed");
  if (res.statusCode === 401) {
    handleUnauthorized(session, res.data);
  }
  if (res.statusCode < 200 || res.statusCode >= 300) {
    const err = parseErrorBody(res.data);
    throw new ApiError(res.statusCode, err.error, err);
  }
  return res.data;
}
