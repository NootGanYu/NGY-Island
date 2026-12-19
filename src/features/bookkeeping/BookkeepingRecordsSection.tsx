import { useState } from "react";
import { SettingsChoice } from "../../components/settings/SettingsChoice";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsSelect } from "../../components/settings/SettingsSelect";
import { useTranslation } from "../../i18n";
import {
  centsToInputValue,
  formatCents,
  formatDateTimeLocal,
  groupRecordsByDate,
  localTimeLabel,
  resolveCategorySelection,
  resolveEditedOccurredAt,
} from "./model.ts";
import type { BookkeepingCategories, BookkeepingError, BookkeepingRecord, RecordKind } from "./types.ts";
import { deleteBookkeepingRecord, updateBookkeepingRecord } from "./useBookkeeping.ts";

function recordErrorText(error: BookkeepingError, errors: ReturnType<typeof useTranslation>["bookkeeping"]["errors"]): string {
  switch (error) {
    case "conflict": return errors.conflict;
    case "amountEmpty": return errors.amountEmpty;
    case "amountInvalid": return errors.amountInvalid;
    case "amountNonPositive": return errors.amountNonPositive;
    case "amountTooManyDecimals": return errors.amountTooManyDecimals;
    case "amountTooLarge": return errors.amountTooLarge;
    case "categoryRequired": return errors.categoryRequired;
    case "dateInvalid": return errors.dateInvalid;
    default: return errors.saveFailed;
  }
}

