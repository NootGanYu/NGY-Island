import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FolderKanban, ListTodo, Plus } from "lucide-react";
import { useTranslation } from "../../i18n";
import { AddItemForm } from "./AddItemForm.tsx";
import { ProjectHeader } from "./ProjectHeader.tsx";
import { ProjectItemRow } from "./ProjectItemRow.tsx";
import { ITEM_FILTERS, indexProjectItems, itemsByFilter, resolveSelectedProject, sortProjects } from "./model.ts";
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
  const [filter, setFilter] = useState<(typeof ITEM_FILTERS)[number]>("all");
  const opener = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const revealAdded = useRef(false);
  const lists = useMemo(() => itemsByFilter(items ?? []), [items]);
  const visible = lists[filter];
  const total = lists.all.length;
  const completed = lists.done.length;
  const progress = t.progress(completed, total);
  const EmptyIcon = selected ? ListTodo : FolderKanban;
  const emptyTitle = !selected ? t.noProjects : !total || filter === "all" ? t.noItems : t.noMatchingItems(t.statuses[filter]);

  useLayoutEffect(() => {
    const list = viewport.current;
    if (!list || !revealAdded.current) return;
    revealAdded.current = false;
    list.scrollTop = list.scrollHeight;
  }, [adding, visible]);

  const handleAdded = () => {
    revealAdded.current = true;
    if (filter !== "todo") setFilter("all");
    setAdding(false);
  };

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
            <button type="button" ref={opener} className="projects-button projects-button--primary projects-add-trigger"
              aria-haspopup="dialog" aria-label={t.addItem} title={t.addItem} onClick={() => setAdding(true)}>
              <Plus size={15} strokeWidth={2.3} aria-hidden="true" />
              <span>{t.addItem}</span>
            </button>
          </div>
        )}
        {selected && (
          <div className="projects-filters" role="group" aria-label={t.filterLabel}>
            {ITEM_FILTERS.map((status) => (
              <button key={status} type="button" className="projects-filter" data-status={status}
                aria-pressed={filter === status} onClick={() => {
                  if (filter === status) return;
                  if (viewport.current) viewport.current.scrollTop = 0;
                  setFilter(status);
                }}>
                {status === "all" ? t.all : t.statuses[status]}
                <span>{lists[status].length}</span>
              </button>
            ))}
          </div>
        )}
        <div ref={viewport} className="projects-panel__items" data-select-viewport>
          {!visible.length ? (
            <div className="projects-panel__empty">
              <EmptyIcon size={26} strokeWidth={1.6} aria-hidden="true" />
              <p className="projects-panel__empty-title">{emptyTitle}</p>
              {!total && <p className="projects-panel__empty-hint">{selected ? t.noItemsHint : t.noProjectsHint}</p>}
            </div>
          ) : (
            <ul className="projects-item-list">
              {visible.map((item) => <ProjectItemRow key={item.id} item={item} />)}
            </ul>
          )}
        </div>
      </div>
      {adding && selected && (
        <AddItemForm project={selected} active={isOpen} opener={opener} onClose={() => setAdding(false)} onAdded={handleAdded} />
      )}
    </>
  );
}
