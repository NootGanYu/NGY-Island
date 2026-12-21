import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import type { SettingsTodoSyncText } from "../../i18n/sections/settings/todoSync";
import {
  todoSyncMobileAccess,
  todoSyncMobileCreateCode,
  todoSyncMobileRevokeAccess,
  type MobileAccessStatus,
  type MobileLoginCodeResult,
} from "../todo-sync";

type Props = {
  accountKey: string;
  extended: boolean;
  text: SettingsTodoSyncText;
  errorText: (code: string) => string;
};

function errorCodeOf(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return message.startsWith("todo-sync:") ? message : "todo-sync:response";
}

function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
  } catch {
    return "Asia/Shanghai";
  }
}

export function MobileAccessSection({ accountKey, extended, text, errorText }: Props) {
  const [status, setStatus] = useState<MobileAccessStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [codeResult, setCodeResult] = useState<MobileLoginCodeResult | null>(null);
  const [remainingSecs, setRemainingSecs] = useState(0);
  const [copied, setCopied] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isTauri() || !extended) return;
    setLoading(true);
    setErrorCode(null);
    try {
      const next = await todoSyncMobileAccess(accountKey);
      setStatus(next);
    } catch (error) {
      setErrorCode(errorCodeOf(error));
    } finally {
      setLoading(false);
    }
  }, [accountKey, extended]);

  useEffect(() => {
    setStatus(null);
    setCodeResult(null);
    setConfirmRevoke(false);
    setNotice(null);
    setErrorCode(null);
    if (extended) void refresh();
  }, [accountKey, extended, refresh]);

  useEffect(() => {
    if (!codeResult) {
      setRemainingSecs(0);
      return;
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((codeResult.expiresAt - Date.now()) / 1000));
      setRemainingSecs(left);
      if (left === 0) setCodeResult(null);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [codeResult]);

  const generateCode = async () => {
    if (busy || !extended) return;
    setBusy(true);
    setErrorCode(null);
    setNotice(null);
    setCopied(false);
    try {
      const result = await todoSyncMobileCreateCode(detectTimezone(), accountKey);
      setCodeResult(result);
    } catch (error) {
      setErrorCode(errorCodeOf(error));
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!codeResult) return;
    try {
      await navigator.clipboard.writeText(codeResult.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard unavailable in web preview.
    }
  };

  const revokeAll = async () => {
    if (busy) return;
    setBusy(true);
    setErrorCode(null);
    setNotice(null);
    try {
      await todoSyncMobileRevokeAccess(accountKey);
      setCodeResult(null);
      setConfirmRevoke(false);
      setNotice(text.mobileRevokedNotice);
      await refresh();
    } catch (error) {
      setErrorCode(errorCodeOf(error));
    } finally {
      setBusy(false);
    }
  };

  const statusDescription = !extended
    ? text.mobileStatusNeedsV2
    : loading && !status
      ? text.loading
      : status
        ? !status.serverEnabled
          ? text.mobileStatusDisabled
          : !status.eligible
            ? status.blockReason === "v2_sync_required" ? text.mobileStatusNeedsV2 : text.mobileStatusNotAllowed
            : status.activeSessions > 0
              ? text.mobileStatusSessions(status.activeSessions)
              : text.mobileStatusNone
        : text.mobileStatusNotAllowed;

  const canGenerate = extended && Boolean(status?.eligible) && !busy;

  return (
    <SettingsGroup title={text.mobileTitle}>
      <p className="todo-sync-description">{text.mobileDescription}</p>
      <SettingsRow
        title={text.mobileStatusLabel}
        description={statusDescription}
        control={
          extended ? (
            <SettingsLinkButton onClick={() => void refresh()} disabled={loading || busy}>
              {text.mobileRefresh}
            </SettingsLinkButton>
          ) : undefined
        }
      />
      {extended && status?.eligible ? (
          <SettingsRow
            title={text.mobileCodeTitle}
            description={
              codeResult && remainingSecs > 0
                ? text.mobileCodeExpires(remainingSecs)
                : text.mobileCodeHint
            }
            control={
              <div className="todo-sync-actions">
                {codeResult && remainingSecs > 0 ? (
                  <>
                    <code className="todo-sync-mobile-code">{codeResult.code}</code>
                    <SettingsLinkButton onClick={() => void copyCode()} disabled={busy}>
                      {copied ? text.mobileCodeCopied : text.mobileCopyCode}
                    </SettingsLinkButton>
                  </>
                ) : null}
                <SettingsLinkButton onClick={() => void generateCode()} disabled={!canGenerate}>
                  {codeResult && remainingSecs > 0 ? text.mobileRegenerateCode : text.mobileGenerateCode}
                </SettingsLinkButton>
              </div>
            }
          />
      ) : null}
      {extended && (status?.enabled || codeResult) ? (
          <SettingsRow
            title={text.mobileRevokeTitle}
            description={text.mobileRevokeHint}
            control={
              confirmRevoke ? (
                <div className="todo-sync-actions">
                  <SettingsLinkButton onClick={() => void revokeAll()} disabled={busy}>
                    {text.mobileRevokeConfirm}
                  </SettingsLinkButton>
                  <SettingsLinkButton onClick={() => setConfirmRevoke(false)} disabled={busy}>
                    {text.mobileRevokeCancel}
                  </SettingsLinkButton>
                </div>
              ) : (
                <SettingsLinkButton onClick={() => setConfirmRevoke(true)} disabled={busy}>
                  {text.mobileRevoke}
                </SettingsLinkButton>
              )
            }
          />
      ) : null}
      {notice ? <p className="todo-sync-note" role="status">{notice}</p> : null}
      {errorCode ? <p className="todo-sync-error" role="alert">{errorText(errorCode)}</p> : null}
    </SettingsGroup>
  );
}
