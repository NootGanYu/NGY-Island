import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PLATFORM_CAPABILITIES,
  MACOS_V1_PLATFORM_CAPABILITIES,
  WINDOWS_PLATFORM_CAPABILITIES,
  isBasicPluginSupported,
  isBuiltinAgentSupported,
  isCollapsedSlotSupported,
  isMacOs,
  isNativePluginSupported,
  isPackagedPluginSupported,
  isSettingsCategorySupported,
  normalizePlatformCapabilities,
  unsupportedCollapsedSlots,
} from "../../src/lib/platformCapabilities.ts";
import { COLLAPSED_SLOTS } from "../../src/features/appearance/settingsLimits.ts";
import {
  placeCollapsedLayout,
  visibleCollapsedSlots,
} from "../../src/features/appearance/collapsedLayout.ts";
import { NATIVE_PLUGINS } from "../../src/features/plugins/native/catalog.ts";
import { placedPlugins } from "../../src/features/plugins/placement.ts";
import { settingsGroups } from "../../src/windows/settings/categories.ts";

test("platform capability presets preserve full Windows capabilities and gate Tier B/C on macOS v1", () => {
  assert.equal(isMacOs(WINDOWS_PLATFORM_CAPABILITIES), false);
  assert.equal(isMacOs(MACOS_V1_PLATFORM_CAPABILITIES), true);
  assert.deepEqual(DEFAULT_PLATFORM_CAPABILITIES, WINDOWS_PLATFORM_CAPABILITIES);

  // Tier B & C disabled on macOS v1
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.mediaControl, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.notebookBattery, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.eyeCare, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.screenshot, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.windowTopmost, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.qqNotifications, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.wechatReminders, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.telegramNotifications, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.officeImNotifications, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.notificationCapture, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.externalStorage, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.deviceBattery, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.wirelessBattery, false);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.musicPlugins, false);

  // Tier A enabled on macOS v1
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.agentClaudeCode, true);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.agentCodex, true);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.agentCursor, true);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.agentAntigravity, true);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.pluginRuntime, true);
  assert.equal(MACOS_V1_PLATFORM_CAPABILITIES.pluginMarket, true);
});

test("normalizePlatformCapabilities fills missing fields using OS-specific defaults", () => {
  const macPartial = normalizePlatformCapabilities({ os: "macos", clipboardAutoPasteAuthorized: true });
  assert.equal(macPartial.os, "macos");
  assert.equal(macPartial.mediaControl, false);
  assert.equal(macPartial.clipboardAutoPasteAuthorized, true);

  const winPartial = normalizePlatformCapabilities({ os: "windows", mediaControl: false });
  assert.equal(winPartial.os, "windows");
  assert.equal(winPartial.mediaControl, false);
  assert.equal(winPartial.qqNotifications, true);
});

