import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { useLocale, useTranslation } from "../../i18n";
import type { SettingsTodoSyncText } from "../../i18n/sections/settings/todoSync";
import {
  DEFAULT_TODO_SYNC_SERVER_URL,
  todoSyncLogin,
  todoSyncLogout,
  todoSyncRegister,
  todoSyncStatus,
  type TodoSyncSessionInfo,
} from "./api.ts";
import {
  clearSyncBaseline,
  clearSyncPending,
  EMPTY_SYNC_STATE,
  loadTodoSyncEnabled,
  loadTodoSyncState,
  requestTodoSyncNow,
  saveTodoSyncEnabled,
  saveTodoSyncState,
  signalTodoSyncSessionChanged,
  TODO_SYNC_SESSION_EVENT,
  TODO_SYNC_SESSION_KEY,
  TODO_SYNC_SETTING_CHANGED_EVENT,
  TODO_SYNC_SETTING_KEY,
  TODO_SYNC_STATE_CHANGED_EVENT,
  TODO_SYNC_STATE_KEY,
} from "./storage.ts";
import type { TodoSyncState } from "./types.ts";
import "./TodoSyncSettingsSection.css";

function errorCodeOf(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return message.startsWith("todo-sync:") ? message : "todo-sync:response";
}

function syncErrorText(code: string, text: SettingsTodoSyncText) {
  const normalized = code.startsWith("todo-sync:") ? code.slice("todo-sync:".length) : code;
  switch (normalized) {
    case "network":
    case "timeout":
      return text.errorNetwork;
    case "invalid_credentials":
      return text.errorCredentials;
    case "invalid_invite":
    case "registration_closed":
      return text.errorInvite;
    case "email_taken":
      return text.errorEmailTaken;
    case "unauthorized":
    case "not_signed_in":
      return text.errorUnauthorized;
    case "payload_too_large":
      return text.errorPayloadTooLarge;
    case "version":
      return text.errorVersion;
    case "storage":
      return text.errorStorage;
    case "conflict":
      return text.errorConflict;
    case "invalid_url":
      return text.errorInvalidUrl;
    default:
      return text.errorGeneric;
  }
}

