import { useId, useRef, useState } from "react";
import { SettingsDialog } from "../../components/settings/SettingsDialog";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { useTranslation } from "../../i18n";
import { MAX_MANUAL_RESETS, type ManualQuotaSource } from "./manualQuota";
import { ManualQuotaBody, useManualQuotaEditor } from "./ManualQuotaEditor";
import { useManualResets } from "./useManualResets";

export function ManualQuotaSettingsRow({ source }: { source: ManualQuotaSource }) {
  const t = useTranslation();
  const text = t.settings.agent.tools.manual;
  const title = source === "antigravity" ? text.antigravity.title : text.title;
  const [all, setAll] = useManualResets();
  const [open, setOpen] = useState(false);
  const formId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const editor = useManualQuotaEditor(source, all, setAll);
  const { records, sorted, draft, invalid, reset, edit } = editor;
  const close = () => { setOpen(false); reset(); };

  const dates = records.length ? new Intl.DateTimeFormat(t.localeTag, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }) : null;
  const now = Date.now();
  const nearest = sorted.find((item) => item.resetsAt >= now) ?? sorted[sorted.length - 1];
  const summary = nearest && dates ? text.summary(records.length, dates.format(nearest.resetsAt)) : text.empty;
  return <div data-settings-row="manual-resets" data-settings-search-labels={JSON.stringify([
    text.title, text.alias, text.time, text.note,
    text.add, text.save, text.cancel, text.edit, text.extend, text.delete, text.confirmDelete,
  ])}>
    <SettingsRow title={title} description={<span role="status">{summary}</span>}
      control={<SettingsLinkButton onClick={() => setOpen(true)}>{text.manage}</SettingsLinkButton>} />
    {open && <SettingsDialog title={`${t.settings.agent.quotaRings.sources[source]} · ${title}`} onClose={close}
      actions={draft ? <>
        <SettingsLinkButton onClick={reset}>{text.cancel}</SettingsLinkButton>
        <button className="settings-dialog__primary" type="submit" form={formId} disabled={!!invalid}>{text.save}</button>
      </> : <>
        <SettingsLinkButton onClick={close}>{t.common.close}</SettingsLinkButton>
        <button className="settings-dialog__primary" type="button" disabled={records.length >= MAX_MANUAL_RESETS}
          onClick={() => edit()}>{text.add}</button>
      </>}>
      <ManualQuotaBody formId={formId} listRef={listRef} editor={editor} dates={dates} />
    </SettingsDialog>}
  </div>;
}
