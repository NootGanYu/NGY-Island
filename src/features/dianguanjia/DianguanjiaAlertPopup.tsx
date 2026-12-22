import { ExternalLink, Store, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { isSafeHttpsUrl } from "./model.ts";
import type { DianguanjiaEvent } from "./types";
import "./DianguanjiaAlertPopup.css";

export function dianguanjiaAlertText(event: DianguanjiaEvent, sourceTag: string): string {
  return `${sourceTag} · ${event.title}`;
}

/** Non-interactive content rendered inside the collapsed island's open button. */
export function DianguanjiaAlertPopup({ event }: { event: DianguanjiaEvent }) {
  const t = useTranslation().dianguanjia.preview;
  return (
    <span className={`dgj-alert-popup dgj-alert-popup--${event.level}`} role="status">
      <span className="dgj-alert-popup__stripe" aria-hidden="true" />
      <Store className="dgj-alert-popup__icon" size={14} strokeWidth={2} aria-hidden="true" />
      <span className="dgj-alert-popup__tag">{t.sourceTag}</span>
      <span className="dgj-alert-popup__title">{event.title}</span>
    </span>
  );
}

/** Sibling interactive controls rendered beside `.island__open-button` (never nested inside `<button>`). */
export function DianguanjiaAlertActions({
  event,
  onOpenUrl,
  onDismiss,
}: {
  event: DianguanjiaEvent;
  onOpenUrl: (url: string) => void;
  onDismiss: () => void;
}) {
  const t = useTranslation().dianguanjia.preview;
  const safeUrl = isSafeHttpsUrl(event.url) ? event.url : null;
  return (
    <span className="dgj-alert-actions">
      {safeUrl && (
        <button
          className="dgj-alert-popup__action"
          type="button"
          aria-label={t.openExternal}
          title={t.openExternal}
          onClick={(e) => {
            e.stopPropagation();
            onOpenUrl(safeUrl);
          }}
        >
          <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
      <button
        className="dgj-alert-popup__action"
        type="button"
        aria-label={t.dismiss}
        title={t.dismiss}
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
      >
        <X size={12} strokeWidth={2} aria-hidden="true" />
      </button>
    </span>
  );
}
