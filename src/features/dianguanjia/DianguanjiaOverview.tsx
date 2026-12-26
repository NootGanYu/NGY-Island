import { AlertTriangle, Clock, ExternalLink, Lock, RefreshCw, ServerOff, Store, UserX, WifiOff } from "lucide-react";
import { useTranslation } from "../../i18n";
import { isSafeHttpsUrl, type DianguanjiaDisplayStatus } from "./model.ts";
import type { DianguanjiaPanel } from "./types";
import "./DianguanjiaOverview.css";

type DianguanjiaOverviewProps = {
  status: DianguanjiaDisplayStatus;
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

  if (status === "signed_out" || status === "credential_required") {
    const paused = status === "credential_required";
    const Icon = paused ? Lock : UserX;
    return (
      <div className="dgj-empty">
        <Icon className="dgj-empty__icon" size={22} strokeWidth={1.7} aria-hidden="true" />
        <div className="dgj-empty__title">{paused ? t.status.credentialRequired : t.overview.signedOutTitle}</div>
        <p className="dgj-empty__hint">{paused ? t.overview.credentialHint : t.overview.signedOutHint}</p>
        <button type="button" className="dgj-btn dgj-btn--primary" onClick={onOpenSyncSettings}>
          {paused ? t.settings.openSyncSettings : t.overview.goSignIn}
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
        {status === "reconnecting" && <p className="dgj-empty__hint">{t.overview.reconnectingHint}</p>}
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

  return (
    <div className={`dgj-overview dgj-overview--${panel.tone}${expired ? " dgj-overview--expired" : ""}`}>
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

      <div className="dgj-summary">
        <span className="dgj-summary__headline">{panel.headline}</span>
        {panel.subtitle && <span className="dgj-summary__subtitle">{panel.subtitle}</span>}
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
                    <span className="dgj-row__title" title={row.title}>{row.title}</span>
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
