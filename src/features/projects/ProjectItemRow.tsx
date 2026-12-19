import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { ProjectStatusSelect } from "./ProjectStatusSelect.tsx";
import { ProjectItemEditor } from "./ProjectItemEditor.tsx";
import type { ProjectItemStatus } from "./types.ts";
import type { ProjectItemSelectionProps } from "./useProjectItemSelection.ts";
import {
  deleteProjectItemMutation,
  setProjectItemStatusMutation,
} from "./useProjects.ts";

/** One island item row: checkbox, title/note summary, status select, edit and delete. */
export function ProjectItemRow({ item, checked, onSelect }: ProjectItemSelectionProps) {
  const t = useTranslation().projects;
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = item.status === "done";

  const changeStatus = async (status: ProjectItemStatus) => {
    const result = await setProjectItemStatusMutation(item, status);
    if (!result.ok) setError(projectsErrorMessage(result.error, t.errors));
    else setError(null);
  };

  const handleDelete = async () => {
    const result = await deleteProjectItemMutation(item);
    if (!result.ok) {
      setError(projectsErrorMessage(result.error, t.errors));
      return;
    }
    setConfirmDelete(false);
    setError(null);
  };

  if (editing) {
    return (
      <li className="projects-item projects-item--editing">
        <ProjectItemEditor item={item} onDone={() => setEditing(false)} />
        {error && <p className="projects-error" role="alert">{error}</p>}
      </li>
    );
  }

  if (confirmDelete) {
    return (
      <li className="projects-item projects-item--confirming">
        <div className="projects-confirm" role="alert">
          <span>{t.deleteItemWarning(item.title)}</span>
          <div className="projects-confirm__actions">
            <button className="projects-button projects-button--danger" type="button" onClick={handleDelete}>{t.confirmDelete}</button>
            <button className="projects-button" type="button" onClick={() => setConfirmDelete(false)}>{t.cancel}</button>
          </div>
        </div>
        {error && <p className="projects-error" role="alert">{error}</p>}
      </li>
    );
  }

  return (
    <li data-selected={checked || undefined} className={`projects-item${done ? " projects-item--done" : ""}`}>
      <input
        className="projects-item__check"
        type="checkbox"
        checked={checked}
        aria-label={`${t.selectItem} - ${item.title}`}
        title={t.selectItem}
        onChange={(event) => onSelect(item, event.currentTarget.checked)}
      />
      <div className="projects-item__body">
        <span className="projects-item__title" title={item.title}>{item.title}</span>
        {item.note && <span className="projects-item__note" title={item.note}>{item.note}</span>}
      </div>
      <ProjectStatusSelect value={item.status} title={item.title} onChange={changeStatus} />
      <button
        type="button"
        className="projects-icon-btn"
        aria-label={`${t.editItem} ${item.title}`}
        title={t.editItem}
        onClick={() => { if (checked) onSelect(item, false); setEditing(true); setError(null); }}
      >
        <Pencil size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="projects-icon-btn projects-icon-btn--danger"
        aria-label={`${t.deleteItem} ${item.title}`}
        title={t.deleteItem}
        onClick={() => { if (checked) onSelect(item, false); setConfirmDelete(true); setError(null); }}
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
      {error && <p className="projects-error" role="alert">{error}</p>}
    </li>
  );
}
