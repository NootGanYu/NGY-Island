import { useState, type KeyboardEvent } from "react";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { useTranslation } from "../../i18n";
import { projectsErrorMessage } from "./errorText.ts";
import { addProjectItemMutation } from "./useProjects.ts";

/** Settings-styled form for adding an item to a project. */
export function ProjectsSettingsItemForm({ projectId }: { projectId: string }) {
  const t = useTranslation().projects;
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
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
          aria-label={t.itemTitle}
          placeholder={t.itemTitlePlaceholder}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onEnter}
        />
        <SettingsInput
          disabled={saving}
          aria-label={t.itemNote}
          placeholder={t.itemNotePlaceholder}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onKeyDown={onEnter}
        />
      </div>
      <div className="projects-settings__actions">
        <SettingsLinkButton disabled={saving} onClick={submit}>{t.addItem}</SettingsLinkButton>
      </div>
      {error && <p className="projects-settings__error" role="alert">{error}</p>}
    </div>
  );
}
