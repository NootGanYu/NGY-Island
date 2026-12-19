import { useState, type FormEvent } from "react";
import { useTranslation } from "../../i18n";
import { ITEM_STATUSES } from "./model.ts";
import { projectsErrorMessage } from "./errorText.ts";
import type { ProjectItem, ProjectItemStatus } from "./types.ts";
import { updateProjectItemMutation } from "./useProjects.ts";

/** Inline island editor for an item's title, note and status. */
export function ProjectItemEditor({
  item,
  onDone,
}: {
  item: ProjectItem;
  onDone: () => void;
}) {
  const t = useTranslation().projects;
  const [original] = useState(item);
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);
  const [status, setStatus] = useState<ProjectItemStatus>(item.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const result = await updateProjectItemMutation(original, { title, note, status });
    setSaving(false);
    if (!result.ok) {
      setError(projectsErrorMessage(result.error, t.errors));
      return;
    }
    setError(null);
    onDone();
  };

  return (
    <form className="projects-item-editor" onSubmit={handleSubmit} noValidate>
      <input
        disabled={saving}
        className="projects-input"
        type="text"
        aria-label={t.itemTitle}
        placeholder={t.itemTitlePlaceholder}
        value={title}
        autoFocus
        onChange={(event) => {
          setTitle(event.target.value);
          if (error) setError(null);
        }}
      />
      <input
        disabled={saving}
        className="projects-input"
        type="text"
        aria-label={t.itemNote}
        placeholder={t.itemNotePlaceholder}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="projects-item-editor__row">
        <select
          className="projects-select"
          aria-label={t.status}
          value={status}
          onChange={(event) => setStatus(event.target.value as ProjectItemStatus)}
        >
          {ITEM_STATUSES.map((value) => (
            <option key={value} value={value}>{t.statuses[value]}</option>
          ))}
        </select>
        <button className="projects-button projects-button--primary" type="submit" disabled={saving}>{t.save}</button>
        <button className="projects-button" type="button" onClick={onDone}>{t.cancel}</button>
      </div>
      {error && <p className="projects-error" role="alert">{error}</p>}
    </form>
  );
}
