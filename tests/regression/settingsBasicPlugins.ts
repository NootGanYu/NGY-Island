import { act } from "react";
import { TRANSLATIONS } from "../../src/i18n";
import { BASIC_PLUGIN_IDS, NATIVE_PLUGINS_KEY } from "../../src/features/plugins/native/storage";
import { saveLegacySettingsUi } from "../../src/windows/settings/legacyUi";
import { checkPluginInstallKeepsScroll } from "./pluginInstallScroll";

export async function checkBasicPlugins(
  open: (category: string) => Promise<void>,
  check: (value: unknown, label: string) => void,
) {
  const { categories, messageSources, plugins: { market } } = TRANSLATIONS["zh-CN"].settings;
  const card = (name = categories.todos) => [...document.querySelectorAll<HTMLElement>(".editor-panel .plugin-card")]
    .find((item) => item.querySelector("h3")?.textContent === name)!;
  const click = async (label: string) => {
    await act(async () => card().querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click());
  };
  const enabled = () => JSON.parse(localStorage.getItem("fly-island-settings")!).todoEnabled;
  const stored = () => JSON.parse(localStorage.getItem(NATIVE_PLUGINS_KEY) ?? "[]") as string[];
  const initial = stored();
  await act(async () => { saveLegacySettingsUi(true); });
  await open("plugins");
  check(!document.querySelector(".plugin-card .plugin-authors, .plugin-card .plugin-card__author, .plugin-card .plugin-card__author-link"),
    "Plugin cards omit author and GitHub links in classic mode too");
  const labels = [categories.todos, categories.music, categories.translation, TRANSLATIONS["zh-CN"].island.pageNames.clipboard,
    categories.shelf, messageSources.qqTitle, messageSources.wechatTitle, categories.mail, messageSources.captureTitle, categories.agents];
  check(labels.length === BASIC_PLUGIN_IDS.length && labels.every((label) => card(label)), "All ten basic plugins have real market cards");
  check(card().querySelector(".plugin-card__description")?.textContent === market.basicDescriptions["base-todo"],
    "Basic plugin cards show full descriptions matching market cards");
  check(card().classList.contains("plugin-card--installed"), "Basic todo starts with the original module state");
  await click(market.enableNamed(categories.todos));
  check(!enabled() && stored().includes("base-todo") && card().classList.contains("plugin-card--disabled")
    && !document.querySelector("[data-category=todos]") && !card().querySelector(`[aria-label="${market.openSettingsNamed(categories.todos)}"]`),
    "Pausing a basic plugin hides its sidebar entry and settings button while retaining the installation");
  await click(market.enableNamed(categories.todos));
  check(enabled() && Boolean(document.querySelector("[data-category=todos]"))
    && Boolean(card().querySelector(`[aria-label="${market.openSettingsNamed(categories.todos)}"]`)),
    "Re-enabling a basic plugin restores its sidebar entry and settings button");
  await click(market.openSettingsNamed(categories.todos));
  const toggle = document.querySelector<HTMLInputElement>(".editor-panel input[role=switch]")!;
  check(document.querySelector("[data-category=todos][aria-current=page]") && toggle.checked, "Card opens the enabled todo settings");
  await act(async () => toggle.click());
  check(!enabled() && !document.querySelector("[data-category=todos]") && document.querySelector("[data-category=plugins][aria-current=page]"),
    "Turning off a basic module from its page hides its sidebar entry and falls back to Plugins");
  await click(market.enableNamed(categories.todos));
  check(enabled() && !card().classList.contains("plugin-card--disabled"), "Plugin switch re-enables the module and updates the card");
  await click(market.uninstallNamed(categories.todos));
  check(!enabled() && !stored().includes("base-todo") && !card().querySelector("[role=switch]"),
    "Uninstall disables the feature and drops its installed marker");
  await click(market.installNamed(categories.todos));
  check(enabled() && initial.every((id) => stored().includes(id)), "Reinstall enables the feature and preserves other plugins");
  await open("agentConnect");
  check(document.querySelector(".agent-tool-list__market") && !document.querySelector('[data-settings-row="master"]'),
    "Classic AI connection page lists tools separately");
  await open("agents");
  check(document.querySelector('[data-settings-row="master"]') && !document.querySelector(".agent-tool-list__market"),
    "Classic sessions page keeps its own switches");
  await act(async () => { saveLegacySettingsUi(false); });
  await checkPluginInstallKeepsScroll(open, check);
}
