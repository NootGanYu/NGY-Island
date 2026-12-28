import { Store } from "lucide-react";
import { useTranslation } from "../../i18n";
import type { DianguanjiaEventLevel } from "./types";
import "./DianguanjiaAlertPopup.css";

export function dianguanjiaAlertText(count: number | null, t: ReturnType<typeof useTranslation>["dianguanjia"]) {
  return `${t.title} · ${count === null ? t.preview.sample : t.preview.alertCount(count)}`;
}

export function DianguanjiaAlertPopup({ count, level }: { count: number | null; level: DianguanjiaEventLevel }) {
  const t = useTranslation().dianguanjia;
  return (
    <span className={`dgj-alert-popup dgj-alert-popup--${level}`} role="status">
      <Store className="dgj-alert-popup__icon" size={14} strokeWidth={2} aria-hidden="true" />
      <span className="dgj-alert-popup__tag">{t.title} · </span>
      <span className="dgj-alert-popup__count">{count === null ? t.preview.sample : t.preview.alertCount(count)}</span>
    </span>
  );
}
