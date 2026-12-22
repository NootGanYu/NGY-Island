import { withPluginDataLock } from "../../src/lib/pluginDataLock";
import { checkProjectSelection } from "./projectItemSelection"; import { checkProjectDetailsAndOrder } from "./projectItemDetails";
import { checkProjectSwitcherScroll } from "./projectSwitcherScroll";
import { barPageClass, PAGE_ICONS } from "../../src/features/appearance/pageIcons";
import { IslandPageButton } from "../../src/windows/island/IslandPageButton";
import "../../src/windows/island/IslandHeader.css";
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import { ProjectsPanel, ProjectsSettingsGroup, PROJECTS_STORAGE_KEY } from "../../src/features/projects";
import { PROJECT_FILTERS_STORAGE_KEY } from "../../src/features/projects/storage";
import { NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY } from "../../src/features/plugins";
import { createProjectsExport } from "../../src/features/projects/transfer";
import type { ProjectsState } from "../../src/features/projects/types";
import "../../src/styles/tokens.css"; import "../../src/styles/base.css";
const key = PROJECTS_STORAGE_KEY; const t = TRANSLATIONS["zh-CN"].projects;
const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
const settings = location.search === "?settings";
const results: string[] = [];
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));
const state = (): ProjectsState => JSON.parse(localStorage.getItem(key)!);
const initial: ProjectsState = {
  projects: ["A", "B"].map((id, i) => ({ id, name: id, description: "", createdAt: i + 1, updatedAt: i + 1 })),
  items: [{ id: "i", projectId: "A", title: "Original", note: "", status: "todo", previousStatus: null,
    createdAt: 3, updatedAt: 3, completedAt: null }],
  selectedProjectId: "A",
};
const replacement = structuredClone(initial);
replacement.projects[0].name = "Imported";
replacement.items[0].title = "Imported item";

function check(ok: boolean, label: string) {
  results.push((ok ? "PASS " : "FAIL ") + label);
}
async function until(ready: () => boolean, label: string) {
  const deadline = performance.now() + 10000;
  while (performance.now() < deadline) {
    if (ready()) return;
    await tick();
  }
  throw new Error(label);
}
function get(selector: string, scope: ParentNode = fixture) {
  const element = scope.querySelector<HTMLElement>(selector);
  if (!element) throw new Error("Missing " + selector);
  return element;
}
async function click(selector: string, scope: ParentNode = fixture) {
  get(selector, scope).click();
  await tick();
  await withPluginDataLock(() => {});
  await tick();
}
function type(input: HTMLElement, value: string) {
  const view = input.ownerDocument.defaultView!;
  Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new view.Event("input", { bubbles: true }));
}
function blockWrites(view: Window & typeof globalThis) {
  const storage = view.Storage.prototype;
  const original = storage.setItem;
  storage.setItem = function (k, value) {
    if (k === key) throw new DOMException("Full", "QuotaExceededError");
    original.call(this, k, value);
  };
  return () => { storage.setItem = original; };
}

