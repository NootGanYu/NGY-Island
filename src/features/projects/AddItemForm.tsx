import { useState, type FormEvent } from "react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { addProjectItemMutation } from "./useProjects.ts";

/** Compact add-item form on the island; new items start as To do. */
export function AddItemForm({ projectId }: { projectId: string }) {
  const t = useTranslation().projects;
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const result = await addProjectItemMutation(projectId, { title, note });
    setSaving(false);
    if (!result.ok) {
      setError(projectsErrorMessage(result.error, t.errors));
      return;
    }
    setTitle("");
    setNote("");
    setError(null);
  };

  return (
    <form className="projects-add-item" onSubmit={handleSubmit} noValidate>
      <div className="projects-add-item__row">
        <input
          disabled={saving}
          className="projects-input"
          type="text"
          aria-label={t.itemTitle}
          placeholder={t.itemTitlePlaceholder}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (error) setError(null);
          }}
        />
        <input
          disabled={saving}
          className="projects-input"
          type="text"
          aria-label={t.itemNote}
          placeholder={t.itemNotePlaceholder}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <button className="projects-button projects-button--primary" type="submit" disabled={saving}>{t.addItem}</button>
      </div>
      {error && <p className="projects-error" role="alert">{error}</p>}
    </form>
  );
}
