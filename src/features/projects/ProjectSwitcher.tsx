import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useTranslation } from "../../i18n";
import type { Project } from "./types.ts";
import "./ProjectSwitcher.css";

type ScrollState = { overflow: boolean; left: boolean; right: boolean };
const INITIAL_SCROLL: ScrollState = { overflow: false, left: false, right: false };

function readScrollState(strip: HTMLElement): ScrollState {
  const overflow = strip.scrollWidth > strip.clientWidth + 1;
  return {
    overflow,
    left: overflow && strip.scrollLeft > 1,
    right: overflow && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1,
  };
}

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
  const [scroll, setScroll] = useState<ScrollState>(INITIAL_SCROLL);

  const syncScroll = useCallback(() => {
    const strip = tabs.current;
    if (!strip) return;
    const next = readScrollState(strip);
    setScroll((prev) =>
      prev.overflow === next.overflow && prev.left === next.left && prev.right === next.right ? prev : next);
  }, []);

  useLayoutEffect(() => {
    const strip = tabs.current;
    const selected = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (strip && selected) {
      const left = selected.offsetLeft;
      const right = left + selected.offsetWidth;
      if (left < strip.scrollLeft) strip.scrollLeft = left;
      else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
    }
    syncScroll();
  }, [projects, selectedId, syncScroll]);

  useEffect(() => {
    const strip = tabs.current;
    if (!strip) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || strip.scrollWidth <= strip.clientWidth + 1) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const max = strip.scrollWidth - strip.clientWidth;
      if ((event.deltaY < 0 && strip.scrollLeft <= 0) || (event.deltaY > 0 && strip.scrollLeft >= max - 0.5)) return;
      event.preventDefault();
      strip.scrollLeft = Math.max(0, Math.min(max, strip.scrollLeft + event.deltaY));
    };
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(syncScroll) : null;
    observer?.observe(strip);
    strip.addEventListener("scroll", syncScroll, { passive: true });
    strip.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer?.disconnect();
      strip.removeEventListener("scroll", syncScroll);
      strip.removeEventListener("wheel", onWheel);
    };
  }, [syncScroll]);

  const scrollTabs = (direction: -1 | 1) => {
    const strip = tabs.current;
    if (!strip) return;
    const step = Math.max(110, Math.round(strip.clientWidth * 0.72));
    const reduced = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollBy({ left: direction * step, behavior: reduced ? "auto" : "smooth" });
  };

  const fade = scroll.left && scroll.right ? "both" : scroll.left ? "left" : scroll.right ? "right" : undefined;

  return (
    <nav className="projects-switcher" aria-label={t.title}>
      {scroll.overflow && (
        <button
          type="button"
          className="projects-switcher__nav"
          aria-label={t.scrollProjectsLeft}
          title={t.scrollProjectsLeft}
          disabled={!scroll.left}
          onClick={() => scrollTabs(-1)}
        >
          <ChevronLeft size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}
      <div className="projects-switcher__tabs" ref={tabs} data-fade={fade}>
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
      {scroll.overflow && (
        <button
          type="button"
          className="projects-switcher__nav"
          aria-label={t.scrollProjectsRight}
          title={t.scrollProjectsRight}
          disabled={!scroll.right}
          onClick={() => scrollTabs(1)}
        >
          <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}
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
