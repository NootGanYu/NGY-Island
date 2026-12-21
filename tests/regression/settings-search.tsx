// pnpm dev, then open /tests/regression/settings-search.html, or run pnpm test:regression search.
// Searches the whole settings tree, then opens a result and clears the query again.
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../src/styles/tokens.css";
import "../../src/styles/fonts.css";
import "../../src/styles/base.css";
import { SettingsWindow } from "../../src/windows/settings/SettingsWindow";
import { I18nProvider, LOCALE_STORAGE_KEY } from "../../src/i18n";
import { PROJECTS_STORAGE_KEY } from "../../src/features/projects";
import { NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY } from "../../src/features/plugins";
import "./settingsMocks";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
localStorage.setItem(LOCALE_STORAGE_KEY, "zh-CN");
localStorage.removeItem("fly-island-settings");
localStorage.removeItem("fly-island-detached-settings");

const pluginKeys = [PROJECTS_STORAGE_KEY, NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY];
const previous = pluginKeys.map((key) => localStorage.getItem(key));
localStorage.setItem(NATIVE_PLUGINS_KEY, '["projects"]');
localStorage.removeItem(DISABLED_NATIVE_PLUGINS_KEY);
localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify({
  projects: [{ id: "a", name: "旧项目甲", description: "说明甲", createdAt: 1, updatedAt: 1 }],
  items: [], selectedProjectId: "a",
}));

const messages: string[] = [];
const consoleErrors: string[] = [];
const consoleError = console.error;
console.error = (...args: unknown[]) => {
  consoleErrors.push(args.map((arg) => String(arg)).join(" "));
  consoleError(...args);
};
const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  messages.push(`PASS ${message}`);
};
const element = <T extends Element = HTMLElement>(selector: string) => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
};
const typeInto = async (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const waitFor = async (probe: () => unknown, label: string) => {
  const started = performance.now();
  while (performance.now() - started < 10000) {
    // A short act per turn: updates that came from the async index build flush between turns.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
    if (probe()) return;
  }
  throw new Error(`Timed out waiting for ${label}`);
};
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 80));
});

const root = createRoot(document.getElementById("root")!);

