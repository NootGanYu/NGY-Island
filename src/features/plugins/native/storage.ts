import { readJson, writeJson } from "../../../lib/storage.ts";
import { NATIVE_PLUGIN_IDS, type NativePluginId } from "./catalog.ts";

/** Installed built-in plugins, as a list of ids in the order they were installed. */
export const NATIVE_PLUGINS_KEY = "fly-island-native-plugins";
export const DISABLED_NATIVE_PLUGINS_KEY = "fly-island-native-plugins-disabled";

// These ship with the app. Their original module switches own runtime state, including
// changes from a feature page. The market only needs a record for a paused installation.
export const BASIC_PLUGIN_IDS = [
  "base-todo", "base-music", "base-translation", "base-clipboard", "base-shelf",
  "base-qq", "base-wechat", "base-mail", "base-capture", "base-agents",
] as const;
export type BasicPluginId = (typeof BASIC_PLUGIN_IDS)[number];
export type BuiltinId = NativePluginId | BasicPluginId;
const knownIds = new Set<string>([...NATIVE_PLUGIN_IDS, ...BASIC_PLUGIN_IDS]);

type NativePluginFlags = Readonly<Record<NativePluginId, boolean>>;
export type InstalledNativePlugins = NativePluginFlags;
export type NativePluginStates = Readonly<{ installed: NativePluginFlags; enabled: NativePluginFlags; basics: ReadonlySet<BuiltinId> }>;

function pluginIds(value: unknown): BuiltinId[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is BuiltinId => knownIds.has(id)))] : [];
}

function pluginFlags(predicate: (id: NativePluginId) => boolean): NativePluginFlags {
  return Object.fromEntries(NATIVE_PLUGIN_IDS.map((id) => [id, predicate(id)])) as Record<NativePluginId, boolean>;
}

export function normalizeInstalledNativePlugins(value: unknown): InstalledNativePlugins {
  const ids = pluginIds(value);
  return pluginFlags((id) => ids.includes(id));
}

export function normalizeNativePluginStates(installedValue: unknown, disabledValue: unknown): NativePluginStates {
  const installed = normalizeInstalledNativePlugins(installedValue);
  const disabled = pluginIds(disabledValue);
  const basics = new Set(pluginIds(installedValue).filter((id) => id.startsWith("base-")));
  return { installed, basics, enabled: pluginFlags((id) => installed[id] && !disabled.includes(id)) };
}

export function loadInstalledNativePlugins(): InstalledNativePlugins {
  return normalizeInstalledNativePlugins(readJson(NATIVE_PLUGINS_KEY));
}

export function loadNativePluginStates(): NativePluginStates {
  return normalizeNativePluginStates(readJson(NATIVE_PLUGINS_KEY), readJson(DISABLED_NATIVE_PLUGINS_KEY));
}

function saveNativePluginDisabled(id: BuiltinId, disabled: boolean) {
  const ids = pluginIds(readJson(DISABLED_NATIVE_PLUGINS_KEY));
  if (ids.includes(id) === disabled) return true;
  return writeJson(DISABLED_NATIVE_PLUGINS_KEY, disabled ? [...ids, id] : ids.filter((item) => item !== id));
}

export function saveNativePluginEnabled(id: NativePluginId, enabled: boolean) {
  return loadInstalledNativePlugins()[id] && saveNativePluginDisabled(id, !enabled);
}

export function saveNativePluginInstalled(id: BuiltinId, installed: boolean) {
  const ids = pluginIds(readJson(NATIVE_PLUGINS_KEY)).filter((item) => item !== id);
  // Clear a stale disable marker before installing, or after the plugin is no longer active.
  if (installed) return saveNativePluginDisabled(id, false) && writeJson(NATIVE_PLUGINS_KEY, [...ids, id]);
  return writeJson(NATIVE_PLUGINS_KEY, ids) && saveNativePluginDisabled(id, false);
}
