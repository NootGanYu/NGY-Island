import { clamp } from "../../utils/number.ts";
import { getPlatformCapabilities } from "../../lib/platformCapabilities.ts";
import type { ClipboardHistorySettings, ClipboardHistorySnapshot } from "./api";
import {
  DEFAULT_CLIPBOARD_SHORTCUT,
  defaultClipboardShortcut,
  normalizeClipboardShortcut,
} from "./shortcut.ts";

export const DEFAULT_CLIPBOARD_HISTORY: ClipboardHistorySnapshot = {
  settings: {
    enabled: true,
    captureImages: true,
    maxItems: 30,
    shortcut: DEFAULT_CLIPBOARD_SHORTCUT,
    shortcutEnabled: true,
    autoPaste: false,
  },
  items: [],
};

export function normalizeClipboardSettings(
  settings: ClipboardHistorySettings,
): ClipboardHistorySettings {
  const fallback = defaultClipboardShortcut(getPlatformCapabilities().os);
  return {
    ...settings,
    maxItems: clamp(Number.isFinite(settings.maxItems) ? Math.round(settings.maxItems) : 30, 5, 500),
    shortcut: normalizeClipboardShortcut(settings.shortcut, fallback),
    shortcutEnabled: settings.shortcutEnabled !== false,
    autoPaste: settings.autoPaste === true,
  };
}
