import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import { withPluginDataLock } from "../../src/lib/pluginDataLock";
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
  await act(async () => {
    element.click();
    await withPluginDataLock(() => {});
  });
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
  const rows = fixture.querySelectorAll<HTMLElement>(".bookkeeping-panel__form-row");
  const confirm = rows[0].querySelector<HTMLButtonElement>("button[type=submit]");
  check(rows.length === 1 && confirm?.getAttribute("aria-label") === t.addRecord && confirm.querySelector("svg"),
    "Quick entry has a single row and a named checkmark button");
  const boxes = [...rows[0].children].map((field) => field.getBoundingClientRect());
  check(boxes.every((box, i) => !i || (box.left >= boxes[i - 1].right && Math.abs(box.top - boxes[0].top) < 1)),
    "Kind, amount, category, description and confirm are aligned without overlap");
  await fill(fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__note-input"), "签到奖励");
  await click(confirm);
  const item = fixture.querySelector<HTMLElement>(".bookkeeping-panel__item");
  check(item?.textContent?.includes(DEFAULT_INCOME_CATEGORIES[1]) && item.textContent.includes("+¥12.34"), "Submitting records the picked category and amount");

  const manage = fixture.querySelector<HTMLButtonElement>(".bookkeeping-panel__manage");
  check(manage?.getAttribute("aria-label") === t.manageCategories, "Category management is still available in the recent records header");
  const panel = fixture.querySelector<HTMLElement>(".bookkeeping-panel")!;
  check(panel.scrollWidth <= panel.clientWidth, "The record form fits the panel width");
  check(fixture.querySelector<HTMLElement>(".bookkeeping-panel__category")!.getBoundingClientRect().width <= 136, "The dropdown stays compact in the single entry row");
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

  await fill(fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__amount-input"), "35");
  await fill(fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__note-input"), "未提交");
  await click(fixture.querySelector(".bookkeeping-panel__calendar"));
  const details = () => fixture.querySelector(".bookkeeping-calendar__detail")?.textContent ?? "";
  const today = fixture.querySelector<HTMLButtonElement>('.bookkeeping-calendar__day[aria-current="date"]')!;
  check(today && details().includes("+¥12.34") && details().includes("签到奖励"), "Calendar shows today's transactions");
  const empty = fixture.querySelector<HTMLButtonElement>(".bookkeeping-calendar__day:not([data-records])")!;
  await act(async () => { empty.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
  check(details().includes(t.emptyDay), "Hover previews another day's details");
  await click(empty);
  await act(async () => { today.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
  check(details().includes("签到奖励"), "Hover can preview a day with entries");
  await act(async () => { today.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: fixture })); });
  check(details().includes(t.emptyDay), "Leaving the grid restores the pinned date");
  const month = () => fixture.querySelector("time[aria-live]")?.getAttribute("datetime");
  const current = month();
  await click(fixture.querySelector(`.bookkeeping-calendar__header button[aria-label="${s.prevMonth}"]`));
  check(month() !== current, "Previous month opens history");
  const chosen = month() + "-15";
  const day = fixture.querySelector<HTMLButtonElement>('.bookkeeping-calendar__day[data-date="' + chosen + '"]')!;
  await click(day);
  await click(fixture.querySelector(".bookkeeping-calendar__add"));
  check(fixture.querySelector(".bookkeeping-calendar__grid")?.hasAttribute("inert"),
    "The chosen date stays fixed while entering a record");
  const submit = () => click(fixture.querySelector(".bookkeeping-entry--dated button[type=submit]"));
  await submit();
  check(details().includes(t.errors.amountEmpty), "An invalid amount keeps the form open");
  await fill(fixture.querySelector(".bookkeeping-panel__amount-input"), "28.50");
  await fill(fixture.querySelector(".bookkeeping-panel__note-input"), "午饭");
  await fill(fixture.querySelector('input[type="time"]'), "12:35");
  await submit();
  const saved = localStorage.getItem(BOOKKEEPING_STORAGE_KEY);
  const added = JSON.parse(saved ?? "{}").records[0];
  check(added.occurredAt === new Date(chosen + "T12:35:00").getTime() && added.amountCents === 2850,
    "Backdated entries use the selected local date and entered time");
  check(day.getAttribute("aria-pressed") === "true" && day.hasAttribute("data-records")
    && details().includes("-¥28.50") && details().includes("午饭") && details().includes("12:35"),
    "Saving refreshes the selected cell and its details without switching months");
  await click(fixture.querySelector(".bookkeeping-calendar__add"));
  await clickText(".bookkeeping-panel__kind-btn", t.income);
  await fill(fixture.querySelector(".bookkeeping-panel__amount-input"), "90");
  await clickText(".bookkeeping-entry__actions button", s.cancel);
  check(localStorage.getItem(BOOKKEEPING_STORAGE_KEY) === saved, "Cancelling an additional entry leaves history unchanged");
  const records = () => JSON.parse(localStorage.getItem(BOOKKEEPING_STORAGE_KEY) ?? "{}").records;
  const originalCount = records().length;
  await click(fixture.querySelector(".bookkeeping-calendar__edit"));
  check(fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__amount-input")?.value === "28.50"
    && fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__note-input")?.value === "午饭"
    && fixture.querySelector<HTMLInputElement>('input[type="time"]')?.value === "12:35"
    && trigger().textContent?.includes(added.category), "Editing loads the selected record");
  await fill(fixture.querySelector(".bookkeeping-panel__amount-input"), "31.80");
  await fill(fixture.querySelector(".bookkeeping-panel__note-input"), "午餐");
  await submit();
  const edited = records()[0];
  check(records().length === originalCount && edited.id === added.id && edited.occurredAt === added.occurredAt
    && edited.amountCents === 3180 && details().includes("午餐") && details().includes("-¥31.80")
    && fixture.querySelector(".bookkeeping-calendar__totals strong")?.textContent === "¥31.80",
    "Editing updates the same record and refreshes its daily total");
  await click(fixture.querySelector(".bookkeeping-calendar__edit"));
  await fill(fixture.querySelector(".bookkeeping-panel__note-input"), "旧草稿");
  const changed = JSON.parse(localStorage.getItem(BOOKKEEPING_STORAGE_KEY)!);
  changed.records[0].amountCents = 6200;
  // A second window committed, but its storage notification has not arrived yet.
  localStorage.setItem(BOOKKEEPING_STORAGE_KEY, JSON.stringify(changed));
  await submit();
  check(details().includes(t.errors.conflict) && records()[0].amountCents === 6200 && records()[0].note === "午餐",
    "An outdated calendar draft cannot overwrite newer changes from another window");
  await clickText(".bookkeeping-entry__actions button", s.cancel);
  check(details().includes("-¥62.00"), "Cancelling a stale edit shows the latest value");
  await click(fixture.querySelector(".bookkeeping-calendar__delete"));
  await clickText(".bookkeeping-calendar__actions button", s.cancel);
  check(records().length === originalCount && details().includes("午餐"), "Cancelling deletion keeps the entry");
  await click(fixture.querySelector(".bookkeeping-calendar__delete"));
  await clickText(".bookkeeping-calendar__actions button", t.confirmDelete);
  check(records().length === originalCount - 1 && details().includes(t.emptyDay)
    && !day.hasAttribute("data-records") && day.getAttribute("aria-pressed") === "true"
    && records()[0].note === "签到奖励", "Deleting the last entry clears only its day and keeps it selected");
  await click(fixture.querySelector(`.bookkeeping-calendar__header button[aria-label="${s.nextMonth}"]`));
  check(month() === current, "Next month returns to this month");
  await click(fixture.querySelector(".bookkeeping-calendar__back"));
  check(fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__amount-input")?.value === "35"
    && fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__note-input")?.value === "未提交",
    "Opening and closing the calendar leaves unsaved input intact");

  document.getElementById("results")!.textContent = log.join("\n");
  document.documentElement.dataset.testResult = "passed";
}

void run().catch((error) => {
  log.push(`FAIL ${String(error)}`);
  document.getElementById("results")!.textContent = log.join("\n");
  document.documentElement.dataset.testResult = "failed";
});
