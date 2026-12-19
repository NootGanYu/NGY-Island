import { useState, type FormEvent } from "react";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import type { Project, ProjectDraft, ProjectsMutationResult } from "./types.ts";

/** Shared inline form for creating or renaming a project on the island. */
export function ProjectForm({
  initialName = "",
  initialDescription = "",
  submitLabel,
  autoFocus = false,
  onSubmit,
  onDone,
  onCancel,
}: {
  initialName?: string;
  initialDescription?: string;
  submitLabel: string;
  autoFocus?: boolean;
  onSubmit: (draft: ProjectDraft) => Promise<ProjectsMutationResult<Project>>;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const t = useTranslation().projects;
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const result = await onSubmit({ name, description });
    setSaving(false);
    if (!result.ok) {
      setError(projectsErrorMessage(result.error, t.errors));
      return;
    }
    setError(null);
    onDone();
  };

  return (
    <form className="projects-form" onSubmit={handleSubmit} noValidate>
      <div className="projects-form__row">
        <input
          disabled={saving}
          className="projects-input"
          type="text"
          aria-label={t.projectName}
          placeholder={t.projectNamePlaceholder}
          value={name}
          autoFocus={autoFocus}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError(null);
          }}
        />
        <input
          disabled={saving}
          className="projects-input"
          type="text"
          aria-label={t.projectDescription}
          placeholder={t.projectDescriptionPlaceholder}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            if (error) setError(null);
          }}
        />
      </div>
      <div className="projects-form__actions">
        <button className="projects-button projects-button--primary" type="submit" disabled={saving}>{submitLabel}</button>
        {onCancel && (
          <button className="projects-button" type="button" onClick={onCancel}>{t.cancel}</button>
        )}
      </div>
      {error && <p className="projects-error" role="alert">{error}</p>}
    </form>
  );
}
