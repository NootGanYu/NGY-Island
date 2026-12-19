import { useState } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { useTranslation } from "../../i18n";
import type { BookkeepingCategories, BookkeepingError, RecordKind } from "./types.ts";
import {
  addBookkeepingCategory,
  deleteBookkeepingCategory,
  renameBookkeepingCategory,
} from "./useBookkeeping.ts";

function categoryErrorText(error: BookkeepingError, errors: ReturnType<typeof useTranslation>["bookkeeping"]["errors"]): string {
  if (error === "categoryEmpty") return errors.categoryEmpty;
  if (error === "categoryDuplicate") return errors.categoryDuplicate;
  return errors.saveFailed;
}

function CategoryKindList({
  kind,
  title,
  items,
}: {
  kind: RecordKind;
  title: string;
  items: readonly string[];
}) {
  const t = useTranslation().bookkeeping;
  const s = t.settings;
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

  return (
    <SettingsRow title={title}>
      <div className="bookkeeping-settings__cat-add">
        <SettingsInput
          aria-label={`${title} ${s.newCategoryPlaceholder}`}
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
        <SettingsLinkButton onClick={handleAdd}>{s.addCategory}</SettingsLinkButton>
      </div>
      {error && <p className="bookkeeping-settings__error" role="alert">{error}</p>}
      {items.length === 0 ? (
        <p className="bookkeeping-settings__muted">{s.noCategories}</p>
      ) : (
        <ul className="bookkeeping-settings__cat-list">
          {items.map((name) => (
            <li key={name} className="bookkeeping-settings__cat-item">
              {editing === name ? (
                <div className="bookkeeping-settings__cat-edit">
                  <SettingsInput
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
                  <SettingsLinkButton onClick={() => handleRename(name)}>{s.save}</SettingsLinkButton>
                  <SettingsLinkButton onClick={() => { setEditing(null); setError(null); }}>{s.cancel}</SettingsLinkButton>
                </div>
              ) : (
                <>
                  <span className="bookkeeping-settings__category-name">{name}</span>
                  <div className="bookkeeping-settings__actions">
                    <SettingsLinkButton onClick={() => { setEditing(name); setEditValue(name); setError(null); }}>
                      {s.rename}
                    </SettingsLinkButton>
                    <SettingsLinkButton onClick={() => handleDelete(name)}>
                      {s.delete}
                    </SettingsLinkButton>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </SettingsRow>
  );
}

/** Expense and income category management section. */
export function BookkeepingCategoriesSection({ categories }: { categories: BookkeepingCategories }) {
  const s = useTranslation().bookkeeping.settings;
  return (
    <SettingsGroup title={s.categoriesTitle}>
      <CategoryKindList kind="expense" title={s.expenseCategories} items={categories.expense} />
      <CategoryKindList kind="income" title={s.incomeCategories} items={categories.income} />
    </SettingsGroup>
  );
}
