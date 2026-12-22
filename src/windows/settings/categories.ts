import {
  getPlatformCapabilities, isSettingsCategorySupported, type PlatformCapabilities,
} from "../../lib/platformCapabilities.ts";

/** Plugins always has an entry; its page follows the release flag. */
const ALL_SETTINGS_CATEGORIES = [
  "general",
  "appearance",
  "todos",
  "music",
  "devices",
  "translation",
  "clipboard",
  "messages",
  "clockWeather",
  "centeredClock",
  "screenshot",
  "battery",
  "agents",
  "plugins",
  "about",
] as const;

/** A page with a fixed name; plugins with a page of their own add `plugin:<id>` ones. */
export type StaticSettingsCategory = (typeof ALL_SETTINGS_CATEGORIES)[number];
export type SettingsCategory = StaticSettingsCategory | "agentConnect" | `plugin:${string}`;
export const SETTINGS_CATEGORIES = ALL_SETTINGS_CATEGORIES;

export type SettingsGroup = "basics" | "features" | "agents";

/**
 * Sidebar sections: app-wide settings, one page per module (QQ, WeChat and Mail share Messages,
 * the file shelf shares Clipboard), and AI Tools. A null label sets Plugins and About apart.
 */
export const SETTINGS_GROUPS: readonly { label: SettingsGroup | null; categories: readonly SettingsCategory[] }[] = [
  { label: "basics", categories: ["general", "appearance"] },
  // Installed plugins with a page of their own follow at the end of Features (features/plugins/placement.ts).
  { label: "features", categories: ["todos", "music", "translation", "clipboard", "messages"] },
  { label: "agents", categories: ["agents"] },
  { label: null, categories: ["plugins", "about"] },
];

/** The sidebar groups, with installed plugin pages at the end of Features and disabled entries hidden. */
export function settingsGroups(
  pluginCategories: readonly SettingsCategory[] = [],
  capabilities: PlatformCapabilities = getPlatformCapabilities(),
  hiddenCategories?: ReadonlySet<SettingsCategory>,
) {
  return SETTINGS_GROUPS.map((group) => {
    const categories = (group.label === "features"
      ? [...group.categories, ...pluginCategories]
      : group.categories
    ).filter((category) => isSettingsCategorySupported(category, capabilities) && !hiddenCategories?.has(category));
    return { ...group, categories };
  }).filter((group) => group.categories.length > 0);
}

export const DEFAULT_SETTINGS_CATEGORY: SettingsCategory = "general";

/** Pages that were merged into another, by their old name: what the island or a link still asks for. */
const MERGED_CATEGORIES: Readonly<Record<string, SettingsCategory>> = {
  qq: "messages",
  wechat: "messages",
  mail: "messages",
  updates: "about",
  shelf: "clipboard",
  agentAlerts: "agents",
  sounds: "agents",
  agentApprovals: "agents",
  agentConnect: "agents",
  weather: "clockWeather",
};

/** The page a category name opens, old names included; null when there is no such page. */
export function settingsCategoryFor(name: string): SettingsCategory | null {
  if ((SETTINGS_CATEGORIES as readonly string[]).includes(name)) return name as SettingsCategory;
  if (/^plugin:[a-z0-9-]+$/.test(name)) return name as SettingsCategory;
  return MERGED_CATEGORIES[name] ?? null;
}
