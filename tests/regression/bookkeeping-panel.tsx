import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import { BookkeepingPanel } from "../../src/features/bookkeeping/BookkeepingPanel";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "../../src/features/bookkeeping/model";
import { BOOKKEEPING_STORAGE_KEY } from "../../src/features/bookkeeping/storage";
import { DISABLED_NATIVE_PLUGINS_KEY, NATIVE_PLUGINS_KEY, setNativePluginInstalled } from "../../src/features/plugins/native";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
const query = new URLSearchParams(location.search);
const locale = query.get("lang") === "en" ? "en" : "zh-CN";
localStorage.setItem(LOCALE_STORAGE_KEY, locale);
localStorage.removeItem(BOOKKEEPING_STORAGE_KEY);
localStorage.removeItem(NATIVE_PLUGINS_KEY);
localStorage.removeItem(DISABLED_NATIVE_PLUGINS_KEY);
setNativePluginInstalled("bookkeeping", true);
const t = TRANSLATIONS[locale].bookkeeping;
const s = t.settings;
const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
const log: string[] = [];

function check(ok: unknown, label: string) {
  if (!ok) throw new Error(label);
  log.push("PASS " + label);
}

const trigger = () => fixture.querySelector<HTMLButtonElement>(".bookkeeping-panel__category .select-control__trigger")!;
const menu = () => fixture.querySelector<HTMLElement>(".select-control__menu");
const optionLabels = () => [...fixture.querySelectorAll<HTMLElement>(".select-control__menu [role=option]")]
  .map((option) => option.querySelector("span")?.textContent?.trim() ?? "");

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("Missing element to click");
  await act(async () => { element.click(); });
}

