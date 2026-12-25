import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import { withPluginDataLock } from "../../src/lib/pluginDataLock";
import { CollapsedBookkeeping } from "../../src/features/bookkeeping/CollapsedBookkeeping";
import { BookkeepingPanel } from "../../src/features/bookkeeping/BookkeepingPanel";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES, localDateKey } from "../../src/features/bookkeeping/model";
import { BOOKKEEPING_STORAGE_KEY } from "../../src/features/bookkeeping/storage";
import { DISABLED_NATIVE_PLUGINS_KEY, NATIVE_PLUGINS_KEY, setNativePluginInstalled } from "../../src/features/plugins/native";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
const query = new URLSearchParams(location.search);
const rawLang = query.get("lang");
const locale = rawLang === "en" || rawLang === "es" || rawLang === "ja" || rawLang === "ko" ? rawLang : "zh-CN";
const fontScale = Number(query.get("font") || "100");
if (Number.isFinite(fontScale) && fontScale > 0 && fontScale !== 100) {
  document.documentElement.style.setProperty("--island-font-scale", String(fontScale / 100));
}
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
          <div hidden><CollapsedBookkeeping onOpen={() => {}} /></div>
        </I18nProvider>
      </StrictMode>,
    );
  });

  const expenseButton = fixture.querySelector(".bookkeeping__collapsed");
  check(expenseButton?.getAttribute("aria-label") && !expenseButton.hasAttribute("title"),
    "The collapsed amount has an accessible name without a native hover tooltip");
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
  const expectedDateKey = localDateKey(Date.now());
  const expectedMonthDay = expectedDateKey.slice(5);
  const expectedWeekday = new Intl.DateTimeFormat(TRANSLATIONS[locale].localeTag, { weekday: "short" }).format(new Date());
  const itemDate = item?.querySelector<HTMLTimeElement>(".bookkeeping-panel__item-date");
  const itemAmount = item?.querySelector<HTMLElement>(".bookkeeping-panel__item-amount");
  check(item?.textContent?.includes(DEFAULT_INCOME_CATEGORIES[1]) && item.textContent.includes("+¥12.34"), "Submitting records the picked category and amount");
  check(itemDate?.getAttribute("dateTime") === expectedDateKey
    && itemDate.textContent?.trim() === `${expectedMonthDay} ${expectedWeekday}`,
    "Recent record shows MM-DD and localized weekday");
  check(itemDate && itemAmount && itemDate.getBoundingClientRect().right <= itemAmount.getBoundingClientRect().left + 0.5,
    "Recent record date column sits to the left of the amount without overlap");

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

  // Seed multi-month/year records to verify monthly summary, year view, income-only month (P2-1),
  // amount truncation across locales/120% font scale (P2-2), and repeated Year button click (P3-1).
  const [curYear, curMonth] = current!.split("-").map(Number);
  const incomeOnlyMonth = curMonth === 5 ? 4 : 5;
  const emptyMonthIdx = curMonth === 2 ? 3 : 2;
  const seeded = JSON.parse(localStorage.getItem(BOOKKEEPING_STORAGE_KEY)!);
  seeded.records.push(
    { id: "seed-cur-exp", kind: "expense", amountCents: 123456, category: "餐饮", note: "大餐", occurredAt: new Date(curYear, curMonth - 1, 10, 12, 0).getTime() },
    { id: "seed-inc-only", kind: "income", amountCents: 1200000, category: "工资", note: "月薪", occurredAt: new Date(curYear, incomeOnlyMonth - 1, 15, 9, 0).getTime() },
    { id: "seed-prev-yr", kind: "expense", amountCents: 45678, category: "购物", note: "去年", occurredAt: new Date(curYear - 1, 0, 12, 14, 0).getTime() },
  );
  localStorage.setItem(BOOKKEEPING_STORAGE_KEY, JSON.stringify(seeded));
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: BOOKKEEPING_STORAGE_KEY, newValue: JSON.stringify(seeded) }));
  });

  const checkSummaryAmountsFit = (label: string) => {
    const strongs = [...fixture.querySelectorAll<HTMLElement>(".bookkeeping-calendar__month-stat strong")];
    check(strongs.length === 2, `${label} renders expense and income summary amounts`);
    for (const el of strongs) {
      check(el.scrollWidth <= el.clientWidth + 1, `${label} amount "${el.textContent}" is not truncated (${el.scrollWidth} <= ${el.clientWidth})`);
      check(el.getAttribute("title") === el.textContent, `${label} amount exposes full value in title`);
    }
  };

  checkSummaryAmountsFit(`Month view (${locale}, ${fontScale}%)`);
  const monthCardBox = fixture.querySelector<HTMLElement>(".bookkeeping-calendar__month")!.getBoundingClientRect();
  const dayCells = [...fixture.querySelectorAll<HTMLElement>(".bookkeeping-calendar__day")];
  check(dayCells.every((cell) => cell.getBoundingClientRect().bottom <= monthCardBox.bottom + 1),
    "All month calendar cells stay within the card bounds without vertical clipping");

  // Switch to Year view via the Year button
  const yearBtn = () => [...fixture.querySelectorAll<HTMLButtonElement>(".bookkeeping-calendar__mode button")][1];
  const monthBtn = () => [...fixture.querySelectorAll<HTMLButtonElement>(".bookkeeping-calendar__mode button")][0];
  await click(yearBtn());
  check(fixture.querySelector(".bookkeeping-year__grid") !== null && month() === String(curYear),
    "Year button switches to the year overview");
  checkSummaryAmountsFit(`Year view (${locale}, ${fontScale}%)`);

  // P2-1: Income-only month must not show emptyMonth and must render income category breakdown
  const yearCells = () => [...fixture.querySelectorAll<HTMLButtonElement>(".bookkeeping-year__cell")];
  await click(yearCells()[incomeOnlyMonth - 1]);
  check(!details().includes(t.emptyMonth) && details().includes(s.incomeByCategory) && details().includes("工资")
    && details().includes("¥12000.00") && fixture.querySelector(".bookkeeping-year__bar-fill--income") !== null,
    "Income-only month shows income category breakdown instead of emptyMonth");

  // Empty month still shows emptyMonth
  await click(yearCells()[emptyMonthIdx - 1]);
  check(details().includes(t.emptyMonth), "Truly empty month shows emptyMonth");

  // Mixed month shows both expense and income category breakdowns
  await click(yearCells()[curMonth - 1]);
  check(details().includes(s.expenseByCategory) && details().includes(s.incomeByCategory),
    "Mixed month shows both expense and income category groups");

  // P3-1: Clicking already-selected Year button on a previous year keeps the viewed year
  await click(fixture.querySelector(`.bookkeeping-calendar__header button[aria-label="${t.prevYear}"]`));
  check(month() === String(curYear - 1), "Previous year switches to last year");
  await click(yearBtn());
  check(month() === String(curYear - 1), "Clicking already-selected Year button preserves viewed historical year");

  // Pending-confirmation interaction preserved: Month button returns to month view
  await click(monthBtn());
  check(fixture.querySelector(".bookkeeping-calendar__grid") !== null && month() === current,
    "Month button returns to month view");

  await click(fixture.querySelector(".bookkeeping-calendar__back"));
  check(fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__amount-input")?.value === "35"
    && fixture.querySelector<HTMLInputElement>(".bookkeeping-panel__note-input")?.value === "未提交",
    "Opening and closing the calendar leaves unsaved input intact");

  // Seed 26 records to verify recent-list pagination, scrolling, and slim scrollbar alignment
  const paged = JSON.parse(localStorage.getItem(BOOKKEEPING_STORAGE_KEY)!);
  const midday = new Date();
  midday.setHours(12, 0, 0, 0);
  const nowMs = midday.getTime();
  paged.records = Array.from({ length: 26 }, (_, i) => ({
    id: `pg-${i}`, kind: i % 3 === 0 ? "income" : "expense", amountCents: (i + 1) * 100,
    category: i % 3 === 0 ? "工资" : "购物", note: `条目 ${i + 1}`, occurredAt: nowMs - i * 60_000,
  }));
  localStorage.setItem(BOOKKEEPING_STORAGE_KEY, JSON.stringify(paged));
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: BOOKKEEPING_STORAGE_KEY, newValue: JSON.stringify(paged) }));
  });
  const recentList = fixture.querySelector<HTMLUListElement>(".bookkeeping-panel__list")!;
  const recentItems = () => fixture.querySelectorAll(".bookkeeping-panel__item").length;
  const loadMoreBtn = () => fixture.querySelector<HTMLButtonElement>(".bookkeeping-panel__load-more");
  const recentBarW = recentList.offsetWidth - recentList.clientWidth;
  check(recentItems() === 20 && loadMoreBtn()?.textContent === t.loadMoreRecords(20, 26),
    "Recent list loads first page of 20 records with load-more button");
  check(recentList.scrollHeight > recentList.clientHeight && recentList.scrollWidth <= recentList.clientWidth,
    "Recent list scrolls vertically without horizontal overflow");
  const recentDates = [...recentList.querySelectorAll<HTMLElement>(".bookkeeping-panel__item-date")];
  const recentDateRights = recentDates.map((el) => el.getBoundingClientRect().right);
  check(recentDateRights.length === 20 && recentDateRights.every((right) => Math.abs(right - recentDateRights[0]) <= 1),
    "Recent record date column stays aligned across varying amount widths");
  check(recentBarW <= 6, `Recent list uses slim WebView scrollbar (${recentBarW}px)`);
  const recentCardBox = fixture.querySelector<HTMLElement>(".bookkeeping-panel__recent")!.getBoundingClientRect();
  check(recentCardBox.bottom >= fixture.getBoundingClientRect().bottom - 14,
    "Recent card fills available island height");
  await click(loadMoreBtn());
  check(recentItems() === 26 && loadMoreBtn() === null,
    "Load-more fetches the remaining page and hides the button");

  await click(fixture.querySelector(".bookkeeping-panel__calendar"));
  const calList = fixture.querySelector<HTMLUListElement>(".bookkeeping-calendar__records")!;
  const calBarW = calList.offsetWidth - calList.clientWidth;
  const calTotalRight = fixture.querySelector(".bookkeeping-calendar__totals strong")!.getBoundingClientRect().right;
  const calAmtRight = fixture.querySelector(".bookkeeping-calendar__line strong")!.getBoundingClientRect().right;
  check(calBarW <= 6, `Calendar detail list uses slim WebView scrollbar (${calBarW}px)`);
  check(Math.abs(calTotalRight - calAmtRight) <= 1.5,
    `Calendar amounts align with daily total (${calAmtRight.toFixed(1)} vs ${calTotalRight.toFixed(1)})`);
  check(calAmtRight <= calList.getBoundingClientRect().right - calBarW + 0.5,
    "Calendar amounts do not overlap the scrollbar");

  document.getElementById("results")!.textContent = log.join("\n");
  document.documentElement.dataset.testResult = "passed";
}

void run().catch((error) => {
  log.push(`FAIL ${String(error)}`);
  document.getElementById("results")!.textContent = log.join("\n");
  document.documentElement.dataset.testResult = "failed";
});
