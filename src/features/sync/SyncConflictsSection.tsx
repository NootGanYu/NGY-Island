import { useEffect, useState } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import type { SettingsTodoSyncText } from "../../i18n/sections/settings/todoSync";
import { useTranslation } from "../../i18n";
import { withPluginDataLock } from "../../lib/pluginDataLock";
import { resetInputValue } from "../agent-status";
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

function entityLabel(entity: Exclude<SyncConflictEntity, "manualReset">, text: SettingsTodoSyncText) {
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
  const { tools, quotaRings } = useTranslation().settings.agent;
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

  const handleResolve = async (conflict: SyncFieldConflict, choice: "local" | "remote") => {
    if (conflict.entity === "manualReset" && choice === "local") {
      await withPluginDataLock(() => {
        const pending = loadSyncConflicts(accountKey).find((item) =>
          item.id === conflict.id && item.detectedAt === conflict.detectedAt);
        return pending && resolveSyncConflict(accountKey, pending, choice);
      }).catch(() => false);
    } else {
      resolveSyncConflict(accountKey, conflict, choice);
    }
    setConflicts(loadSyncConflicts(accountKey));
  };

  const manualFields: Record<string, string> = {
    alias: tools.manual.alias, resetsAt: tools.manual.time, note: tools.manual.note,
  };
  const display = (conflict: SyncFieldConflict, value: unknown) =>
    conflict.entity === "manualReset" && conflict.field === "resetsAt" && typeof value === "number"
      ? resetInputValue(value) : formatValue(value, text.conflictEmptyValue);

  return (
    <SettingsGroup title={`${text.conflictsTitle} (${conflicts.length})`}>
      <p className="todo-sync-description">{text.conflictsHint}</p>
      <div className="todo-sync-conflicts">
        {conflicts.map((conflict) => (
          <div className="todo-sync-conflict-card" key={conflict.id}>
            <div className="todo-sync-conflict-head">
              <span className="todo-sync-conflict-badge">
                {conflict.entity === "manualReset"
                  ? (conflict.source ? quotaRings.sources[conflict.source] : tools.manual.title)
                  : entityLabel(conflict.entity, text)}
              </span>
              <span className="todo-sync-conflict-label">{conflict.label}</span>
              <code className="todo-sync-conflict-field">
                {conflict.entity === "manualReset" ? manualFields[conflict.field] : conflict.field}
              </code>
            </div>
            <div className="todo-sync-conflict-values">
              <div>
                <span className="todo-sync-conflict-key">{text.conflictLocalLabel}</span>
                <span className="todo-sync-conflict-val">
                  {display(conflict, conflict.localValue)}
                </span>
              </div>
              <div>
                <span className="todo-sync-conflict-key">{text.conflictCloudLabel}</span>
                <span className="todo-sync-conflict-val">
                  {display(conflict, conflict.remoteValue)}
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
