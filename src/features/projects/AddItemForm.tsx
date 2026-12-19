import { useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ListPlus, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { projectsErrorMessage } from "./errorText.ts";
import type { Project } from "./types.ts";
import { addProjectItemMutation } from "./useProjects.ts";
import "./AddItemForm.css";

/** Keep the modal inside the island's visible panel, not the full transparent webview. */
export function AddItemForm({ project, active, opener, onClose, onAdded }: {
  project: Project;
  active: boolean;
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onAdded: () => void;
}) {
  const t = useTranslation().projects;
  const heading = useId();
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!active) return;
    const release = holdIslandPicker();
    const trigger = opener.current;
    titleInput.current?.focus({ preventScroll: true });
    return () => {
      release();
      // React removes inert from the content during the same commit.
      queueMicrotask(() => {
        if (trigger?.closest(".projects-panel[data-open]") && !trigger.closest("[inert]")) {
          trigger.focus({ preventScroll: true });
        }
      });
    };
  }, [active, opener]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const result = await addProjectItemMutation(project.id, { title, note });
    setSaving(false);
    if (!result.ok) {
      setError(projectsErrorMessage(result.error, t.errors));
      return;
    }
    onAdded();
  };

  const handleKeys = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (saving || event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      onClose();
    }
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, input:enabled, textarea:enabled");
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };

  return (
    <div className="projects-scrim" hidden={!active} onClick={(event) => {
      if (event.target === event.currentTarget && !saving && !title && !note) onClose();
    }}>
      <form className="projects-add-item" role="dialog" aria-modal="true" aria-labelledby={heading}
        onKeyDown={handleKeys} onSubmit={handleSubmit} noValidate>
        <div className="projects-add-item__head">
          <ListPlus size={18} aria-hidden="true" />
          <h3 id={heading}>{t.addItem}</h3>
          <span title={project.name}>{project.name}</span>
          <button type="button" className="projects-icon-btn" aria-label={t.cancel} onClick={onClose} disabled={saving}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <label>
          {t.itemTitle}
          <input ref={titleInput} className="projects-input" type="text" placeholder={t.itemTitlePlaceholder}
            value={title} disabled={saving} required onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError(null);
            }} />
        </label>
        <label>
          {t.itemNote}
          <textarea className="projects-input" placeholder={t.itemNotePlaceholder} rows={2}
            value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} />
        </label>
        {error && <p className="projects-error" role="alert">{error}</p>}
        <div className="projects-add-item__actions">
          <button className="projects-button" type="button" disabled={saving} onClick={onClose}>{t.cancel}</button>
          <button className="projects-button projects-button--primary" type="submit" disabled={saving}>{t.addItem}</button>
        </div>
      </form>
    </div>
  );
}