/** All records grouped by local date (newest first) with inline edit and immediate delete. */
export function BookkeepingRecordsSection({
  records,
  categories,
}: {
  records: readonly BookkeepingRecord[];
  categories: BookkeepingCategories;
}) {
  const t = useTranslation().bookkeeping;
  const s = t.settings;
  const groups = groupRecordsByDate(records);
  const [original, setOriginal] = useState<BookkeepingRecord | null>(null);
  const editingId = original?.id;
  const [editKind, setEditKind] = useState<RecordKind>("expense");
  const [editAmount, setEditAmount] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editDateTime, setEditDateTime] = useState("");
  const [error, setError] = useState<string | null>(null);

  const kindOptions = [
    { value: "expense", label: t.expense },
    { value: "income", label: t.income },
  ] as const satisfies readonly { value: RecordKind; label: string }[];

  const startEdit = (record: BookkeepingRecord) => {
    setOriginal(record);
    setEditKind(record.kind);
    setEditAmount(centsToInputValue(record.amountCents));
    setEditCategory(resolveCategorySelection(record.category, categories[record.kind]));
    setEditNote(record.note);
    setEditDateTime(formatDateTimeLocal(record.occurredAt));
    setError(null);
  };

  const cancelEdit = () => {
    setOriginal(null);
    setError(null);
  };

  const changeEditKind = (next: RecordKind) => {
    setEditKind(next);
    setEditCategory((current) => resolveCategorySelection(current, categories[next]));
    setError(null);
  };

  const editCategories = categories[editKind];
  const resolvedCategory = resolveCategorySelection(editCategory, editCategories);
  const canSave = editCategories.length > 0;

  const saveEdit = async () => {
    if (!original) return;
    if (!canSave) {
      setError(s.noCategoriesHint);
      return;
    }
    const occurredAt = resolveEditedOccurredAt(editDateTime, original.occurredAt);
    if (occurredAt === null) {
      setError(t.errors.dateInvalid);
      return;
    }
    const result = await updateBookkeepingRecord(original, {
      kind: editKind,
      amount: editAmount,
      category: resolvedCategory,
      note: editNote,
      occurredAt,
    });
    if (!result.ok) {
      setError(recordErrorText(result.error, t.errors));
      return;
    }
    setOriginal(null);
    setError(null);
  };

  const handleDelete = async (record: BookkeepingRecord) => {
    const result = await deleteBookkeepingRecord(record);
    if (!result.ok) {
      setError(recordErrorText(result.error, t.errors));
      return;
    }
    if (editingId === record.id) setOriginal(null);
    setError(null);
  };

  return (
    <SettingsGroup title={s.recordsTitle}>
      {error && !editingId && (
        <SettingsRow title={<span className="bookkeeping-settings__error" role="alert">{error}</span>} />
      )}
      {groups.length === 0 ? (
        <SettingsRow title={t.noRecords} />
      ) : (
        groups.map((group) => (
          <SettingsRow key={group.dateKey} title={group.dateKey}>
            <ul className="bookkeeping-settings__record-list">
              {group.records.map((record) => {
                const isEditing = editingId === record.id;
                return (
                  <li key={record.id} className="bookkeeping-settings__record-item">
                    {isEditing ? (
                      <div className="bookkeeping-settings__record-editor">
                        <div className="bookkeeping-settings__editor-row">
                          <SettingsChoice
                            value={editKind}
                            options={kindOptions}
                            ariaLabel={t.kind}
                            onChange={changeEditKind}
                          />
                          <SettingsInput
                            type="text"
                            inputMode="decimal"
                            aria-label={t.amount}
                            placeholder={t.amountPlaceholder}
                            value={editAmount}
                            onChange={(event) => {
                              setEditAmount(event.target.value);
                              if (error) setError(null);
                            }}
                          />
                        </div>
                        <div className="bookkeeping-settings__editor-row">
                          {editCategories.length > 0 ? (
                            <SettingsSelect
                              value={resolvedCategory}
                              options={editCategories.map((item) => ({ value: item, label: item }))}
                              ariaLabel={t.category}
                              onChange={(value) => {
                                setEditCategory(value);
                                if (error) setError(null);
                              }}
                            />
                          ) : (
                            <span className="bookkeeping-settings__muted">{s.noCategoriesHint}</span>
                          )}
                          <SettingsInput
                            type="datetime-local"
                            aria-label={t.occurredAt}
                            value={editDateTime}
                            onChange={(event) => {
                              setEditDateTime(event.target.value);
                              if (error) setError(null);
                            }}
                          />
                        </div>
                        <SettingsInput
                          type="text"
                          aria-label={t.note}
                          placeholder={t.notePlaceholder}
                          value={editNote}
                          onChange={(event) => setEditNote(event.target.value)}
                        />
                        {error && <p className="bookkeeping-settings__error" role="alert">{error}</p>}
                        <div className="bookkeeping-settings__actions">
                          <SettingsLinkButton disabled={!canSave} onClick={saveEdit}>
                            {s.save}
                          </SettingsLinkButton>
                          <SettingsLinkButton onClick={cancelEdit}>{s.cancel}</SettingsLinkButton>
                        </div>
                      </div>
                    ) : (
                      <div className="bookkeeping-settings__record-main">
                        <div className="bookkeeping-settings__record-info">
                          <span className={`bookkeeping-settings__badge bookkeeping-settings__badge--${record.kind}`}>
                            {record.kind === "expense" ? t.expense : t.income}
                          </span>
                          <span className="bookkeeping-settings__category-name">{record.category}</span>
                          {record.note ? <span className="bookkeeping-settings__record-note">{record.note}</span> : null}
                          <span className="bookkeeping-settings__record-time">{localTimeLabel(record.occurredAt)}</span>
                        </div>
                        <div className="bookkeeping-settings__record-tail">
                          <span className={`bookkeeping-settings__amount bookkeeping-settings__amount--${record.kind}`}>
                            {record.kind === "expense" ? "-" : "+"}
                            {formatCents(record.amountCents)}
                          </span>
                          <div className="bookkeeping-settings__actions">
                            <SettingsLinkButton onClick={() => startEdit(record)}>{s.edit}</SettingsLinkButton>
                            <SettingsLinkButton onClick={() => handleDelete(record)}>{s.delete}</SettingsLinkButton>
                          </div>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </SettingsRow>
        ))
      )}
    </SettingsGroup>
  );
}
