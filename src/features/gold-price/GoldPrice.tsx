import { useState, useSyncExternalStore } from "react";
import { Bell, BellRing, Clock3, Coins, RefreshCw } from "lucide-react";
import { useTranslation } from "../../i18n";
import { goldFeed as feed } from "./goldFeed";
import { goldTrendFeed as trendFeed } from "./goldTrendFeed";
import { GoldAlertForm } from "./GoldAlertForm";
import { GoldTrendChart } from "./GoldTrendChart";
import { useGoldAlerts } from "./useGoldAlerts";
import { quoteChange, quotePosition, quoteRangeModel, quoteTime } from "./quote";
import "./GoldPrice.css";

const inactive = () => () => {};

function watchVisible(subscribe: (notify: () => void) => () => void) {
  return (notify: () => void) => {
    let stop: (() => void) | undefined;
    const sync = () => {
      stop?.();
      stop = document.hidden ? undefined : subscribe(notify);
      notify();
    };
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      document.removeEventListener("visibilitychange", sync);
      stop?.();
    };
  };
}

const watchVisiblePrice = watchVisible(feed.subscribe);
const watchVisibleTrend = watchVisible(trendFeed.subscribe);

function usePrice(active: boolean) {
  const t = useTranslation().goldPrice;
  const state = useSyncExternalStore(active ? watchVisiblePrice : inactive, feed.current);
  const { quote, failed, stale } = state;
  const status = !quote ? (failed ? t.unavailable : t.loading)
    : failed ? t.offline : stale ? t.delayed : "";
  const change = quote && quoteChange(quote);
  return { ...state, t, status, change };
}

function useTrend(active: boolean) {
  return useSyncExternalStore(active ? watchVisibleTrend : inactive, trendFeed.current);
}

function formatGap(gap: number) {
  return (gap > 0 ? "+" : "") + gap.toFixed(2);
}

export function CollapsedGoldPrice({ active, onOpen }: { active: boolean; onOpen: () => void }) {
  const { t, quote, stale, change, status } = usePrice(active);
  const title = ["Au99.99", quote && quote.price.toFixed(2), quote && t.unit, change?.percent,
    status, quote && quoteTime(quote.quotedAt), t.source].filter(Boolean).join(" ");
  return (
    <button type="button" className="gold-price-bar" onClick={onOpen} title={title} aria-label={title}>
      {stale ? <Clock3 size="1em" /> : <Coins size="1em" />}
      {quote ? "¥" + quote.price.toFixed(2) : "—"}
      {change && !stale && change.direction !== "flat" && (
        <span className={"gold-price__" + change.direction}>{change.direction === "up" ? "↑" : "↓"}</span>
      )}
    </button>
  );
}

export function GoldPricePanel({ active }: { active: boolean }) {
  return <PriceCard key={active ? "open" : "closed"} active={active} />;
}

