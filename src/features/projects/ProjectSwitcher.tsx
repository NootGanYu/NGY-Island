import { useLayoutEffect, useRef, type ReactNode } from "react";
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
  children,
}: {
  projects: readonly Project[];
  selectedId: string | null;
  counts: Readonly<Record<string, number>>;
  onSelect: (id: string) => void;
  onAdd: () => void;
  children?: ReactNode;
}) {
  const t = useTranslation().projects;
  const tabs = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = tabs.current;
    const selected = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !selected) return;
    const left = selected.offsetLeft;
    const right = left + selected.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left;
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
  }, [selectedId]);
  return (
    <nav className="projects-switcher" aria-label={t.title}>
      <div className="projects-switcher__tabs" ref={tabs}>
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
              title={[`${project.name} · ${t.remaining(count)}`, project.description].filter(Boolean).join("\n")}
              onClick={() => onSelect(project.id)}
            >
              <span className="projects-switcher__name">{project.name}</span>
              <span className="projects-switcher__count">{count}</span>
            </button>
          );
        })}
      </div>
      {children}
      <button
        type="button"
        className="projects-switcher__add"
        aria-label={t.addProject}
        title={t.addProject}
        onClick={onAdd}
      >
        <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
        {!projects.length && <span>{t.addProject}</span>}
      </button>
    </nav>
  );
}
