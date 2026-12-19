import { Plus } from "lucide-react";
import { useTranslation } from "../../i18n";
import type { Project } from "./types.ts";

/** Horizontal project tabs on the island, each with its unfinished item count. */
export function ProjectSwitcher({
  projects,
  selectedId,
  counts,
  onSelect,
  onAdd,
}: {
  projects: readonly Project[];
  selectedId: string | null;
  counts: Readonly<Record<string, number>>;
  onSelect: (id: string) => void;
  onAdd: () => void;
}) {
  const t = useTranslation().projects;
  return (
    <nav className="projects-switcher" aria-label={t.title}>
      <div className="projects-switcher__tabs">
        {projects.map((project) => {
          const count = counts[project.id] ?? 0;
          const active = project.id === selectedId;
          return (
            <button
              key={project.id}
              type="button"
              className={`projects-switcher__tab${active ? " projects-switcher__tab--active" : ""}`}
              aria-pressed={active}
              aria-label={`${project.name} · ${t.remaining(count)}`}
              title={`${project.name} · ${t.remaining(count)}`}
              onClick={() => onSelect(project.id)}
            >
              <span className="projects-switcher__name">{project.name}</span>
              <span className="projects-switcher__count">{count}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="projects-switcher__add"
        aria-label={t.addProject}
        title={t.addProject}
        onClick={onAdd}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </nav>
  );
}