function PriceCard({ active }: { active: boolean }) {
  const { quote, change, t, status, pending, stale } = usePrice(active);
  const trendState = useTrend(active);
  const settings = useGoldAlerts();
  const [editing, setEditing] = useState(false);
  const limits = [
    settings.upper !== null && "≥ " + settings.upper.toFixed(2),
    settings.lower !== null && "≤ " + settings.lower.toFixed(2),
  ].filter(Boolean).join(" · ");
  const range = quote ? quoteRangeModel(quote, settings) : null;
  const anyHit = Boolean(range && (range.lowerHit || range.upperHit));

  if (editing) return (
    <section className="gold-price">
      <GoldAlertForm settings={settings} price={stale ? undefined : quote?.price} onClose={() => setEditing(false)} />
    </section>
  );

  return (
    <section className="gold-price">
      <div className="gold-price__card">
        <div className="gold-price__row gold-price__header">
          <span className="gold-price__instrument"><Coins size="1.2em" />Au99.99</span>
          <button
            type="button"
            className="gold-price__alerts"
            disabled={!active}
            data-enabled={settings.enabled}
            aria-label={settings.enabled ? t.alerts + " · " + limits : t.alerts}
            title={settings.enabled ? t.alerts + " · " + limits : t.alerts}
            onClick={() => setEditing(true)}
          >
            {settings.enabled ? <BellRing size="1.1em" /> : <Bell size="1.1em" />}
            <span>{settings.enabled ? t.alertsActive : t.alerts}</span>
          </button>
          <button
            type="button"
            className="gold-price__icon"
            title={t.refresh}
            aria-label={t.refresh}
            disabled={(pending && trendState.pending) || !active}
            onClick={() => {
              void feed.refresh();
              void trendFeed.refresh();
            }}
          >
            <RefreshCw size="1.15em" />
          </button>
        </div>

        {quote && change && range && (
          <>
            <div className="gold-price__row">
              <div><strong>{quote.price.toFixed(2)}</strong> {t.unit}</div>
              <span className={"gold-price__" + change.direction}>{change.amount}　{change.percent}</span>
            </div>

            <div className="gold-price__range-block">
              {range.hasAnyAlert && (
                <div className="gold-price__ends">
                  <span className="gold-price__end">
                    {range.lower !== null && range.lowerGap !== null ? (
                      <>
                        <span className={"gold-price__badge " + (range.lowerHit ? "gold-price__badge--hit" : "gold-price__badge--lower")}>
                          ≤ {range.lower.toFixed(2)}
                        </span>
                        <span className={"gold-price__dist" + (range.lowerHit ? " gold-price__dist--hit" : "")}>
                          {range.lowerHit ? t.reached : t.distance(formatGap(range.lowerGap))}
                        </span>
                      </>
                    ) : (
                      <span className="gold-price__dist">{t.low} {quote.low.toFixed(2)}</span>
                    )}
                  </span>
                  <span className="gold-price__end gold-price__end--right">
                    {range.upper !== null && range.upperGap !== null ? (
                      <>
                        <span className={"gold-price__dist" + (range.upperHit ? " gold-price__dist--hit" : "")}>
                          {range.upperHit ? t.reached : t.distance(formatGap(range.upperGap))}
                        </span>
                        <span className={"gold-price__badge " + (range.upperHit ? "gold-price__badge--hit" : "gold-price__badge--upper")}>
                          ≥ {range.upper.toFixed(2)}
                        </span>
                      </>
                    ) : (
                      <span className="gold-price__dist">{t.high} {quote.high.toFixed(2)}</span>
                    )}
                  </span>
                </div>
              )}

              <div className="gold-price__range" data-alerts={range.hasAnyAlert || undefined}>
                {range.hasAnyAlert ? (
                  <>
                    {range.lowerPct !== null && !range.lowerHit && (
                      <span
                        className="gold-price__range-gap gold-price__range-gap--lower"
                        style={{ left: range.lowerPct + "%", width: Math.max(0, range.pricePct - range.lowerPct) + "%" }}
                      />
                    )}
                    {range.upperPct !== null && !range.upperHit && (
                      <span
                        className="gold-price__range-gap gold-price__range-gap--upper"
                        style={{ left: range.pricePct + "%", width: Math.max(0, range.upperPct - range.pricePct) + "%" }}
                      />
                    )}
                    <span
                      className="gold-price__range-day"
                      style={{ left: range.dayLeftPct + "%", width: range.dayWidthPct + "%" }}
                    />
                    {range.prevPct !== null && (
                      <span className="gold-price__range-prev" style={{ left: range.prevPct + "%" }} title={t.previous} />
                    )}
                    {range.lowerPct !== null && (
                      <span
                        className={"gold-price__range-pin gold-price__range-pin--lower" + (range.lowerHit ? " gold-price__range-pin--hit" : "")}
                        style={{ left: range.lowerPct + "%" }}
                      />
                    )}
                    {range.upperPct !== null && (
                      <span
                        className={"gold-price__range-pin gold-price__range-pin--upper" + (range.upperHit ? " gold-price__range-pin--hit" : "")}
                        style={{ left: range.upperPct + "%" }}
                      />
                    )}
                    <span
                      className={"gold-price__range-dot" + (anyHit ? " gold-price__range-dot--hit" : "")}
                      style={{ left: range.pricePct + "%" }}
                    />
                  </>
                ) : (
                  <span className="gold-price__range-dot" style={{ left: quotePosition(quote) + "%" }} />
                )}
              </div>

              <div className="gold-price__row gold-price__stats">
                <span>{t.low} {quote.low.toFixed(2)}</span>
                <span>{t.previous} {quote.prevClose.toFixed(2)}</span>
                <span>{t.high} {quote.high.toFixed(2)}</span>
              </div>
            </div>
          </>
        )}

        <GoldTrendChart
          trend={trendState.trend}
          quote={quote}
          alerts={settings}
          pending={trendState.pending}
          failed={trendState.failed}
          active={active}
          onRetry={() => void trendFeed.refresh()}
        />

        <div className="gold-price__row gold-price__source">
          <span>
            {t.source}
            {trendState.trend && ` · ${t.intraday} ${t.trendSource}`}
            {status && <span className="gold-price__status" role="status"> · {status}</span>}
          </span>
          {quote && <time dateTime={new Date(quote.quotedAt).toISOString()}>{quoteTime(quote.quotedAt)} UTC+8</time>}
        </div>
      </div>
    </section>
  );
}