test("capability predicates filter native/basic/packaged plugins, settings categories, and built-in agents", () => {
  assert.equal(isNativePluginSupported("appleMusicLyrics", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("window-topmost", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("screenshot", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("battery", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("dingtalk", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("telegram", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("externalStorage", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("cursor", MACOS_V1_PLATFORM_CAPABILITIES), true);
  assert.equal(isNativePluginSupported("antigravity", MACOS_V1_PLATFORM_CAPABILITIES), true);
  assert.equal(isNativePluginSupported("kimiCode", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isNativePluginSupported("goldPrice", MACOS_V1_PLATFORM_CAPABILITIES), true);
  assert.equal(isNativePluginSupported("mail", MACOS_V1_PLATFORM_CAPABILITIES), true);

  assert.equal(isBasicPluginSupported("base-music", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isBasicPluginSupported("base-qq", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isBasicPluginSupported("base-wechat", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isBasicPluginSupported("base-capture", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isBasicPluginSupported("base-todo", MACOS_V1_PLATFORM_CAPABILITIES), true);

  assert.equal(isPackagedPluginSupported("eye-care", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isPackagedPluginSupported("device-battery", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isPackagedPluginSupported("wireless-battery", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isPackagedPluginSupported("minimax", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isPackagedPluginSupported("custom-third-party", MACOS_V1_PLATFORM_CAPABILITIES), true);

  assert.equal(isSettingsCategorySupported("music", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isSettingsCategorySupported("screenshot", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isSettingsCategorySupported("battery", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isSettingsCategorySupported("devices", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isSettingsCategorySupported("plugin:window-topmost", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isSettingsCategorySupported("appearance", MACOS_V1_PLATFORM_CAPABILITIES), true);

  assert.equal(isBuiltinAgentSupported("claudeCode", MACOS_V1_PLATFORM_CAPABILITIES), true);
  assert.equal(isBuiltinAgentSupported("codex", MACOS_V1_PLATFORM_CAPABILITIES), true);
  assert.equal(isBuiltinAgentSupported("dsh", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isBuiltinAgentSupported("workbuddy", MACOS_V1_PLATFORM_CAPABILITIES), false);
});

test("settingsGroups and placedPlugins hide Tier B/C on macOS while keeping Windows unchanged", () => {
  const pluginCategories = ["battery", "screenshot", "plugin:window-topmost", "plugin:externalStorage"];
  const winCategories = settingsGroups(pluginCategories, WINDOWS_PLATFORM_CAPABILITIES)
    .flatMap((group) => group.categories);
  assert.ok(winCategories.includes("music"));
  assert.ok(winCategories.includes("battery"));
  assert.ok(winCategories.includes("screenshot"));
  assert.ok(winCategories.includes("plugin:window-topmost"));
  assert.ok(winCategories.includes("plugin:externalStorage"));

  const macCategories = settingsGroups(pluginCategories, MACOS_V1_PLATFORM_CAPABILITIES)
    .flatMap((group) => group.categories);
  assert.ok(!macCategories.includes("music"));
  assert.ok(!macCategories.includes("battery"));
  assert.ok(!macCategories.includes("screenshot"));
  assert.ok(!macCategories.includes("plugin:window-topmost"));
  assert.ok(!macCategories.includes("plugin:externalStorage"));
  assert.ok(macCategories.includes("appearance"));
  assert.ok(macCategories.includes("plugins"));

  const allEnabled = Object.fromEntries(NATIVE_PLUGINS.map((plugin) => [plugin.id, true]));
  const winPlaced = placedPlugins(allEnabled, {}, allEnabled, WINDOWS_PLATFORM_CAPABILITIES);
  const macPlaced = placedPlugins(allEnabled, {}, allEnabled, MACOS_V1_PLATFORM_CAPABILITIES);
  assert.ok(winPlaced.some((p) => p.id === "battery"));
  assert.ok(winPlaced.some((p) => p.id === "screenshot"));
  assert.ok(!macPlaced.some((p) => p.id === "battery" || p.id === "screenshot" || p.id === "window-topmost" || p.id === "externalStorage"));
  assert.ok(macPlaced.some((p) => p.id === "cursor"));
  assert.ok(macPlaced.some((p) => p.id === "antigravity"));
});

test("collapsed layout skips unsupported Windows slots on macOS without destroying persisted order", () => {
  assert.equal(isCollapsedSlotSupported("music", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isCollapsedSlotSupported("battery", MACOS_V1_PLATFORM_CAPABILITIES), false);
  assert.equal(isCollapsedSlotSupported("text", MACOS_V1_PLATFORM_CAPABILITIES), true);

  const unsupported = unsupportedCollapsedSlots(COLLAPSED_SLOTS, MACOS_V1_PLATFORM_CAPABILITIES);
  assert.deepEqual(unsupported, ["music", "battery"]);

  const savedOrder = ["music", "pulse", "todoIcon", "text", "centeredClock", "battery", "weather"];
  const visible = visibleCollapsedSlots(savedOrder, [], MACOS_V1_PLATFORM_CAPABILITIES);
  assert.deepEqual(visible, ["pulse", "todoIcon", "text", "centeredClock", "weather"]);

  // Rearranging visible slots keeps unsupported Windows slots in their saved positions.
  const reordered = placeCollapsedLayout(
    savedOrder,
    ["weather", "pulse", "todoIcon", "text", "centeredClock"],
    unsupported,
  );
  assert.equal(reordered[0], "music");
  assert.equal(reordered[5], "battery");
  assert.equal(reordered[1], "weather");
});
