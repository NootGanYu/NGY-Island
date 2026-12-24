import { useId, useLayoutEffect, useRef, useState } from "react";
import { SettingsDialog } from "../../components/settings/SettingsDialog";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { useTranslation } from "../../i18n";
import {
  MAX_ALIAS_LENGTH, MAX_MANUAL_RESETS, MAX_NOTE_LENGTH, parseResetInput, resetInputValue, sortedResets,
  type ManualQuotaSource, type ManualReset, type ManualResetChange,
} from "./manualQuota";
import { updateManualResets } from "./storage";
import { useManualResets } from "./useManualResets";
import "./ManualQuotaSettingsRow.css";

export function ManualQuotaSettingsRow({ source }: { source: ManualQuotaSource }) {
  const t = useTranslation();
  const text = t.settings.agent.tools.manual;
  const [all, setAll] = useManualResets();
  const records = all[source] ?? [];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ original?: ManualReset; alias: string; time: string; note: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const formId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const resetsAt = draft && parseResetInput(draft.time, draft.original?.resetsAt);
  const invalid = !draft?.alias.trim() ? text.aliasRequired : resetsAt === null ? text.timeRequired : null;
  const cancel = () => { setDraft(null); setConfirmId(null); setFailed(false); };
  const close = () => { setOpen(false); cancel(); };
  const edit = (original?: ManualReset) => {
    setConfirmId(null);
    setFailed(false);
    setDraft({ original, alias: original?.alias ?? "", time: original ? resetInputValue(original.resetsAt) : "", note: original?.note ?? "" });
  };
  const apply = (change: ManualResetChange) => {
    const next = updateManualResets(source, change);
    if (!next) return setFailed(true);
    setAll(next);
    cancel();
  };
  const save = () => {
    if (!draft || invalid || resetsAt === null) return;
    const id = draft.original?.id ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    const record = { id, alias: draft.alias, resetsAt, note: draft.note };
    apply({ kind: draft.original ? "edit" : "add", record });
  };

  // Removing the focused editor or delete action can leave Escape targeted at the window.
  useLayoutEffect(() => {
    const dialog = listRef.current?.closest("dialog");
    if (dialog?.open && !dialog.contains(document.activeElement)) dialog.querySelector("button")?.focus();
  }, [draft, confirmId, all]);

  const dates = records.length ? new Intl.DateTimeFormat(t.localeTag, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }) : null;
  const sorted = sortedResets(records);
  const now = Date.now();
  const nearest = sorted.find((item) => item.resetsAt >= now) ?? sorted[sorted.length - 1];
  const summary = nearest && dates ? text.summary(records.length, dates.format(nearest.resetsAt)) : text.empty;
  return <div data-settings-row="manual-resets" data-settings-search-labels={JSON.stringify([
    text.alias, text.time, text.note, text.add, text.save, text.cancel, text.edit, text.extend, text.delete, text.confirmDelete,
  ])}>
    <SettingsRow title={text.title} description={<span role="status">{summary}</span>}
      control={<SettingsLinkButton onClick={() => setOpen(true)}>{text.manage}</SettingsLinkButton>} />
    {open && <SettingsDialog title={`${t.settings.agent.quotaRings.sources[source]} · ${text.title}`} onClose={close}
      actions={draft ? <>
        <SettingsLinkButton onClick={cancel}>{text.cancel}</SettingsLinkButton>
        <button className="settings-dialog__primary" type="submit" form={formId} disabled={!!invalid}>{text.save}</button>
      </> : <>
        <SettingsLinkButton onClick={close}>{t.common.close}</SettingsLinkButton>
        <button className="settings-dialog__primary" type="button" disabled={records.length >= MAX_MANUAL_RESETS}
          onClick={() => edit()}>{text.add}</button>
      </>}>
      {draft ? <form className="manual-quota__form" id={formId} onSubmit={(event) => { event.preventDefault(); save(); }}>
        <label>{text.alias}
          <SettingsInput name="alias" required maxLength={MAX_ALIAS_LENGTH} autoComplete="off" autoFocus value={draft.alias}
            onChange={(event) => setDraft({ ...draft, alias: event.currentTarget.value })} />
        </label>
        <label>{text.time}
          <SettingsInput name="resetsAt" required type="datetime-local" step={60} min="0001-01-01T00:00" max="9999-12-31T23:59" value={draft.time}
            onChange={(event) => setDraft({ ...draft, time: event.currentTarget.value })} />
        </label>
        <label>{text.note}
          <SettingsInput name="note" maxLength={MAX_NOTE_LENGTH} autoComplete="off" value={draft.note}
            onChange={(event) => setDraft({ ...draft, note: event.currentTarget.value })} />
        </label>
        {invalid && <span role="status">{invalid}</span>}
      </form> : <div className="manual-quota__list" ref={listRef}>
        {!records.length && <span>{text.empty}</span>}
        {sorted.map((record) => <div key={record.id} className="manual-quota__item" role="group" aria-label={record.alias}>
          <strong>{record.alias}</strong>
          <time>{dates?.format(record.resetsAt)}</time>
          {record.note && <span>{record.note}</span>}
          <div className="manual-quota__actions">
            {confirmId === record.id ? <>
              <SettingsLinkButton onClick={cancel}>{text.cancel}</SettingsLinkButton>
              <SettingsLinkButton tone="danger" onClick={() => apply({ kind: "delete", id: record.id })}>{text.confirmDelete}</SettingsLinkButton>
            </> : <>
              <SettingsLinkButton onClick={() => apply({ kind: "extend", id: record.id, now: Date.now() })}>{text.extend}</SettingsLinkButton>
              <SettingsLinkButton onClick={() => edit(record)}>{text.edit}</SettingsLinkButton>
              <SettingsLinkButton tone="danger" onClick={() => setConfirmId(record.id)}>{text.delete}</SettingsLinkButton>
            </>}
          </div>
        </div>)}
        {records.length >= MAX_MANUAL_RESETS && <span>{text.limit(MAX_MANUAL_RESETS)}</span>}
      </div>}
      {failed && <span className="manual-quota__error" role="alert">{text.saveFailed}</span>}
    </SettingsDialog>}
  </div>;
}
