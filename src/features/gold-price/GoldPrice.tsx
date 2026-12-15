import { useState, useSyncExternalStore } from "react";
import { Bell, BellRing, Clock3, Coins, RefreshCw } from "lucide-react";
import { useTranslation } from "../../i18n";
import { goldFeed as feed } from "./goldFeed";
import { GoldAlertForm } from "./GoldAlertForm";
import { useGoldAlerts } from "./useGoldAlerts";
import { quoteChange, quotePosition, quoteTime } from "./quote";
import "./GoldPrice.css";

const inactive = () => () => {};

function watchVisiblePrice(notify: () => void) {
  let stop: (() => void) | undefined;
  const sync = () => {
    stop?.();
    stop = document.hidden ? undefined : feed.subscribe(notify);
    notify();
  };
  document.addEventListener("visibilitychange", sync);
  sync();
  return () => {
    document.removeEventListener("visibilitychange", sync);
    stop?.();
  };
}

function usePrice(active: boolean) {
  const t = useTranslation().goldPrice;
  const state = useSyncExternalStore(active ? watchVisiblePrice : inactive, feed.current);
  const { quote, failed, stale } = state;
  const status = !quote ? (failed ? t.unavailable : t.loading)
    : failed ? t.offline : stale ? t.delayed : "";
  const change = quote && quoteChange(quote);
  return { ...state, t, status, change };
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
  const settings = useGoldAlerts();
  const [editing, setEditing] = useState(false);
  const limits = [
    settings.upper !== null && "≥ " + settings.upper.toFixed(2),
    settings.lower !== null && "≤ " + settings.lower.toFixed(2),
  ].filter(Boolean).join(" · ");
  const summary = settings.enabled ? limits : t.alerts;
  if (editing) return (
    <section className="gold-price">
      <GoldAlertForm settings={settings} price={stale ? undefined : quote?.price} onClose={() => setEditing(false)} />
    </section>
  );
  return (
    <section className="gold-price">
      <div className="gold-price__card">
        <div className="gold-price__row">
          <span className="gold-price__instrument"><Coins size="1.2em" />Au99.99</span>
          <button type="button" className="gold-price__alerts" disabled={!active} data-enabled={settings.enabled}
            aria-label={t.alerts} title={settings.enabled ? t.alerts + " · " + limits : t.alerts}
            onClick={() => setEditing(true)}>
            {settings.enabled ? <BellRing size="1.1em" /> : <Bell size="1.1em" />}
            <span>{summary}</span>
          </button>
          <button type="button" className="gold-price__icon" title={t.refresh} aria-label={t.refresh} disabled={pending || !active}
            onClick={() => void feed.refresh()}><RefreshCw size="1.15em" /></button>
        </div>
        {quote && change && (
          <>
            <div className="gold-price__row">
              <div><strong>{quote.price.toFixed(2)}</strong> {t.unit}</div>
              <span className={"gold-price__" + change.direction}>{change.amount}　{change.percent}</span>
            </div>
            <div>
              <div className="gold-price__range">
                <span style={{ left: quotePosition(quote) + "%" }} />
              </div>
              <div className="gold-price__row">
                <span>{t.low} {quote.low.toFixed(2)}</span>
                <span>{t.previous} {quote.prevClose.toFixed(2)}</span>
                <span>{t.high} {quote.high.toFixed(2)}</span>
              </div>
            </div>
          </>
        )}
        <div className="gold-price__row gold-price__source">
          <span>{t.source}{status && <span className="gold-price__status" role="status"> · {status}</span>}</span>
          {quote && <time dateTime={new Date(quote.quotedAt).toISOString()}>{quoteTime(quote.quotedAt)} UTC+8</time>}
        </div>
      </div>
    </section>
  );
}
