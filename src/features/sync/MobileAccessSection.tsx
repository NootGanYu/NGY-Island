import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import type { SettingsTodoSyncText } from "../../i18n/sections/settings/todoSync";
import {
  todoSyncMobileAccess,
  todoSyncMobileDevices,
  todoSyncMobileRevokeAccess,
  todoSyncMobileRevokeDevice,
  type MobileAccessStatus,
  type MobileDeviceInstance,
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

function formatDeviceLabel(device: MobileDeviceInstance) {
  const typeLabel =
    device.clientType === "android-app" || device.clientType === "android-native"
      ? "Android App"
      : "微信小程序";
  const shortId = device.installId.slice(0, 8);
  return `${typeLabel} (${shortId})`;
}

export function MobileAccessSection({ accountKey, extended, text, errorText }: Props) {
  const [status, setStatus] = useState<MobileAccessStatus | null>(null);
  const [devices, setDevices] = useState<MobileDeviceInstance[]>([]);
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
      const [next, nextDevices] = await Promise.all([
        todoSyncMobileAccess(accountKey),
        todoSyncMobileDevices(accountKey).catch(() => []),
      ]);
      setStatus(next);
      setDevices(nextDevices);
    } catch (error) {
      setErrorCode(errorCodeOf(error));
    } finally {
      setLoading(false);
    }
  }, [accountKey, extended]);

  useEffect(() => {
    setStatus(null);
    setDevices([]);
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

  const revokeSingleDevice = async (installId: string) => {
    if (busy) return;
    setBusy(true);
    setErrorCode(null);
    setNotice(null);
    try {
      await todoSyncMobileRevokeDevice(installId, accountKey);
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
      {extended && devices.length > 0
        ? devices.map((device) => (
            <SettingsRow
              key={device.installId}
              title={device.deviceLabel ? `${device.deviceLabel} (${formatDeviceLabel(device)})` : formatDeviceLabel(device)}
              description={
                device.active && device.revokedAt === null
                  ? `活跃设备 · 最近同步 ${device.lastSyncAt ? new Date(device.lastSyncAt).toLocaleString() : "尚未同步"}`
                  : "已注销或已撤销"
              }
              control={
                device.active && device.revokedAt === null ? (
                  <SettingsLinkButton onClick={() => void revokeSingleDevice(device.installId)} disabled={busy}>
                    撤销此设备
                  </SettingsLinkButton>
                ) : undefined
              }
            />
          ))
        : null}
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
