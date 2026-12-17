// Platform capability manifest shared across all windows, settings, plugins and layout logic.
// Pure module (no React or Tauri imports) so Node unit tests can load it directly.

/** Mirrors `PlatformCapabilities` in `src-tauri/src/system/platform_capabilities.rs`. */
export type PlatformCapabilities = {
  os: string;
  arch: string;
  mediaControl: boolean;
  notebookBattery: boolean;
  eyeCare: boolean;
  screenshot: boolean;
  screenRecording: boolean;
  windowTopmost: boolean;
  agentTodosBridge: boolean;
  qqNotifications: boolean;
  wechatReminders: boolean;
  telegramNotifications: boolean;
  officeImNotifications: boolean;
  notificationCapture: boolean;
  externalStorage: boolean;
  deviceBattery: boolean;
  wirelessBattery: boolean;
  musicPlugins: boolean;
  agentClaudeCode: boolean;
  agentCodex: boolean;
  agentCursor: boolean;
  agentAntigravity: boolean;
  agentDsh: boolean;
  agentWorkbuddy: boolean;
  agentKimiCode: boolean;
  agentCodebuddy: boolean;
  agentZcode: boolean;
  agentHermes: boolean;
  agentRelay: boolean;
  pluginRuntime: boolean;
  pluginMarket: boolean;
  packagedWindowsPlugins: boolean;
  clipboardAutoPasteAuthorized: boolean;
};

/** Full capability preset matching Windows host behavior. */
export const WINDOWS_PLATFORM_CAPABILITIES: PlatformCapabilities = {
  os: "windows",
  arch: "x86_64",
  mediaControl: true,
  notebookBattery: true,
  eyeCare: true,
  screenshot: true,
  screenRecording: true,
  windowTopmost: true,
  agentTodosBridge: true,
  qqNotifications: true,
  wechatReminders: true,
  telegramNotifications: true,
  officeImNotifications: true,
  notificationCapture: true,
  externalStorage: true,
  deviceBattery: true,
  wirelessBattery: true,
  musicPlugins: true,
  agentClaudeCode: true,
  agentCodex: true,
  agentCursor: true,
  agentAntigravity: true,
  agentDsh: true,
  agentWorkbuddy: true,
  agentKimiCode: true,
  agentCodebuddy: true,
  agentZcode: true,
  agentHermes: true,
  agentRelay: true,
  pluginRuntime: true,
  pluginMarket: true,
  packagedWindowsPlugins: true,
  clipboardAutoPasteAuthorized: true,
};

/** macOS v1 capability preset: Tier A enabled, Tier B/C disabled. */
export const MACOS_V1_PLATFORM_CAPABILITIES: PlatformCapabilities = {
  os: "macos",
  arch: "aarch64",
  mediaControl: false,
  notebookBattery: false,
  eyeCare: false,
  screenshot: false,
  screenRecording: false,
  windowTopmost: false,
  agentTodosBridge: false,
  qqNotifications: false,
  wechatReminders: false,
  telegramNotifications: false,
  officeImNotifications: false,
  notificationCapture: false,
  externalStorage: false,
  deviceBattery: false,
  wirelessBattery: false,
  musicPlugins: false,
  agentClaudeCode: true,
  agentCodex: true,
  agentCursor: true,
  agentAntigravity: true,
  agentDsh: false,
  agentWorkbuddy: false,
  agentKimiCode: false,
  agentCodebuddy: false,
  agentZcode: false,
  agentHermes: false,
  agentRelay: false,
  pluginRuntime: true,
  pluginMarket: true,
  packagedWindowsPlugins: false,
  clipboardAutoPasteAuthorized: false,
};

export const DEFAULT_PLATFORM_CAPABILITIES: PlatformCapabilities = WINDOWS_PLATFORM_CAPABILITIES;

let currentCapabilities: PlatformCapabilities = DEFAULT_PLATFORM_CAPABILITIES;
const listeners = new Set<() => void>();

export function getPlatformCapabilities(): PlatformCapabilities {
  return currentCapabilities;
}

export function setPlatformCapabilities(next: PlatformCapabilities): PlatformCapabilities {
  currentCapabilities = next;
  listeners.forEach((listener) => listener());
  return currentCapabilities;
}

export function resetPlatformCapabilities(): void {
  setPlatformCapabilities(DEFAULT_PLATFORM_CAPABILITIES);
}

