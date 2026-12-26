import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsChoice } from "../../components/settings/SettingsChoice";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { useTranslation } from "../../i18n";
import { displayStatus, type DianguanjiaDisplayStatus } from "./model.ts";
import { useDianguanjia } from "./useDianguanjia";
import type { DianguanjiaNotifyFilter } from "./types";
import "./DianguanjiaSettings.css";

const CONTRACT_SAMPLE = `# 1. Push reminder event (loopback HTTP, blocked on public Nginx)
POST http://127.0.0.1:18091/internal/dianguanjia/v1/events
Authorization: Bearer <NGY_SYNC_DGJ_PUSH_TOKEN>
{
  "channel": "owner@example.com",
  "eventId": "evt_20261222_009",
  "groupKey": "cpc:shop-02",
  "level": "warning",
  "category": "cpc",
  "title": "Store CPC balance low",
  "body": "Balance is below threshold.",
  "occurredAt": 1797953600000,
  "url": "https://example.com/merchant/cpc?shop=02"
}

# 2. Replace status panel snapshot (with optional TTL)
PUT http://127.0.0.1:18091/internal/dianguanjia/v1/panel
Authorization: Bearer <NGY_SYNC_DGJ_PUSH_TOKEN>
{
  "channel": "owner@example.com",
  "collapsedText": "3 alerts",
  "headline": "3 stores need attention",
  "tone": "warning",
  "updatedAt": 1797953600000,
  "ttlSeconds": 300,
  "metrics": [],
  "rows": []
}

# 3. Resolve reminders (by eventId or groupKey)
POST http://127.0.0.1:18091/internal/dianguanjia/v1/events/resolve
{ "channel": "owner@example.com", "groupKey": "cpc:shop-02" }

# 4. Desktop SSE subscription (HTTPS + shared email session)
GET <serverUrl>/api/v1/dianguanjia/stream?since=<cursor>`;

function statusLabel(
  status: DianguanjiaDisplayStatus,
  copy: ReturnType<typeof useTranslation>["dianguanjia"]["status"],
): string {
  switch (status) {
    case "connected":
      return copy.live;
    case "connecting":
      return copy.connecting;
    case "reconnecting":
      return copy.reconnecting;
    case "signed_out":
      return copy.signedOut;
    case "credential_required":
      return copy.credentialRequired;
    case "forbidden":
      return copy.forbidden;
    case "disabled_on_server":
      return copy.disabledOnServer;
    case "error":
      return copy.error;
    default:
      return copy.disabled;
  }
}

/** Settings → Features → Dianguanjia standalone settings page. */
export function DianguanjiaSettings({
  showInCollapsed,
  onShowInCollapsedChange,
  onOpenSyncSettings,
}: {
  showInCollapsed: boolean;
  onShowInCollapsedChange: (show: boolean) => void;
  onOpenSyncSettings: () => void;
}) {
  const t = useTranslation().dianguanjia;
  const { snapshot, settings, reconnect, setNotifyFilter } = useDianguanjia();
  const [copied, setCopied] = useState(false);

  const copyContract = () => {
    void navigator.clipboard?.writeText(CONTRACT_SAMPLE).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  };

  const status = displayStatus(snapshot);
  const accountDescription = snapshot.email
    ? `${snapshot.email}${snapshot.serverUrl ? ` · ${snapshot.serverUrl}` : ""}`
    : status === "credential_required" ? t.overview.credentialHint : t.settings.accountSignedOut;

  return (
    <div className="dgj-settings">
      <SettingsGroup title={t.settings.accountGroup} footer={t.settings.accountDescription}>
        <SettingsRow
          title={t.settings.accountTitle}
          description={accountDescription}
          control={
            <SettingsLinkButton onClick={onOpenSyncSettings}>
              {t.settings.openSyncSettings}
            </SettingsLinkButton>
          }
        />
        <SettingsRow
          title={t.settings.connectionTitle}
          description={statusLabel(status, t.status)}
          control={
            <SettingsLinkButton disabled={status === "credential_required"} onClick={() => void reconnect()}>
              {t.settings.reconnect}
            </SettingsLinkButton>
          }
        />
      </SettingsGroup>

      <SettingsGroup title={t.settings.displayGroup}>
        <SettingsToggleRow
          title={t.settings.collapsedHintTitle}
          description={t.settings.collapsedHintDescription}
          checked={showInCollapsed}
          onChange={onShowInCollapsedChange}
        />
        <SettingsRow
          title={t.settings.notifyFilterTitle}
          description={t.settings.notifyFilterDescription}
          control={
            <SettingsChoice<DianguanjiaNotifyFilter>
              ariaLabel={t.settings.notifyFilterTitle}
              value={settings.notifyFilter}
              options={[
                { value: "all", label: t.settings.notifyAll },
                { value: "important", label: t.settings.notifyImportant },
              ]}
              onChange={setNotifyFilter}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup
        title={t.settings.contractGroup}
        footer={t.settings.contractHint}
        action={
          <SettingsLinkButton onClick={copyContract}>
            <span className="dgj-settings__copy">
              {copied ? <Check size={12} strokeWidth={2} aria-hidden="true" /> : <Copy size={12} strokeWidth={2} aria-hidden="true" />}
              <span>{copied ? t.settings.copied : t.settings.copyContract}</span>
            </span>
          </SettingsLinkButton>
        }
      >
        <pre className="dgj-settings__code"><code>{CONTRACT_SAMPLE}</code></pre>
      </SettingsGroup>
    </div>
  );
}
