import { useCallback, useEffect, useRef, useState } from "react";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { useTranslation } from "../../i18n";
import { MAX_MANUAL_RESETS, type ManualResets } from "./manualQuota";
import { refreshAntigravityReset } from "./useAntigravityReset";

export function AntigravityAccountReader({ onChange }: { onChange: (all: ManualResets) => void }) {
  const text = useTranslation().settings.agent.tools.manual;
  const t = text.antigravity;
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const ticket = useRef<symbol | null>(null);
  const refresh = useCallback(async (force: boolean) => {
    const request = Symbol();
    ticket.current = request;
    const cancelled = () => request !== ticket.current;
    setBusy(true);
    try {
      const result = await refreshAntigravityReset(force, () => !force && cancelled());
      if (cancelled()) return;
      if (result) onChange(result.all);
      setStatus(result ? t.current(result.record.alias) : "");
    } catch (error) {
      if (cancelled()) return;
      const code = error instanceof Error ? error.message : String(error);
      setStatus(code === "antigravity:missing_cli" ? t.missing
        : code === "antigravity:signed_out" ? t.signedOut
          : code === "antigravity:no_week" ? t.noWeek
            : code === "storage" ? text.saveFailed
              : code === "limit" ? text.limit(MAX_MANUAL_RESETS) : t.unavailable);
    } finally {
      if (!cancelled()) setBusy(false);
    }
  }, [onChange, t, text]);

  useEffect(() => {
    void refresh(false);
    return () => { ticket.current = null; };
  }, [refresh]);

  return <div className="manual-quota__reader">
    <span role="status">{busy ? t.reading : status || t.hint}</span>
    <SettingsLinkButton disabled={busy} onClick={() => void refresh(true)}>{t.read}</SettingsLinkButton>
  </div>;
}
