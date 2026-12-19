import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { ITEM_STATUSES } from "./model.ts";
import { ProjectItemEditor } from "./ProjectItemEditor.tsx";
import type { ProjectItem, ProjectItemStatus } from "./types.ts";
import {
  deleteProjectItemMutation,
  setProjectItemStatusMutation,
  toggleProjectItemDoneMutation,
} from "./useProjects.ts";

/** One island item row: checkbox, title/note summary, status select, edit and delete. */
export function ProjectItemRow({ item }: { item: ProjectItem }) {
  const t = useTranslation().projects;
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = item.status === "done";

  const toggleDone = async () => {
    const result = await toggleProjectItemDoneMutation(item);
    if (!result.ok) setError(projectsErrorMessage(result.error, t.errors));
    else setError(null);
  };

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
    <li className={`projects-item${done ? " projects-item--done" : ""}`}>
      <input
        className="projects-item__check"
        type="checkbox"
        checked={done}
        aria-label={`${done ? t.reopen : t.markDone} - ${item.title}`}
        title={done ? t.reopen : t.markDone}
        onChange={toggleDone}
      />
      <div className="projects-item__body">
        <span className="projects-item__title" title={item.title}>{item.title}</span>
        {item.note && <span className="projects-item__note" title={item.note}>{item.note}</span>}
      </div>
      <select
        className="projects-select projects-item__status"
        aria-label={`${t.status} - ${item.title}`}
        value={item.status}
        onChange={(event) => changeStatus(event.target.value as ProjectItemStatus)}
      >
        {ITEM_STATUSES.map((value) => (
          <option key={value} value={value}>{t.statuses[value]}</option>
        ))}
      </select>
      <button
        type="button"
        className="projects-icon-btn"
        aria-label={`${t.editItem} ${item.title}`}
        title={t.editItem}
        onClick={() => { setEditing(true); setError(null); }}
      >
        <Pencil size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="projects-icon-btn projects-icon-btn--danger"
        aria-label={`${t.deleteItem} ${item.title}`}
        title={t.deleteItem}
        onClick={() => { setConfirmDelete(true); setError(null); }}
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
      {error && <p className="projects-error" role="alert">{error}</p>}
    </li>
  );
}
