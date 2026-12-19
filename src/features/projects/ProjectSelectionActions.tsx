import { Trash2, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import type { ProjectItemSelection } from "./useProjectItemSelection.ts";
import "./ProjectSelectionActions.css";

export function ProjectSelectionActions({ selection }: { selection: ProjectItemSelection }) {
  const t = useTranslation().projects;
  const { count, busy, confirming, error, request, confirm, cancel, clear } = selection;
  const label = t.deleteSelected(count);

  return (
    <div className="projects-bulk" onKeyDown={(event) => {
      if (confirming && !busy && event.key === "Escape") {
        event.stopPropagation();
        cancel();
      }
    }}>
      {confirming ? (
        <>
          <button className="projects-bulk__danger" type="button" disabled={busy} onClick={confirm}>
            {t.confirmDelete}
          </button>
          <button autoFocus type="button" disabled={busy} onClick={cancel}>{t.cancel}</button>
        </>
      ) : (
        <>
          {(count > 0 || error) && (
            <button type="button" aria-label={t.clearSelection} title={t.clearSelection} disabled={busy} onClick={clear}>
              <X size={14} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="projects-bulk__danger" disabled={!count || busy}
            aria-label={label} title={label} onClick={request}>
            <Trash2 size={14} aria-hidden="true" />
            {count > 0 && <span>{count}</span>}
          </button>
        </>
      )}
    </div>
  );
}
