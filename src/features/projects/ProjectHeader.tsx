import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { ProjectForm } from "./ProjectForm.tsx";
import { ProjectSwitcher } from "./ProjectSwitcher.tsx";
import type { Project } from "./types.ts";
import { addProjectMutation, deleteProjectMutation, selectProjectMutation, updateProjectMutation } from "./useProjects.ts";

type Action = { kind: "new" } | { kind: "edit" | "delete"; original: Project };

/** Keep the selected tab as the only project title. Actions operate on its original snapshot. */
export function ProjectHeader({ projects, selected, counts }: {
  projects: readonly Project[];
  selected: Project | null;
  counts: Readonly<Record<string, number>>;
}) {
  const t = useTranslation().projects;
  const [action, setAction] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = (next: Action | null) => {
    setError(null);
    setAction(next);
  };
  const handleSelect = async (id: string) => {
    const result = await selectProjectMutation(id);
    setError(result.ok ? null : projectsErrorMessage(result.error, t.errors));
  };
  const handleDelete = async () => {
    if (action?.kind !== "delete") return;
    const result = await deleteProjectMutation(action.original);
    if (!result.ok) setError(projectsErrorMessage(result.error, t.errors));
    else choose(null);
  };

  return (
    <header className="projects-panel__card projects-panel__top">
      <ProjectSwitcher projects={projects} selectedId={selected?.id ?? null} counts={counts}
        onSelect={handleSelect} onAdd={() => choose({ kind: "new" })}>
        {selected && (
          <div className="projects-header__actions">
            <button type="button" className="projects-icon-btn" title={t.editProject}
              aria-label={`${t.editProject} · ${selected.name}`}
              onClick={() => choose({ kind: "edit", original: selected })}>
              <Pencil size={14} aria-hidden="true" />
            </button>
            <button type="button" className="projects-icon-btn projects-icon-btn--danger" title={t.deleteProject}
              aria-label={`${t.deleteProject} · ${selected.name}`}
              onClick={() => choose({ kind: "delete", original: selected })}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </ProjectSwitcher>
      {action?.kind === "new" && (
        <ProjectForm key="new" submitLabel={t.createProject} autoFocus onSubmit={addProjectMutation}
          onDone={() => choose(null)} onCancel={() => choose(null)} />
      )}
      {action?.kind === "edit" && (
        <ProjectForm key="edit" submitLabel={t.save} autoFocus initialName={action.original.name}
          initialDescription={action.original.description} onSubmit={(draft) => updateProjectMutation(action.original, draft)}
          onDone={() => choose(null)} onCancel={() => choose(null)} />
      )}
      {action?.kind === "delete" && (
        <div className="projects-confirm" role="alert">
          <span>{t.deleteProjectWarning(action.original.name)}</span>
          <div className="projects-confirm__actions">
            <button className="projects-button projects-button--danger" type="button" onClick={handleDelete}>{t.confirmDelete}</button>
            <button className="projects-button" type="button" onClick={() => choose(null)}>{t.cancel}</button>
          </div>
        </div>
      )}
      {error && <p className="projects-error" role="alert">{error}</p>}
    </header>
  );
}
