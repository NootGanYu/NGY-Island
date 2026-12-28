import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { useTranslation } from "../../i18n";
import { AntigravityAccountReader } from "./AntigravityAccountReader";
import { untilReset } from "./usage";
import { withPluginDataLock } from "../../lib/pluginDataLock";
import {
  MAX_ALIAS_LENGTH, MAX_MANUAL_RESETS, MAX_NOTE_LENGTH, formatResetMask, isAntigravityAccount, parseResetInput,
  resetInputValue, sortedResets,
  type ManualQuotaSource, type ManualReset, type ManualResetChange, type ManualResets,
} from "./manualQuota";
import { updateManualResets } from "./storage";
import "./ManualQuotaSettingsRow.css";

type Draft = {
  original?: ManualReset;
  alias: string;
  time: string;
  note: string;
};

function draftFrom(original?: ManualReset): Draft {
  if (!original) return { alias: "", time: "", note: "" };
  return { original, alias: original.alias, time: resetInputValue(original.resetsAt), note: original.note ?? "" };
}

export function useManualQuotaEditor(
  source: ManualQuotaSource,
  all: ManualResets,
  onAllChange: (next: ManualResets) => void,
) {
  const text = useTranslation().settings.agent.tools.manual;
  const records = all[source] ?? [];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);

  const resetsAt = draft ? parseResetInput(draft.time, draft.original?.resetsAt) : null;
  const invalid = !draft?.alias.trim() ? text.aliasRequired : resetsAt === null ? text.timeRequired : null;

  const reset = () => { setDraft(null); setConfirmId(null); setFailed(false); };
  const edit = (original?: ManualReset) => {
    setConfirmId(null);
    setFailed(false);
    setDraft(draftFrom(original));
  };
  const apply = async (change: ManualResetChange) => {
    if (saving.current) return;
    saving.current = true;
    const next = await withPluginDataLock(() => updateManualResets(source, change)).catch(() => null);
    saving.current = false;
    if (!next) return setFailed(true);
    onAllChange(next);
    reset();
  };
  const save = () => {
    if (!draft || invalid || resetsAt === null) return;
    const id = draft.original?.id ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    const record = { id, alias: draft.alias, resetsAt, note: draft.note };
    void apply(draft.original ? { kind: "edit", original: draft.original, record } : { kind: "add", record });
  };

  return {
    source, onAllChange, records, sorted: sortedResets(records), draft, setDraft, confirmId, setConfirmId,
    failed, invalid, reset, edit, apply, save,
  };
}

export function ManualQuotaBody({ formId, listRef, editor, dates }: {
  formId: string;
  listRef: RefObject<HTMLDivElement | null>;
  editor: ReturnType<typeof useManualQuotaEditor>;
  dates: Intl.DateTimeFormat | null;
}) {
  const t = useTranslation();
  const text = t.settings.agent.tools.manual;
  const fromCli = editor.source === "antigravity";
  const automatic = (id?: string) => fromCli && !!id && isAntigravityAccount(id);
  const now = Date.now();
  const { records, sorted, draft, setDraft, confirmId, setConfirmId, failed, invalid, reset, edit, apply, save } = editor;

  // Removing the focused editor or delete action can leave Escape targeted at the window.
  useLayoutEffect(() => {
    const container = listRef.current?.closest("dialog, [data-manual-editor]");
    if (container && !container.contains(document.activeElement)) container.querySelector("button")?.focus();
  }, [draft, confirmId, records, listRef]);

  return <>
    {fromCli && !draft && <AntigravityAccountReader onChange={editor.onAllChange} />}
    {draft ? <form className="manual-quota__form" id={formId} onSubmit={(event) => { event.preventDefault(); save(); }}>
      <label><span>{text.alias}</span>
        <SettingsInput name="alias" required maxLength={MAX_ALIAS_LENGTH} autoComplete="off" autoFocus value={draft.alias}
          onChange={(event) => setDraft({ ...draft, alias: event.currentTarget.value })} />
      </label>
      <label><span>{text.time}</span>
        <SettingsInput
          name="resetsAt"
          disabled={automatic(draft.original?.id)}
          className="manual-quota__mask-input"
          type="text"
          inputMode="numeric"
          required
          autoComplete="off"
          spellCheck={false}
          maxLength={19}
          placeholder="YYYY/MM/DD HH:mm:ss"
          value={draft.time}
          onKeyDown={(event) => {
            if (event.key !== "Backspace") return;
            const input = event.currentTarget;
            if (input.selectionStart !== input.selectionEnd || input.selectionStart !== input.value.length) return;
            if (/[/: ]$/.test(input.value)) {
              event.preventDefault();
              setDraft({ ...draft, time: formatResetMask(input.value.replace(/\D/g, "").slice(0, -1)) });
            }
          }}
          onChange={(event) => {
            const raw = event.currentTarget.value;
            setDraft({ ...draft, time: formatResetMask(raw) });
          }}
        />
      </label>
      <label><span>{text.note}</span>
        <SettingsInput name="note" maxLength={MAX_NOTE_LENGTH} autoComplete="off" value={draft.note}
          onChange={(event) => setDraft({ ...draft, note: event.currentTarget.value })} />
      </label>
      {invalid && <span role="status">{invalid}</span>}
    </form> : <div className="manual-quota__list" ref={listRef}>
      {!records.length && <span>{text.empty}</span>}
      {sorted.map((record) => {
        const auto = automatic(record.id);
        const left = auto ? untilReset(record.resetsAt, now) : null;
        return <div key={record.id} className="manual-quota__item" role="group" aria-label={record.alias}>
          <strong title={record.alias}>{record.alias}</strong>
          <time>{dates?.format(record.resetsAt)}</time>
          {auto && <span className="manual-quota__auto">{text.antigravity.auto} · {left
            ? t.agent.usage.manual.remaining(left) : t.agent.usage.manual.expired}</span>}
          {record.note && <span>{record.note}</span>}
          <div className="manual-quota__actions">
            {confirmId === record.id ? <>
              <SettingsLinkButton onClick={reset}>{text.cancel}</SettingsLinkButton>
              <SettingsLinkButton tone="danger" onClick={() => apply({ kind: "delete", id: record.id })}>{text.confirmDelete}</SettingsLinkButton>
            </> : <>
              {!auto && <SettingsLinkButton onClick={() => apply({ kind: "extend", id: record.id, now: Date.now() })}>{text.extend}</SettingsLinkButton>}
              <SettingsLinkButton onClick={() => edit(record)}>{text.edit}</SettingsLinkButton>
              <SettingsLinkButton tone="danger" onClick={() => setConfirmId(record.id)}>{text.delete}</SettingsLinkButton>
            </>}
          </div>
        </div>;
      })}
      {records.length >= MAX_MANUAL_RESETS && <span>{text.limit(MAX_MANUAL_RESETS)}</span>}
    </div>}
    {failed && <span className="manual-quota__error" role="alert">{text.saveFailed}</span>}
  </>;
}
