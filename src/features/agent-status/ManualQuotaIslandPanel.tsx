import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { MAX_MANUAL_RESETS, type ManualQuotaSource, type ManualResets } from "./manualQuota";
import { ManualQuotaBody, useManualQuotaEditor } from "./ManualQuotaEditor";
import "./ManualQuotaIslandPanel.css";

/** In-island editor so clicking a quota ring edits records right inside the island hit region. */
export function ManualQuotaIslandPanel({ source, all, onAllChange, onClose, onHeightChange }: {
  source: ManualQuotaSource;
  all: ManualResets;
  onAllChange: (next: ManualResets) => void;
  onClose: () => void;
  onHeightChange?: (height: number | null) => void;
}) {
  const t = useTranslation();
  const text = t.settings.agent.tools.manual;
  const titleId = useId();
  const formId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const editor = useManualQuotaEditor(source, all, onAllChange);
  const { records, draft, invalid, reset, edit } = editor;

  useLayoutEffect(() => holdIslandPicker(), []);

  useEffect(() => {
    reset();
    // Only reset draft when switching which tool ring is being edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || !onHeightChange) return;
    const report = () => {
      onHeightChange(panel.offsetHeight + 16);
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [onHeightChange, draft, records.length]);

  useLayoutEffect(() => () => {
    onHeightChange?.(null);
  }, [onHeightChange]);

  const dates = records.length ? new Intl.DateTimeFormat(t.localeTag, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }) : null;

  return (
    <div
      ref={panelRef}
      className="manual-quota-island"
      role="dialog"
      aria-labelledby={titleId}
      data-manual-editor
      data-select-viewport
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        if (draft) reset();
        else onClose();
      }}
    >
      <div className="manual-quota-island__head">
        <h3 className="manual-quota-island__title" id={titleId}>
          {`${t.settings.agent.quotaRings.sources[source]} · ${source === "antigravity" ? text.antigravity.title : text.title}`}
        </h3>
        <div className="manual-quota-island__actions">
          {draft ? <>
            <SettingsLinkButton onClick={reset}>{text.cancel}</SettingsLinkButton>
            <button className="settings-dialog__primary" type="submit" form={formId} disabled={!!invalid}>{text.save}</button>
          </> : <>
            <SettingsLinkButton onClick={onClose}>{t.common.close}</SettingsLinkButton>
            <button className="settings-dialog__primary" type="button" disabled={records.length >= MAX_MANUAL_RESETS}
              onClick={() => edit()}>{text.add}</button>
          </>}
        </div>
      </div>
      <div className="manual-quota-island__body">
        <ManualQuotaBody formId={formId} listRef={listRef} editor={editor} dates={dates} />
      </div>
    </div>
  );
}
