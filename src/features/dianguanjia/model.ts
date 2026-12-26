import type {
  DianguanjiaEvent,
  DianguanjiaNotifyFilter,
  DianguanjiaPanel,
  DianguanjiaStateSnapshot,
  DianguanjiaStatus,
} from "./types";

export const MAX_READ_EVENT_IDS = 500;

export type DianguanjiaDisplayStatus = DianguanjiaStatus | "credential_required";

export function displayStatus({ status, errorCode }: DianguanjiaStateSnapshot): DianguanjiaDisplayStatus {
  return status === "signed_out" && errorCode === "dianguanjia:credential_access" ? "credential_required" : status;
}

/** Strict `https://` URL check without embedded credentials or control/whitespace chars. */
export function isSafeHttpsUrl(raw: string | null | undefined): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /[\s\0-\x1f\x7f]/.test(trimmed)) return false;
  if (!trimmed.startsWith("https://")) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isPanelExpired(panel: DianguanjiaPanel | null, nowMs: number): boolean {
  if (!panel || !panel.ttlSeconds || panel.ttlSeconds <= 0) return false;
  return nowMs - panel.updatedAt > panel.ttlSeconds * 1000;
}

export function isImportantEvent(event: Pick<DianguanjiaEvent, "level">): boolean {
  return event.level === "warning" || event.level === "critical";
}

/** Only live arrivals after SSE baseline trigger a collapsed-bar preview. */
export function shouldPreviewLiveEvent(
  event: DianguanjiaEvent | null | undefined,
  isLive: boolean,
  notifyFilter: DianguanjiaNotifyFilter,
): boolean {
  if (!isLive || !event) return false;
  return notifyFilter === "all" || isImportantEvent(event);
}

export function filterDianguanjiaEvents(
  events: readonly DianguanjiaEvent[],
  filter: DianguanjiaNotifyFilter,
): DianguanjiaEvent[] {
  return filter === "important" ? events.filter(isImportantEvent) : [...events];
}

export function countUnreadEvents(
  events: readonly DianguanjiaEvent[],
  readIds: readonly string[],
): number {
  if (events.length === 0) return 0;
  const readSet = new Set(readIds);
  let unread = 0;
  for (const event of events) {
    if (!readSet.has(event.eventId)) unread += 1;
  }
  return unread;
}

export function appendReadIds(
  current: readonly string[],
  adding: readonly string[],
  limit = MAX_READ_EVENT_IDS,
): string[] {
  const next: string[] = [];
  const seen = new Set<string>();
  for (const id of [...current, ...adding]) {
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    next.push(id);
  }
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export function collapsedDianguanjiaText(
  installed: boolean,
  status: DianguanjiaStatus,
  panel: DianguanjiaPanel | null,
  hidden: boolean,
): string | null {
  if (!installed || hidden) return null;
  if (status === "disabled" || status === "signed_out") return null;
  const text = panel?.collapsedText?.trim();
  return text ? text : null;
}
