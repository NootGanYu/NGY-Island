import { useState } from "react";
import { CalendarDays, SquarePen } from "lucide-react";
import { useTranslation } from "../../i18n";
import { formatCents, recentRecords, summarizeTodayAndMonth } from "./model.ts";
import type { RecordDraft } from "./types.ts";
import { useBookkeeping } from "./useBookkeeping.ts";
import { BookkeepingCalendar } from "./BookkeepingCalendar.tsx";
import { BookkeepingEntryForm } from "./BookkeepingEntryForm.tsx";
import { BookkeepingCategoryManager } from "./BookkeepingCategoryManager.tsx";
import "./BookkeepingPanel.css";

/** Expanded island page: today/month summary, quick record form and latest 5 records. */
export function BookkeepingPanel({ isOpen = true }: { isOpen?: boolean } = {}) {
  const { bookkeeping: t, notebook } = useTranslation();
  const { state, now } = useBookkeeping();
  const [draft, setDraft] = useState<RecordDraft>({ kind: "expense", amount: "", category: "", note: "" });
  const [view, setView] = useState<"form" | "categories" | "calendar">("form");

  if (view === "calendar") {
    return <BookkeepingCalendar state={state} now={now} onBack={() => setView("form")} />;
  }

  if (view === "categories") {
    return (
      <BookkeepingCategoryManager
        kind={draft.kind}
        onChangeKind={(kind) => setDraft({ ...draft, kind, category: state.categories[kind][0] ?? "" })}
        onBack={() => setView("form")}
      />
    );
  }

  const summary = summarizeTodayAndMonth(state.records, now);
  const latest = recentRecords(state.records, 5);
  return (
    <section className="bookkeeping-panel" aria-label={t.title} data-open={isOpen || undefined} data-select-viewport>
      <div className="bookkeeping-panel__card bookkeeping-panel__summary">
        <div className="bookkeeping-panel__stat">
          <span className="bookkeeping-panel__stat-label">{t.todayExpense}</span>
          <span className="bookkeeping-panel__stat-value bookkeeping-panel__amount--expense">
            {formatCents(summary.todayExpenseCents)}
          </span>
        </div>
        <div className="bookkeeping-panel__stat">
          <span className="bookkeeping-panel__stat-label">{t.todayIncome}</span>
          <span className="bookkeeping-panel__stat-value bookkeeping-panel__amount--income">
            {formatCents(summary.todayIncomeCents)}
          </span>
        </div>
        <div className="bookkeeping-panel__stat">
          <span className="bookkeeping-panel__stat-label">{t.monthExpense}</span>
          <span className="bookkeeping-panel__stat-value">{formatCents(summary.monthExpenseCents)}</span>
        </div>
        <div className="bookkeeping-panel__stat">
          <span className="bookkeeping-panel__stat-label">{t.monthIncome}</span>
          <span className="bookkeeping-panel__stat-value">{formatCents(summary.monthIncomeCents)}</span>
        </div>
      </div>

      <BookkeepingEntryForm categories={state.categories} draft={draft} onChange={setDraft} />

      <div className="bookkeeping-panel__card bookkeeping-panel__recent">
        <div className="bookkeeping-panel__recent-head">
          <p className="bookkeeping-panel__section-title">{t.recentRecords}</p>
          <button type="button" className="bookkeeping-panel__manage" onClick={() => setView("categories")}
            aria-label={t.manageCategories} title={t.manageCategories}>
            <SquarePen size={13} aria-hidden="true" />
            {t.manageCategories}
          </button>
          <button type="button" className="bookkeeping-panel__calendar" onClick={() => setView("calendar")}>
            <CalendarDays size={14} aria-hidden="true" />
            {notebook.calendarTab}
          </button>
        </div>
        {latest.length === 0 ? (
          <p className="bookkeeping-panel__empty">{t.noRecords}</p>
        ) : (
          <ul className="bookkeeping-panel__list">
            {latest.map((record) => (
              <li key={record.id} className="bookkeeping-panel__item">
                <span className={`bookkeeping-panel__badge bookkeeping-panel__badge--${record.kind}`}>
                  {record.kind === "expense" ? t.expense : t.income}
                </span>
                <span className="bookkeeping-panel__item-category">{record.category}</span>
                {record.note ? <span className="bookkeeping-panel__item-note">{record.note}</span> : null}
                <span className={`bookkeeping-panel__item-amount bookkeeping-panel__amount--${record.kind}`}>
                  {record.kind === "expense" ? "-" : "+"}
                  {formatCents(record.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
