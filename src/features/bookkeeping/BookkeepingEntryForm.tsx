import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { SelectControl } from "../../components/controls/SelectControl";
import { useTranslation } from "../../i18n";
import { localTimeLabel, parseDateTimeLocal, resolveCategorySelection, resolveEditedOccurredAt } from "./model.ts";
import type { BookkeepingCategories, BookkeepingError, BookkeepingRecord, RecordDraft } from "./types.ts";
import { addBookkeepingRecord, updateBookkeepingRecord } from "./useBookkeeping.ts";
import "./BookkeepingEntryForm.css";

type Props = {
  categories: BookkeepingCategories;
  draft: RecordDraft;
  onChange: (next: RecordDraft) => void;
  calendar?: { date: string; original?: BookkeepingRecord; onClose: () => void };
};

function errorMessage(error: BookkeepingError, errors: ReturnType<typeof useTranslation>["bookkeeping"]["errors"]): string {
  switch (error) {
    case "conflict": return errors.conflict;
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

export function BookkeepingEntryForm({ categories, draft, onChange, calendar }: Props) {
  const t = useTranslation().bookkeeping;
  const original = calendar?.original;
  const [time, setTime] = useState(() => localTimeLabel(original?.occurredAt ?? Date.now()));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const available = categories[draft.kind];
  const options = original?.kind === draft.kind && !available.includes(original.category)
    ? [original.category, ...available] : available;
  const category = resolveCategorySelection(draft.category, options);
  const hasCategories = options.length > 0;

  function change(patch: Partial<RecordDraft>) {
    setError(null);
    onChange({ ...draft, ...patch });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!hasCategories || saving) return;
    // Combine the chosen local day and wall time without passing through UTC.
    let occurredAt: number | null | undefined;
    if (calendar) {
      const value = calendar.date + "T" + time;
      occurredAt = original ? resolveEditedOccurredAt(value, original.occurredAt) : parseDateTimeLocal(value);
    }
    if (occurredAt === null) {
      setError(t.errors.dateInvalid);
      return;
    }
    const record = { ...draft, category, occurredAt };
    setSaving(true);
    const result = await (original ? updateBookkeepingRecord(original, record) : addBookkeepingRecord(record));
    setSaving(false);
    if (!result.ok) {
      setError(errorMessage(result.error, t.errors));
      return;
    }
    if (calendar) calendar.onClose();
    else change({ amount: "", note: "", category });
  }

  return (
    <form
      className={calendar ? "bookkeeping-entry--dated" : "bookkeeping-panel__card bookkeeping-panel__form"}
      onSubmit={submit}
      inert={saving}
      noValidate
      onKeyDown={(event) => {
        if (calendar && event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.stopPropagation();
          calendar.onClose();
        }
      }}
    >
      <div className="bookkeeping-panel__form-row">
        <div className="bookkeeping-panel__kind" role="group" aria-label={t.kind}>
          {(["expense", "income"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              className={draft.kind === kind ? "bookkeeping-panel__kind-btn bookkeeping-panel__kind-btn--active" : "bookkeeping-panel__kind-btn"}
              aria-pressed={draft.kind === kind}
              onClick={() => {
                if (draft.kind !== kind) {
                  change({ kind, category: original?.kind === kind ? original.category : categories[kind][0] ?? "" });
                }
              }}
            >
              {t[kind]}
            </button>
          ))}
        </div>
        <input
          className="bookkeeping-panel__input bookkeeping-panel__amount-input"
          type="text"
          inputMode="decimal"
          aria-label={t.amount}
          placeholder={calendar ? t.amount : t.amountPlaceholder}
          autoFocus={Boolean(calendar)}
          value={draft.amount}
          onChange={(event) => change({ amount: event.target.value })}
        />
        <div className="bookkeeping-panel__category">
          <SelectControl
            value={category}
            options={options.map((item) => ({ value: item, label: item }))}
            ariaLabel={t.category}
            disabled={!hasCategories}
            onChange={(value) => change({ category: value })}
          />
        </div>
        <input
          className="bookkeeping-panel__input bookkeeping-panel__note-input"
          type="text"
          aria-label={t.description}
          placeholder={t.description}
          value={draft.note}
          onChange={(event) => change({ note: event.target.value })}
        />
        {calendar ? (
          <label className="bookkeeping-entry__time">
            {t.entryTime}
            <input
              type="time"
              className="bookkeeping-panel__input"
              value={time}
              onChange={(event) => { setTime(event.target.value); setError(null); }}
            />
          </label>
        ) : (
          <button className="bookkeeping-panel__submit" type="submit"
            aria-label={t.addRecord} title={t.addRecord} disabled={!hasCategories}>
            <Check size={17} strokeWidth={2.6} aria-hidden="true" />
          </button>
        )}
      </div>
      {!hasCategories && <p className="bookkeeping-panel__hint" role="status">{t.noCategoriesHint}</p>}
      {error && <p className="bookkeeping-panel__error" role="alert">{error}</p>}
      {calendar && (
        <div className="bookkeeping-entry__actions">
          <button type="button" onClick={calendar.onClose}>{t.settings.cancel}</button>
          <button className="bookkeeping-panel__submit" type="submit" disabled={!hasCategories}>
            <Check size={14} aria-hidden="true" />{t.settings.save}
          </button>
        </div>
      )}
    </form>
  );
}
