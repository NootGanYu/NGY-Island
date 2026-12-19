import { useState, type FormEvent } from "react";
import { SquarePen } from "lucide-react";
import { SelectControl } from "../../components/controls/SelectControl";
import { useTranslation } from "../../i18n";
import {
  formatCents,
  recentRecords,
  resolveCategorySelection,
  summarizeTodayAndMonth,
} from "./model.ts";
import type { BookkeepingError, RecordKind } from "./types.ts";
import { addBookkeepingRecord, useBookkeeping } from "./useBookkeeping.ts";
import { BookkeepingCategoryManager } from "./BookkeepingCategoryManager.tsx";
import "./BookkeepingPanel.css";

function errorMessage(error: BookkeepingError, errors: ReturnType<typeof useTranslation>["bookkeeping"]["errors"]): string {
  switch (error) {
    case "amountEmpty": return errors.amountEmpty;
    case "amountInvalid": return errors.amountInvalid;
    case "amountNonPositive": return errors.amountNonPositive;
    case "amountTooManyDecimals": return errors.amountTooManyDecimals;
    case "amountTooLarge": return errors.amountTooLarge;
    case "categoryRequired": return errors.categoryRequired;
    case "dateInvalid": return errors.dateInvalid;
    case "categoryEmpty": return errors.categoryEmpty;
    case "categoryDuplicate": return errors.categoryDuplicate;
    default: return errors.saveFailed;
  }
}

/** Expanded island page: today/month summary, quick record form and latest 5 records. */
export function BookkeepingPanel({ isOpen = true }: { isOpen?: boolean } = {}) {
  const t = useTranslation().bookkeeping;
  const { state, now } = useBookkeeping();
  const [kind, setKind] = useState<RecordKind>("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);

  const categories = state.categories[kind];
  const selectedCategory = resolveCategorySelection(category, categories);
  const categoryOptions = categories.map((item) => ({ value: item, label: item }));
  const summary = summarizeTodayAndMonth(state.records, now);
  const latest = recentRecords(state.records, 5);
  const hasCategories = categories.length > 0;

  const switchKind = (next: RecordKind) => {
    setKind(next);
    setCategory(state.categories[next][0] ?? "");
    setError(null);
  };

  if (managing) {
    return (
      <BookkeepingCategoryManager
        kind={kind}
        onChangeKind={switchKind}
        onBack={() => setManaging(false)}
      />
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!hasCategories) {
      setError(t.noCategoriesHint);
      return;
    }
    const result = addBookkeepingRecord({
      kind,
      amount,
      category: selectedCategory,
      note,
    });
    if (!result.ok) {
      setError(errorMessage(result.error, t.errors));
      return;
    }
    setAmount("");
    setNote("");
    setCategory(selectedCategory);
    setError(null);
  };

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

      <form className="bookkeeping-panel__card bookkeeping-panel__form" onSubmit={handleSubmit} noValidate>
        <div className="bookkeeping-panel__form-row">
          <div className="bookkeeping-panel__kind" role="group" aria-label={t.kind}>
            <button
              type="button"
              className={`bookkeeping-panel__kind-btn${kind === "expense" ? " bookkeeping-panel__kind-btn--active" : ""}`}
              aria-pressed={kind === "expense"}
              onClick={() => switchKind("expense")}
            >
              {t.expense}
            </button>
            <button
              type="button"
              className={`bookkeeping-panel__kind-btn${kind === "income" ? " bookkeeping-panel__kind-btn--active" : ""}`}
              aria-pressed={kind === "income"}
              onClick={() => switchKind("income")}
            >
              {t.income}
            </button>
          </div>
          <input
            className="bookkeeping-panel__input bookkeeping-panel__amount-input"
            type="text"
            inputMode="decimal"
            aria-label={t.amount}
            placeholder={t.amountPlaceholder}
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              if (error) setError(null);
            }}
          />
          <div className="bookkeeping-panel__category">
            <SelectControl
              value={selectedCategory}
              options={categoryOptions}
              ariaLabel={t.category}
              disabled={!hasCategories}
              onChange={(value) => {
                setCategory(value);
                if (error) setError(null);
              }}
            />
          </div>
          <button
            type="button"
            className="bookkeeping-panel__manage"
            aria-label={t.manageCategories}
            title={t.manageCategories}
            onClick={() => setManaging(true)}
          >
            <SquarePen size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        <div className="bookkeeping-panel__form-row">
          <input
            className="bookkeeping-panel__input bookkeeping-panel__note-input"
            type="text"
            aria-label={t.note}
            placeholder={t.notePlaceholder}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <button
            className="bookkeeping-panel__submit"
            type="submit"
            disabled={!hasCategories}
          >
            {t.addRecord}
          </button>
        </div>
        {!hasCategories && (
          <p className="bookkeeping-panel__hint" role="status">{t.noCategoriesHint}</p>
        )}
        {error && (
          <p className="bookkeeping-panel__error" role="alert">{error}</p>
        )}
      </form>

      <div className="bookkeeping-panel__card bookkeeping-panel__recent">
        <p className="bookkeeping-panel__section-title">{t.recentRecords}</p>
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
