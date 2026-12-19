import { memo, useMemo, useRef, useState } from "react";
import { CheckCheck, Eye, EyeOff, FolderKanban, ListTodo, Plus } from "lucide-react";
import { useTranslation } from "../../i18n";
import { AddItemForm } from "./AddItemForm.tsx";
import { ProjectHeader } from "./ProjectHeader.tsx";
import { ProjectItemRow } from "./ProjectItemRow.tsx";
import { groupItemsByStatus, indexProjectItems, resolveSelectedProject, sortProjects } from "./model.ts";
import { useProjects } from "./useProjects.ts";
import type { Project, ProjectItem, ProjectsState } from "./types.ts";
import "./ProjectsPanel.css";

export function ProjectsPanel({ isOpen = true }: { isOpen?: boolean } = {}) {
  const t = useTranslation().projects;
  const { state } = useProjects(isOpen);
  return (
    <section className="projects-panel" aria-label={t.title} data-open={isOpen || undefined} data-select-overlay>
      <ProjectContent key={state.importId} state={state} isOpen={isOpen} />
    </section>
  );
}

const ProjectContent = memo(function ProjectContent({ state, isOpen }: { state: ProjectsState; isOpen: boolean }) {
  const projects = useMemo(() => sortProjects(state.projects), [state.projects]);
  const index = useMemo(() => indexProjectItems(state.items), [state.items]);
  const counts = useMemo(() => Object.fromEntries(
    projects.map(({ id }) => [id, index.get(id)?.remaining ?? 0]),
  ), [projects, index]);
  const selected = resolveSelectedProject(state);
  return (
    <ProjectView key={selected?.id} projects={projects} selected={selected} counts={counts}
      items={selected ? index.get(selected.id)?.items : undefined} isOpen={isOpen} />
  );
});

function ProjectView({ projects, selected, counts, items, isOpen }: {
  projects: readonly Project[];
  selected: Project | null;
  counts: Record<string, number>;
  items?: readonly ProjectItem[];
  isOpen: boolean;
}) {
  const t = useTranslation().projects;
  const [adding, setAdding] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const total = items?.length ?? 0;
  const completed = selected ? total - counts[selected.id] : 0;
  const progress = t.progress(completed, total);
  const toggle = showCompleted ? t.hideCompleted(completed) : t.showCompleted(completed);
  const Visibility = showCompleted ? EyeOff : Eye;
  const EmptyIcon = !selected ? FolderKanban : completed ? CheckCheck : ListTodo;
  const visible = useMemo(() => {
    const current = items ?? [];
    return groupItemsByStatus(showCompleted ? current : current.filter((item) => item.status !== "done"));
  }, [items, showCompleted]);

  return (
    <>
      <div className="projects-panel__content" inert={adding && isOpen}>
        <ProjectHeader projects={projects} selected={selected} counts={counts} />
        {selected && (
          <div className="projects-panel__list-head">
            <h3 className="projects-panel__list-title">{t.itemsTitle}</h3>
            <div className="projects-progress" title={progress} role="progressbar"
              aria-label={t.progressLabel} aria-valuetext={progress} aria-valuenow={completed} aria-valuemax={total || 1}>
              <span className="projects-progress__track">
                <span className="projects-progress__fill" style={{ width: `${total ? completed / total * 100 : 0}%` }} />
              </span>
              <span>{completed} / {total}</span>
            </div>
            {completed > 0 && (
              <button className="projects-toggle" type="button" title={toggle} aria-label={toggle}
                aria-pressed={showCompleted} onClick={() => setShowCompleted((value) => !value)}>
                <Visibility size={14} aria-hidden="true" />
                <span>{t.statuses.done} {completed}</span>
              </button>
            )}
            <button type="button" ref={opener} className="projects-button projects-button--primary projects-add-trigger"
              aria-haspopup="dialog" aria-label={t.addItem} title={t.addItem} onClick={() => setAdding(true)}>
              <Plus size={15} strokeWidth={2.3} aria-hidden="true" />
              <span>{t.addItem}</span>
            </button>
          </div>
        )}
        <div className="projects-panel__groups" data-select-viewport>
          {!visible.length ? (
            <div className="projects-panel__empty">
              <EmptyIcon size={26} strokeWidth={1.6} aria-hidden="true" />
              <p className="projects-panel__empty-title">{!selected ? t.noProjects : completed ? t.allComplete : t.noItems}</p>
              {!completed && <p className="projects-panel__empty-hint">{selected ? t.noItemsHint : t.noProjectsHint}</p>}
            </div>
          ) : visible.map((group) => (
            <section key={group.status} className="projects-group" data-status={group.status}>
              <h4 className="projects-group__title">
                {t.statuses[group.status]} <span>{group.items.length}</span>
              </h4>
              <ul className="projects-group__list">
                {group.items.map((item) => <ProjectItemRow key={item.id} item={item} />)}
              </ul>
            </section>
          ))}
        </div>
      </div>
      {adding && selected && (
        <AddItemForm project={selected} active={isOpen} opener={opener} onClose={() => setAdding(false)} />
      )}
    </>
  );
}
