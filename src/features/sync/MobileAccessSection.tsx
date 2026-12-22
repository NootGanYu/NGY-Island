import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import type { SettingsTodoSyncText } from "../../i18n/sections/settings/todoSync";
import {
  todoSyncMobileAccess,
  todoSyncMobileRevokeAccess,
  type MobileAccessStatus,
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

export function MobileAccessSection({ accountKey, extended, text, errorText }: Props) {
  const [status, setStatus] = useState<MobileAccessStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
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
    setConfirmRevoke(false);
    setNotice(null);
    setErrorCode(null);
    if (extended) void refresh();
  }, [accountKey, extended, refresh]);

  const revokeAll = async () => {
    if (busy) return;
    setBusy(true);
    setErrorCode(null);
    setNotice(null);
    try {
      await todoSyncMobileRevokeAccess(accountKey);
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
      {extended && (status?.enabled || (status?.activeSessions ?? 0) > 0) ? (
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