try {
  await act(async () => {
    root.render(<StrictMode><I18nProvider><SettingsWindow /></I18nProvider></StrictMode>);
  });

  const input = () => element<HTMLInputElement>(".settings-search-field__input");
  check(input().placeholder === "搜索设置", "The sidebar has a settings search field");

  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true }));
  });
  check(document.activeElement === input(), "Ctrl+F focuses the search field");

  await typeInto(input(), "字体");
  await waitFor(() => document.querySelector(".settings-search__item")
    || document.querySelector(".settings-search__empty")?.textContent === "没有找到相关设置", "search results");
  if (!document.querySelector(".settings-search__item")) {
    throw new Error(`No search results. Panel: ${document.querySelector(".editor-panel")?.textContent} Errors: ${consoleErrors.slice(-4).join(" | ")}`);
  }
  const results = [...document.querySelectorAll<HTMLElement>(".settings-search__item")];
  check(results.length > 0 && results.some((item) => item.textContent?.includes("字体")),
    "Searching a label finds setting rows across pages");
  check(element(".settings-page__title").textContent === "搜索结果"
    && element(".settings-search__count").textContent?.includes("项"), "The panel lists the results and their count");

  const fontResult = results.find((item) => item.textContent?.includes("字体"))!;
  await act(async () => { fontResult.click(); });
  await settle();
  check(element(".settings-sidebar__item--active").getAttribute("data-category") === "appearance",
    "Picking a result opens the page that holds the setting");
  check(!!document.querySelector(".editor-panel .settings-row--found"), "The found row is brought into view and marked");

  await typeInto(input(), "自动更新");
  await waitFor(() => document.querySelector(".settings-search__item, .settings-search__empty"), "About search results");
  const updateResult = [...document.querySelectorAll<HTMLElement>(".settings-search__item")]
    .find((item) => item.querySelector(".settings-search__item-title")?.textContent === "自动更新");
  check(updateResult && !consoleErrors.some((error) => error.includes("Failed to index the about settings page")),
    "The About page indexes the automatic update switch without a rendering error");
  await act(async () => updateResult!.click());
  await waitFor(() => document.querySelector(".settings-row--found .settings-row__title")?.textContent === "自动更新",
    "automatic update highlight");
  check(element(".settings-sidebar__item--active").getAttribute("data-category") === "about"
    && document.querySelector(".settings-row--found .settings-switch input"),
    "Picking the update result opens About and highlights its switch");

  await typeInto(input(), "图标栏最多显示");
  await waitFor(() => [...document.querySelectorAll(".settings-search__item")].some((item) => item.textContent?.includes("图标栏最多显示")), "icon-bar maximum search result");
  const barResult = [...document.querySelectorAll<HTMLElement>(".settings-search__item")].find((item) => item.textContent?.includes("图标栏最多显示"))!;
  await act(async () => barResult.click());
  await settle();
  check(element(".settings-sidebar__item--active").getAttribute("data-category") === "appearance"
    && document.querySelector(".settings-row--found .settings-row__title")?.textContent === "图标栏最多显示",
  "Searching the new maximum-count setting opens and marks its row");

  await typeInto(input(), "没有这个设置项");
  await waitFor(() => document.querySelector(".settings-search__empty")?.textContent === "没有找到相关设置", "empty state");
  check(element(".settings-search__empty").textContent === "没有找到相关设置", "An unmatched query says so");

  await act(async () => {
    input().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  check(input().value === "" && !document.querySelector(".settings-search__list"), "Esc clears the query and returns to the page");

  const findProject = (text: string) => [...document.querySelectorAll<HTMLElement>(".settings-search__item")]
    .find((item) => item.textContent?.includes(text));
  const click = async (selector: string) => {
    await act(async () => {
      element(selector).click();
      await navigator.locks.request(PROJECTS_STORAGE_KEY, () => {});
    });
    await settle();
  };
  await typeInto(input(), "旧项目甲");
  await waitFor(() => findProject("旧项目甲"), "project before rename");
  await act(async () => findProject("旧项目甲")!.click());
  await waitFor(() => document.querySelector(".settings-row--found .settings-group__title"), "project search target");
  check(element(".settings-row--found .settings-group__title").textContent === "旧项目甲", "Project search lands on the group");
  await click(".settings-group:has(.projects-settings__description) .settings-group__header button");
  await typeInto(element<HTMLInputElement>(".projects-settings__form input"), "新项目乙");
  await typeInto(element<HTMLInputElement>(".projects-settings__form input:nth-child(2)"), "说明乙");
  await click(".projects-settings__form button");
  check(document.querySelector(".settings-group:has(.projects-settings__description) .settings-group__title")?.textContent === "新项目乙", "Rename saved");
  await typeInto(input(), "旧项目甲");
  await settle();
  check(!findProject("旧项目甲"), "Old project name disappears from cached search");
  await typeInto(input(), "说明甲");
  check(!findProject("说明甲"), "Old description disappears from cached search");
  await typeInto(input(), "说明乙");
  await waitFor(() => findProject("说明乙"), "new description");
  await typeInto(input(), "新项目乙");
  await waitFor(() => findProject("新项目乙"), "project after rename");
  await act(async () => findProject("新项目乙")!.click());
  await settle();
  await click(".settings-group:has(.projects-settings__description) .settings-group__header button:last-child");
  await click(".settings-group:has(.projects-settings__description) .settings-group__card .projects-settings__actions button");
  check(!document.querySelector(".projects-settings__description"), "Deletion saved");
  await typeInto(input(), "新项目乙");
  await waitFor(() => document.querySelector(".settings-search__empty") || findProject("新项目乙"), "after deletion");
  check(!findProject("新项目乙"), "Deleted project disappears from cached search");

  await typeInto(input(), "钉钉");
  await waitFor(() => findProject("钉钉"), "plugin card search result");
  await act(async () => findProject("钉钉")!.click());
  await waitFor(() => document.querySelector("[data-settings-anchor='plugin-card:dingtalk'].settings-row--found"), "plugin card highlight");
  check(element(".settings-sidebar__item--active").getAttribute("data-category") === "plugins"
    && document.querySelector("[data-settings-anchor='plugin-card:dingtalk']")?.classList.contains("settings-row--found"),
  "Searching a plugin card opens the plugins page and highlights the card");

  // Local filter on the plugins page also filters basic plugin cards and clears on global jump.
  const marketInput = () => element<HTMLInputElement>(".plugin-market-search__input");
  await typeInto(marketInput(), "no-match-xyz");
  check(document.querySelectorAll(".plugin-market__grid .plugin-card").length === 0
    && getComputedStyle(element(".plugin-market__empty")).display === "block",
  "Empty state appears when market and basic cards both match nothing");
  await typeInto(marketInput(), "待办");
  check([...document.querySelectorAll(".plugin-market__grid .plugin-card__name")].some((node) => node.textContent === "待办"),
    "Local search filters basic plugin cards as well");
  await typeInto(marketInput(), "no-match-xyz");
  await typeInto(input(), "钉钉");
  await waitFor(() => findProject("钉钉"), "plugin card search while local filter is active");
  await act(async () => findProject("钉钉")!.click());
  await waitFor(() => document.querySelector("[data-settings-anchor='plugin-card:dingtalk'].settings-row--found"), "cleared filter highlight");
  check(marketInput().value === "", "Global search clears the local plugin filter before revealing the card");

  await typeInto(input(), "NootGanYu");
  await waitFor(() => findProject("实时金价"), "plugin card author search result");
  check(Boolean(findProject("实时金价")), "Global settings search matches plugin cards by author");

  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  document.documentElement.dataset.testResult = "failed";
  messages.push(`FAIL ${String(error)}`);
  console.error(error);
} finally {
  await act(async () => root.unmount());
  pluginKeys.forEach((key, i) => previous[i] === null ? localStorage.removeItem(key) : localStorage.setItem(key, previous[i]!));
  document.getElementById("results")!.textContent = messages.join("\n");
}