export function subscribePlatformCapabilities(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isMacOs(capabilities: PlatformCapabilities = currentCapabilities): boolean {
  return capabilities.os === "macos";
}

export function normalizePlatformCapabilities(value: unknown): PlatformCapabilities {
  if (!value || typeof value !== "object") return DEFAULT_PLATFORM_CAPABILITIES;
  const raw = value as Partial<PlatformCapabilities>;
  const fallback = raw.os === "macos" ? MACOS_V1_PLATFORM_CAPABILITIES : WINDOWS_PLATFORM_CAPABILITIES;
  return {
    ...fallback,
    ...Object.fromEntries(
      (Object.keys(fallback) as (keyof PlatformCapabilities)[]).flatMap((key) => {
        const entry = raw[key];
        if (typeof entry === typeof fallback[key]) return [[key, entry]];
        return [];
      }),
    ),
  };
}

/** Whether a built-in native plugin card & feature is available on this platform. */
export function isNativePluginSupported(
  id: string,
  capabilities: PlatformCapabilities = currentCapabilities,
): boolean {
  switch (id) {
    case "appleMusicLyrics":
      return capabilities.mediaControl;
    case "window-topmost":
      return capabilities.windowTopmost;
    case "screenshot":
      return capabilities.screenshot;
    case "battery":
      return capabilities.notebookBattery;
    case "dingtalk":
    case "feishu":
    case "wecom":
      return capabilities.officeImNotifications;
    case "telegram":
      return capabilities.telegramNotifications;
    case "externalStorage":
      return capabilities.externalStorage;
    case "cursor":
      return capabilities.agentCursor;
    case "antigravity":
      return capabilities.agentAntigravity;
    case "kimiCode":
      return capabilities.agentKimiCode;
    case "codebuddy":
      return capabilities.agentCodebuddy;
    case "zcode":
      return capabilities.agentZcode;
    case "hermes":
      return capabilities.agentHermes;
    case "relay":
      return capabilities.agentRelay;
    default:
      return true;
  }
}

/** Whether a base module card on the Plugins page is available on this platform. */
export function isBasicPluginSupported(
  id: string,
  capabilities: PlatformCapabilities = currentCapabilities,
): boolean {
  switch (id) {
    case "base-music":
      return capabilities.mediaControl;
    case "base-qq":
      return capabilities.qqNotifications;
    case "base-wechat":
      return capabilities.wechatReminders;
    case "base-capture":
      return capabilities.notificationCapture;
    default:
      return true;
  }
}

/** Whether a packaged market plugin card is supported on this platform. */
export function isPackagedPluginSupported(
  id: string,
  capabilities: PlatformCapabilities = currentCapabilities,
): boolean {
  switch (id) {
    case "device-battery":
      return capabilities.deviceBattery;
    case "eye-care":
      return capabilities.eyeCare;
    case "wireless-battery":
      return capabilities.wirelessBattery;
    case "minimax":
    case "doubao-sessions":
      return capabilities.packagedWindowsPlugins;
    default:
      return capabilities.pluginRuntime;
  }
}

/** Whether a settings sidebar category / standalone page is supported on this platform. */
export function isSettingsCategorySupported(
  category: string,
  capabilities: PlatformCapabilities = currentCapabilities,
): boolean {
  switch (category) {
    case "music":
      return capabilities.mediaControl;
    case "devices":
      return capabilities.deviceBattery;
    case "screenshot":
      return capabilities.screenshot;
    case "battery":
      return capabilities.notebookBattery;
    case "plugin:window-topmost":
      return capabilities.windowTopmost;
    case "plugin:externalStorage":
      return capabilities.externalStorage;
    case "plugin:eye-care":
      return capabilities.eyeCare;
    case "plugin:wireless-battery":
      return capabilities.wirelessBattery;
    default:
      return true;
  }
}

/** Whether a built-in AI Agent provider is supported on this platform. */
export function isBuiltinAgentSupported(
  id: string,
  capabilities: PlatformCapabilities = currentCapabilities,
): boolean {
  switch (id) {
    case "claudeCode":
      return capabilities.agentClaudeCode;
    case "codex":
      return capabilities.agentCodex;
    case "dsh":
      return capabilities.agentDsh;
    case "workbuddy":
      return capabilities.agentWorkbuddy;
    default:
      return true;
  }
}

/** Whether a collapsed island slot is available on this platform. */
export function isCollapsedSlotSupported(
  slot: string,
  capabilities: PlatformCapabilities = currentCapabilities,
): boolean {
  switch (slot) {
    case "music":
      return capabilities.mediaControl;
    case "battery":
      return capabilities.notebookBattery;
    default:
      return true;
  }
}

/** All collapsed bar slots that must be skipped on this platform without losing saved order. */
export function unsupportedCollapsedSlots(
  slots: readonly string[],
  capabilities: PlatformCapabilities = currentCapabilities,
): string[] {
  return slots.filter((slot) => !isCollapsedSlotSupported(slot, capabilities));
}
