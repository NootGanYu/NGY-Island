// Exercise the dynamic stylesheet through the real window entry, including the platform gate.
import { createRoot } from "react-dom/client";
import { mockWindows } from "@tauri-apps/api/mocks";
import { SelectControl } from "../../src/components/controls/SelectControl";
import { SettingsGroup } from "../../src/components/settings/SettingsGroup";
import { SettingsRow } from "../../src/components/settings/SettingsRow";
import { toneOn } from "../../src/features/appearance/theme";
import "../../src/features/bookkeeping/BookkeepingPanel.css";
import { ProjectStatusSelect } from "../../src/features/projects/ProjectStatusSelect";
import { I18nProvider, LOCALE_CODES, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import { MACOS_V1_PLATFORM_CAPABILITIES, WINDOWS_PLATFORM_CAPABILITIES } from "../../src/lib/platformCapabilities";
import { requestSettingsFocus, SETTINGS_FOCUS_STORAGE_KEY } from "../../src/windows/settings/storage";
import { pluginMock, setMockPlatformCapabilities } from "./settingsMocks";

const params = new URLSearchParams(location.search);
const kind = params.get("window");
const windows = params.get("platform") === "windows";
const messages: string[] = [];
const check = (condition: boolean, label: string) => {
  if (!condition) throw new Error(label);
  messages.push(`PASS ${label}`);
};
const element = (selector: string, parent: ParentNode = document) => {
  const match = parent.querySelector<HTMLElement>(selector);
  if (!match) throw new Error(`Missing ${selector}`);
  return match;
};
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const waitFor = async (matches: () => boolean, label: string) => {
  const start = performance.now();
  while (!matches()) {
    if (performance.now() - start > 10000) throw new Error(`Timed out waiting for ${label}`);
    await frame();
  }
};
const notify = (key: string) => window.dispatchEvent(new StorageEvent("storage", {
  key, newValue: localStorage.getItem(key), storageArea: localStorage,
}));

async function checkIsland() {
  const fixtures = createRoot(element("#fixtures"));
  fixtures.render(<I18nProvider>
    {["#000000", "#FFFFFF"].map((background) => (
      <div key={background} data-tone={toneOn(background)} style={{ background }}>
        <div className="island-settings">
          <div className="settings-layout">
            <nav className="settings-sidebar" />
            <SettingsGroup><SettingsRow title="Title" /></SettingsGroup>
          </div>
        </div>
      </div>
    ))}
    <ProjectStatusSelect value="todo" title="Item" onChange={() => {}} />
    <div className="bookkeeping-panel__category">
      <SelectControl value="x" options={[{ value: "x", label: "Category" }]} ariaLabel="Category" onChange={() => {}} />
    </div>
  </I18nProvider>);
  await waitFor(() => !!document.querySelector("#fixtures .settings-row"), "embedded settings");
  const surface = (tone: string) => {
    const host = element(`#fixtures [data-tone="${tone}"]`);
    return [getComputedStyle(element(".settings-row__title", host)).color,
      getComputedStyle(element(".settings-group__card", host)).backgroundColor,
      getComputedStyle(element(".settings-sidebar", host)).backgroundColor];
  };
  const html = document.documentElement;
  const theme = html.dataset.theme!;
  html.dataset.theme = "dark";
  const dark = surface("dark");
  const light = surface("light");
  html.dataset.theme = "light";
  const darkAfter = surface("dark");
  const lightAfter = surface("light");
  check(dark.every((value, i) => value !== light[i] && value === darkAfter[i] && light[i] === lightAfter[i]),
    "Embedded text, card and sidebar follow the island background across both document schemes");
  html.dataset.theme = theme;
  const radius = (parent: string) => getComputedStyle(element(`#fixtures ${parent} .select-control__trigger`)).borderTopLeftRadius;
  check(radius(".projects-status") === "999px" && radius(".bookkeeping-panel__category") === "6px",
    "Project and bookkeeping controls keep their own corners");
  fixtures.unmount();
}

async function checkNarrowRows() {
  for (const locale of LOCALE_CODES) {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    notify(LOCALE_STORAGE_KEY);
    await waitFor(() => document.documentElement.lang === TRANSLATIONS[locale].localeTag, locale);
    for (const page of ["appearance", "agents"]) {
      element(`[data-category="${page}"]`).click();
      await waitFor(() => !!document.querySelector(`[data-category="${page}"][aria-current="page"]`), page);
      const panel = element(".editor-panel");
      const choices = [...panel.querySelectorAll<HTMLElement>(".settings-choice")];
      if (page === "appearance") {
        check(choices.some((choice) => choice.ariaLabel === TRANSLATIONS[locale].settings.appearance.pageButtons),
          `${locale} includes the page buttons row`);
      }
      check(choices.length > 0 && choices.every((choice) => {
        const row = choice.closest(".settings-row")!;
        const text = element(".settings-row__text", row).getBoundingClientRect();
        const control = choice.getBoundingClientRect();
        const card = row.closest(".settings-group__card")!.getBoundingClientRect();
        return text.width > 0 && (text.right <= control.left + 1 || text.bottom <= control.top + 1)
          && control.right <= card.right + 1 && choice.scrollWidth <= choice.clientWidth + 1;
      }), `${locale} ${page} labels and choices fit without overlapping`);
    }
  }
}

async function checkSearch() {
  localStorage.setItem(LOCALE_STORAGE_KEY, "en");
  notify(LOCALE_STORAGE_KEY);
  await waitFor(() => document.documentElement.lang === TRANSLATIONS.en.localeTag, "English");
  const input = element(".settings-search-field__input");
  input.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "e");
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await waitFor(() => document.querySelectorAll(".settings-search__item").length > 18, "multi-screen search results");
  const panel = element(".editor-panel");
  await Promise.all(panel.getAnimations({ subtree: true }).map((animation) => animation.finished));
  for (const [key, count] of [["ArrowDown", 18], ["ArrowUp", 12]] as const) {
    for (let i = 0; i < count; i++) {
      input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await frame();
    }
    await frame();
    const active = element(".settings-search__item--active");
    const bounds = active.getBoundingClientRect();
    const header = element(".settings-page__header").getBoundingClientRect();
    check(panel.scrollTop > 0 && active.id === input.getAttribute("aria-activedescendant")
      && active.id === `settings-search-option-${key === "ArrowDown" ? 18 : 6}`
      && bounds.top >= header.bottom - 1 && bounds.bottom <= panel.getBoundingClientRect().bottom + 1,
      `${key} keeps the selected search result visible below the sticky header`);
  }
}

