import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { ProjectForm } from "./ProjectForm.tsx";
import type { Project, ProjectProgress } from "./types.ts";
import { deleteProjectMutation, updateProjectMutation } from "./useProjects.ts";

/** Current project heading: description, progress, inline edit and delete confirmation. */
export function ProjectHeader({
  project,
  progress,
}: {
  project: Project;
  progress: ProjectProgress;
}) {
  const t = useTranslation().projects;
  const [editing, setEditing] = useState<Project | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    const result = await deleteProjectMutation(project);
    if (!result.ok) {
      setError(projectsErrorMessage(result.error, t.errors));
      return;
    }
    setError(null);
    setConfirmDelete(false);
  };

  if (editing) {
    return (
      <ProjectForm
        initialName={editing.name}
        initialDescription={editing.description}
        submitLabel={t.save}
        autoFocus
        onSubmit={(draft) => updateProjectMutation(editing, draft)}
        onDone={() => setEditing(null)}
        onCancel={() => setEditing(null)}
      />
    );
  }

  const ratio = progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;
  const progressText = t.progress(progress.completed, progress.total);

  return (
    <div className="projects-header">
      <div className="projects-header__top">
        <div className="projects-header__text">
          <h3 className="projects-header__name">{project.name}</h3>
          {project.description && (
            <p className="projects-header__description" title={project.description}>{project.description}</p>
          )}
        </div>
        <div className="projects-header__actions">
          <button
            type="button"
            className="projects-icon-btn"
            aria-label={t.editProject}
            title={t.editProject}
            onClick={() => { setConfirmDelete(false); setEditing(project); }}
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="projects-icon-btn projects-icon-btn--danger"
            aria-label={t.deleteProject}
            title={t.deleteProject}
            onClick={() => { setEditing(null); setConfirmDelete(true); }}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="projects-header__progress">
        <span className="projects-header__progress-text">{progressText}</span>
        <div
          className="projects-header__bar"
          role="progressbar"
          aria-label={progressText}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.completed}
        >
          <span className="projects-header__bar-fill" style={{ width: `${ratio}%` }} />
        </div>
      </div>
      {confirmDelete && (
        <div className="projects-confirm" role="alert">
          <span>{t.deleteProjectWarning(project.name)}</span>
          <div className="projects-confirm__actions">
            <button className="projects-button projects-button--danger" type="button" onClick={handleDelete}>{t.confirmDelete}</button>
            <button className="projects-button" type="button" onClick={() => setConfirmDelete(false)}>{t.cancel}</button>
          </div>
        </div>
      )}
      {error && <p className="projects-error" role="alert">{error}</p>}
    </div>
  );
}
