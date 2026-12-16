// Seam 2 regression: verifies macOS v1 capability gating in a real browser DOM across
// Settings sidebar, General, Appearance, Messages, Agents, Clipboard, Translation, and Plugins.
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../src/styles/tokens.css";
import "../../src/styles/fonts.css";
import "../../src/styles/base.css";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import { SettingsWindow } from "../../src/windows/settings/SettingsWindow";
import { NATIVE_PLUGINS_KEY } from "../../src/features/plugins/native";
import { PLUGIN_MARKET_ENABLED } from "../../src/features/releaseFlags.ts";
import {
  MACOS_V1_PLATFORM_CAPABILITIES,
  WINDOWS_PLATFORM_CAPABILITIES,
} from "../../src/lib/platformCapabilities";
import { commands, setMockPlatformCapabilities } from "./settingsMocks";

const query = new URLSearchParams(location.search);
const locale = query.get("lang") === "en" ? "en" : "zh-CN";
Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });

const original = new Map(Object.entries(localStorage).filter(([key]) => key.startsWith("fly-island-")));
const restore = () => {
  setMockPlatformCapabilities(WINDOWS_PLATFORM_CAPABILITIES);
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith("fly-island-"))) {
    if (!original.has(key)) localStorage.removeItem(key);
  }
  for (const [key, value] of original) localStorage.setItem(key, value);
};
window.addEventListener("beforeunload", restore);

localStorage.setItem(LOCALE_STORAGE_KEY, locale);
localStorage.setItem("fly-island-settings", JSON.stringify({
  autoTuck: true,
  translationEnabled: true,
  agentShowCursor: true,
  agentShowAntigravity: true,
}));
localStorage.setItem("fly-island-translation-settings", JSON.stringify({
  provider: "mymemory",
  shortcut: "Ctrl+Alt+F",
}));
// Pre-populate both Tier A (supported on macOS) and Tier B/C (Windows-only) native plugins
// to prove stale/synced config never leaks unsupported pages or cards on macOS.
localStorage.setItem(NATIVE_PLUGINS_KEY, JSON.stringify([
  "clockWeather",
  "cursor",
  "battery",
  "screenshot",
  "window-topmost",
  "dingtalk",
  "feishu",
  "wecom",
  "telegram",
  "externalStorage",
  "kimiCode",
  "zcode",
  "hermes",
]));
localStorage.removeItem("fly-island-settings-legacy-ui");

setMockPlatformCapabilities(MACOS_V1_PLATFORM_CAPABILITIES);

const messages: string[] = [];
const consoleErrors: string[] = [];
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  consoleErrors.push(args.map(String).join(" "));
  origConsoleError(...args);
};

const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  messages.push(`PASS ${message}`);
};
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const element = <T extends HTMLElement>(selector: string) => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
};
const openPage = async (category: string) => {
  const button = element<HTMLButtonElement>(`.settings-sidebar__item[data-category='${category}']`);
  await act(async () => { button.click(); });
  await wait();
};
const categories = () =>
  [...document.querySelectorAll<HTMLElement>(".settings-sidebar__item[data-category]")].map((item) => item.dataset.category!);

const t = TRANSLATIONS[locale];
const root = createRoot(document.getElementById("root")!);