const delayed = new AbortController();
async function run(peer: Document) {
  const tab = (name: string) => `.projects-switcher__tab[aria-label^="${name} ·"]`;
  const filter = (status: string) => `.projects-filter[data-status="${status}"]`;
  const selectedFilter = (status: string) => get(filter(status)).getAttribute("aria-pressed") === "true";
  const activeName = ".projects-switcher__tab[aria-pressed=true] .projects-switcher__name";
  const rows = ".projects-settings__item";
  const actions = ".projects-settings__actions";
  const group = ".settings-group:nth-child(2)";
  const transfer = ".projects-settings__transfer";
  const prompt = ".projects-settings__prompt";

  await click(".projects-header__actions button:last-child");
  await click(rows + " " + actions + " button:last-child", peer);
  await click(".projects-settings__confirm button", peer);
  // Wait for the peer write while keeping this window’s React snapshot stale.
  await until(() => state().items.length === 0, "Peer deletion not visible in shared storage");
  check(!!fixture.querySelector(".projects-item"), "Delayed island still displays the deleted item");
  await click(tab("B"));
  check(state().items.length === 0, "Switching after peer deletion does not resurrect an item");
  check(!fixture.querySelector(".projects-confirm"), "No stale delete confirmation after switching");
  const itemForm = group + " .projects-settings__form";
  type(get(itemForm + " input", peer), "Added");
  await click(itemForm + " button", peer);
  await until(() => state().items.some((item) => item.title === "Added"), "Peer creation not visible in shared storage");
  await click(tab("A"));
  check(state().items.some((item) => item.title === "Added"), "Switching after peer creation preserves new item");
  await click(tab("B"));
  check(fixture.querySelectorAll(activeName).length === 1 && !fixture.querySelector(".projects-header__name") &&
    get(activeName).textContent === "B", "A-B-A-B renders only B");
  delayed.abort();

  const reset = () => {
    localStorage.setItem(key, JSON.stringify(initial));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  };
  reset();
  await until(() => peer.querySelector(".projects-settings__item-title")?.textContent === "Original", "Peer reset");
  await click(filter("done"));
  await click(".projects-header__actions button");
  await click(group + " .settings-group__header button", peer);
  await click(rows + " " + actions + " button", peer);
  const editor = ".projects-settings__item-editor";
  const importFile = transfer + " > " + actions + " button:last-child";
  const original = localStorage.getItem(key);
  peer.body.dataset.invalid = "true";
  await click(importFile, peer);
  check(!peer.querySelector(prompt) && localStorage.getItem(key) === original, "Invalid import has no side effects");
  delete peer.body.dataset.invalid;
  await click(importFile, peer);
  await click(prompt + " button:last-child", peer);
  check(!!peer.querySelector(editor) && localStorage.getItem(key) === original, "Import cancellation preserves drafts and data");
  await click(importFile, peer);
  const unblock = blockWrites(peer.defaultView!);
  await click(prompt + " button", peer);
  unblock();
  check(!!peer.querySelector(editor) && localStorage.getItem(key) === original, "Failed import preserves drafts and data");
  await click(prompt + " button", peer);
  await until(() => state().projects[0].name === "Imported" &&
    peer.querySelector("[role=status]")?.textContent === t.settings.importSuccess, "Import did not commit");
  await until(() => !fixture.querySelector(".projects-form"), "Island draft from before import was not cleared");
  check(!peer.querySelector(editor) && !peer.querySelector(group + " .projects-settings__form input[value=A]") &&
    peer.querySelector(".projects-settings__item-title")?.textContent === "Imported item" &&
    peer.querySelector("[role=status]")?.textContent === t.settings.importSuccess, "Same-ID import clears stale editors and keeps success feedback");
  await click(".projects-header__actions button");
  await click(group + " .settings-group__header button", peer);
  type(get(group + " .projects-settings__form input", peer), "Renamed");
  await click(group + " .projects-settings__form button", peer);
  await until(() => state().projects[0].name === "Renamed", "Peer rename not committed");
  await click(".projects-form button[type=submit]");
  check(state().projects[0].name === "Renamed" && get(".projects-form [role=alert]").textContent === t.errors.conflict,
    "An older editor cannot overwrite a concurrent rename");
  await click(".projects-form button[type=button]");
  const add = ".projects-add-item";
  const addTrigger = ".projects-add-trigger";
  const filters = [...fixture.querySelectorAll<HTMLElement>(".projects-filter")];
  check(filters.map((button) => button.dataset.status).join() === "all,todo,inProgress,verify,done" &&
    new Set(filters.map((button) => button.offsetTop)).size === 1 &&
    selectedFilter("all"), "A replacement import starts at All even when project IDs match");
  await click(filter("inProgress"));
  await click(tab("B"));
  check(selectedFilter("all"), "A project without a preference starts at All");
  await click(filter("verify"));
  await click(tab("Renamed"));
  check(selectedFilter("inProgress"), "Returning to A restores In progress even with no matching items");
  root.render(null);
  await until(() => !fixture.querySelector(".projects-panel"), "Unmount island panel");
  root.render(<I18nProvider><ProjectsPanel /></I18nProvider>);
  await until(() => !!fixture.querySelector(".projects-filters"), "Remount island panel");
  check(selectedFilter("inProgress"), "The project filter survives a fresh mount");
  await click(tab("B"));
  check(selectedFilter("verify"), "B keeps its own filter after remount");
  await click(tab("Renamed"));
  check(!fixture.querySelector(add) && !!fixture.querySelector(".projects-panel__list-head [role=progressbar]"),
    "Progress belongs to the items toolbar and the form is initially closed");
  await click(addTrigger);
  check(document.activeElement === get(add + " input") && get(add).getAttribute("role") === "dialog",
    "New item dialog focuses the title");
  type(get(add + " input"), "Unsaved");
  get(add + " input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await tick();
  check(!fixture.querySelector(add) && !state().items.some((item) => item.title === "Unsaved") &&
    get(filter("inProgress")).getAttribute("aria-pressed") === "true", "Escape preserves the active filter");
  for (const fallback of [false, true]) {
    const views = [window, peer.defaultView!];
    if (fallback) {
      for (const view of views) Object.defineProperty(view.navigator, "locks", { configurable: true, value: undefined });
    }
    try {
      const prefix = fallback ? "fallback" : "locks";
      await click(addTrigger);
      type(get(add + " input"), prefix + "1");
      type(get(itemForm + " input", peer), prefix + "2");
      await tick();
      get(add + " button[type=submit]").click();
      get(itemForm + " button", peer).click();
      await until(() => state().items.filter((item) => item.title.startsWith(prefix)).length === 2, prefix + " concurrent writes");
      await until(() => !fixture.querySelector(add), "Dialog closes after a successful write");
      check(get(filter("all")).getAttribute("aria-pressed") === "true" && fixture.textContent?.includes(prefix + "1") === true,
        "Adding a to-do under another status reveals the new item in All");
      check(true, prefix + " serializes concurrent additions");
    } finally {
      if (fallback) for (const view of views) Reflect.deleteProperty(view.navigator, "locks");
    }
  }
  await click(tab("B"));
  await click(tab("Renamed"));
  check(selectedFilter("inProgress"), "Revealing a new to-do did not overwrite the manual preference");
  await click(filter("all"));
  await click(tab("B"));
  check(selectedFilter("verify"), "Clearing A leaves B unchanged");
  await click(tab("Renamed"));
  check(selectedFilter("all"), "An explicit All selection is remembered");
  await checkProjectSelection(fixture, peer, click, check, until); await checkProjectDetailsAndOrder(fixture, click, check, until);
  reset();
  await until(() => peer.querySelector(".projects-settings__item-title")?.textContent === "Original", "Reset after writes");
  await click(".settings-group:first-child .settings-group__header button", peer);
  const projectInput = ".settings-group:first-child .projects-settings__form input";
  for (const [selector, field] of [[projectInput, "projects"], [itemForm + " input", "items"]] as const) {
    const input = get(selector, peer);
    const enter = async (isComposing: boolean, keyCode: number) => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode, bubbles: true, isComposing }));
      await tick();
      await withPluginDataLock(() => {});
      await tick();
    };
    const before = state()[field].length;
    type(input, "ceshi");
    await enter(true, 13);
    await enter(false, 229);
    check(state()[field].length === before, field + " ignore composition Enter and IME key 229");
    type(input, "测试");
    await enter(false, 13);
    check(state()[field].length === before + 1 && JSON.stringify(state()[field]).includes("测试"), field + " submit on plain Enter");
  }
  reset();
  await until(() => !!fixture.querySelector(".projects-item") && !!peer.querySelector(rows), "Reset after IME");
  const label = (selector: string, scope: ParentNode = fixture) => get(selector, scope).getAttribute("aria-label");
  check(label(".projects-item__check")?.includes("Original") === true &&
    label(".projects-settings__check", peer)?.includes("Original") === true, "Both checkbox names identify the item");
  const html = document.documentElement;
  html.dataset.theme = "light";
  peer.documentElement.dataset.theme = "light";
  html.style.setProperty("--island-font-scale", "1.2");
  await click(importFile, peer);
  await until(() => getComputedStyle(get(".projects-item")).backgroundColor === "rgba(24, 24, 32, 0.04)", "Item theme transition");
  check(getComputedStyle(get(".projects-panel__card")).backgroundColor === "rgba(24, 24, 32, 0.06)" &&
    getComputedStyle(get(".projects-switcher__count")).backgroundColor === "rgba(24, 24, 32, 0.08)" &&
    getComputedStyle(get(prompt, peer)).backgroundColor === "rgba(24, 24, 32, 0.06)", "Light surfaces follow host overlay tokens");
  check(getComputedStyle(get(".projects-switcher__count")).fontSize === "13.2px", "Badges follow 120% island type");
  await click(prompt + " button:last-child", peer);
  const long = structuredClone(initial);
  long.projects[0].name = "窄窗口".repeat(80);
  long.items[0].title = "长事项".repeat(80);
  localStorage.setItem(key, JSON.stringify(long));
  window.dispatchEvent(new StorageEvent("storage", { key }));
  await until(() => get(activeName).textContent === long.projects[0].name, "Long project name");
  const panel = get(".projects-panel");
  check(panel.scrollWidth <= panel.clientWidth && get(".projects-switcher__count").offsetHeight <=
    get(".projects-switcher__tab").offsetHeight, "Long titles and scaled badge fit a narrow island");
  reset();
  await until(() => !!fixture.querySelector(tab("B")) && get(activeName).textContent === "A", "Reset after layout");
  delete html.dataset.theme;
  delete peer.documentElement.dataset.theme;
  html.style.removeProperty("--island-font-scale");
  check(getComputedStyle(get(".projects-panel__card")).backgroundColor === "rgba(255, 255, 255, 0.06)" &&
    getComputedStyle(get(".projects-switcher__count")).fontSize === "11px", "Dark and default scale");
  await checkProjectSwitcherScroll(fixture, key, check, until);
  await navigator.locks.request(key, async () => {
    get(tab("B")).click();
    await tick();
    check(state().selectedProjectId === "A", "Queued selection waits for the origin lock");
    localStorage.setItem(DISABLED_NATIVE_PLUGINS_KEY, '["projects"]');
  });
  await withPluginDataLock(() => {});
  check(state().selectedProjectId === "A", "Queued writes are dropped when plugin is disabled");
  localStorage.removeItem(DISABLED_NATIVE_PLUGINS_KEY);
  await until(() => !!peer.querySelector(rows), "Settings re-enabled");
  const restoreIsland = blockWrites(window);
  await click(tab("B"));
  restoreIsland();
  check(state().selectedProjectId === "A" && fixture.querySelector("[role=alert]")?.textContent === t.errors.saveFailed,
    "Failed selection is reported at the switcher");
  await click(tab("B"));
  check(!fixture.querySelector("[role=alert]"), "Successful selection clears error");
  await click(tab("A"));
  await click(rows + " " + actions + " button:last-child", peer);
  const restorePeer = blockWrites(peer.defaultView!);
  await click(".projects-settings__confirm button", peer);
  restorePeer();
  check(!!peer.querySelector(".projects-settings__confirm") &&
    peer.querySelector(rows + " .projects-settings__error")?.textContent === t.errors.saveFailed,
    "Failed deletion is visible while the confirmation is open");
  await click(".projects-settings__confirm button:last-child", peer);
  check(!peer.querySelector(rows + " .projects-settings__error"), "Cancel clears deletion error");
  const statusButton = ".projects-item .projects-status [role=combobox]";
  await click(statusButton);
  get(".projects-panel__list-title").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await tick();
  check(get(statusButton).getAttribute("aria-expanded") === "false" &&
    !fixture.querySelector(".projects-status [role=listbox]") && state().items[0].status === "todo",
    "Pressing a non-focusable title dismisses the status menu without changing the item");
  await click(statusButton);
  const choices = [...fixture.querySelectorAll(".projects-status [role=option]")];
  check(choices.length === 4 && new Set(choices.map((choice) => getComputedStyle(choice).color)).size === 4,
    "The four status menu choices have distinct colors");
  const menu = get(".projects-status [role=listbox]");
  const fullHeight = menu.offsetHeight;
  const originalHeight = fixture.style.height;
  fixture.style.height = "240px";
  await until(() => menu.getBoundingClientRect().bottom <= get(statusButton).getBoundingClientRect().top,
    "The status menu moves above the trigger when space below runs out");
  check(menu.offsetHeight === fullHeight && menu.scrollHeight === menu.clientHeight &&
    choices.every((choice) => {
      const rect = choice.getBoundingClientRect();
      return choice.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    }), "All four choices stay visible and clickable above the list boundary at full height");
  fixture.style.height = originalHeight;
  await until(() => menu.getBoundingClientRect().top >= get(statusButton).getBoundingClientRect().bottom,
    "The status menu moves back below the trigger when space returns");
  const verifyLabel = '.projects-status [data-value="verify"] span';
  get(verifyLabel).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
  await tick();
  await click(verifyLabel);
  check(state().items[0].status === "verify" && get(statusButton).textContent === t.statuses.verify &&
    get(filter("verify") + " span").textContent === "1", "The row menu updates the item and filter count");
  await click(filter("verify"));
  await click(".projects-item__check");
  check(state().items[0].status === "verify", "Selecting an item keeps its status");
  await click(statusButton);
  await click('.projects-status [data-value="done"]');
  check(!fixture.querySelector(".projects-item") && get(".projects-panel__empty-title").textContent ===
    t.noMatchingItems(t.statuses.verify) && get('[role="progressbar"]').getAttribute("aria-valuenow") === "1",
    "Completing the last matching item clears the filtered list while keeping project progress");
  await click(filter("done"));
  check(!!fixture.querySelector(".projects-item--done"), "Done shows completed items");
  await click(filter("all"));
  check(!!fixture.querySelector(".projects-item--done") && !fixture.querySelector(".projects-group"),
    "All includes completed items in one flat list");
  check(!fixture.querySelector(".projects-item__check:checked") && !peer.querySelector(".projects-settings__check:checked"),
    "Done items are not preselected for deletion");
  peer.body.dataset.large = "true";
  await click(importFile, peer);
  check(peer.querySelector(transfer + " .projects-settings__error")?.textContent === t.settings.tooLarge,
    "Native size limit has actionable feedback");
  delete peer.body.dataset.large;

  const buttons = document.createElement("div");
  buttons.style.setProperty("--island-ink-rgb", "248, 246, 240");
  document.body.append(buttons);
  const bar = createRoot(buttons);
  bar.render(<>{(["capsule", "icon", "iconLabel"] as const).map((mode) => (
    <IslandPageButton key={mode} idForPage="projects" kind={barPageClass("projects")} Icon={PAGE_ICONS.projects}
      label={t.title} styleMode={mode} active />
  ))}</>);
  await until(() => buttons.childElementCount === 3, "Page buttons not ready");
  for (const button of buttons.children) {
    const style = getComputedStyle(button, "::before");
    check(!!style.getPropertyValue("--dot-color") && style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
      style.boxShadow !== "none", button.className + " has a visible marker and active state");
  }
  bar.unmount();
  buttons.remove();
  await click(addTrigger);
  type(get(add + " input"), "Draft");
  root.render(<I18nProvider><ProjectsPanel isOpen={false} /></I18nProvider>);
  await tick();
  reset();
  await tick();
  check(!!fixture.querySelector(".projects-item--done"), "Collapsed island ignores changes while hidden");
  root.render(<I18nProvider><ProjectsPanel /></I18nProvider>);
  await until(() => !!fixture.querySelector(".projects-item") && !fixture.querySelector(".projects-item--done"), "Resume after collapse");
  check((get(".projects-add-item input") as HTMLInputElement).value === "Draft", "Reopening refreshes data without losing the draft");
}

