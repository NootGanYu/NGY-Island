import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { I18nProvider } from "../../src/i18n";
import { MANUAL_RESETS_KEY, loadManualResets, updateManualResets } from "../../src/features/agent-status";
import type { PluginSnapshot } from "../../src/features/sync/data/index.ts";
import { useCloudSync } from "../../src/features/sync";
import { useTodos } from "../../src/features/todos/useTodos";
import { getLocalDateString } from "../../src/utils/date";
import { requestTodoSyncNow } from "../../src/features/todo-sync/storage";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
const original = new Map(Object.entries(localStorage).filter(([key]) => key.startsWith("fly-island-")));
for (const key of original.keys()) localStorage.removeItem(key);

const clone = (value: unknown) => JSON.parse(JSON.stringify(value));
localStorage.setItem("fly-island-native-plugins", JSON.stringify(["sync"]));
const today = getLocalDateString();
const futureDate = "2099-01-01";
const serverUrl = "https://sync.example/ngy-sync";
const accountKey = `${serverUrl}#7`;
localStorage.setItem("fly-island-current-date", today);
const manual = { id: "quota", alias: "Studio", note: "备用", resetsAt: 1_950_000_000_123 };
localStorage.setItem(MANUAL_RESETS_KEY, JSON.stringify({ antigravity: [manual] }));
localStorage.setItem("fly-island-todos", JSON.stringify([{ id: "a", title: "Alpha", completed: false, createdAt: 7 }]));

type Snapshot = {
  v: number;
  plugins?: PluginSnapshot;
  days: Record<string, { todos: { id: string; title: string; completed: boolean; createdAt: number }[]; dailyNote: string }>;
  scheduledTodos: { id: string; title: string; date: string; createdAt: number }[];
  removed: { days: Record<string, string[]>; scheduled: string[] };
};
let revision = 0;
let serverData: Snapshot | null = null;
let pushes: Snapshot[] = [];
let pushesCount = 0;

function todo(id: string, title: string, completed = false) {
  return { id, title, completed, createdAt: 7 };
}

mockIPC((command, payload) => {
  const args = (payload ?? {}) as Record<string, unknown>;
  if (command === "sync_clipboard_enabled") return false;
  if (command === "get_plugins") return { registry: { installed: {} }, live: {} };
  if (command === "get_clipboard_history") throw new Error("sync must never read clipboard history");
  if (command === "todo_sync_status") return { serverUrl, email: "u@example.com", userId: 7 };
  if (command === "todo_sync_fetch") {
    const since = Number(args.sinceRevision);
    if (!serverData || since === revision) {
      return { changed: false, revision, updatedAt: serverData ? 20 : null, data: null };
    }
    return { changed: true, revision, updatedAt: 20, data: clone(serverData) };
  }
  if (command === "todo_sync_push") {
    if (Number(args.baseRevision) !== revision) throw new Error("todo-sync:conflict");
    serverData = clone(args.data) as Snapshot;
    revision += 1;
    pushes.push(clone(serverData));
    pushesCount += 1;
    return { status: "saved", revision, updatedAt: 30 };
  }
  return null;
}, { shouldMockEvents: true });
mockWindows("main");

let model: ReturnType<typeof useTodos> | null = null;
function Harness() {
  model = useTodos({ carryOverIncompleteTodos: false, onStartTodo: () => {}, onMissingSaveDirectory: () => {} });
  useCloudSync(model.syncSource);
  return null;
}

const root = createRoot(document.getElementById("fixture")!);
const messages: string[] = [];
const check = (condition: unknown, label: string) => {
  if (!condition) throw new Error(label);
  messages.push(`PASS ${label}`);
};
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 15)); });
const waitFor = async (condition: () => boolean, label: string, attempts = 100) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (condition()) return;
    await flush();
  }
  throw new Error(label);
};

