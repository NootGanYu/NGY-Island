import { useMemo, useState, type UIEvent } from "react";
import { CalendarDays, SquarePen } from "lucide-react";
import { useTranslation } from "../../i18n";
import {
  formatCents,
  localDateKey,
  sortRecordsDesc,
  summarizeTodayAndMonth,
} from "./model.ts";
import { DEFAULT_RECENT_PAGE_SIZE, paginateRecentRecords } from "./pagination.ts";
import type { RecordDraft } from "./types.ts";
import { useBookkeeping } from "./useBookkeeping.ts";
import { BookkeepingCalendar } from "./BookkeepingCalendar.tsx";
import { BookkeepingEntryForm } from "./BookkeepingEntryForm.tsx";
import { BookkeepingCategoryManager } from "./BookkeepingCategoryManager.tsx";
import "./BookkeepingPanel.css";

/** Expanded island page: today/month summary, quick record form and paginated recent records. */
export function BookkeepingPanel({ isOpen = true }: { isOpen?: boolean } = {}) {
  const { bookkeeping: t, notebook, localeTag } = useTranslation();
  const { state, now } = useBookkeeping();
  const [draft, setDraft] = useState<RecordDraft>({ kind: "expense", amount: "", category: "", note: "" });
  const [view, setView] = useState<"form" | "categories" | "calendar">("form");
  const [page, setPage] = useState(1);

  const weekdayFormat = useMemo(
    () => new Intl.DateTimeFormat(localeTag, { weekday: "short" }),
    [localeTag],
  );
  const sortedRecords = useMemo(() => sortRecordsDesc(state.records), [state.records]);
  const summary = useMemo(() => summarizeTodayAndMonth(state.records, now), [state.records, now]);
  const recentPage = paginateRecentRecords(sortedRecords, page, DEFAULT_RECENT_PAGE_SIZE);

  const loadMore = () => {
    if (!recentPage.hasMore) return;
    setPage(recentPage.page + 1);
  };

  const handleListScroll = (event: UIEvent<HTMLUListElement>) => {
    if (!recentPage.hasMore) return;
    const list = event.currentTarget;
    if (list.scrollHeight - list.scrollTop - list.clientHeight <= 24) {
      loadMore();
    }
  };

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
        {recentPage.total === 0 ? (
          <p className="bookkeeping-panel__empty">{t.noRecords}</p>
        ) : (
          <ul className="bookkeeping-panel__list" onScroll={handleListScroll}>
            {recentPage.items.map((record) => {
              const dateKey = localDateKey(record.occurredAt);
              const monthDay = dateKey.slice(5);
              const weekday = weekdayFormat.format(new Date(record.occurredAt));
              return (
                <li key={record.id} className="bookkeeping-panel__item">
                  <span className={`bookkeeping-panel__badge bookkeeping-panel__badge--${record.kind}`}>
                    {record.kind === "expense" ? t.expense : t.income}
                  </span>
                  <span className="bookkeeping-panel__item-category">{record.category}</span>
                  {record.note ? <span className="bookkeeping-panel__item-note">{record.note}</span> : null}
                  <time
                    className="bookkeeping-panel__item-date"
                    dateTime={dateKey}
                    title={`${dateKey} ${weekday}`}
                  >
                    {monthDay} {weekday}
                  </time>
                  <span className={`bookkeeping-panel__item-amount bookkeeping-panel__amount--${record.kind}`}>
                    {record.kind === "expense" ? "-" : "+"}
                    {formatCents(record.amountCents)}
                  </span>
                </li>
              );
            })}
            {recentPage.hasMore ? (
              <li className="bookkeeping-panel__load-more-row">
                <button type="button" className="bookkeeping-panel__load-more" onClick={loadMore}>
                  {t.loadMoreRecords(recentPage.items.length, recentPage.total)}
                </button>
              </li>
            ) : null}
          </ul>
        )}
      </div>
    </section>
  );
}
