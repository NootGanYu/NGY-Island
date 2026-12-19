import type { IslandSettings } from "../appearance";
import { CENTERED_CLOCK_KEY, normalizeCenteredClockSettings } from "../centered-clock";
import { normalizeWorkCountdownSettings, OFF_WORK_COUNTDOWN_KEY } from "../off-work-countdown";
import { SCREENSHOT_SETTINGS_KEY, normalizeScreenshotSettings } from "../screenshot";
import { CLOCK_WEATHER_KEY, normalizeClockWeatherSettings } from "../weather";
import { WINDOW_TOPMOST_STORAGE_KEY, normalizeWindowTopmostPreferences } from "../window-topmost";
import { GOLD_ALERTS_KEY, readAlerts } from "../gold-price";
import { PREFERENCES_KEY, normalizePreferences } from "../external-storage";
import { TRANSLATION_KEY, normalizeTranslationSettings } from "../translation";
import type { BuiltinId } from "../plugins";

export const MODULES = {
  "base-todo": "todoEnabled", "base-music": "musicEnabled", "base-mail": "mailEnabled",
  "base-translation": "translationEnabled", "base-shelf": "shelfEnabled", "base-agents": "agentStatusEnabled",
} as const satisfies Partial<Record<BuiltinId, keyof IslandSettings>>;

// Project only portable user choices. In particular, never transfer custom assets,
// hotkeys, device bindings, recording folders, provider URLs or authorization.
export const DISPLAY_KEYS = {
  "base-todo": ["rotateTodos", "carryOverIncompleteTodos", "enableTodoReorder", "todoTimerEnabled",
    "todoTimerReminder", "todoTimerReminderSound", "scheduledTodoReminders", "showIdleTodoCount"],
  "base-clipboard": ["clipboardHoverPreview", "clipboardDetached", "clipboardCloseOnBlur"],
  "base-shelf": ["shelfShowCount", "shelfExpandOnDrop"],
  "base-translation": ["translationShowInBar"],
  "base-music": ["musicWaveformPlayingOnly", "lyricsChinese", "lyricWordFill", "lyricMarquee", "collapsedShowCover"],
  "base-agents": ["agentHideFinished", "agentShowElapsed", "agentShowModel", "agentShowActivity", "agentShowUsage",
    "agentAlertCompleted", "agentAlertFailed", "agentAlertWaiting", "agentShowClaudeCode", "agentShowCodex"],
  appleMusicLyrics: ["lyricsAppleMusic"], clockWeather: ["weatherShowInBar"],
  battery: ["batteryHideWhenFullInBar", "batteryHideWhenFull"],
  cursor: ["agentShowCursor"], kimiCode: ["agentShowKimiCode"], codebuddy: ["agentShowCodeBuddy"],
  antigravity: ["agentShowAntigravity"], zcode: ["agentShowZcode"], hermes: ["agentShowHermes"], relay: ["agentShowRelay"],
} as const satisfies Partial<Record<BuiltinId, readonly (keyof IslandSettings)[]>>;

type Adapter = {
  id: BuiltinId;
  key: string;
  project: (value: unknown) => object;
  partial?: true;
};

export const PREFERENCES: Adapter[] = [
  { id: "goldPrice", key: GOLD_ALERTS_KEY, project: readAlerts },
  { id: "externalStorage", key: PREFERENCES_KEY, project: normalizePreferences },
  { id: "base-translation", key: TRANSLATION_KEY, partial: true, project(value) {
    const { direction } = normalizeTranslationSettings(value);
    return { direction };
  } },
  { id: "clockWeather", key: CLOCK_WEATHER_KEY, project: normalizeClockWeatherSettings },
  { id: "offWorkCountdown", key: OFF_WORK_COUNTDOWN_KEY, project: normalizeWorkCountdownSettings },
  { id: "centeredClock", key: CENTERED_CLOCK_KEY, project: normalizeCenteredClockSettings },
  { id: "screenshot", key: SCREENSHOT_SETTINGS_KEY, partial: true, project(value) {
    const { showMagnifier, windowSnapping, showHints, scrollEnabled, recordingCopyToShelf } = normalizeScreenshotSettings(value);
    return { showMagnifier, windowSnapping, showHints, scrollEnabled, recordingCopyToShelf };
  } },
  { id: "window-topmost", key: WINDOW_TOPMOST_STORAGE_KEY, partial: true, project(value) {
    const { showBorder, playSound } = normalizeWindowTopmostPreferences(value);
    return { showBorder, playSound };
  } },
];
