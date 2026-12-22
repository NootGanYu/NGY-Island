import { Store } from "lucide-react";
import { useTranslation } from "../../i18n";
import { collapsedDianguanjiaText } from "./model.ts";
import type { DianguanjiaPanel, DianguanjiaStatus } from "./types";
import "./CollapsedDianguanjia.css";

type CollapsedDianguanjiaProps = {
  installed: boolean;
  status: DianguanjiaStatus;
  panel: DianguanjiaPanel | null;
  hidden: boolean;
  onOpen: () => void;
};

/** Collapsed-bar short summary slot driven by `panel.collapsedText`. Hidden when empty or signed out. */
export function CollapsedDianguanjia({
  installed,
  status,
  panel,
  hidden,
  onOpen,
}: CollapsedDianguanjiaProps) {
  const t = useTranslation().dianguanjia;
  const text = collapsedDianguanjiaText(installed, status, panel, hidden);
  if (!text) return null;
  const tone = panel?.tone ?? "normal";
  const label = t.collapsed.label(text);
  return (
    <button
      className={`dgj-collapsed dgj-collapsed--${tone}`}
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      <Store className="dgj-collapsed__icon" size={12} strokeWidth={2} aria-hidden="true" />
      <span className="dgj-collapsed__text">{text}</span>
    </button>
  );
}
