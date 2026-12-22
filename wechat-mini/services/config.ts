export const DEFAULT_SERVER_URL = "https://fbkjsj.cn/ngy-sync";
export const STORAGE_PREFIX = "ngy_mini_";
export const FOREGROUND_POLL_MS = 30_000;
export const REQUEST_TIMEOUT_MS = 12_000;

export function normalizeServerUrl(url?: string): string {
  const trimmed = (url || DEFAULT_SERVER_URL).trim().replace(/\/+$/, "");
  return trimmed || DEFAULT_SERVER_URL;
}