async function fill(input: HTMLInputElement | null, value: string) {
  if (!input) throw new Error("Missing input to fill");
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function clickText(selector: string, text: string) {
  const element = [...fixture.querySelectorAll<HTMLElement>(selector)]
    .find((item) => item.textContent?.trim() === text);
  if (!element) throw new Error(`Missing ${selector}: ${text}`);
  await click(element);
}

async function pick(label: string) {
  const option = [...fixture.querySelectorAll<HTMLElement>(".select-control__menu [role=option]")]
    .find((item) => item.textContent?.trim() === label);
  await click(option ?? null);
}

function managerRow(name: string) {
  return [...fixture.querySelectorAll<HTMLElement>(".bookkeeping-category-manager__item")]
    .find((item) => item.querySelector(".bookkeeping-category-manager__name")?.textContent?.trim() === name) ?? null;
}

async function clickRowAction(name: string, label: string) {
  const row = managerRow(name);
  if (!row) throw new Error(`Missing category row: ${name}`);
  const button = [...row.querySelectorAll<HTMLElement>("button")]
    .find((item) => item.textContent?.trim() === label);
  await click(button ?? null);
}

function editingRow() {
  return [...fixture.querySelectorAll<HTMLElement>(".bookkeeping-category-manager__item")]
    .find((item) => item.querySelector(".bookkeeping-category-manager__edit-input") !== null) ?? null;
}

async function clickEditingAction(label: string) {
  const row = editingRow();
  if (!row) throw new Error("No category row is being renamed");
  const button = [...row.querySelectorAll<HTMLElement>("button")]
    .find((item) => item.textContent?.trim() === label);
  await click(button ?? null);
}

function storedCategories(kind: "expense" | "income"): string[] {
  const raw = JSON.parse(localStorage.getItem(BOOKKEEPING_STORAGE_KEY) ?? "{}") as {
    categories?: Record<string, string[]>;
  };
  return raw.categories?.[kind] ?? [];
}

function isDark(color: string) {
  const match = /rgba?\((\d+), (\d+), (\d+)/.exec(color);
  if (!match) return false;
  return (Number(match[1]) + Number(match[2]) + Number(match[3])) / 3 < 96;
}

async function run() {
  await act(async () => {
    root.render(
      <StrictMode>
        <I18nProvider>
          <BookkeepingPanel />
        </I18nProvider>
      </StrictMode>,
    );
  });

  check(fixture.querySelector("select") === null, "No native <select>: WebView2 would draw its option list in the light system style");
  check(trigger().textContent?.includes(DEFAULT_EXPENSE_CATEGORIES[0]), "Closed trigger shows the first expense category");

  await click(trigger());
  check(optionLabels().join(",") === DEFAULT_EXPENSE_CATEGORIES.join(","), `Open menu lists all ${DEFAULT_EXPENSE_CATEGORIES.length} expense categories`);
  const background = getComputedStyle(menu()!).backgroundColor;
  check(isDark(background), `Menu is drawn by the app in the dark style (${background})`);
  const panelBox = fixture.querySelector<HTMLElement>(".bookkeeping-panel")!.getBoundingClientRect();
  check(menu()!.getBoundingClientRect().bottom <= panelBox.bottom + 1, "Menu stays inside the panel's scroll area");

  await pick("交通");
  check(trigger().textContent?.includes("交通") && menu() === null, "Picking a category updates the trigger and closes the menu");

  await clickText(".bookkeeping-panel__kind-btn", t.income);
  check(trigger().textContent?.includes(DEFAULT_INCOME_CATEGORIES[0]), "Switching to income shows its first category");
  await click(trigger());
  check(optionLabels().join(",") === DEFAULT_INCOME_CATEGORIES.join(","), `Income menu lists all ${DEFAULT_INCOME_CATEGORIES.length} income categories`);

  await pick(DEFAULT_INCOME_CATEGORIES[1]);
  await fill(fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__amount-input"), "12.34");
  await act(async () => {
    fixture.querySelector<HTMLFormElement>(".bookkeeping-panel__form")!.requestSubmit();
  });
  const item = fixture.querySelector<HTMLElement>(".bookkeeping-panel__item");
  check(item?.textContent?.includes(DEFAULT_INCOME_CATEGORIES[1]) && item.textContent.includes("+¥12.34"), "Submitting records the picked category and amount");

  const manage = fixture.querySelector<HTMLButtonElement>(".bookkeeping-panel__manage");
  check(manage?.getAttribute("aria-label") === t.manageCategories, "A manage-categories button sits beside the dropdown");
  const panel = fixture.querySelector<HTMLElement>(".bookkeeping-panel")!;
  check(panel.scrollWidth <= panel.clientWidth, "The record form fits the panel width");
  check(fixture.querySelector<HTMLElement>(".bookkeeping-panel__category")!.getBoundingClientRect().width <= 136, "The dropdown keeps a compact width beside the button");
  await click(manage);
  check(fixture.querySelector(".bookkeeping-category-manager__title")?.textContent === s.categoriesTitle, "The button opens the category manager page");

  await fill(fixture.querySelector<HTMLInputElement>(".bookkeeping-category-manager__add input"), "旅行");
  await clickText(".bookkeeping-category-manager__add button", s.addCategory);
  check(managerRow("旅行") !== null && storedCategories("income").includes("旅行"), "Adding a category persists it to the income list");

  await clickRowAction("旅行", s.rename);
  await fill(editingRow()?.querySelector<HTMLInputElement>(".bookkeeping-category-manager__edit-input") ?? null, "旅行基金");
  await clickEditingAction(s.save);
  check(managerRow("旅行基金") !== null && storedCategories("income").includes("旅行基金") && !storedCategories("income").includes("旅行"), "Renaming a category replaces the old name");

  await clickRowAction("旅行基金", s.delete);
  check(managerRow("旅行基金") === null && !storedCategories("income").includes("旅行基金"), "Deleting a category removes it");

  await clickText(".bookkeeping-category-manager__back", t.back);
  check(fixture.querySelector(".bookkeeping-category-manager") === null && fixture.querySelector(".bookkeeping-panel__form") !== null, "Back returns to the record form");

  document.getElementById("results")!.textContent = log.join("\n");
  document.documentElement.dataset.testResult = "passed";
}

void run().catch((error) => {
  log.push(`FAIL ${String(error)}`);
  document.getElementById("results")!.textContent = log.join("\n");
  document.documentElement.dataset.testResult = "failed";
});
