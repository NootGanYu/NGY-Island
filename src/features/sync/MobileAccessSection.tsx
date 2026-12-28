import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "../../i18n";
import { permissionLabelKey, registrationTotals } from "../todos/reminderDeviceStatus";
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
  type MobileDevicesEnvelope,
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
  const typeLabel = "Android";
  const shortId = device.installId.slice(-8);
  return `${typeLabel} · ${shortId}`;
}

export function MobileAccessSection({ accountKey, extended, text, errorText }: Props) {
  const [status, setStatus] = useState<MobileAccessStatus | null>(null);
  const [snapshot, setSnapshot] = useState<(MobileDevicesEnvelope & { fetchedAt: number }) | null>(null);
  const devices = snapshot?.devices.filter(d => d.clientType === "android-app") ?? [];
  const labels = useTranslation().notebook.phoneStatus;
  const request = useRef({ account: "", generation: 0 });
  function describePhone(device: MobileDeviceInstance) {
    if (!device.active || device.revokedAt !== null || !snapshot) return text.phoneInactive;
    const { scheduled, total } = registrationTotals(device, snapshot.plans, snapshot.receipts, snapshot.fetchedAt);
    return [
      device.lastSyncAt ? `${text.phoneSync} · ${new Date(device.lastSyncAt).toLocaleString()}` : text.phoneWaiting,
      labels[permissionLabelKey(device.permissionState)],
      `${labels.scheduled} ${scheduled}/${total}`,
    ].join(" · ");
  }
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const guard = request.current;
    if (!isTauri() || !extended || guard.account !== accountKey) return;
    const seq = ++guard.generation;
    setLoading(true);
    setErrorCode(null);
    // Older servers may expose mini-program authorization before device registration.
    const [access, phones] = await Promise.allSettled([
      todoSyncMobileAccess(accountKey),
      todoSyncMobileDevices(accountKey),
    ]);
    if (seq !== guard.generation) return;
    setLoading(false);
    setStatus(access.status === "fulfilled" ? access.value : null);
    const data = phones.status === "fulfilled" ? phones.value : null;
    setSnapshot(data?.devices ? { ...data, fetchedAt: Date.now() } : null);
    if (phones.status === "rejected") setErrorCode(errorCodeOf(phones.reason));
    else if (access.status === "rejected") setErrorCode(errorCodeOf(access.reason));
  }, [accountKey, extended]);

  useEffect(() => {
    const guard = request.current;
    guard.account = accountKey;
    setStatus(null);
    setSnapshot(null);
    setConfirmRevoke(false);
    setNotice(null);
    setErrorCode(null);
    if (extended) void refresh();
    return () => { guard.account = ""; guard.generation++; };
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
      setNotice(text.phoneRevoked);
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
              description={describePhone(device)}
              control={
                device.active && device.revokedAt === null ? (
                  <SettingsLinkButton onClick={() => void revokeSingleDevice(device.installId)} disabled={busy}>
                    {text.phoneRevoke}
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
