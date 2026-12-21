import { useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useTranslation } from "../../i18n";
import { getMonthGrid, shiftCalendarMonth } from "../todos";
import { centsToInputValue, formatCents, groupRecordsByDate, localDateKey, summarizeMonth } from "./model.ts";
import type { BookkeepingRecord, BookkeepingState, RecordDraft } from "./types.ts";
import { BookkeepingCalendarRecords } from "./BookkeepingCalendarRecords.tsx";
import { BookkeepingEntryForm } from "./BookkeepingEntryForm.tsx";
import { BookkeepingYearView } from "./BookkeepingYearView.tsx";
import "./BookkeepingCalendar.css";
import "./BookkeepingYearView.css";

type Props = { state: BookkeepingState; now: Date; onBack: () => void };

function indexDays(records: BookkeepingRecord[]) {
  return new Map(groupRecordsByDate(records).map(({ dateKey, records: entries }) => {
    const totals = { expense: 0, income: 0 };
    for (const entry of entries) totals[entry.kind] += entry.amountCents;
    return [dateKey, { ...totals, entries }] as const;
  }));
}

function asDate(date: string) {
  return new Date(date + "T12:00:00");
}

export function BookkeepingCalendar({ state, now, onBack }: Props) {
  const { records, categories } = state;
  const { bookkeeping: t, notebook, localeTag } = useTranslation();
  const today = localDateKey(now.getTime());
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const [mode, setMode] = useState<"month" | "year">("month");
  const [viewYear, setViewYear] = useState<number>(currentYear);
  const [pinned, setPinned] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [entry, setEntry] = useState<{ date: string; draft: RecordDraft; original?: BookkeepingRecord } | null>(null);
  const selected = entry?.date ?? pinned ?? today;
  const month = selected.slice(0, 7);
  const selectedYear = Number(month.slice(0, 4));
  const selectedMonth = Number(month.slice(5, 7));
  const days = useMemo(() => indexDays(records), [records]);
  const monthSummary = useMemo(() => {
    const [yearText, monthText] = month.split("-");
    return summarizeMonth(records, { year: Number(yearText), month: Number(monthText) });
  }, [records, month]);
  const grid = useMemo(() => getMonthGrid(month), [month]);
  const formats = useMemo(() => ({
    month: new Intl.DateTimeFormat(localeTag, { year: "numeric", month: "long" }),
    weekday: new Intl.DateTimeFormat(localeTag, { weekday: "narrow" }),
    compact: new Intl.NumberFormat(localeTag, { notation: "compact", maximumFractionDigits: 1 }),
  }), [localeTag]);
  const active = !entry && preview?.startsWith(month) ? preview : selected;
  const detail = days.get(active);

  function pin(date: string | null) {
    setPinned(date);
    setPreview(null);
  }

  function startEntry(original?: BookkeepingRecord) {
    const date = original ? localDateKey(original.occurredAt) : selected;
    pin(date);
    const draft: RecordDraft = original ? {
      kind: original.kind,
      amount: centsToInputValue(original.amountCents),
      category: original.category,
      note: original.note,
    } : { kind: "expense", amount: "", category: "", note: "" };
    setEntry({ date, draft, original });
  }

  function closeEntry() {
    setEntry(null);
    setPreview(null);
  }

  function moveMonth(delta: number) {
    const next = shiftCalendarMonth(month, delta);
    // Show a day that actually has entries when looking back through history.
    pin(today.startsWith(next) ? null : [...days.keys()].find((key) => key.startsWith(next)) ?? next + "-01");
  }

  function openYearView() {
    if (mode === "year") return;
    setViewYear(selectedYear);
    setPreview(null);
    setMode("year");
  }

  function openMonthFromYear(targetYear: number, targetMonth: number) {
    const key = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
    pin(today.startsWith(key) ? null : [...days.keys()].find((day) => day.startsWith(key)) ?? `${key}-01`);
    setMode("month");
  }

  const monthExpenseText = formatCents(monthSummary.expenseCents);
  const monthIncomeText = formatCents(monthSummary.incomeCents);

  return (
    <section className="bookkeeping-panel bookkeeping-calendar" aria-label={notebook.calendarTab}>
      <div className="bookkeeping-calendar__header">
        <button type="button" className="bookkeeping-calendar__back" onClick={entry ? closeEntry : onBack}>
          <ArrowLeft size={14} aria-hidden="true" />{t.back}
        </button>
        {mode === "year" ? (
          <time dateTime={String(viewYear)} aria-live="polite">{t.yearLabel(viewYear)}</time>
        ) : (
          <button
            type="button"
            className="bookkeeping-calendar__title-btn"
            disabled={!!entry}
            onClick={openYearView}
            title={t.yearView}
          >
            <time dateTime={month} aria-live="polite">{formats.month.format(asDate(month + "-01"))}</time>
          </button>
        )}
        <div className="bookkeeping-calendar__mode" role="group" aria-label={notebook.calendarTab}>
          <button
            type="button"
            aria-pressed={mode === "month"}
            disabled={!!entry}
            onClick={() => setMode("month")}
          >
            {t.monthView}
          </button>
          <button
            type="button"
            aria-pressed={mode === "year"}
            disabled={!!entry}
            onClick={openYearView}
          >
            {t.yearView}
          </button>
        </div>
        <button
          type="button"
          aria-label={mode === "year" ? t.thisYear : notebook.calendarGoToToday}
          disabled={!!entry}
          onClick={() => (mode === "year" ? setViewYear(currentYear) : pin(null))}
        >
          {mode === "year" ? t.thisYear : notebook.dateToday}
        </button>
        <button
          type="button"
          aria-label={mode === "year" ? t.prevYear : t.settings.prevMonth}
          onClick={() => (mode === "year" ? setViewYear((y) => Math.max(1970, y - 1)) : moveMonth(-1))}
          disabled={!!entry || (mode === "year" ? viewYear <= 1970 : month === "1970-01")}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={mode === "year" ? t.nextYear : t.settings.nextMonth}
          onClick={() => (mode === "year" ? setViewYear((y) => Math.min(9999, y + 1)) : moveMonth(1))}
          disabled={!!entry || (mode === "year" ? viewYear >= 9999 : month === "9999-12")}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>

      {mode === "year" ? (
        <BookkeepingYearView
          records={records}
          year={viewYear}
          currentYear={currentYear}
          currentMonth={currentMonth}
          initialMonth={viewYear === selectedYear ? selectedMonth : viewYear === currentYear ? currentMonth : 1}
          onOpenMonth={openMonthFromYear}
        />
      ) : (
        <div className="bookkeeping-calendar__body">
          <div className="bookkeeping-panel__card bookkeeping-calendar__month">
            <div className="bookkeeping-calendar__month-summary" aria-label={t.settings.statsTitle}>
              <div className="bookkeeping-calendar__month-stat">
                <span title={t.monthExpense}>{t.monthExpense}</span>
                <strong className="bookkeeping-calendar__month-expense" title={monthExpenseText}>
                  {monthExpenseText}
                </strong>
              </div>
              <div className="bookkeeping-calendar__month-stat">
                <span title={t.monthIncome}>{t.monthIncome}</span>
                <strong className="bookkeeping-calendar__month-income" title={monthIncomeText}>
                  {monthIncomeText}
                </strong>
              </div>
            </div>
            <div className="bookkeeping-calendar__grid" inert={!!entry} onMouseLeave={() => setPreview(null)}>
              {grid.slice(0, 7).map((date) => (
                <span key={"w" + date} className="bookkeeping-calendar__weekday" aria-hidden="true">
                  {formats.weekday.format(asDate(date))}
                </span>
              ))}
              {grid.map((date) => {
                if (!date.startsWith(month)) return <span key={date} aria-hidden="true" />;
                const day = days.get(date);
                const amount = day && (day.expense || day.income);
                const incomeOnly = day && !day.expense;
                const label = day
                  ? [notebook.formatDay(asDate(date)), t.expense, formatCents(day.expense), t.income, formatCents(day.income)]
                  : [notebook.formatDay(asDate(date)), t.emptyDay];
                return (
                  <button
                    type="button"
                    key={date}
                    className="bookkeeping-calendar__day"
                    data-date={date}
                    data-active={active === date || undefined}
                    data-records={Boolean(day) || undefined}
                    aria-label={label.join(" ")}
                    aria-current={date === today ? "date" : undefined}
                    aria-pressed={date === selected}
                    onMouseEnter={() => setPreview(date)}
                    onFocus={() => setPreview(date)}
                    onBlur={() => setPreview(null)}
                    onClick={() => pin(date)}
                  >
                    <span>{Number(date.slice(-2))}</span>
                    <span className="bookkeeping-calendar__value" data-income={incomeOnly || undefined}>
                      {incomeOnly ? "+" : ""}{amount === undefined ? null
                        : amount < 10000 ? amount / 100 : formats.compact.format(amount / 100)}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="bookkeeping-calendar__hint">{entry ? entry.date : t.calendarHint}</p>
          </div>
          <section
            className="bookkeeping-panel__card bookkeeping-calendar__detail"
            aria-label={notebook.formatDay(asDate(active))}
            data-select-viewport
          >
            <div className="bookkeeping-calendar__detail-head">
              <time className="bookkeeping-calendar__date" dateTime={active}>{notebook.formatDay(asDate(active))}</time>
              {!entry && (
                <button type="button" className="bookkeeping-calendar__add" onClick={() => startEntry()}>
                  <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
                  {t.newEntry}
                </button>
              )}
            </div>
            {entry ? (
              <BookkeepingEntryForm
                categories={categories}
                draft={entry.draft}
                onChange={(draft) => setEntry({ ...entry, draft })}
                calendar={{ date: entry.date, original: entry.original, onClose: closeEntry }}
              />
            ) : (
              <>
                <div className="bookkeeping-calendar__totals">
                  <span>{t.expense}</span><strong>{formatCents(detail?.expense ?? 0)}</strong>
                  <span>{t.income}</span><strong className="bookkeeping-calendar__income">{formatCents(detail?.income ?? 0)}</strong>
                </div>
                {detail ? (
                  <BookkeepingCalendarRecords key={active} records={detail.entries} onEdit={startEntry} />
                ) : <p className="bookkeeping-panel__empty">{t.emptyDay}</p>}
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
