import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import { ProjectsPanel, ProjectsSettingsGroup, PROJECTS_STORAGE_KEY } from "../../src/features/projects";
import { NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY } from "../../src/features/plugins";
import { createProjectsExport } from "../../src/features/projects/transfer";
import type { ProjectsState } from "../../src/features/projects/types";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";

const key = PROJECTS_STORAGE_KEY;
const t = TRANSLATIONS["zh-CN"].projects;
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
  for (let attempt = 0; attempt < 100; attempt++) {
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
  await navigator.locks.request(key, () => {});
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
  const rows = ".projects-settings__item";
  const actions = ".projects-settings__actions";
  const group = ".settings-group:nth-child(2)";
  const transfer = ".projects-settings__transfer";
  const prompt = ".projects-settings__prompt";

  await click(".projects-header__actions button:last-child");
  await click(rows + " " + actions + " button:last-child", peer);
  await click(".projects-settings__confirm button", peer);
  check(state().items.length === 0 && !!fixture.querySelector(".projects-item"), `Delayed island still has deleted item (${state().items.length}, ${fixture.querySelectorAll(".projects-item").length})`);
  await click(tab("B"));
  check(state().items.length === 0, "Switching after peer deletion does not resurrect an item");
  check(!fixture.querySelector(".projects-confirm"), "No stale delete confirmation after switching");
  const itemForm = group + " .projects-settings__form";
  type(get(itemForm + " input", peer), "Added");
  await click(itemForm + " button", peer);
  await click(tab("A"));
  check(state().items.some((item) => item.title === "Added"), "Switching after peer creation preserves new item");
  await click(tab("B"));
  check(fixture.querySelectorAll(".projects-header__name").length === 1 &&
    get(".projects-header__name").textContent === "B", "A-B-A-B renders only B");
  delayed.abort();

  const reset = () => {
    localStorage.setItem(key, JSON.stringify(initial));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  };
  reset();
  await until(() => peer.querySelector(".projects-settings__item-title")?.textContent === "Original", "Peer reset");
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
  await until(() => state().projects[0].name === "Imported", "Import did not commit");
  await until(() => !fixture.querySelector(".projects-form"), "Island draft from before import was not cleared");
  check(!peer.querySelector(editor) && !peer.querySelector(group + " .projects-settings__form input[value=A]") &&
    peer.querySelector(".projects-settings__item-title")?.textContent === "Imported item" &&
    peer.querySelector("[role=status]")?.textContent === t.settings.importSuccess, "Same-ID import clears stale editors and keeps success feedback");
  await click(".projects-header__actions button");
  await click(group + " .settings-group__header button", peer);
  type(get(group + " .projects-settings__form input", peer), "Renamed");
  await click(group + " .projects-settings__form button", peer);
  await click(".projects-form button[type=submit]");
  check(state().projects[0].name === "Renamed" && get(".projects-form [role=alert]").textContent === t.errors.conflict,
    "An older editor cannot overwrite a concurrent rename");
  await click(".projects-form button[type=button]");
  const add = ".projects-add-item";
  for (const fallback of [false, true]) {
    const views = [window, peer.defaultView!];
    if (fallback) {
      for (const view of views) Object.defineProperty(view.navigator, "locks", { configurable: true, value: undefined });
    }
    try {
      const prefix = fallback ? "fallback" : "locks";
      type(get(add + " input"), prefix + "1");
      type(get(itemForm + " input", peer), prefix + "2");
      await tick();
      get(add + " button").click();
      get(itemForm + " button", peer).click();
      await until(() => state().items.filter((item) => item.title.startsWith(prefix)).length === 2, prefix + " concurrent writes");
      check(true, prefix + " serializes concurrent additions");
    } finally {
      if (fallback) for (const view of views) Reflect.deleteProperty(view.navigator, "locks");
    }
  }
}

mockWindows(settings ? "settings" : "main");
mockIPC((command) => {
  if (command === "import_projects_json") return document.body.dataset.invalid ? "{" : createProjectsExport(replacement).content;
});
if (settings) {
  root.render(<I18nProvider><ProjectsSettingsGroup /></I18nProvider>);
} else {
  const keys = [key, NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY, LOCALE_STORAGE_KEY];
  const saved = keys.map((k) => localStorage.getItem(k));
  const frame = document.createElement("iframe");
  try {
    localStorage.setItem(NATIVE_PLUGINS_KEY, '["projects"]');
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
