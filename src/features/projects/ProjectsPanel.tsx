import { memo, useMemo, useState } from "react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { AddItemForm } from "./AddItemForm.tsx";
import { ProjectHeader } from "./ProjectHeader.tsx";
import { ProjectItemRow } from "./ProjectItemRow.tsx";
import { ProjectSwitcher } from "./ProjectSwitcher.tsx";
import { ProjectForm } from "./ProjectForm.tsx";
import {
  groupItemsByStatus,
  indexProjectItems,
  resolveSelectedProject,
  sortProjects,
  summarizeItems,
} from "./model.ts";
import { addProjectMutation, selectProjectMutation, useProjects } from "./useProjects.ts";
import type { ProjectsState } from "./types.ts";
import "./ProjectsPanel.css";

/** Expanded island page: project tabs, current project heading, add form and grouped items. */
export function ProjectsPanel({ isOpen = true }: { isOpen?: boolean } = {}) {
  const t = useTranslation().projects;
  const { state } = useProjects(isOpen);
  return (
    <section className="projects-panel" aria-label={t.title} data-open={isOpen || undefined}>
      <ProjectContent key={state.importId} state={state} />
    </section>
  );
}

const ProjectContent = memo(function ProjectContent({ state }: { state: ProjectsState }) {
  const t = useTranslation().projects;
  const [addingProject, setAddingProject] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projects = useMemo(() => sortProjects(state.projects), [state.projects]);
  const index = useMemo(() => indexProjectItems(state.items), [state.items]);
  const selected = resolveSelectedProject(state);
  const currentItems = selected && index.get(selected.id)?.items;
  const progress = useMemo(() => summarizeItems(currentItems ?? []), [currentItems]);
  const counts = useMemo(() => Object.fromEntries(
    projects.map(({ id }) => [id, index.get(id)?.remaining ?? 0]),
  ), [projects, index]);
  const groups = useMemo(() => {
    const items = currentItems ?? [];
    return groupItemsByStatus(showCompleted ? items : items.filter((item) => item.status !== "done"));
  }, [currentItems, showCompleted]);
  const completedCount = progress.completed;

  const handleSelect = async (id: string) => {
    const result = await selectProjectMutation(id);
    setError(result.ok ? null : projectsErrorMessage(result.error, t.errors));
  };

  return (
    <>
      <div className="projects-panel__card projects-panel__top">
        <ProjectSwitcher
          projects={projects}
          selectedId={selected?.id ?? null}
          counts={counts}
          onSelect={handleSelect}
          onAdd={() => setAddingProject(true)}
        />
        {error && <p className="projects-error" role="alert">{error}</p>}
        {addingProject && (
          <ProjectForm
            submitLabel={t.createProject}
            autoFocus
            onSubmit={(draft) => addProjectMutation(draft)}
            onDone={() => setAddingProject(false)}
            onCancel={() => setAddingProject(false)}
          />
        )}
      </div>

      {!selected ? (
        <div className="projects-panel__card projects-panel__empty">
          <p className="projects-panel__empty-title">{t.noProjects}</p>
          <p className="projects-panel__empty-hint">{t.noProjectsHint}</p>
          <button
            className="projects-button projects-button--primary"
            type="button"
            onClick={() => setAddingProject(true)}
          >
            {t.addProject}
          </button>
        </div>
      ) : (
        <>
          <div className="projects-panel__card" key={selected.id}>
            <ProjectHeader project={selected} progress={progress} />
            <AddItemForm projectId={selected.id} />
          </div>
          <div className="projects-panel__list-head">
            <span className="projects-panel__list-title">{t.itemsTitle}</span>
            {completedCount > 0 && (
              <button
                type="button"
                className="projects-toggle"
                aria-pressed={showCompleted}
                onClick={() => setShowCompleted((value) => !value)}
              >
                {showCompleted ? t.hideCompleted(completedCount) : t.showCompleted(completedCount)}
              </button>
            )}
          </div>
          {groups.length === 0 ? (
            <div className="projects-panel__card projects-panel__empty">
              <p className="projects-panel__empty-title">{completedCount ? t.allComplete : t.noItems}</p>
              {!completedCount && <p className="projects-panel__empty-hint">{t.noItemsHint}</p>}
            </div>
          ) : (
            <div className="projects-panel__groups">
              {groups.map((group) => (
                <section key={group.status} className="projects-group">
                  <h4 className="projects-group__title">
                    {t.statuses[group.status]} ({group.items.length})
                  </h4>
                  <ul className="projects-group__list">
                    {group.items.map((item) => <ProjectItemRow key={item.id} item={item} />)}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
});
