import { useState } from "react";
import { Bell, Monitor, Volume2, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { alertError, thresholdValue, type GoldAlerts } from "./alerts";
import { saveGoldAlerts } from "./storage";
import "./GoldAlertForm.css";

type Props = { settings: GoldAlerts; price?: number; onClose: () => void };

export function GoldAlertForm({ settings, price, onClose }: Props) {
  const t = useTranslation().goldPrice;
  const [upper, setUpper] = useState(settings.upper?.toFixed(2) ?? "");
  const [lower, setLower] = useState(settings.lower?.toFixed(2) ?? "");
  const [popup, setPopup] = useState(settings.popup);
  const [sound, setSound] = useState(settings.sound);
  const [error, setError] = useState("");
  const save = (next: GoldAlerts) => {
    const invalid = alertError(next);
    if (invalid) setError(t[invalid]);
    else if (!saveGoldAlerts(next)) setError(t.saveFailed);
    else onClose();
  };

  return (
    <form className="gold-price__card gold-alert-form" onSubmit={(event) => {
      event.preventDefault();
      save({ upper: thresholdValue(upper), lower: thresholdValue(lower), popup, sound, enabled: true });
    }} onChange={() => setError("")} onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); }
    }}>
      <div className="gold-price__row">
        <span className="gold-price__instrument"><Bell size="1.1em" />{t.alerts}</span>
        {price !== undefined && <span>{t.current} {price.toFixed(2)} {t.unit}</span>}
        <button type="button" className="gold-price__icon" title={t.cancel} aria-label={t.cancel} onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="gold-alert-form__prices">
        {(["upper", "lower"] as const).map((side) => (
          <label key={side}>
            <span className={side === "upper" ? "gold-price__up" : "gold-price__down"}>
              {side === "upper" ? "↑ " : "↓ "}{t[side]}
            </span>
            <input name={side} type="text" inputMode="decimal" autoComplete="off" placeholder={t.optional}
              aria-label={t[side]} value={side === "upper" ? upper : lower}
              onChange={(event) => (side === "upper" ? setUpper : setLower)(event.target.value)} />
            <span>{t.unit}</span>
          </label>
        ))}
      </div>
      <div className="gold-alert-form__modes" role="group" aria-label={t.channels}>
        {t.channels}
        <label><input type="checkbox" name="popup" checked={popup} onChange={(event) => setPopup(event.target.checked)} />
          <Monitor size="1.1em" />{t.popup}</label>
        <label><input type="checkbox" name="sound" checked={sound} onChange={(event) => setSound(event.target.checked)} />
          <Volume2 size="1.1em" />{t.sound}</label>
      </div>
      <div className="gold-alert-form__footer">
        {error ? <span role="alert">{error}</span> : <span>{t.hint}</span>}
        {settings.enabled && <button type="button" onClick={() => save({ ...settings, enabled: false })}>{t.pause}</button>}
        <button type="submit">{settings.enabled ? t.save : t.enable}</button>
      </div>
    </form>
  );
}