try {
  await act(async () => root.render(<StrictMode><I18nProvider><Harness /></I18nProvider></StrictMode>));
  await flush();
  check(pushesCount === 0, "disabled sync does not push before it is enabled");
  await act(async () => {
    localStorage.setItem("fly-island-todo-sync", "true");
    window.dispatchEvent(new StorageEvent("storage", { key: "fly-island-todo-sync" }));
  });
  await waitFor(() => pushesCount >= 1, "initial sync never pushed local todos after enabling from another window");
  check(pushes[0].days[today].todos.map((item) => item.id).join() === "a", "initial sync pushes today's todos to the account");
  const baseline = JSON.parse(localStorage.getItem("fly-island-todo-sync-baseline") ?? "null");
  check(baseline?.accountKey === accountKey && baseline.revision === revision, "baseline records the account and server revision");
  const state = JSON.parse(localStorage.getItem("fly-island-todo-sync-state") ?? "null");
  check(state?.status === "idle" && typeof state.lastSyncedAt === "number", "sync state reports a completed sync");

  serverData = {
    v: 1,
    days: {
      [today]: { todos: [todo("a", "Alpha"), todo("b", "Beta", true)], dailyNote: "from cloud" },
      [futureDate]: { todos: [todo("f", "Future")], dailyNote: "future note" },
    },
    scheduledTodos: [{ id: "later", title: "Later", date: "2099-02-01", createdAt: 9 }],
    removed: { days: {}, scheduled: [] },
  };
  revision = 2;
  await act(async () => { requestTodoSyncNow(); });
  await waitFor(
    () => Boolean(model?.todos.some((item) => item.id === "b")) && model?.notebookProps.dailyNote === "from cloud",
    "remote changes were not applied to the island",
  );
  check(model!.todos.map((item) => item.id).join() === "a,b", "pulled todos merge into today's list without dropping local rows");
  check(model!.notebookProps.scheduledTodos[0]?.id === "later", "pulled scheduled todos reach the todo hook");
  const storedTodos = JSON.parse(localStorage.getItem("fly-island-todos") ?? "[]");
  check(storedTodos.some((item: { id: string }) => item.id === "b"), "pulled todos persist in the existing localStorage key");
  const future = JSON.parse(localStorage.getItem("fly-island-todo-sync-future") ?? "{}");
  check(future[futureDate]?.todos?.[0]?.id === "f", "future dates wait in the sync future store instead of history");
  const beforePush = pushesCount;
  await act(async () => { model!.notebookProps.onToggleTodo("a"); });
  await act(async () => { requestTodoSyncNow(); });
  await waitFor(() => pushesCount === beforePush + 1, "local edit was not pushed after remote merge");
  const pushedA = serverData!.days[today].todos.find((item) => item.id === "a");
  check(pushedA?.completed === true, "local completion is pushed on top of the merged remote snapshot");
  const baselineAfter = JSON.parse(localStorage.getItem("fly-island-todo-sync-baseline") ?? "null");
  check(baselineAfter?.revision === revision, "baseline advances after a pushed merge");
  check(JSON.parse(localStorage.getItem("fly-island-todo-sync-state") ?? "null")?.lastSyncedAt > 0, "state keeps a timestamp after syncing");

  check(serverData?.v === 1 && !JSON.stringify(serverData).includes(manual.alias),
    "a todo-only account never uploads manual quota records");
  localStorage.setItem("fly-island-sync-account", accountKey);
  localStorage.setItem("fly-island-clipboard-history", "private-history-marker");
  localStorage.setItem("fly-island-translation-settings", JSON.stringify({ customBaseUrl: "private-provider-marker" }));
  await act(async () => requestTodoSyncNow());
  await waitFor(() => serverData?.v === 2, "opt-in did not upgrade the existing server document");
  const cloud = clone(serverData) as Snapshot;
  const quota = cloud.plugins!.preferences.manualQuotaResets!;
  check(quota.records.antigravity?.[0]?.resetsAt === manual.resetsAt, "opting in includes existing manual reset times");
  const extended = manual.resetsAt + 604_800_000;
  quota.records.antigravity = [{ ...manual, resetsAt: extended }];
  check(!JSON.stringify(cloud).includes("private-") && !("sync" in cloud.plugins!.switches),
    "the device's private data and the sync switch stay local");
  cloud.plugins!.switches.projects = "on";
  cloud.plugins!.switches.bookkeeping = "off";
  cloud.plugins!.projects = [{ id: "shop", name: "店管家", description: "", createdAt: 1, updatedAt: 1 }];
  cloud.plugins!.items = [{ id: "a", projectId: "shop", title: "检查", status: "verify",
    previousStatus: null, note: "", createdAt: 2, updatedAt: 2, completedAt: null }];
  cloud.plugins!.bookkeeping.records = [{ id: "food", kind: "expense", category: "餐饮",
    note: "", amountCents: 12, occurredAt: 3 }];
  serverData = cloud;
  revision += 1;
  await act(async () => requestTodoSyncNow());
  await waitFor(() => JSON.parse(localStorage.getItem("fly-island-projects") ?? "null")?.items[0]?.status === "verify",
    "a remote task did not reach the existing project store");
  const installed = JSON.parse(localStorage.getItem("fly-island-native-plugins") ?? "[]");
  const disabled = JSON.parse(localStorage.getItem("fly-island-native-plugins-disabled") ?? "[]");
  check(installed.includes("projects") && installed.includes("sync") && disabled.includes("bookkeeping"),
    "restores active and paused installations and preserves the sync plugin");
  check(JSON.parse(localStorage.getItem("fly-island-bookkeeping") ?? "null")?.records[0]?.id === "food",
    "paused plugins retain restored records");
  check(loadManualResets().antigravity?.[0]?.resetsAt === extended,
    "a remote extension is restored even when the tool is inactive");
  await act(async () => {
    updateManualResets("antigravity", { kind: "delete", id: manual.id });
    window.dispatchEvent(new StorageEvent("storage", { key: MANUAL_RESETS_KEY }));
  });
  await waitFor(() => !!serverData?.plugins?.preferences.manualQuotaResets?.removed.antigravity?.includes(manual.id),
    "the manual quota storage event did not sync the deletion", 300);
  check(!serverData.plugins?.preferences.manualQuotaResets?.records.antigravity,
    "deleting the last account syncs without a manual sync request");
  await act(async () => root.unmount());
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
  console.error(error);
} finally {
  document.getElementById("results")!.textContent = messages.join("\n");
  for (const key of Object.keys(localStorage).filter((key) => key.startsWith("fly-island-"))) {
    if (!original.has(key)) localStorage.removeItem(key);
  }
  for (const [key, value] of original) localStorage.setItem(key, value);
}
