import { AlertTriangle, Clock, ExternalLink, Lock, RefreshCw, ServerOff, Store, UserX, WifiOff } from "lucide-react";
import { useLocale, useTranslation } from "../../i18n";
import { isSafeHttpsUrl } from "./model.ts";
import type { DianguanjiaPanel, DianguanjiaStatus } from "./types";
import "./DianguanjiaOverview.css";

type DianguanjiaOverviewProps = {
  status: DianguanjiaStatus;
  panel: DianguanjiaPanel | null;
  expired: boolean;
  onReconnect: () => void;
  onOpenSyncSettings: () => void;
  onOpenUrl: (url: string) => void;
};

export function DianguanjiaOverview({
  status,
  panel,
  expired,
  onReconnect,
  onOpenSyncSettings,
  onOpenUrl,
}: DianguanjiaOverviewProps) {
  const t = useTranslation().dianguanjia;
  const { locale } = useLocale();

  if (status === "signed_out") {
    return (
      <div className="dgj-empty">
        <UserX className="dgj-empty__icon" size={22} strokeWidth={1.7} aria-hidden="true" />
        <div className="dgj-empty__title">{t.overview.signedOutTitle}</div>
        <p className="dgj-empty__hint">{t.overview.signedOutHint}</p>
        <button type="button" className="dgj-btn dgj-btn--primary" onClick={onOpenSyncSettings}>
          {t.overview.goSignIn}
        </button>
      </div>
    );
  }

  if (status === "forbidden") {
    return (
      <div className="dgj-empty">
        <Lock className="dgj-empty__icon" size={22} strokeWidth={1.7} aria-hidden="true" />
        <div className="dgj-empty__title">{t.overview.forbiddenTitle}</div>
        <p className="dgj-empty__hint">{t.overview.forbiddenHint}</p>
        <button type="button" className="dgj-btn" onClick={onReconnect}>
          <RefreshCw size={12} strokeWidth={2} aria-hidden="true" />
          <span>{t.overview.reconnect}</span>
        </button>
      </div>
    );
  }

  if (status === "disabled_on_server") {
    return (
      <div className="dgj-empty">
        <ServerOff className="dgj-empty__icon" size={22} strokeWidth={1.7} aria-hidden="true" />
        <div className="dgj-empty__title">{t.overview.disabledOnServerTitle}</div>
        <p className="dgj-empty__hint">{t.overview.disabledOnServerHint}</p>
        <button type="button" className="dgj-btn" onClick={onReconnect}>
          <RefreshCw size={12} strokeWidth={2} aria-hidden="true" />
          <span>{t.overview.reconnect}</span>
        </button>
      </div>
    );
  }

  if (!panel && status === "connecting") {
    return (
      <div className="dgj-empty">
        <div className="dgj-skeleton dgj-skeleton--headline" aria-hidden="true" />
        <div className="dgj-skeleton dgj-skeleton--grid" aria-hidden="true" />
        <div className="dgj-empty__hint">{t.overview.loadingTitle}</div>
      </div>
    );
  }

  if (!panel && (status === "reconnecting" || status === "error")) {
    return (
      <div className="dgj-empty">
        <WifiOff className="dgj-empty__icon" size={22} strokeWidth={1.7} aria-hidden="true" />
        <div className="dgj-empty__title">{t.overview.reconnectingTitle}</div>
        <p className="dgj-empty__hint">{t.overview.reconnectingHint}</p>
        <button type="button" className="dgj-btn dgj-btn--primary" onClick={onReconnect}>
          <RefreshCw size={12} strokeWidth={2} aria-hidden="true" />
          <span>{t.overview.reconnect}</span>
        </button>
      </div>
    );
  }

  if (!panel) {
    return (
      <div className="dgj-empty">
        <Store className="dgj-empty__icon" size={22} strokeWidth={1.7} aria-hidden="true" />
        <div className="dgj-empty__title">{t.overview.emptyTitle}</div>
        <p className="dgj-empty__hint">{t.overview.emptyHint}</p>
      </div>
    );
  }

  const timeText = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(panel.updatedAt));

  return (
    <div className={`dgj-overview${expired ? " dgj-overview--expired" : ""}`}>
      {(status === "reconnecting" || status === "error") && (
        <div className="dgj-banner dgj-banner--warn" role="status">
          <WifiOff size={13} strokeWidth={1.9} aria-hidden="true" />
          <span className="dgj-banner__text">{t.overview.reconnectingHint}</span>
          <button type="button" className="dgj-banner__action" onClick={onReconnect}>
            {t.overview.reconnect}
          </button>
        </div>
      )}
      {expired && (
        <div className="dgj-banner dgj-banner--stale" role="status">
          <Clock size={13} strokeWidth={1.9} aria-hidden="true" />
          <span className="dgj-banner__text">{t.overview.expiredBanner}</span>
        </div>
      )}

      <div className={`dgj-hero dgj-hero--${panel.tone}`}>
        <div className="dgj-hero__top">
          <div className="dgj-hero__headline">{panel.headline}</div>
          <span className="dgj-hero__time">{t.overview.updatedAt(timeText)}</span>
        </div>
        {panel.subtitle && <div className="dgj-hero__subtitle">{panel.subtitle}</div>}
      </div>

      {panel.metrics.length > 0 && (
        <div className="dgj-metrics">
          {panel.metrics.map((metric, index) => (
            <div key={`${metric.label}-${index}`} className={`dgj-metric dgj-tone--${metric.tone ?? "normal"}`}>
              <span className="dgj-metric__label">{metric.label}</span>
              <span className="dgj-metric__value">{metric.value}</span>
              {metric.delta && <span className="dgj-metric__delta">{metric.delta}</span>}
            </div>
          ))}
        </div>
      )}

      {panel.rows.length > 0 && (
        <div className="dgj-rows">
          {panel.rows.map((row) => {
            const safeUrl = isSafeHttpsUrl(row.url) ? row.url : null;
            const toneClass = `dgj-row dgj-tone--${row.tone ?? "normal"}`;
            const body = (
              <>
                <div className="dgj-row__main">
                  <div className="dgj-row__title-line">
                    {row.tone === "danger" && (
                      <AlertTriangle className="dgj-row__alert-icon" size={12} strokeWidth={2} aria-hidden="true" />
                    )}
                    <span className="dgj-row__title">{row.title}</span>
                  </div>
                  {row.detail && <div className="dgj-row__detail">{row.detail}</div>}
                </div>
                <div className="dgj-row__meta">
                  {row.badge && <span className={`dgj-badge dgj-badge--${row.tone ?? "normal"}`}>{row.badge}</span>}
                  {row.value && <span className="dgj-row__value">{row.value}</span>}
                  {safeUrl && <ExternalLink className="dgj-row__link-icon" size={12} strokeWidth={1.9} aria-hidden="true" />}
                </div>
              </>
            );
            return safeUrl ? (
              <button
                key={row.id}
                type="button"
                className={`${toneClass} dgj-row--clickable`}
                aria-label={`${row.title} · ${t.overview.openLink}`}
                onClick={() => onOpenUrl(safeUrl)}
              >
                {body}
              </button>
            ) : (
              <div key={row.id} className={toneClass}>
                {body}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
