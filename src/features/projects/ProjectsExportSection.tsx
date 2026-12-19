import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { useTranslation } from "../../i18n";
import { exportProjectsFile, readProjectsImportFile } from "./api.ts";
import { projectsImportErrorMessage } from "./errorText.ts";
import { createProjectsExport, parseProjectsExport } from "./transfer.ts";
import type { ProjectsState } from "./types.ts";
import { replaceProjectsStateMutation, useProjects } from "./useProjects.ts";

type PendingImport = { exportedAt: string; state: ProjectsState };

/** Export/import section in the standalone settings page; import replaces data after confirmation. */
export function ProjectsExportSection() {
  const text = useTranslation().projects;
  const t = text.settings;
  const { state } = useProjects();
  const [phase, setPhase] = useState<"idle" | "exporting" | "importing">("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingImport | null>(null);
  const busy = phase !== "idle";

  const handleExport = () => {
    setMessage("");
    setError("");
    setPending(null);
    setPhase("exporting");
    void (async () => {
      try {
        const exported = createProjectsExport(state);
        const saved = await exportProjectsFile(exported.exportedAt, t.export, exported.content);
        if (saved) setMessage(t.exported);
      } catch (reason) {
        setError(reason instanceof RangeError || reason === "Projects export is too large." ? t.tooLarge : t.exportFailed);
      } finally {
        setPhase("idle");
      }
    })();
  };

  const handleImport = () => {
    setMessage("");
    setError("");
    setPending(null);
    setPhase("importing");
    void (async () => {
      try {
        const content = await readProjectsImportFile(t.import);
        if (content === null) return;
        const result = parseProjectsExport(content);
        if (!result.ok) {
          setError(projectsImportErrorMessage(result.error, t));
          return;
        }
        setPending({ exportedAt: result.exportedAt, state: result.state });
      } catch (reason) {
        setError(reason === "Projects file is too large." ? t.tooLarge : t.importReadFailed);
      } finally {
        setPhase("idle");
      }
    })();
  };

  const confirmImport = async () => {
    if (!pending || busy) return;
    setPhase("importing");
    const result = await replaceProjectsStateMutation(pending.state);
    setPhase("idle");
    if (!result.ok) {
      setError(t.importFailed);
      return;
    }
    setPending(null);
    setError("");
    setMessage(t.importSuccess);
  };

  const status = phase === "exporting" ? t.exporting : phase === "importing" ? t.importing : message;

  return (
    <SettingsGroup title={t.dataTitle} footer={t.dataHint}>
      <div className="projects-settings__transfer">
        <div className="projects-settings__actions">
          <SettingsLinkButton disabled={busy} onClick={handleExport}>
            <Download size={14} aria-hidden="true" />{t.export}
          </SettingsLinkButton>
          <SettingsLinkButton disabled={busy} onClick={handleImport}>
            <Upload size={14} aria-hidden="true" />{t.import}
          </SettingsLinkButton>
        </div>
        {pending && (
          <div className="projects-settings__prompt" role="alert">
            <p className="projects-settings__prompt-title">{t.importConfirmTitle}</p>
            <p>{t.importSummary(pending.state.projects.length, pending.state.items.length, pending.exportedAt)}</p>
            <div className="projects-settings__actions">
              <SettingsLinkButton tone="danger" disabled={busy} onClick={confirmImport}>{t.importConfirmAction}</SettingsLinkButton>
              <SettingsLinkButton disabled={busy} onClick={() => setPending(null)}>{text.cancel}</SettingsLinkButton>
            </div>
          </div>
        )}
        <div className="projects-settings__status" role="status" aria-live="polite">{status}</div>
        {error && <p className="projects-settings__error" role="alert">{error}</p>}
      </div>
    </SettingsGroup>
  );
}
