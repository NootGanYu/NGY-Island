import { useState } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { useTranslation } from "../../i18n";
import { formatCents, localMonthOf, shiftMonth, summarizeMonth } from "./model.ts";
import type { BookkeepingRecord, MonthKey } from "./types.ts";

/** Monthly summary section with month switcher, totals and category breakdown. */
export function BookkeepingStatsSection({
  records,
  now,
}: {
  records: readonly BookkeepingRecord[];
  now: Date;
}) {
  const t = useTranslation().bookkeeping;
  const s = t.settings;
  const [selectedMonth, setSelectedMonth] = useState<MonthKey | null>(null);
  const month = selectedMonth ?? localMonthOf(now);
  const summary = summarizeMonth(records, month);

  return (
    <SettingsGroup
      title={s.statsTitle}
      action={
        <div className="bookkeeping-settings__month-nav">
          <SettingsLinkButton onClick={() => setSelectedMonth(shiftMonth(month, -1))}>
            {s.prevMonth}
          </SettingsLinkButton>
          <span className="bookkeeping-settings__month-label">
            {s.monthLabel(month.year, month.month)}
          </span>
          <SettingsLinkButton onClick={() => setSelectedMonth(shiftMonth(month, 1))}>
            {s.nextMonth}
          </SettingsLinkButton>
        </div>
      }
    >
      <SettingsRow
        title={t.monthExpense}
        control={<span className="bookkeeping-settings__amount">{formatCents(summary.expenseCents)}</span>}
      />
      <SettingsRow
        title={t.monthIncome}
        control={<span className="bookkeeping-settings__amount bookkeeping-settings__amount--income">{formatCents(summary.incomeCents)}</span>}
      />
      <SettingsRow
        title={t.balance}
        control={<span className="bookkeeping-settings__amount">{formatCents(summary.balanceCents)}</span>}
      />
      {summary.recordCount === 0 ? (
        <SettingsRow title={s.noMonthRecords} />
      ) : (
        <>
          {summary.expenseByCategory.length > 0 && (
            <SettingsRow title={s.expenseByCategory}>
              <ul className="bookkeeping-settings__category-stats">
                {summary.expenseByCategory.map((item) => (
                  <li key={item.category} className="bookkeeping-settings__category-stat">
                    <span className="bookkeeping-settings__category-name">{item.category}</span>
                    <span className="bookkeeping-settings__amount">{formatCents(item.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </SettingsRow>
          )}
          {summary.incomeByCategory.length > 0 && (
            <SettingsRow title={s.incomeByCategory}>
              <ul className="bookkeeping-settings__category-stats">
                {summary.incomeByCategory.map((item) => (
                  <li key={item.category} className="bookkeeping-settings__category-stat">
                    <span className="bookkeeping-settings__category-name">{item.category}</span>
                    <span className="bookkeeping-settings__amount bookkeeping-settings__amount--income">
                      {formatCents(item.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </SettingsRow>
          )}
        </>
      )}
    </SettingsGroup>
  );
}
