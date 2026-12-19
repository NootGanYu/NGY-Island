import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "../../i18n";
import type { BookkeepingError, RecordKind } from "./types.ts";
import {
  addBookkeepingCategory,
  deleteBookkeepingCategory,
  renameBookkeepingCategory,
  useBookkeeping,
} from "./useBookkeeping.ts";
import "./BookkeepingCategoryManager.css";

function categoryErrorText(
  error: BookkeepingError,
  errors: ReturnType<typeof useTranslation>["bookkeeping"]["errors"],
): string {
  if (error === "categoryEmpty") return errors.categoryEmpty;
  if (error === "categoryDuplicate") return errors.categoryDuplicate;
  return errors.saveFailed;
}

/** Island secondary page: add, rename and delete the categories of one record kind. */
export function BookkeepingCategoryManager({
  kind,
  onChangeKind,
  onBack,
}: {
  kind: RecordKind;
  onChangeKind: (kind: RecordKind) => void;
  onBack: () => void;
}) {
  const t = useTranslation().bookkeeping;
  const s = t.settings;
  const { state } = useBookkeeping();
  const items = state.categories[kind];
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleAdd = async () => {
    const result = await addBookkeepingCategory(kind, newName);
    if (!result.ok) {
      setError(categoryErrorText(result.error, t.errors));
      return;
    }
    setNewName("");
    setError(null);
  };

  const handleRename = async (oldName: string) => {
    const result = await renameBookkeepingCategory(kind, oldName, editValue);
    if (!result.ok) {
      setError(categoryErrorText(result.error, t.errors));
      return;
    }
    setEditing(null);
    setEditValue("");
    setError(null);
  };

  const handleDelete = async (name: string) => {
    const result = await deleteBookkeepingCategory(kind, name);
    if (!result.ok) {
      setError(categoryErrorText(result.error, t.errors));
      return;
    }
    if (editing === name) {
      setEditing(null);
      setEditValue("");
    }
    setError(null);
  };

  const switchKind = (next: RecordKind) => {
    setEditing(null);
    setEditValue("");
    setError(null);
    onChangeKind(next);
  };

  return (
    <section className="bookkeeping-panel bookkeeping-category-manager" aria-label={s.categoriesTitle}>
      <div className="bookkeeping-category-manager__head">
        <button
          type="button"
          className="bookkeeping-category-manager__back"
          aria-label={t.back}
          onClick={onBack}
        >
          <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>{t.back}</span>
        </button>
        <span className="bookkeeping-category-manager__title">{s.categoriesTitle}</span>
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
      </div>

      <div className="bookkeeping-panel__card bookkeeping-category-manager__body">
        <div className="bookkeeping-category-manager__add">
          <input
            className="bookkeeping-panel__input"
            type="text"
            aria-label={s.newCategoryPlaceholder}
            placeholder={s.newCategoryPlaceholder}
            value={newName}
            onChange={(event) => {
              setNewName(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleAdd();
              }
            }}
          />
          <button type="button" className="bookkeeping-panel__submit" onClick={handleAdd}>
            {s.addCategory}
          </button>
        </div>
        {error && <p className="bookkeeping-panel__error" role="alert">{error}</p>}
        {items.length === 0 ? (
          <p className="bookkeeping-panel__empty">{s.noCategories}</p>
        ) : (
          <ul className="bookkeeping-category-manager__list">
            {items.map((name) => (
              <li key={name} className="bookkeeping-category-manager__item">
                {editing === name ? (
                  <>
                    <input
                      className="bookkeeping-panel__input bookkeeping-category-manager__edit-input"
                      type="text"
                      aria-label={`${s.rename} ${name}`}
                      value={editValue}
                      onChange={(event) => {
                        setEditValue(event.target.value);
                        if (error) setError(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          handleRename(name);
                        } else if (event.key === "Escape") {
                          setEditing(null);
                          setError(null);
                        }
                      }}
                    />
                    <button type="button" className="bookkeeping-category-manager__action" onClick={() => handleRename(name)}>
                      {s.save}
                    </button>
                    <button
                      type="button"
                      className="bookkeeping-category-manager__action"
                      onClick={() => {
                        setEditing(null);
                        setError(null);
                      }}
                    >
                      {s.cancel}
                    </button>
                  </>
                ) : (
                  <>
                    <span className="bookkeeping-category-manager__name">{name}</span>
                    <button
                      type="button"
                      className="bookkeeping-category-manager__action"
                      onClick={() => {
                        setEditing(name);
                        setEditValue(name);
                        setError(null);
                      }}
                    >
                      {s.rename}
                    </button>
                    <button
                      type="button"
                      className="bookkeeping-category-manager__action bookkeeping-category-manager__action--danger"
                      onClick={() => handleDelete(name)}
                    >
                      {s.delete}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