const original = new Map(Object.entries(localStorage).filter(([key]) => key.startsWith("fly-island-")));
const clearSettings = () => {
  for (const key of Object.keys(localStorage)) if (key.startsWith("fly-island-")) localStorage.removeItem(key);
};
window.addEventListener("beforeunload", () => {
  clearSettings();
  for (const [key, value] of original) localStorage.setItem(key, value);
});

try {
  clearSettings();
  localStorage.setItem(LOCALE_STORAGE_KEY, "en");
  Object.assign(globalThis, { isTauri: true });
  mockWindows(kind ?? "settings");
  setMockPlatformCapabilities(windows ? WINDOWS_PLATFORM_CAPABILITIES : MACOS_V1_PLATFORM_CAPABILITIES);
  pluginMock.handle = (command) => command === "config_transfer_startup" ? { ready: true, localStorage: null } : undefined;
  // In development Vite serves the individual modules before the dynamic CSS import.
  performance.setResourceTimingBufferSize(5000);
  await import("../../src/main");
  const selector = kind === "translation" ? ".translation-stage" : ".settings-stage .settings-row";
  await waitFor(() => !!document.querySelector(selector), selector);
  const loaded = performance.getEntriesByType("resource").some(({ name }) => name.includes("/styles/settings-macos.css"));
  check(loaded === (!windows && kind === "settings"), "Only the macOS settings host loads the stylesheet here");
  if (loaded) {
    const track = element(".settings-switch input:checked + .settings-switch__track");
    check(getComputedStyle(track).backgroundImage.includes("linear-gradient")
      && getComputedStyle(track, "::after").boxShadow.includes("4px"), "The real switch track and thumb are styled");
    await checkIsland();
    requestSettingsFocus("savePath");
    notify(SETTINGS_FOCUS_STORAGE_KEY);
    await waitFor(() => !!document.querySelector(".save-path-panel--attention"), "save path request");
    const attention = getComputedStyle(element(".save-path-panel--attention .settings-group__card"));
    const normal = getComputedStyle(element(".editor-panel > .settings-group .settings-group__card"));
    check(attention.borderColor !== normal.borderColor && attention.boxShadow !== normal.boxShadow,
      "The requested save path keeps its border and glow");
    await checkNarrowRows();
    await checkSearch();
  }
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  document.documentElement.dataset.testResult = "failed";
  messages.push(`FAIL ${String(error)}`);
  console.error(error);
} finally {
  element("#results").textContent = messages.join("\n");
}
