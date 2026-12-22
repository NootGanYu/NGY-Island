import { useState } from "react";
import { Pencil } from "lucide-react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { ProjectStatusSelect } from "./ProjectStatusSelect.tsx";
import { ProjectItemEditor } from "./ProjectItemEditor.tsx";
import type { ProjectItem, ProjectItemStatus } from "./types.ts";
import type { ProjectItemSelectionProps } from "./useProjectItemSelection.ts";
import { setProjectItemStatusMutation } from "./useProjects.ts";

export function ProjectItemRow({ item, checked, editing, onSelect, onView, onEdit, onEditDone }: ProjectItemSelectionProps & {
  editing: boolean;
  onView: (item: ProjectItem, trigger: HTMLButtonElement) => void;
  onEdit: (item: ProjectItem) => void;
  onEditDone: () => void;
}) {
  const t = useTranslation().projects;
  const [error, setError] = useState<string | null>(null);
  const done = item.status === "done";

  const changeStatus = async (status: ProjectItemStatus) => {
    const result = await setProjectItemStatusMutation(item, status);
    if (!result.ok) setError(projectsErrorMessage(result.error, t.errors));
    else setError(null);
  };

  if (editing) {
    return (
      <li className="projects-item projects-item--editing">
        <ProjectItemEditor item={item} onDone={onEditDone} />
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
      <button
        type="button"
        className="projects-item__body"
        aria-haspopup="dialog"
        aria-label={`${t.viewItemDetails}: ${item.title}`}
        onClick={(event) => onView(item, event.currentTarget)}
      >
        <span className="projects-item__title" title={item.title}>{item.title}</span>
        {item.note && <span className="projects-item__note" title={item.note}>{item.note}</span>}
      </button>
      <ProjectStatusSelect value={item.status} title={item.title} onChange={changeStatus} />
      <button
        type="button"
        className="projects-icon-btn"
        aria-label={`${t.editItem} ${item.title}`}
        title={t.editItem}
        onClick={() => { if (checked) onSelect(item, false); onEdit(item); setError(null); }}
      >
        <Pencil size={14} aria-hidden="true" />
      </button>
      {error && <p className="projects-error" role="alert">{error}</p>}
    </li>
  );
}
