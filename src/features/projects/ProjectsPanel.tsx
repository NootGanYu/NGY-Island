import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FolderKanban, ListTodo, Plus } from "lucide-react";
import { useTranslation } from "../../i18n";
import { AddItemForm } from "./AddItemForm.tsx";
import { ProjectHeader } from "./ProjectHeader.tsx";
import { ProjectItemDetail } from "./ProjectItemDetail.tsx";
import { ProjectItemRow } from "./ProjectItemRow.tsx";
import { ProjectSelectionActions } from "./ProjectSelectionActions.tsx";
import { ITEM_FILTERS, indexProjectItems, itemsByFilter, resolveSelectedProject, sortProjects } from "./model.ts";
import { loadProjectFilters, saveProjectFilters } from "./storage.ts";
import { useProjects } from "./useProjects.ts";
import { useProjectItemSelection } from "./useProjectItemSelection.ts";
import type { Project, ProjectItem, ProjectItemFilter, ProjectsState } from "./types.ts";
import "./ProjectsPanel.css";

export function ProjectsPanel({ isOpen = true }: { isOpen?: boolean } = {}) {
  const t = useTranslation().projects;
  const { state } = useProjects(isOpen);
  const dataKey = state.projects.length ? state.importId ?? "initial" : "empty";
  return (
    <section className="projects-panel" aria-label={t.title} data-open={isOpen || undefined} data-select-overlay>
      <ProjectContent key={dataKey} state={state} isOpen={isOpen} />
    </section>
  );
}

const ProjectContent = memo(function ProjectContent({ state, isOpen }: { state: ProjectsState; isOpen: boolean }) {
  const [filters, setFilters] = useState(() => loadProjectFilters(state));
  const projects = useMemo(() => sortProjects(state.projects), [state.projects]);
  const index = useMemo(() => indexProjectItems(state.items), [state.items]);
  const counts = useMemo(() => Object.fromEntries(
    projects.map(({ id }) => [id, index.get(id)?.remaining ?? 0]),
  ), [projects, index]);
  const selected = resolveSelectedProject(state);
  const rememberFilter = (filter: ProjectItemFilter) => {
    if (!selected) return;
    const next = new Map(filters);
    if (filter === "all") next.delete(selected.id);
    else next.set(selected.id, filter);
    for (const id of next.keys()) {
      if (!Object.prototype.hasOwnProperty.call(counts, id)) next.delete(id);
    }
    setFilters(next);
    saveProjectFilters(next, state.importId);
  };
  return (
    <ProjectView key={selected?.id} projects={projects} selected={selected} counts={counts}
      preferredFilter={(selected && filters.get(selected.id)) ?? "all"} onFilterChange={rememberFilter}
      items={selected ? index.get(selected.id)?.items : undefined} isOpen={isOpen} />
  );
});

