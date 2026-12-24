import { IslandHoverCard, type HoverCardLine } from "../../components/IslandHoverCard";
import type { ManualQuotaSummary } from "./manualQuota";
import { AgentProviderMark } from "./AgentProviderMark";
import type { AgentProvider } from "./api";
import type { CSSProperties } from "react";

/** Two separate arcs: the short window above the app, the weekly window below it. Hovering
    anywhere on the ring shows both. With `onClick`, the ring is an action (e.g. re-login) and
    the hover target points at it. */
export function QuotaRings({ outer, inner, size = 24, provider, hints, manual, onClick }: {
  outer: number | null;
  inner: number | null;
  size?: number;
  provider?: AgentProvider;
  hints?: readonly [string, string];
  manual?: ManualQuotaSummary;
  onClick?: () => void;
}) {
  // A balance has no separate windows, so both arcs carry the same line: say it once.
  const lines: HoverCardLine[] = [...new Set(hints)].map((text) => ({ text }));
  if (manual) lines.push(...manual.lines);
  const label = lines.map((line) => line.note ? `${line.text} · ${line.note}` : line.text).join(", ");
  return <span className="quota-rings" style={{ "--quota-size": `${size}px` } as CSSProperties}>
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <Arc path="M 2.34 9.41 A 10 10 0 0 1 21.66 9.41" left={outer} />
      <Arc path="M 2.34 14.59 A 10 10 0 0 0 21.66 14.59" left={inner} />
    </svg>
    {provider && <span className="quota-rings__logo" aria-hidden="true"><AgentProviderMark provider={provider} size={size * 13.5 / 22} /></span>}
    {manual && <span aria-hidden="true" className={`quota-rings__badge${manual.expired ? " quota-rings__badge--due" : ""}`}>{manual.count}</span>}
    {lines.length > 0 && <IslandHoverCard lines={lines} placement="right" compact scrollable={!!manual} delayMs={0}
      alignTo=".quota-rings" anchorClassName="quota-rings__hover">
      <button type="button" className={`quota-rings__target${onClick ? " quota-rings__target--action" : ""}`}
        aria-label={manual ? `${manual.label}, ${label}` : label} onClick={onClick} />
    </IslandHoverCard>}
  </span>;
}

function Arc({ path, left }: { path: string; left: number | null }) {
  const shown = left === null ? 100 : left <= 0 ? 0 : Math.min(100, Math.max(left, 3));
  return (
    <>
      <path className="quota-rings__track" d={path} />
      {shown > 0 && (
        <path className={`quota-rings__fill${left === null ? " quota-rings__fill--unknown" : ""}`} d={path} pathLength={100}
          strokeDasharray={shown >= 100 ? undefined : `${shown} 100`} />
      )}
    </>
  );
}
