import { useEffect, useState } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import type { SettingsTodoSyncText } from "../../i18n/sections/settings/todoSync";
import {
  loadSyncConflicts,
  resolveSyncConflict,
  TODO_SYNC_CONFLICTS_CHANGED_EVENT,
  TODO_SYNC_CONFLICTS_KEY,
  type SyncConflictEntity,
  type SyncFieldConflict,
} from "../todo-sync";

type Props = {
  accountKey: string;
  text: SettingsTodoSyncText;
};

function entityLabel(entity: SyncConflictEntity, text: SettingsTodoSyncText) {
  switch (entity) {
    case "ledgerRecord":
      return text.conflictEntityLedger;
    case "todo":
      return text.conflictEntityTodo;
    case "scheduledTodo":
      return text.conflictEntityScheduled;
    case "project":
      return text.conflictEntityProject;
    case "projectItem":
      return text.conflictEntityProjectItem;
  }
}

function formatValue(value: unknown, emptyText: string) {
  if (value === undefined || value === null || value === "") return emptyText;
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number" || typeof value === "string") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function SyncConflictsSection({ accountKey, text }: Props) {
  const [conflicts, setConflicts] = useState<SyncFieldConflict[]>(() => loadSyncConflicts(accountKey));

  useEffect(() => {
    const reload = () => setConflicts(loadSyncConflicts(accountKey));
    reload();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === TODO_SYNC_CONFLICTS_KEY) reload();
    };
    window.addEventListener(TODO_SYNC_CONFLICTS_CHANGED_EVENT, reload);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(TODO_SYNC_CONFLICTS_CHANGED_EVENT, reload);
      window.removeEventListener("storage", onStorage);
    };
  }, [accountKey]);

  if (conflicts.length === 0) return null;

  const handleResolve = (conflict: SyncFieldConflict, choice: "local" | "remote") => {
    resolveSyncConflict(accountKey, conflict, choice);
    setConflicts(loadSyncConflicts(accountKey));
  };

  return (
    <SettingsGroup title={`${text.conflictsTitle} (${conflicts.length})`}>
      <p className="todo-sync-description">{text.conflictsHint}</p>
      <div className="todo-sync-conflicts">
        {conflicts.map((conflict) => (
          <div className="todo-sync-conflict-card" key={conflict.id}>
            <div className="todo-sync-conflict-head">
              <span className="todo-sync-conflict-badge">
                {entityLabel(conflict.entity, text)}
              </span>
              <span className="todo-sync-conflict-label">{conflict.label}</span>
              <code className="todo-sync-conflict-field">{conflict.field}</code>
            </div>
            <div className="todo-sync-conflict-values">
              <div>
                <span className="todo-sync-conflict-key">{text.conflictLocalLabel}</span>
                <span className="todo-sync-conflict-val">
                  {formatValue(conflict.localValue, text.conflictEmptyValue)}
                </span>
              </div>
              <div>
                <span className="todo-sync-conflict-key">{text.conflictCloudLabel}</span>
                <span className="todo-sync-conflict-val">
                  {formatValue(conflict.remoteValue, text.conflictEmptyValue)}
                </span>
              </div>
            </div>
            <div className="todo-sync-actions">
              <SettingsLinkButton onClick={() => handleResolve(conflict, "local")}>
                {text.conflictKeepLocal}
              </SettingsLinkButton>
              <SettingsLinkButton onClick={() => handleResolve(conflict, "remote")}>
                {text.conflictKeepCloud}
              </SettingsLinkButton>
            </div>
          </div>
        ))}
      </div>
    </SettingsGroup>
  );
}
