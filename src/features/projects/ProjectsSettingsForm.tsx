import { useState, type KeyboardEvent } from "react";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import type { Project, ProjectDraft, ProjectsMutationResult } from "./types.ts";

/** Settings-styled inline form for creating or editing a project. */
export function ProjectsSettingsForm({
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

  const submit = async () => {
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

  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="projects-settings__form">
      <div className="projects-settings__form-row">
        <SettingsInput
          disabled={saving}
          aria-label={t.projectName}
          placeholder={t.projectNamePlaceholder}
          value={name}
          autoFocus={autoFocus}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onEnter}
        />
        <SettingsInput
          disabled={saving}
          aria-label={t.projectDescription}
          placeholder={t.projectDescriptionPlaceholder}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onEnter}
        />
      </div>
      <div className="projects-settings__actions">
        <SettingsLinkButton disabled={saving} onClick={submit}>{submitLabel}</SettingsLinkButton>
        {onCancel && <SettingsLinkButton onClick={onCancel}>{t.cancel}</SettingsLinkButton>}
      </div>
      {error && <p className="projects-settings__error" role="alert">{error}</p>}
    </div>
  );
}
