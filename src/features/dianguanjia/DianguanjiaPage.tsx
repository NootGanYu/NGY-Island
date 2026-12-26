import { useLocale, useTranslation } from "../../i18n";
import { DianguanjiaOverview } from "./DianguanjiaOverview";
import { DianguanjiaReminders } from "./DianguanjiaReminders";
import { displayStatus, type DianguanjiaDisplayStatus } from "./model.ts";
import type { DianguanjiaController } from "./useDianguanjia";
import type { DianguanjiaSubTab } from "./types";
import "./DianguanjiaPage.css";

type DianguanjiaPageProps = {
  controller: DianguanjiaController;
  subTab: DianguanjiaSubTab;
  onSubTabChange: (tab: DianguanjiaSubTab) => void;
  onOpenSyncSettings: () => void;
};

function statusBadgeInfo(
  status: DianguanjiaDisplayStatus,
  expired: boolean,
  copy: ReturnType<typeof useTranslation>["dianguanjia"]["status"],
): { label: string; tone: "live" | "warn" | "danger" | "muted" } {
  if (status === "connected" && expired) return { label: copy.expired, tone: "warn" };
  switch (status) {
    case "connected":
      return { label: copy.live, tone: "live" };
    case "connecting":
      return { label: copy.connecting, tone: "muted" };
    case "reconnecting":
      return { label: copy.reconnecting, tone: "warn" };
    case "signed_out":
      return { label: copy.signedOut, tone: "muted" };
    case "credential_required":
      return { label: copy.credentialRequired, tone: "warn" };
    case "forbidden":
      return { label: copy.forbidden, tone: "danger" };
    case "disabled_on_server":
      return { label: copy.disabledOnServer, tone: "warn" };
    case "error":
      return { label: copy.error, tone: "danger" };
    default:
      return { label: copy.disabled, tone: "muted" };
  }
}

/** Expanded island page for Dianguanjia with segmented `Overview` / `Reminders` tabs. */
export function DianguanjiaPage({
  controller,
  subTab,
  onSubTabChange,
  onOpenSyncSettings,
}: DianguanjiaPageProps) {
  const t = useTranslation().dianguanjia;
  const { locale } = useLocale();
  const { snapshot, readIds, unreadCount, expired, now, reconnect, openUrl, markRead, markAllRead } = controller;
  const status = displayStatus(snapshot);
  const badge = statusBadgeInfo(status, expired, t.status);
  const updatedAt = subTab === "overview" && snapshot.panel ? new Date(snapshot.panel.updatedAt) : null;

  return (
    <section className="dgj-page" aria-label={t.title}>
      <header className="dgj-page__header">
        <div className="dgj-page__connection">
          <span className={`dgj-status dgj-status--${badge.tone}`}>
            <span className="dgj-status__dot" aria-hidden="true" />
            <span>{badge.label}</span>
          </span>
          {updatedAt && Number.isFinite(updatedAt.getTime()) && (
            <time className="dgj-page__updated" dateTime={updatedAt.toISOString()}>
              {t.overview.updatedAt(updatedAt.toLocaleTimeString(locale, {
                hour: "2-digit", minute: "2-digit", second: "2-digit",
              }))}
            </time>
          )}
        </div>

        <div className="dgj-segmented" role="tablist" aria-label={t.title}>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "overview"}
            className={`dgj-segmented__tab${subTab === "overview" ? " dgj-segmented__tab--active" : ""}`}
            onClick={() => onSubTabChange("overview")}
          >
            {t.tabs.overview}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "reminders"}
            className={`dgj-segmented__tab${subTab === "reminders" ? " dgj-segmented__tab--active" : ""}`}
            onClick={() => onSubTabChange("reminders")}
          >
            <span>{t.tabs.reminders}</span>
            {unreadCount > 0 && (
              <span className="dgj-segmented__badge">{unreadCount > 99 ? "99+" : unreadCount}</span>
            )}
          </button>
        </div>
      </header>

      <div className="dgj-page__body">
        {subTab === "overview" ? (
          <DianguanjiaOverview
            status={status}
            panel={snapshot.panel}
            expired={expired}
            onReconnect={() => void reconnect()}
            onOpenSyncSettings={onOpenSyncSettings}
            onOpenUrl={(url) => void openUrl(url)}
          />
        ) : (
          <DianguanjiaReminders
            events={snapshot.events}
            readIds={readIds}
            unreadCount={unreadCount}
            now={now}
            onMarkRead={markRead}
            onMarkAllRead={markAllRead}
            onOpenUrl={(url) => void openUrl(url)}
          />
        )}
      </div>
    </section>
  );
}
