import { Store } from "lucide-react";
import { useTranslation } from "../../i18n";
import "./CollapsedDianguanjia.css";

type CollapsedDianguanjiaProps = {
  count: number;
  danger: boolean;
  onOpen: () => void;
};

export function CollapsedDianguanjia({ count, danger, onOpen }: CollapsedDianguanjiaProps) {
  const t = useTranslation().dianguanjia;
  if (count <= 0) return null;
  const label = t.collapsed.label(count);
  return (
    <button
      className={`dgj-collapsed dgj-collapsed--${danger ? "danger" : "warning"}`}
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      <Store className="dgj-collapsed__icon" size={12} strokeWidth={2} aria-hidden="true" />
      <span>{count > 99 ? "99+" : count}</span>
    </button>
  );
}
