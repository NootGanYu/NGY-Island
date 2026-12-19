import { useMemo, useState } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { groupItemsByStatus, summarizeItems } from "./model.ts";
import { ProjectSelectionActions } from "./ProjectSelectionActions.tsx";
import { ProjectsSettingsForm } from "./ProjectsSettingsForm.tsx";
import { ProjectsSettingsItemForm } from "./ProjectsSettingsItemForm.tsx";
import { ProjectsSettingsItemRow } from "./ProjectsSettingsItemRow.tsx";
import type { Project, ProjectItem } from "./types.ts";
import { deleteProjectMutation, updateProjectMutation } from "./useProjects.ts";
import { useProjectItemSelection } from "./useProjectItemSelection.ts";

/** One project's settings group with every item, including completed ones. */
export function ProjectsSettingsProject({
  project,
  items,
}: {
  project: Project;
  items: readonly ProjectItem[];
}) {
  const t = useTranslation().projects;
  const [editing, setEditing] = useState<Project | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const progress = summarizeItems(items);
  const selection = useProjectItemSelection(project.id, items);
  const groups = useMemo(() => groupItemsByStatus(items), [items]);
  const progressText = t.progress(progress.completed, progress.total);

  const handleDelete = async () => {
    const result = await deleteProjectMutation(project);
    if (!result.ok) {
      setError(projectsErrorMessage(result.error, t.errors));
      return;
    }
    setError(null);
    setConfirmDelete(false);
  };

  return (
    <SettingsGroup
      title={project.name}
      searchAnchor={`project:${project.id}`}
      action={
        <div className="projects-settings__actions">
          <SettingsLinkButton onClick={() => { setConfirmDelete(false); setEditing(project); }}>{t.edit}</SettingsLinkButton>
          <SettingsLinkButton tone="danger" onClick={() => { setEditing(null); setConfirmDelete(true); }}>{t.delete}</SettingsLinkButton>
        </div>
      }
    >
      {editing && (
        <SettingsRow title={t.editProject}>
          <ProjectsSettingsForm
            initialName={editing.name}
            initialDescription={editing.description}
            submitLabel={t.save}
            autoFocus
            onSubmit={(draft) => updateProjectMutation(editing, draft)}
            onDone={() => setEditing(null)}
            onCancel={() => setEditing(null)}
          />
        </SettingsRow>
      )}
      {confirmDelete && (
        <SettingsRow title={<span className="projects-settings__warning" role="alert">{t.deleteProjectWarning(project.name)}</span>}>
          <div className="projects-settings__actions">
            <SettingsLinkButton tone="danger" onClick={handleDelete}>{t.confirmDelete}</SettingsLinkButton>
            <SettingsLinkButton onClick={() => setConfirmDelete(false)}>{t.cancel}</SettingsLinkButton>
          </div>
        </SettingsRow>
      )}
      {error && <SettingsRow title={<span className="projects-settings__error" role="alert">{error}</span>} />}
      {project.description && <SettingsRow title={<span className="projects-settings__description">{project.description}</span>} />}
      <SettingsRow
        title={selection.confirming
          ? <span className="projects-settings__warning" role="alert">{t.deleteSelectedWarning(selection.count)}</span>
          : t.progressLabel}
        description={selection.error && <span className="projects-settings__error" role="alert">{selection.error}</span>}
        control={<>
          {!selection.confirming && <span className="projects-settings__progress">{progressText}</span>}
          <ProjectSelectionActions selection={selection} />
        </>}
      />
      <SettingsRow title={t.addItem}>
        <ProjectsSettingsItemForm projectId={project.id} />
      </SettingsRow>
      {groups.length === 0 ? (
        <SettingsRow title={t.noItems} description={t.noItemsHint} />
      ) : (
        groups.map((group) => (
          <SettingsRow key={group.status} title={`${t.statuses[group.status]} (${group.items.length})`}>
            <ul className="projects-settings__item-list" inert={selection.confirming || selection.busy}>
              {group.items.map((item) => <ProjectsSettingsItemRow key={item.id} {...selection.row(item)} />)}
            </ul>
          </SettingsRow>
        ))
      )}
    </SettingsGroup>
  );
}
