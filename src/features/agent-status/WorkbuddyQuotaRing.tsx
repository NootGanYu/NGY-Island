import { useLocale, useTranslation } from "../../i18n";
import type { WorkbuddyUsage } from "./api";
import type { ManualQuotaSummary } from "./manualQuota";
import { QuotaRings } from "./QuotaRings";

export function WorkbuddyQuotaRing({ usage, now, manual, onClick }: { usage: WorkbuddyUsage; now: number; manual?: ManualQuotaSummary; onClick?: () => void }) {
  const text = useTranslation().agent.usage;
  const { locale } = useLocale();
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const remaining = format.format(usage.remaining);
  const total = format.format(usage.total);
  const left = usage.total > 0 ? Math.min(100, 100 * (usage.remaining / usage.total)) : null;
  const minutes = Math.max(0, Math.floor((now - usage.updatedAt) / 60_000));
  const details = [text.workbuddy.balance(remaining, total), ...(left === null ? [] : [text.workbuddy.percent(Math.round(left))])];
  const updated = text.updated(text.updatedAgo(minutes), text.workbuddy.source);
  return (
      <span className="agent-quota__agent agent-quota__agent--workbuddy" role="group"
        aria-label={[text.workbuddy.label, ...details, updated].join(" · ")}>
        <QuotaRings outer={left} inner={left} provider="workbuddy" manual={manual} hints={[text.workbuddy.credits(remaining), text.workbuddy.credits(remaining)]} onClick={onClick} />
      </span>
  );
}
