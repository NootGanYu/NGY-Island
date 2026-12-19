import { useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useTranslation } from "../../i18n";
import { getMonthGrid, shiftCalendarMonth } from "../todos";
import { formatCents, groupRecordsByDate, localDateKey, localTimeLabel } from "./model.ts";
import type { BookkeepingRecord, BookkeepingState, RecordDraft } from "./types.ts";
import { BookkeepingEntryForm } from "./BookkeepingEntryForm.tsx";
import "./BookkeepingCalendar.css";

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
  const [pinned, setPinned] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [entry, setEntry] = useState<{ date: string; draft: RecordDraft } | null>(null);
  const selected = entry?.date ?? pinned ?? today;
  const month = selected.slice(0, 7);
  const days = useMemo(() => indexDays(records), [records]);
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

  function startEntry() {
    pin(selected);
    setEntry({ date: selected, draft: { kind: "expense", amount: "", category: "", note: "" } });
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

  return (
    <section className="bookkeeping-panel bookkeeping-calendar" aria-label={notebook.calendarTab}>
      <div className="bookkeeping-calendar__header">
        <button type="button" className="bookkeeping-calendar__back" onClick={entry ? closeEntry : onBack}>
          <ArrowLeft size={14} aria-hidden="true" />{t.back}
        </button>
        <time dateTime={month} aria-live="polite">{formats.month.format(asDate(month + "-01"))}</time>
        <button type="button" aria-label={notebook.calendarGoToToday} disabled={!!entry} onClick={() => pin(null)}>
          {notebook.dateToday}
        </button>
        <button type="button" aria-label={t.settings.prevMonth} onClick={() => moveMonth(-1)} disabled={!!entry || month === "1970-01"}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={t.settings.nextMonth} onClick={() => moveMonth(1)} disabled={!!entry || month === "9999-12"}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="bookkeeping-calendar__body">
        <div className="bookkeeping-panel__card bookkeeping-calendar__month">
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
              <button type="button" className="bookkeeping-calendar__add" onClick={startEntry}>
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
              calendar={{ date: entry.date, onClose: closeEntry }}
            />
          ) : (
            <>
              <div className="bookkeeping-calendar__totals">
                <span>{t.expense}</span><strong>{formatCents(detail?.expense ?? 0)}</strong>
                <span>{t.income}</span><strong className="bookkeeping-calendar__income">{formatCents(detail?.income ?? 0)}</strong>
              </div>
              {detail ? (
                <ul key={active} className="bookkeeping-calendar__records">
                  {detail.entries.map((record) => (
                    <li key={record.id}>
                      <div className="bookkeeping-calendar__line">
                        <span title={record.category}>{record.category}</span>
                        <strong className={record.kind === "income" ? "bookkeeping-calendar__income" : undefined}>
                          {record.kind === "expense" ? "-" : "+"}{formatCents(record.amountCents)}
                        </strong>
                      </div>
                      <div className="bookkeeping-calendar__note">
                        <time>{localTimeLabel(record.occurredAt)}</time>{record.note}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="bookkeeping-panel__empty">{t.emptyDay}</p>}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