function ProjectView({ projects, selected, counts, items, isOpen, preferredFilter, onFilterChange }: {
  projects: readonly Project[];
  selected: Project | null;
  counts: Record<string, number>;
  items?: readonly ProjectItem[];
  isOpen: boolean;
  preferredFilter: ProjectItemFilter;
  onFilterChange: (filter: ProjectItemFilter) => void;
}) {
  const t = useTranslation().projects;
  const [adding, setAdding] = useState(false);
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [showNewItem, setShowNewItem] = useState(false);
  const filter = showNewItem ? "all" : preferredFilter;
  const opener = useRef<HTMLButtonElement>(null);
  const detailOpener = useRef<HTMLButtonElement | null>(null);
  const activeFilter = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const revealAdded = useRef(false);
  const lists = useMemo(() => itemsByFilter(items ?? []), [items]);
  const visible = lists[filter];
  const detailItem = detailItemId ? lists.all.find((item) => item.id === detailItemId) ?? null : null;
  const detailEditable = Boolean(detailItem && visible.some((item) => item.id === detailItem.id));
  const selection = useProjectItemSelection(selected?.id, visible);
  const total = lists.all.length;
  const completed = lists.done.length;
  const progress = t.progress(completed, total);
  const EmptyIcon = selected ? ListTodo : FolderKanban;
  const emptyTitle = !selected ? t.noProjects : !total || filter === "all" ? t.noItems : t.noMatchingItems(t.statuses[filter]);

  useLayoutEffect(() => {
    const button = activeFilter.current;
    const strip = button?.parentElement;
    if (!isOpen || !button || !strip || strip.scrollWidth <= strip.clientWidth) return;
    const left = button.offsetLeft;
    const right = left + button.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left;
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
  }, [filter, isOpen, selection.confirming, selection.count]);

  useLayoutEffect(() => {
    const list = viewport.current;
    if (!list || !revealAdded.current) return;
    revealAdded.current = false;
    list.scrollTop = 0;
  }, [adding, visible]);

  const handleAdded = () => {
    selection.clear();
    revealAdded.current = true;
    // Revealing the newly created to-do must not overwrite a manually chosen filter.
    setShowNewItem(preferredFilter !== "todo" && preferredFilter !== "all");
    setAdding(false);
  };

  const openDetail = (item: ProjectItem, trigger: HTMLButtonElement) => {
    detailOpener.current = trigger;
    setDetailItemId(item.id);
  };

  const editFromDetail = (item: ProjectItem) => {
    const row = selection.row(item);
    if (row.checked) row.onSelect(item, false);
    detailOpener.current = null;
    setDetailItemId(null);
    setEditingItemId(item.id);
  };

  const chooseFilter = (status: ProjectItemFilter) => {
    if (filter === status && !showNewItem) return;
    selection.clear();
    setEditingItemId(null);
    if (viewport.current) viewport.current.scrollTop = 0;
    setShowNewItem(false);
    onFilterChange(status);
  };

  return (
    <>
      <div className="projects-panel__content" inert={(adding || Boolean(detailItem)) && isOpen}>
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
              disabled={selection.confirming || selection.busy}
              aria-haspopup="dialog" aria-label={t.addItem} title={t.addItem} onClick={() => setAdding(true)}>
              <Plus size={15} strokeWidth={2.3} aria-hidden="true" />
              <span>{t.addItem}</span>
            </button>
          </div>
        )}
        {selected && (
          <div className="projects-panel__filter-bar">
            {selection.confirming ? (
              <span className="projects-panel__warning" role="alert">{t.deleteSelectedWarning(selection.count)}</span>
            ) : (
              <div className="projects-filters" role="group" aria-label={t.filterLabel}>
                {ITEM_FILTERS.map((status) => (
                  <button key={status} type="button" className="projects-filter" data-status={status}
                    ref={filter === status ? activeFilter : undefined}
                    aria-pressed={filter === status} onClick={() => chooseFilter(status)}>
                    {status === "all" ? t.all : t.statuses[status]}
                    <span>{lists[status].length}</span>
                  </button>
                ))}
              </div>
            )}
            <ProjectSelectionActions selection={selection} />
          </div>
        )}
        {selection.error && <p className="projects-error" role="alert">{selection.error}</p>}
        <div ref={viewport} className="projects-panel__items" data-select-viewport inert={selection.confirming || selection.busy}>
          {!visible.length ? (
            <div className="projects-panel__empty">
              <EmptyIcon size={26} strokeWidth={1.6} aria-hidden="true" />
              <p className="projects-panel__empty-title">{emptyTitle}</p>
              {!total && <p className="projects-panel__empty-hint">{selected ? t.noItemsHint : t.noProjectsHint}</p>}
            </div>
          ) : (
            <ul className="projects-item-list">
              {visible.map((item) => (
                <ProjectItemRow key={item.id} {...selection.row(item)}
                  editing={editingItemId === item.id}
                  onView={openDetail}
                  onEdit={(target) => setEditingItemId(target.id)}
                  onEditDone={() => setEditingItemId(null)} />
              ))}
            </ul>
          )}
        </div>
      </div>
      {adding && selected && (
        <AddItemForm project={selected} active={isOpen} opener={opener} onClose={() => setAdding(false)} onAdded={handleAdded} />
      )}
      {detailItem && selected && (
        <ProjectItemDetail item={detailItem} projectName={selected.name} active={isOpen} opener={detailOpener}
          canEdit={detailEditable} onClose={() => setDetailItemId(null)} onEdit={editFromDetail} />
      )}
    </>
  );
}
