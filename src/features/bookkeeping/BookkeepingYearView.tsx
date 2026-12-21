import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "../../i18n";
import { formatCents, summarizeYear } from "./model.ts";
import type { BookkeepingRecord } from "./types.ts";

type Props = {
  records: BookkeepingRecord[];
  year: number;
  currentYear: number;
  currentMonth: number;
  initialMonth: number;
  onOpenMonth: (year: number, month: number) => void;
};

export function BookkeepingYearView({
  records,
  year,
  currentYear,
  currentMonth,
  initialMonth,
  onOpenMonth,
}: Props) {
  const { bookkeeping: t, localeTag } = useTranslation();
  const [pinnedMonth, setPinnedMonth] = useState<number>(initialMonth);
  const [previewMonth, setPreviewMonth] = useState<number | null>(null);

  const monthNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(localeTag, { month: "short" });
    return Array.from({ length: 12 }, (_, idx) => fmt.format(new Date(year, idx, 1)));
  }, [localeTag, year]);

  const compact = useMemo(
    () => new Intl.NumberFormat(localeTag, { notation: "compact", maximumFractionDigits: 1 }),
    [localeTag],
  );

  const yearSummary = useMemo(() => summarizeYear(records, year), [records, year]);
  const { months } = yearSummary;

  const activeMonth = previewMonth ?? pinnedMonth;
  const activeSummary = months[activeMonth - 1];
  const maxExpenseCents = activeSummary.expenseByCategory[0]?.amountCents ?? 0;
  const maxIncomeCents = activeSummary.incomeByCategory[0]?.amountCents ?? 0;
  const yearExpenseText = formatCents(yearSummary.expenseCents);
  const yearIncomeText = formatCents(yearSummary.incomeCents);

  function formatCompactAmount(cents: number) {
    return cents < 10000 ? String(cents / 100) : compact.format(cents / 100);
  }

  return (
    <div className="bookkeeping-calendar__body">
      <div className="bookkeeping-panel__card bookkeeping-calendar__month">
        <div className="bookkeeping-calendar__month-summary" aria-label={t.yearView}>
          <div className="bookkeeping-calendar__month-stat">
            <span title={t.yearExpense}>{t.yearExpense}</span>
            <strong className="bookkeeping-calendar__month-expense" title={yearExpenseText}>
              {yearExpenseText}
            </strong>
          </div>
          <div className="bookkeeping-calendar__month-stat">
            <span title={t.yearIncome}>{t.yearIncome}</span>
            <strong className="bookkeeping-calendar__month-income" title={yearIncomeText}>
              {yearIncomeText}
            </strong>
          </div>
        </div>

        <div className="bookkeeping-year__grid" onMouseLeave={() => setPreviewMonth(null)}>
          {months.map((summary, idx) => {
            const m = idx + 1;
            const hasRecords = summary.recordCount > 0;
            const isCurrent = year === currentYear && m === currentMonth;
            return (
              <button
                type="button"
                key={m}
                className="bookkeeping-calendar__day bookkeeping-year__cell"
                data-active={activeMonth === m || undefined}
                data-records={hasRecords || undefined}
                aria-current={isCurrent ? "date" : undefined}
                aria-pressed={pinnedMonth === m}
                aria-label={`${monthNames[idx]} ${t.expense} ${formatCents(summary.expenseCents)} ${t.income} ${formatCents(summary.incomeCents)}`}
                onMouseEnter={() => setPreviewMonth(m)}
                onFocus={() => setPreviewMonth(m)}
                onBlur={() => setPreviewMonth(null)}
                onClick={() => setPinnedMonth(m)}
                onDoubleClick={() => onOpenMonth(year, m)}
              >
                <span className="bookkeeping-year__month-name">{monthNames[idx]}</span>
                {summary.expenseCents > 0 ? (
                  <span className="bookkeeping-calendar__value">{formatCompactAmount(summary.expenseCents)}</span>
                ) : hasRecords ? null : (
                  <span className="bookkeeping-calendar__value" aria-hidden="true" />
                )}
                {summary.incomeCents > 0 && (
                  <span className="bookkeeping-calendar__value" data-income="true">
                    +{formatCompactAmount(summary.incomeCents)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="bookkeeping-calendar__hint">{t.yearHint}</p>
      </div>

      <section className="bookkeeping-panel__card bookkeeping-calendar__detail" aria-label={monthNames[activeMonth - 1]}>
        <div className="bookkeeping-calendar__detail-head">
          <time className="bookkeeping-calendar__date">{t.settings.monthLabel(year, activeMonth)}</time>
          <button
            type="button"
            className="bookkeeping-calendar__add"
            onClick={() => onOpenMonth(year, activeMonth)}
          >
            {t.viewDetails}
            <ChevronRight size={13} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="bookkeeping-calendar__totals">
          <span>{t.expense}</span>
          <strong>{formatCents(activeSummary.expenseCents)}</strong>
          <span>{t.income}</span>
          <strong className="bookkeeping-calendar__income">{formatCents(activeSummary.incomeCents)}</strong>
          <span>{t.balance}</span>
          <strong className={activeSummary.balanceCents >= 0 ? "bookkeeping-calendar__income" : "bookkeeping-calendar__month-expense"}>
            {formatCents(activeSummary.balanceCents)}
          </strong>
        </div>

        {activeSummary.recordCount === 0 ? (
          <p className="bookkeeping-panel__empty">{t.emptyMonth}</p>
        ) : (
          <div className="bookkeeping-year__breakdown">
            {activeSummary.expenseByCategory.length > 0 && (
              <div className="bookkeeping-year__cat-group">
                <h4 className="bookkeeping-year__cat-heading">{t.settings.expenseByCategory}</h4>
                <ul className="bookkeeping-year__categories">
                  {activeSummary.expenseByCategory.map((item) => {
                    const pct = maxExpenseCents > 0 ? Math.max(4, Math.round((item.amountCents / maxExpenseCents) * 100)) : 0;
                    return (
                      <li key={item.category} className="bookkeeping-year__cat-item">
                        <div className="bookkeeping-calendar__line">
                          <span>{item.category}</span>
                          <strong>{formatCents(item.amountCents)}</strong>
                        </div>
                        <div className="bookkeeping-year__bar-track" aria-hidden="true">
                          <div className="bookkeeping-year__bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {activeSummary.incomeByCategory.length > 0 && (
              <div className="bookkeeping-year__cat-group">
                <h4 className="bookkeeping-year__cat-heading">{t.settings.incomeByCategory}</h4>
                <ul className="bookkeeping-year__categories">
                  {activeSummary.incomeByCategory.map((item) => {
                    const pct = maxIncomeCents > 0 ? Math.max(4, Math.round((item.amountCents / maxIncomeCents) * 100)) : 0;
                    return (
                      <li key={item.category} className="bookkeeping-year__cat-item">
                        <div className="bookkeeping-calendar__line">
                          <span>{item.category}</span>
                          <strong className="bookkeeping-calendar__income">{formatCents(item.amountCents)}</strong>
                        </div>
                        <div className="bookkeeping-year__bar-track" aria-hidden="true">
                          <div
                            className="bookkeeping-year__bar-fill bookkeeping-year__bar-fill--income"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
