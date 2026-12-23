// Mirrors `src-tauri/src/system/dianguanjia_push/types.rs`.

export type DianguanjiaStatus =
  | "disabled"
  | "signed_out"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "forbidden"
  | "disabled_on_server"
  | "error";

export type DianguanjiaTone = "normal" | "success" | "warning" | "danger";
export type DianguanjiaPanelTone = "normal" | "warning" | "danger";
export type DianguanjiaEventLevel = "info" | "warning" | "critical";
export type DianguanjiaNotifyFilter = "all" | "important";
export type DianguanjiaSubTab = "overview" | "reminders";

export type DianguanjiaMetric = {
  label: string;
  value: string;
  delta?: string | null;
  tone?: DianguanjiaTone | null;
};

export type DianguanjiaRow = {
  id: string;
  title: string;
  detail?: string | null;
  value?: string | null;
  badge?: string | null;
  tone?: DianguanjiaTone | null;
  url?: string | null;
};

export type DianguanjiaPanel = {
  collapsedText?: string | null;
  headline: string;
  subtitle?: string | null;
  tone: DianguanjiaPanelTone;
  updatedAt: number;
  ttlSeconds?: number | null;
  metrics: DianguanjiaMetric[];
  rows: DianguanjiaRow[];
};

export type DianguanjiaEvent = {
  eventId: string;
  seq: number;
  groupKey?: string | null;
  level: DianguanjiaEventLevel;
  category: string;
  title: string;
  body: string;
  url?: string | null;
  occurredAt: number;
  receivedAt: number;
};

export type DianguanjiaStateSnapshot = {
  enabled: boolean;
  status: DianguanjiaStatus;
  email: string | null;
  serverUrl: string | null;
  cursor: number;
  panel: DianguanjiaPanel | null;
  events: DianguanjiaEvent[];
  lastConnectedAt: number | null;
  errorCode: string | null;
  isLive: boolean;
  liveEvent?: DianguanjiaEvent | null;
};

export type DianguanjiaSettings = {
  notifyFilter: DianguanjiaNotifyFilter;
};

export const EMPTY_DIANGUANJIA_SNAPSHOT: DianguanjiaStateSnapshot = {
  enabled: false,
  status: "disabled",
  email: null,
  serverUrl: null,
  cursor: 0,
  panel: null,
  events: [],
  lastConnectedAt: null,
  errorCode: null,
  isLive: false,
  liveEvent: null,
};
