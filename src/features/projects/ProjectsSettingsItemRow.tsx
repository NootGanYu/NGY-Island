import { useState } from "react";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsSelect } from "../../components/settings/SettingsSelect";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { ITEM_STATUSES } from "./model.ts";
import { ProjectsSettingsItemEditor } from "./ProjectsSettingsItemEditor.tsx";
import type { ProjectItem, ProjectItemStatus } from "./types.ts";
import {
  deleteProjectItemMutation,
  setProjectItemStatusMutation,
  toggleProjectItemDoneMutation,
} from "./useProjects.ts";

/** One item in the settings page: toggle done, change status, edit inline or delete confirmed. */
export function ProjectsSettingsItemRow({ item }: { item: ProjectItem }) {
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

  const statusOptions = ITEM_STATUSES.map((value) => ({ value, label: t.statuses[value] }));

  if (editing) {
    return (
      <li className="projects-settings__item">
        <ProjectsSettingsItemEditor item={item} onDone={() => setEditing(false)} />
      </li>
    );
  }

  if (confirmDelete) {
    return (
      <li className="projects-settings__item">
        <div className="projects-settings__confirm" role="alert">
          <span>{t.deleteItemWarning(item.title)}</span>
          <div className="projects-settings__actions">
            <SettingsLinkButton tone="danger" onClick={handleDelete}>{t.confirmDelete}</SettingsLinkButton>
            <SettingsLinkButton onClick={() => { setConfirmDelete(false); setError(null); }}>{t.cancel}</SettingsLinkButton>
          </div>
        </div>
        {error && <p className="projects-settings__error" role="alert">{error}</p>}
      </li>
    );
  }

  return (
    <li className={`projects-settings__item${done ? " projects-settings__item--done" : ""}`}>
      <div className="projects-settings__item-main">
        <input
          className="projects-settings__check"
          type="checkbox"
          checked={done}
          aria-label={`${done ? t.reopen : t.markDone} - ${item.title}`}
          onChange={toggleDone}
        />
        <div className="projects-settings__item-text">
          <span className="projects-settings__item-title" title={item.title}>{item.title}</span>
          {item.note && <span className="projects-settings__item-note" title={item.note}>{item.note}</span>}
        </div>
        <div className="projects-settings__item-tail">
          <SettingsSelect
            value={item.status}
            options={statusOptions}
            ariaLabel={`${t.status} - ${item.title}`}
            onChange={(value) => changeStatus(value as ProjectItemStatus)}
          />
          <div className="projects-settings__actions">
            <SettingsLinkButton onClick={() => { setEditing(true); setError(null); }}>{t.edit}</SettingsLinkButton>
            <SettingsLinkButton tone="danger" onClick={() => { setConfirmDelete(true); setError(null); }}>{t.delete}</SettingsLinkButton>
          </div>
        </div>
      </div>
      {error && <p className="projects-settings__error" role="alert">{error}</p>}
    </li>
  );
}
