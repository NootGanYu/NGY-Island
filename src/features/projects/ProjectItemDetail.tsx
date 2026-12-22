import { useId, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { FileText, Pencil, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import type { ProjectItem } from "./types.ts";
import "./AddItemForm.css";
import "./ProjectItemDetail.css";

/** Read-only modal inside the island showing the full title, note and status of an item. */
export function ProjectItemDetail({ item, projectName, active, opener, canEdit, onClose, onEdit }: {
  item: ProjectItem;
  projectName: string;
  active: boolean;
  opener: RefObject<HTMLButtonElement | null>;
  canEdit: boolean;
  onClose: () => void;
  onEdit: (item: ProjectItem) => void;
}) {
  const t = useTranslation().projects;
  const heading = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const editingRef = useRef(false);

  useLayoutEffect(() => {
    if (!active) return;
    editingRef.current = false;
    const release = holdIslandPicker();
    const trigger = opener.current;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      release();
      if (editingRef.current) return;
      queueMicrotask(() => {
        if (trigger?.closest(".projects-panel[data-open]") && !trigger.closest("[inert]")) {
          trigger.focus({ preventScroll: true });
        }
      });
    };
  }, [active, opener]);

  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled");
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };

  return (
    <div className="projects-scrim" hidden={!active} onClick={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className="projects-item-detail" role="dialog" aria-modal="true" aria-labelledby={heading}
        onKeyDown={handleKeys}>
        <div className="projects-item-detail__head">
          <FileText size={16} aria-hidden="true" />
          <h3 id={heading}>{t.itemDetails}</h3>
          <span className="projects-item-detail__project" title={projectName}>{projectName}</span>
          <span className="projects-item-detail__status" data-status={item.status}>
            {t.statuses[item.status]}
          </span>
          <button ref={closeButton} type="button" className="projects-icon-btn" aria-label={t.close} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="projects-item-detail__body">
          <p className="projects-item-detail__text">{item.title}</p>
          {item.note && (
            <div className="projects-item-detail__section">
              <span className="projects-item-detail__label">{t.itemNote}</span>
              <p className="projects-item-detail__text projects-item-detail__text--note">{item.note}</p>
            </div>
          )}
        </div>
        <div className="projects-item-detail__actions">
          {canEdit && (
            <button type="button" className="projects-button" onClick={() => { editingRef.current = true; onEdit(item); }}>
              <Pencil size={14} aria-hidden="true" />
              <span>{t.edit}</span>
            </button>
          )}
          <button type="button" className="projects-button projects-button--primary" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}
