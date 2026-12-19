import { useTranslation } from "../../i18n";
import { formatCents, summarizeTodayAndMonth } from "./model.ts";
import { useBookkeeping } from "./useBookkeeping.ts";
import "./CollapsedBookkeeping.css";

/** Today's total expense shown on the collapsed island; clicks open the Bookkeeping page. */
export function CollapsedBookkeeping({ onOpen }: { onOpen: () => void }) {
  const t = useTranslation().bookkeeping;
  const { installed, state, now } = useBookkeeping();
  if (!installed || !state.showInCollapsed) return null;
  const { todayExpenseCents } = summarizeTodayAndMonth(state.records, now);
  const amount = formatCents(todayExpenseCents);
  const label = t.collapsedLabel(amount);
  return (
    <button
      className="bookkeeping__collapsed"
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      {amount}
    </button>
  );
}