try {
  await act(async () => {
    root.render(<StrictMode><I18nProvider><SettingsWindow /></I18nProvider></StrictMode>);
  });
  await wait();

  // 1. Sidebar hides all Tier B/C categories even when previously enabled in localStorage.
  const listed = categories();
  const forbiddenCategories = [
    "music",
    "battery",
    "screenshot",
    "devices",
    "plugin:window-topmost",
    "plugin:externalStorage",
    "plugin:eye-care",
    "plugin:wireless-battery",
  ];
  check(
    forbiddenCategories.every((cat) => !listed.includes(cat)),
    `macOS sidebar hides unsupported categories (got: ${listed.join(",")})`,
  );
  check(
    ["general", "appearance", "todos", "translation", "clipboard", "messages", "agents", "clockWeather", "plugins", "about"]
      .every((cat) => listed.includes(cat)),
    "macOS sidebar keeps all Tier A categories and supported clockWeather plugin",
  );

  // 2. General page hides keepVisibleWhileLyrics and shows Cmd drag copy.
  await openPage("general");
  const generalPanel = element(".editor-panel");
  const generalText = generalPanel.textContent ?? "";
  check(!generalText.includes(t.settings.keepVisible.keepVisibleWhileLyrics), "General hides keepVisibleWhileLyrics on macOS");
  check(generalText.includes(t.settings.position.expandedCmdDrag), "General shows macOS Cmd-drag hint");
  check(generalPanel.scrollWidth <= generalPanel.clientWidth, "General has no horizontal overflow");

  // 3. Appearance page hides lyrics priority row, cover toggle, and music/battery collapsed slots.
  await openPage("appearance");
  const appearancePanel = element(".editor-panel");
  const appearanceText = appearancePanel.textContent ?? "";
  check(!appearanceText.includes(t.settings.appearance.collapsedIsland.items.lyrics.name), "Appearance hides lyrics collapsed priority on macOS");
  check(!appearanceText.includes(t.settings.appearance.collapsedIsland.showCover), "Appearance hides song cover toggle on macOS");
  check(appearanceText.includes(t.settings.appearance.collapsedIsland.items.agent.name), "Appearance keeps agent priority row");
  const slotIds = [...appearancePanel.querySelectorAll<HTMLElement>("[data-slot]")].map((el) => el.dataset.slot);
  check(!slotIds.includes("music") && !slotIds.includes("battery"), "Appearance collapsed layout hides music and battery slots on macOS");
  check(appearancePanel.scrollWidth <= appearancePanel.clientWidth, "Appearance has no horizontal overflow");

  // 4. Messages page hides QQ / WeChat / Telegram / Office IM / Notification Capture, keeps Mail.
  await openPage("messages");
  const messagesPanel = element(".editor-panel");
  const messagesText = messagesPanel.textContent ?? "";
  check(!messagesText.includes(t.settings.messageSources.qqTitle), "Messages hides QQ notifications on macOS");
  check(!messagesText.includes(t.settings.messageSources.wechatTitle), "Messages hides WeChat reminders on macOS");
  check(!messagesText.includes(t.settings.plugins.market.items.telegram.name), "Messages hides Telegram on macOS");
  check(messagesText.includes("demo@qq.com"), "Messages keeps IMAP mail accounts on macOS");
  check(messagesPanel.scrollWidth <= messagesPanel.clientWidth, "Messages has no horizontal overflow");

  // 5. Agents page keeps Tier A tool cards (Claude Code, Codex, Cursor) and hides Windows-only tool cards.
  await openPage("agents");
  const agentsPanel = element(".editor-panel");
  const toolListText = element(".agent-tool-list").textContent ?? "";
  check(toolListText.includes("Claude Code") && toolListText.includes("Codex") && toolListText.includes("Cursor"), "Agents keeps Claude Code, Codex and Cursor cards on macOS");
  check(!toolListText.includes("WorkBuddy") && !toolListText.includes("DSH") && !toolListText.includes("Z Code") && !toolListText.includes("Kimi"), "Agents hides unsupported Tier B/C agent cards on macOS");
  check(agentsPanel.scrollWidth <= agentsPanel.clientWidth, "Agents has no horizontal overflow");

  // 6. Translation & Clipboard pages render macOS shortcut glyphs (⌃⌥ / ⌃⇧) instead of Ctrl+Alt.
  await openPage("translation");
  const translationPanel = element(".editor-panel");
  const translationShortcutBtn = translationPanel.querySelector<HTMLButtonElement>(".shortcut-record-button");
  check(
    Boolean(translationShortcutBtn?.textContent?.includes("⌃") && translationShortcutBtn?.textContent?.includes("⌥")),
    `Translation renders macOS shortcut glyphs (got: ${translationShortcutBtn?.textContent ?? "missing"})`,
  );
  check(translationPanel.scrollWidth <= translationPanel.clientWidth, "Translation has no horizontal overflow");

  await openPage("clipboard");
  const clipboardPanel = element(".editor-panel");
  check(clipboardPanel.scrollWidth <= clipboardPanel.clientWidth, "Clipboard has no horizontal overflow");

  // 7. Plugins page filters out Tier B/C base, native, and packaged market cards.
  await openPage("plugins");
  const pluginsPanel = element(".editor-panel");
  const cardTitles = [...pluginsPanel.querySelectorAll<HTMLElement>(".plugin-card h3, .plugin-card__name")]
    .map((el) => el.textContent?.trim() ?? "");
  const market = t.settings.plugins.market.items;
  if (PLUGIN_MARKET_ENABLED) {
    const forbiddenCards = [
      market.battery.name,
      market.screenshot.name,
      market["window-topmost"].name,
      market.dingtalk.name,
      market.feishu.name,
      market.wecom.name,
      market.telegram.name,
      market.externalStorage.name,
      market["eye-care"].name,
      market["device-battery"].name,
      market["wireless-battery"].name,
    ];
    check(
      forbiddenCards.every((name) => !cardTitles.includes(name)),
      "Plugins market hides Tier B/C native and packaged cards on macOS",
    );
    check(
      cardTitles.includes(market.clockWeather.name) && cardTitles.includes(market.calendarMarks.name),
      "Plugins market keeps Tier A cross-platform cards on macOS",
    );
  }
  const basicText = pluginsPanel.textContent ?? "";
  check(
    !basicText.includes(t.settings.modules.music) && !basicText.includes(t.settings.messageSources.qqTitle),
    "Plugins page hides Windows-only base module cards on macOS",
  );
  check(pluginsPanel.scrollWidth <= pluginsPanel.clientWidth, "Plugins page has no horizontal overflow");

  // 8. Unsupported native commands were never invoked during the entire macOS walk.
  const forbiddenCommands = [
    "get_notebook_battery",
    "get_media_state",
    "get_media_diagnostics",
    "get_qq_notification_state",
    "get_wechat_reminder_state",
    "get_telegram_notification_state",
    "get_notification_capture_config",
    "get_workbuddy_usage",
    "get_zcode_usage",
  ];
  const calledForbidden = forbiddenCommands.filter((cmd) => commands.includes(cmd));
  check(calledForbidden.length === 0, `No unsupported Windows commands called on macOS (called: ${calledForbidden.join(",")})`);
  check(consoleErrors.length === 0, `Zero console errors during macOS capability walk (got: ${consoleErrors.join(" | ")})`);

  // 9. Switching back to Windows capabilities restores hidden categories cleanly.
  await act(async () => { setMockPlatformCapabilities(WINDOWS_PLATFORM_CAPABILITIES); });
  await wait();
  check(categories().includes("music") && categories().includes("battery"), "Restoring Windows capabilities brings back music and battery sidebar entries");

  document.documentElement.dataset.testResult = "passed";
  messages.push("ALL PASS");
} catch (error) {
  document.documentElement.dataset.testResult = "failed";
  messages.push(`FAIL ${String(error)}`);
  origConsoleError(error);
} finally {
  console.error = origConsoleError;
  restore();
  document.getElementById("results")!.textContent = messages.join("\n");
}
