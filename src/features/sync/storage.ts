import { isBasicPluginSupported, isNativePluginSupported } from "../../lib/platformCapabilities.ts";
import { readStoredString, removeItem, writeString } from "../../lib/storage.ts";
import { MANUAL_RESETS_KEY } from "../agent-status/index.ts";
import { loadSettings, STORAGE_KEY } from "../appearance";
import { BOOKKEEPING_STORAGE_KEY, createDefaultBookkeepingState } from "../bookkeeping/data/index.ts";
import {
  BASIC_PLUGIN_IDS, DISABLED_NATIVE_PLUGINS_KEY, NATIVE_PLUGINS, NATIVE_PLUGINS_KEY,
  loadNativePluginStates, saveNativePluginInstalled,
} from "../plugins";
import {
  QQ_KEY, WECHAT_KEY, OFFICE_IM_ENABLED_KEY, TELEGRAM_ENABLED_KEY, isTelegramEnabled, loadOfficeImEnabled,
} from "../messages";
import { withPluginDataLock } from "../../lib/pluginDataLock.ts";
import { PROJECTS_STORAGE_KEY, normalizeProjectsState } from "../projects/data/index.ts";
import { TODO_SYNC_SETTING_KEY } from "../todo-sync";
import { isObject, parsePluginSnapshot, stable, type PluginSnapshot } from "./data/index.ts";
import { DISPLAY_KEYS, MODULES, PREFERENCES } from "./preferences.ts";
import { applySystemPlugins, projectSystemPlugins, readSystemPlugins, type SystemPlugins } from "./systemPlugins.ts";

export const SYNC_SCOPE_KEY = "fly-island-sync-account";
const MIGRATION_KEY = "fly-island-sync-migrated";
export const SYNC_INPUT_KEYS = new Set([STORAGE_KEY, PROJECTS_STORAGE_KEY, BOOKKEEPING_STORAGE_KEY, MANUAL_RESETS_KEY,
  NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY, QQ_KEY, WECHAT_KEY, OFFICE_IM_ENABLED_KEY, TELEGRAM_ENABLED_KEY,
  ...PREFERENCES.map(({ key }) => key)]);

export function migrateSyncPlugin() {
  if (readStoredString(MIGRATION_KEY) !== null) return;
  // Preserve existing opt-in without expanding what that account uploads.
  if (readStoredString(TODO_SYNC_SETTING_KEY) === "true") {
    try {
      list(NATIVE_PLUGINS_KEY);
      list(DISABLED_NATIVE_PLUGINS_KEY);
      if (!loadNativePluginStates().installed.sync && !saveNativePluginInstalled("sync", true)) return;
    } catch { return; }
  }
  writeString(MIGRATION_KEY, "1");
}

export function syncAccount() {
  return readStoredString(SYNC_SCOPE_KEY);
}

export function pluginSyncAllowed(account: string) {
  return syncAccount() === account;
}

export function setSyncAccount(account: string | null) {
  return account === null ? removeItem(SYNC_SCOPE_KEY) : writeString(SYNC_SCOPE_KEY, account);
}

function unreadable(): never {
  throw new Error("todo-sync:storage");
}

function read(key: string): unknown {
  const text = readStoredString(key);
  if (text === undefined) unreadable();
  if (text === null) return undefined;
  try { return JSON.parse(text); } catch { return unreadable(); }
}

function object(key: string) {
  const value = read(key);
  if (value === undefined) return undefined;
  return isObject(value) ? value : unreadable();
}

function list(key: string) {
  const value = read(key);
  if (value === undefined) return new Set<string>();
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string")) unreadable();
  return new Set<string>(value);
}

const supported = (id: string) => id.startsWith("base-") ? isBasicPluginSupported(id) : isNativePluginSupported(id);

function localPlugins(base: PluginSnapshot | undefined, system: SystemPlugins) {
  const installed = list(NATIVE_PLUGINS_KEY);
  const disabled = list(DISABLED_NATIVE_PLUGINS_KEY);
  const switches = { ...base?.switches };
  const preferences: Record<string, unknown> = { ...base?.preferences };
  const raw = object(PROJECTS_STORAGE_KEY);
  const ledger = object(BOOKKEEPING_STORAGE_KEY);
  const resets = object(MANUAL_RESETS_KEY);
  // A missing key has never been initialized. Deleting the last account writes {}.
  if (resets) {
    preferences.manualQuotaResets = { records: resets, removed: base?.preferences.manualQuotaResets?.removed ?? {} };
  } else {
    delete preferences.manualQuotaResets;
  }
  object(STORAGE_KEY);
  const settings = loadSettings();
  for (const { id, delisted } of NATIVE_PLUGINS) {
    if (id === "sync" || !supported(id) || (delisted && !installed.has(id))) continue;
    switches[id] = !installed.has(id) ? "absent" : disabled.has(id) ? "off" : "on";
  }
  for (const [id, key] of Object.entries(MODULES)) {
    if (supported(id)) switches[id] = settings[key] ? "on" : installed.has(id) ? "off" : "absent";
  }
  for (const [id, keys] of Object.entries(DISPLAY_KEYS)) {
    if (supported(id)) for (const key of keys) preferences[key] = settings[key];
  }
  for (const { id, key, project } of PREFERENCES) {
    if (!supported(id)) continue;
    const value = object(key);
    if (value) preferences[id] = project(value);
  }
  if (supported("telegram")) preferences.telegram = isTelegramEnabled();
  if (supported("dingtalk")) Object.assign(preferences, loadOfficeImEnabled());
  projectSystemPlugins(system, switches, preferences, installed);
  try {
    return parsePluginSnapshot({
      switches, preferences,
      projects: raw ? raw.projects : base?.projects ?? [],
      items: raw ? raw.items : base?.items ?? [],
      bookkeeping: ledger ?? base?.bookkeeping ?? createDefaultBookkeepingState(),
      removed: base?.removed ?? { projects: [], items: [], records: [] },
    });
  } catch { return unreadable(); }
}

