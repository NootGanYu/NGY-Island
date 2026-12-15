import { useEffect, useEffectEvent, useState } from "react";
import { BellRing, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import reminderSound from "../../assets/sounds/thumb-piano/idle.wav";
import { priceBand, type GoldBand } from "../../features/gold-price/alerts";
import { goldFeed } from "../../features/gold-price/goldFeed";
import { loadGoldAlerts, setGoldBand } from "../../features/gold-price/storage";
import { useGoldAlerts } from "../../features/gold-price/useGoldAlerts";
import { holdIsland } from "./islandHold";
import { isIslandVisible } from "./api";
import "./IslandGoldAlerts.css";

type Notice = { side: NonNullable<GoldBand>; price: number; target: number };
type Props = { quiet: boolean; expanded: boolean; onOpen: () => void };

export function IslandGoldAlerts({ quiet, expanded, onOpen }: Props) {
  const settings = useGoldAlerts();
  const t = useTranslation().goldPrice;
  const [notice, setNotice] = useState<Notice | null>(null);
  const show = useEffectEvent((next: Notice) => {
    if (quiet || !settings.enabled) return;
    if (!expanded) onOpen();
    setNotice(next);
  });

  // A saved alert keeps the shared feed alive even while its page and bar are both hidden.
  useEffect(() => {
    if (!settings.enabled) return;
    let disposed = false;
    const evaluate = () => {
      const { pending, failed, quote } = goldFeed.current();
      if (pending || failed || !quote || loadGoldAlerts() !== settings) return;
      const side = priceBand(settings, quote, Date.now());
      if (side === undefined) return;
      if (side === null) { setGoldBand(null); return; }
      if (quiet || (document.hidden && !settings.sound)) return;
      if (!setGoldBand(side)) return;
      if (settings.sound) {
        const audio = new Audio(reminderSound);
        audio.volume = 0.7;
        void audio.play().catch((error: unknown) => console.error("Gold alert sound failed", error));
      }
      const target = settings[side];
      if (!settings.popup || target === null || document.hidden) return;
      void isIslandVisible().then((visible) => {
        if (visible && !disposed) show({ side, price: quote.price, target });
      }).catch((error: unknown) => console.error("Gold alert visibility failed", error));
    };
    const stop = goldFeed.subscribe(evaluate);
    evaluate();
    document.addEventListener("visibilitychange", evaluate);
    return () => {
      disposed = true;
      stop();
      document.removeEventListener("visibilitychange", evaluate);
    };
  }, [settings, quiet]);

  useEffect(() => {
    if (!notice) return;
    if (!expanded || quiet || !settings.enabled || !settings.popup) {
      setNotice(null);
      return;
    }
    const release = holdIsland("gold_price_alert");
    const timer = window.setTimeout(() => setNotice(null), 8_000);
    return () => { window.clearTimeout(timer); release(); };
  }, [notice, expanded, quiet, settings.enabled, settings.popup]);

  if (!notice || !expanded || quiet) return null;
  return (
    <div className="gold-price-notice" role="alert">
      <BellRing size={16} />
      <span>Au99.99 · {t[notice.side]} {notice.target.toFixed(2)} · {t.current} {notice.price.toFixed(2)} {t.unit}</span>
      <button type="button" aria-label={t.dismiss} title={t.dismiss} onClick={() => setNotice(null)}>
        <X size={15} />
      </button>
    </div>
  );
}