/** Settings → Todos → Cross-device sync: account session and manual sync controls. */
export function TodoSyncSettingsSection() {
  const t = useTranslation();
  const text = t.settings.todoSync;
  const { locale } = useLocale();
  const [session, setSession] = useState<TodoSyncSessionInfo | null | undefined>(undefined);
  const [enabled, setEnabled] = useState(loadTodoSyncEnabled);
  const [state, setState] = useState<TodoSyncState>(loadTodoSyncState);
  const [serverUrl, setServerUrl] = useState(DEFAULT_TODO_SYNC_SERVER_URL);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    if (!isTauri()) {
      setSession(null);
      return;
    }
    try {
      setSession(await todoSyncStatus());
    } catch {
      setSession(null);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const reloadSetting = () => setEnabled(loadTodoSyncEnabled());
    const reloadState = () => setState(loadTodoSyncState());
    const reloadSession = () => void refreshSession();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === TODO_SYNC_SETTING_KEY) reloadSetting();
      if (event.key === null || event.key === TODO_SYNC_STATE_KEY) reloadState();
      if (event.key === null || event.key === TODO_SYNC_SESSION_KEY) reloadSession();
    };
    window.addEventListener(TODO_SYNC_SETTING_CHANGED_EVENT, reloadSetting);
    window.addEventListener(TODO_SYNC_STATE_CHANGED_EVENT, reloadState);
    window.addEventListener(TODO_SYNC_SESSION_EVENT, reloadSession);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(TODO_SYNC_SETTING_CHANGED_EVENT, reloadSetting);
      window.removeEventListener(TODO_SYNC_STATE_CHANGED_EVENT, reloadState);
      window.removeEventListener(TODO_SYNC_SESSION_EVENT, reloadSession);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshSession]);

  const authenticate = async (mode: "login" | "register") => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const next = mode === "login"
        ? await todoSyncLogin(serverUrl, email, password)
        : await todoSyncRegister(serverUrl, email, password, inviteCode);
      setSession(next);
      setPassword("");
      signalTodoSyncSessionChanged();
    } catch (error) {
      setActionError(errorCodeOf(error));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    // Stop sync and drop local account state before any network logout call.
    saveTodoSyncEnabled(false);
    setEnabled(false);
    clearSyncBaseline();
    clearSyncPending();
    saveTodoSyncState({ ...EMPTY_SYNC_STATE });
    signalTodoSyncSessionChanged();
    try {
      await todoSyncLogout();
    } catch (error) {
      setActionError(errorCodeOf(error));
    } finally {
      setBusy(false);
      setSession(null);
      setPassword("");
      signalTodoSyncSessionChanged();
    }
  };

  const toggleEnabled = (next: boolean) => {
    if (saveTodoSyncEnabled(next)) setEnabled(next);
  };

  const visibleError = actionError ?? (state.status === "error" ? state.errorCode : null);
  const timeFormat = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });
  const statusText = state.status === "syncing"
    ? text.syncing
    : state.lastSyncedAt !== null
      ? `${text.lastSynced} ${timeFormat.format(new Date(state.lastSyncedAt))}`
      : text.neverSynced;

  return (
    <div className="todo-sync-panel">
      <SettingsGroup title={text.title}>
        {session === undefined ? (
          <SettingsRow title={text.loading} />
        ) : session === null ? (
          <>
            <p className="todo-sync-description">{text.description}</p>
            <SettingsRow title={text.serverUrl} labelFor="todo-sync-server">
              <SettingsInput
                id="todo-sync-server"
                monospace
                type="url"
                value={serverUrl}
                placeholder={text.serverUrlPlaceholder}
                aria-label={text.serverUrl}
                autoComplete="url"
                disabled={busy}
                onChange={(event) => setServerUrl(event.currentTarget.value)}
              />
            </SettingsRow>
            <SettingsRow title={text.email} labelFor="todo-sync-email">
              <SettingsInput
                id="todo-sync-email"
                type="email"
                value={email}
                aria-label={text.email}
                autoComplete="username"
                disabled={busy}
                onChange={(event) => setEmail(event.currentTarget.value)}
              />
            </SettingsRow>
            <SettingsRow title={text.password} labelFor="todo-sync-password">
              <SettingsInput
                id="todo-sync-password"
                type="password"
                value={password}
                aria-label={text.password}
                autoComplete="current-password"
                disabled={busy}
                onChange={(event) => setPassword(event.currentTarget.value)}
              />
            </SettingsRow>
            <SettingsRow title={text.inviteCode} description={text.inviteHint} labelFor="todo-sync-invite">
              <SettingsInput
                id="todo-sync-invite"
                monospace
                type="password"
                value={inviteCode}
                aria-label={text.inviteCode}
                autoComplete="off"
                disabled={busy}
                onChange={(event) => setInviteCode(event.currentTarget.value)}
              />
            </SettingsRow>
            <SettingsRow
              title={text.accountActions}
              description={busy ? text.working : undefined}
              control={
                <div className="todo-sync-actions">
                  <SettingsLinkButton onClick={() => void authenticate("login")} disabled={busy}>
                    {text.login}
                  </SettingsLinkButton>
                  <SettingsLinkButton onClick={() => void authenticate("register")} disabled={busy}>
                    {text.register}
                  </SettingsLinkButton>
                </div>
              }
            />
          </>
        ) : (
          <>
            <SettingsRow
              title={text.account}
              description={`${session.email} · ${session.serverUrl}`}
              control={
                <SettingsLinkButton onClick={() => void logout()} disabled={busy}>
                  {text.logout}
                </SettingsLinkButton>
              }
            />
            <SettingsToggleRow
              title={text.enableSync}
              description={text.enableDescription}
              checked={enabled}
              onChange={toggleEnabled}
            />
            <SettingsRow
              title={text.syncNowTitle}
              description={<span role="status">{statusText}</span>}
              control={
                <SettingsLinkButton
                  onClick={() => requestTodoSyncNow()}
                  disabled={!enabled || state.status === "syncing"}
                >
                  {text.syncNow}
                </SettingsLinkButton>
              }
            />
            {state.conflicted && state.status !== "error" ? (
              <p className="todo-sync-note" role="status">{text.conflictNotice}</p>
            ) : null}
          </>
        )}
        {visibleError ? (
          <p className="todo-sync-error" role="alert">{syncErrorText(visibleError, text)}</p>
        ) : null}
      </SettingsGroup>
    </div>
  );
}