function prepareWrites(target: PluginSnapshot) {
  const writes = new Map<string, string>();
  const put = (key: string, value: unknown) => {
    if (stable(read(key)) !== stable(value)) writes.set(key, JSON.stringify(value));
  };
  const projects = object(PROJECTS_STORAGE_KEY);
  if (projects || target.projects.length) {
    put(PROJECTS_STORAGE_KEY, normalizeProjectsState({ ...projects, projects: target.projects, items: target.items }));
  }
  if (object(BOOKKEEPING_STORAGE_KEY) || stable(target.bookkeeping) !== stable(createDefaultBookkeepingState())) {
    put(BOOKKEEPING_STORAGE_KEY, target.bookkeeping);
  }
  if (target.preferences.manualQuotaResets) {
    put(MANUAL_RESETS_KEY, target.preferences.manualQuotaResets.records);
  }
  const installed = list(NATIVE_PLUGINS_KEY);
  const disabled = list(DISABLED_NATIVE_PLUGINS_KEY);
  for (const { id, delisted } of NATIVE_PLUGINS) {
    if (id === "sync" || !supported(id) || (delisted && !installed.has(id))) continue;
    const mode = target.switches[id];
    if (!mode) continue;
    if (mode === "absent") installed.delete(id);
    else installed.add(id);
    if (mode === "off") disabled.add(id);
    else disabled.delete(id);
  }
  for (const id of BASIC_PLUGIN_IDS) {
    if (!supported(id) || !target.switches[id]) continue;
    if (target.switches[id] === "absent") installed.delete(id);
    else installed.add(id);
  }
  const settings = { ...object(STORAGE_KEY) };
  for (const [id, key] of Object.entries(MODULES)) {
    if (supported(id) && target.switches[id]) settings[key] = target.switches[id] === "on";
  }
  for (const [id, keys] of Object.entries(DISPLAY_KEYS)) {
    if (!supported(id)) continue;
    for (const key of keys) {
      const value = target.preferences[key];
      if (typeof value === "boolean") settings[key] = value;
    }
  }
  for (const { id, key, project, partial } of PREFERENCES) {
    const next = target.preferences[id];
    if (!supported(id) || next === undefined) continue;
    const clean = project(next);
    if (stable(next) !== stable(clean)) throw new Error("todo-sync:response");
    const original = object(key);
    if (!original || stable(project(original)) !== stable(clean)) put(key, partial ? { ...original, ...clean } : clean);
  }
  if (supported("telegram") && typeof target.preferences.telegram === "boolean") {
    put(TELEGRAM_ENABLED_KEY, target.preferences.telegram);
  }
  if (supported("dingtalk")) {
    const office = { ...loadOfficeImEnabled() };
    for (const id of ["dingtalk", "feishu", "wecom"] as const) {
      const next = target.preferences[id];
      if (typeof next === "boolean") office[id] = next;
    }
    put(OFFICE_IM_ENABLED_KEY, office);
  }
  put(STORAGE_KEY, settings);
  put(DISABLED_NATIVE_PLUGINS_KEY, [...disabled]);
  put(NATIVE_PLUGINS_KEY, [...installed]);
  return writes;
}

function commit(writes: Map<string, string>) {
  const undo = new Map<string, string | null>();
  for (const [key, value] of writes) {
    const before = readStoredString(key);
    if (before === undefined || !writeString(key, value)) {
      for (const [name, original] of undo) {
        if (original === null) removeItem(name);
        else writeString(name, original);
      }
      unreadable();
    }
    undo.set(key, before);
  }
}

export async function pluginStore(cancelled: () => boolean) {
  const system = await readSystemPlugins();
  let baseline: PluginSnapshot | undefined;
  return {
    capture(base?: PluginSnapshot) {
      baseline = base;
      return localPlugins(base, system);
    },
    async apply(target: PluginSnapshot, expected: PluginSnapshot): Promise<"saved" | "retry"> {
      const current = await readSystemPlugins();
      const written = await withPluginDataLock(() => {
        if (cancelled() || stable(localPlugins(baseline, current)) !== stable(expected)) return false;
        commit(prepareWrites(target));
        return true;
      });
      if (!written) return "retry";
      await applySystemPlugins(current, target, cancelled);
      return "saved";
    },
  };
}