mockWindows(settings ? "settings" : "main");
mockIPC((command) => {
  if (command === "import_projects_json" && document.body.dataset.large) throw "Projects file is too large.";
  if (command === "import_projects_json") return document.body.dataset.invalid ? "{" : createProjectsExport(replacement).content;
});
if (settings) {
  root.render(<I18nProvider><ProjectsSettingsGroup /></I18nProvider>);
} else {
  const keys = [key, PROJECT_FILTERS_STORAGE_KEY, NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY, LOCALE_STORAGE_KEY];
  const saved = keys.map((k) => localStorage.getItem(k));
  const frame = document.createElement("iframe");
  try {
    localStorage.setItem(NATIVE_PLUGINS_KEY, '["projects"]');
    localStorage.removeItem(PROJECT_FILTERS_STORAGE_KEY);
    localStorage.removeItem(DISABLED_NATIVE_PLUGINS_KEY);
    localStorage.setItem(LOCALE_STORAGE_KEY, "zh-CN");
    localStorage.setItem(key, JSON.stringify(initial));
    for (const name of ["storage", "pointerenter", "focus"]) {
      window.addEventListener(name, (event) => event.stopImmediatePropagation(), { capture: true, signal: delayed.signal });
    }
    root.render(<I18nProvider><ProjectsPanel /></I18nProvider>);
    frame.src = "?settings";
    frame.width = "500";
    document.body.append(frame);
    await until(() => !!frame.contentDocument?.querySelector(".projects-settings__item"), "Settings not ready");
    await run(frame.contentDocument!);
  } catch (error) {
    results.push("FAIL " + String(error));
  } finally {
    frame.remove();
    root.unmount();
    keys.forEach((k, i) => saved[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, saved[i]!));
  }
  document.getElementById("results")!.textContent = results.join("\n");
  document.documentElement.dataset.testResult = results.some((r) => r.startsWith("FAIL")) ? "failed" : "passed";
}
