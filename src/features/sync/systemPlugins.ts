import { getPlatformCapabilities, isPackagedPluginSupported } from "../../lib/platformCapabilities.ts";
import { syncClipboardEnabled } from "../clipboard";
import {
  isQQNotificationsEnabled, isWeChatRemindersEnabled, saveQQNotificationsEnabled, saveWeChatRemindersEnabled,
  setQQNotificationsEnabled, setWeChatRemindersEnabled,
} from "../messages";
import { getCaptureConfig, setCaptureConfig } from "../notification-capture";
import { getPlugins, MARKET_PACKAGES, setPluginEnabled, setPluginSetting, type InstalledPlugin } from "../plugins";
import type { PluginSnapshot, PluginSwitch } from "./data/index.ts";

type Switch = { enabled: boolean; change: (enabled: boolean) => Promise<unknown> };
type Preference = { value: boolean | string; valid: (value: unknown) => boolean; change: (value: boolean | string) => Promise<void> };
export type SystemPlugins = { switches: Record<string, Switch>; preferences: Record<string, Preference> };

function addPackage(result: SystemPlugins, id: string, plugin: InstalledPlugin) {
  result.switches[id] = { enabled: plugin.enabled, change: (enabled) => setPluginEnabled(id, enabled) };
  // A package must already be installed and approved on this device. Never transfer
  // package files, arbitrary text, secret settings, registry URLs or live reports.
  for (const field of plugin.manifest.settings) {
    const value = plugin.settings[field.key] ?? field.default;
    const valid = (v: unknown) => {
      if (field.type === "toggle") return typeof v === "boolean";
      if (field.type === "number") return typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))
        && Number(v) >= (field.min ?? -Infinity) && Number(v) <= (field.max ?? Infinity);
      return (field.type === "select" || field.type === "choice") && field.options.some((item) => item.value === v);
    };
    if (valid(value)) result.preferences["package/" + id + "/" + field.key] = {
      value, valid, change: (next) => setPluginSetting(id, field.key, next),
    };
  }
}

export async function readSystemPlugins(): Promise<SystemPlugins> {
  const capabilities = getPlatformCapabilities();
  const result: SystemPlugins = { switches: {}, preferences: {} };
  const [clipboard, capture, packages] = await Promise.all([
    syncClipboardEnabled(),
    capabilities.notificationCapture ? getCaptureConfig().then((s) => s.enabled) : undefined,
    capabilities.pluginRuntime ? getPlugins().then((s) => s.registry.installed) : undefined,
  ]);
  if (typeof clipboard !== "boolean") throw new Error("todo-sync:storage");
  result.switches["base-clipboard"] = { enabled: clipboard, change: syncClipboardEnabled };
  if (capabilities.qqNotifications) result.switches["base-qq"] = {
    enabled: isQQNotificationsEnabled(),
    change: async (next) => { await setQQNotificationsEnabled(next); saveQQNotificationsEnabled(next); },
  };
  if (capabilities.wechatReminders) result.switches["base-wechat"] = {
    enabled: isWeChatRemindersEnabled(),
    change: async (next) => { await setWeChatRemindersEnabled(next); saveWeChatRemindersEnabled(next); },
  };
  if (capture !== undefined) result.switches["base-capture"] = {
    enabled: capture, change: async (enabled) => setCaptureConfig({ ...await getCaptureConfig(), enabled }),
  };
  for (const { id } of MARKET_PACKAGES) {
    const installed = packages?.[id];
    if (installed && !installed.development && isPackagedPluginSupported(id)) addPackage(result, id, installed);
  }
  return result;
}

export function projectSystemPlugins(system: SystemPlugins, switches: Record<string, PluginSwitch>,
  preferences: Record<string, unknown>, installed: ReadonlySet<string>) {
  for (const [id, { enabled }] of Object.entries(system.switches)) {
    switches[id] = enabled ? "on" : installed.has(id) || !id.startsWith("base-") ? "off" : "absent";
  }
  for (const [key, { value }] of Object.entries(system.preferences)) preferences[key] = value;
}

export async function applySystemPlugins(system: SystemPlugins, target: PluginSnapshot, cancelled: () => boolean) {
  for (const [key, field] of Object.entries(system.preferences)) {
    const next = target.preferences[key];
    if (next === undefined || next === field.value) continue;
    if ((typeof next !== "boolean" && typeof next !== "string") || !field.valid(next)) throw new Error("todo-sync:response");
    if (cancelled()) return;
    await field.change(next);
  }
  for (const [id, entry] of Object.entries(system.switches)) {
    const next = target.switches[id];
    if (!next || (next === "on") === entry.enabled) continue;
    if (cancelled()) return;
    await entry.change(next === "on");
  }
}
