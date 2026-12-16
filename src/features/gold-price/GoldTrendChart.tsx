import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "../../i18n";
import type { GoldAlertBounds, GoldQuote } from "./quote";
import { quoteChange } from "./quote";
import type { GoldTrend, GoldTrendPoint } from "./api";
import { formatTrendTime, mergeTrendWithQuote, sameTradingSession } from "./trend";
import "./GoldTrendChart.css";

const WIDTH = 320;
const HEIGHT = 74;
const PAD_X = 3;
const PAD_Y = 6;
const TIP_EDGE = 4;

type Props = {
  trend: GoldTrend | null;
  quote: GoldQuote | null;
  alerts: GoldAlertBounds;
  pending: boolean;
  failed: boolean;
  active: boolean;
  onRetry: () => void;
};

type PlotPoint = GoldTrendPoint & { x: number; y: number };

function GoldTrendTip({ point, time, price, percent, direction }: {
  point: PlotPoint;
  time: string;
  price: string;
  percent: string;
  direction: "up" | "down" | "flat";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);

  useLayoutEffect(() => {
    const tip = ref.current;
    const plot = tip?.offsetParent;
    if (!tip || !(plot instanceof HTMLElement)) return;
    const room = plot.clientWidth;
    const width = tip.offsetWidth;
    setLeft(Math.min(Math.max(point.x / WIDTH * room - width / 2, TIP_EDGE), Math.max(TIP_EDGE, room - width - TIP_EDGE)));
  }, [point.x, time, price, percent]);

  return (
    <div
      ref={ref}
      className="gold-trend__tip"
      data-below={point.y < HEIGHT / 2 || undefined}
      aria-hidden="true"
      style={{ insetInlineStart: left ?? TIP_EDGE, visibility: left === null ? "hidden" : undefined }}
    >
      <span className="gold-trend__tip-time">{time}</span>
      <strong>{price}</strong>
      <span className={"gold-price__" + direction}>{percent}</span>
    </div>
  );
}

export function GoldTrendChart({ trend, quote, alerts, pending, failed, active, onRetry }: Props) {
  const t = useTranslation().goldPrice;
  const gradientId = useId();
  const [selection, setSelection] = useState<{ index: number; keyboard: boolean } | null>(null);

  const quoteMatchesTrend = Boolean(
    quote && trend && trend.points.length > 0 && sameTradingSession(trend.points[trend.points.length - 1].at, quote.quotedAt),
  );
  const prevClose = quoteMatchesTrend && quote
    ? quote.prevClose
    : trend?.prevClose ?? quote?.prevClose ?? null;

  const plot = useMemo(() => {
    if (!trend || prevClose === null) return null;
    const points = mergeTrendWithQuote(trend, quote);
    if (points.length < 2) return null;

    let baseMin = prevClose;
    let baseMax = prevClose;
    for (const point of points) {
      if (point.price < baseMin) baseMin = point.price;
      if (point.price > baseMax) baseMax = point.price;
    }

    // Only show alert reference lines within reasonable proximity of the session range,
    // and always expand both Y bounds so rendered lines never overflow outside the SVG.
    const daySpan = Math.max(baseMax - baseMin, prevClose * 0.004);
    const nearMin = baseMin - daySpan * 0.65;
    const nearMax = baseMax + daySpan * 0.65;
    const inView = (value: number | null) => value !== null && value >= nearMin && value <= nearMax;
    const showLower = alerts.enabled && inView(alerts.lower);
    const showUpper = alerts.enabled && inView(alerts.upper);

    let yMin = baseMin;
    let yMax = baseMax;
    if (showLower && alerts.lower !== null) {
      yMin = Math.min(yMin, alerts.lower);
      yMax = Math.max(yMax, alerts.lower);
    }
    if (showUpper && alerts.upper !== null) {
      yMin = Math.min(yMin, alerts.upper);
      yMax = Math.max(yMax, alerts.upper);
    }

    const pad = Math.max((yMax - yMin) * 0.1, 0.25);
    yMin -= pad;
    yMax += pad;
    const span = yMax - yMin;

    const mapX = (index: number) => PAD_X + (index / (points.length - 1)) * (WIDTH - PAD_X * 2);
    const mapY = (value: number) => PAD_Y + (1 - (value - yMin) / span) * (HEIGHT - PAD_Y * 2);

    const coords: PlotPoint[] = points.map((point, index) => ({
      ...point,
      x: mapX(index),
      y: mapY(point.price),
    }));
    const line = coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
    const end = coords[coords.length - 1];
    const area = `${line} ${end.x.toFixed(1)},${HEIGHT - PAD_Y} ${coords[0].x.toFixed(1)},${HEIGHT - PAD_Y}`;

    return {
      coords,
      end,
      mid: coords[Math.floor(coords.length / 2)],
      line,
      area,
      yMin,
      yMid: (yMax + yMin) / 2,
      yMax,
      prevY: mapY(prevClose),
      upperY: showUpper && alerts.upper !== null ? mapY(alerts.upper) : null,
      lowerY: showLower && alerts.lower !== null ? mapY(alerts.lower) : null,
      overall: quoteChange({ price: end.price, prevClose }),
    };
  }, [trend, quote, prevClose, alerts.enabled, alerts.lower, alerts.upper]);

  if (!plot || prevClose === null) {
    return (
      <div className="gold-trend">
        <div className="gold-trend__head">
          <span>{t.intraday}</span>
          {prevClose !== null && <span>{t.previous} {prevClose.toFixed(2)}</span>}
        </div>
        <div className="gold-trend__fallback" role="status">
          <span>{pending && !failed ? t.trendLoading : t.trendUnavailable}</span>
          {(!pending || failed) && (
            <button type="button" className="gold-trend__retry" disabled={pending || !active} onClick={onRetry}>
              {t.retry}
            </button>
          )}
        </div>
      </div>
    );
  }

  const { coords, end, mid, line, area, yMin, yMid, yMax, prevY, upperY, lowerY, overall } = plot;
  const selectedIndex = selection && selection.index < coords.length ? selection.index : -1;
  const selected = selectedIndex >= 0 ? coords[selectedIndex] : null;
  const selectedChange = selected ? quoteChange({ price: selected.price, prevClose }) : null;
  const selectedTime = selected ? formatTrendTime(selected.at) : "";
  const selectedAnnouncement = selected && selectedChange
    ? `${selectedTime} ${selected.price.toFixed(2)} ${selectedChange.percent}`
    : null;

  const inspectPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const index = Math.round(ratio * (coords.length - 1));
    if (selection?.index !== index || selection.keyboard) {
      setSelection({ index, keyboard: false });
    }
  };

  const inspectKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && selected) {
      event.stopPropagation();
      setSelection(null);
      return;
    }
    let step = 0;
    if (event.key === "ArrowLeft") step = -1;
    else if (event.key === "ArrowRight") step = 1;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const base = selectedIndex < 0 ? coords.length - 1 : selectedIndex;
    const next = Math.min(coords.length - 1, Math.max(0, base + step));
    setSelection({ index: next, keyboard: true });
  };

  return (
    <div className="gold-trend" data-direction={overall.direction}>
      <div className="gold-trend__head">
        <span>{t.intraday}</span>
        <span className="gold-trend__head-meta">
          <span>{t.previous} {prevClose.toFixed(2)}</span>
          {failed && (
            <button type="button" className="gold-trend__retry" disabled={pending || !active} onClick={onRetry}>
              {t.retry}
            </button>
          )}
        </span>
      </div>
      <div className="gold-trend__grid">
        <div className="gold-trend__yaxis" aria-hidden="true">
          <span>{yMax.toFixed(1)}</span>
          <span>{yMid.toFixed(1)}</span>
          <span>{yMin.toFixed(1)}</span>
        </div>
        <div
          className="gold-trend__inspect"
          tabIndex={0}
          role="group"
          aria-label={t.trendInspect}
          onPointerMove={inspectPointer}
          onPointerDown={inspectPointer}
          onPointerLeave={() => { if (!selection?.keyboard) setSelection(null); }}
          onPointerCancel={() => setSelection(null)}
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) {
              setSelection({ index: coords.length - 1, keyboard: true });
            }
          }}
          onBlur={() => setSelection(null)}
          onKeyDown={inspectKeys}
        >
          <svg
            className="gold-trend__svg"
            role="img"
            aria-label={`${t.intraday} ${coords[0].price.toFixed(2)}–${end.price.toFixed(2)}`}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" className="gold-trend__grad-top" />
                <stop offset="100%" className="gold-trend__grad-bottom" />
              </linearGradient>
            </defs>
            <line className="gold-trend__guide" x1="0" x2={WIDTH} y1={PAD_Y} y2={PAD_Y} />
            <line className="gold-trend__guide" x1="0" x2={WIDTH} y1={HEIGHT - PAD_Y} y2={HEIGHT - PAD_Y} />
            <line className="gold-trend__prev" x1="0" x2={WIDTH} y1={prevY} y2={prevY} />
            {upperY !== null && (
              <line className="gold-trend__alert gold-trend__alert--upper" x1="0" x2={WIDTH} y1={upperY} y2={upperY} />
            )}
            {lowerY !== null && (
              <line className="gold-trend__alert gold-trend__alert--lower" x1="0" x2={WIDTH} y1={lowerY} y2={lowerY} />
            )}
            <polygon points={area} fill={`url(#${gradientId})`} />
            <polyline className="gold-trend__line" points={line} vectorEffect="non-scaling-stroke" />
            {!failed && <circle className="gold-trend__pulse" cx={end.x} cy={end.y} r="3" />}
            <circle className="gold-trend__dot" cx={end.x} cy={end.y} r="2.8" />
            {selected && (
              <g aria-hidden="true">
                <line className="gold-trend__cursor" x1={selected.x} x2={selected.x} y1={PAD_Y} y2={HEIGHT - PAD_Y} />
                <circle className="gold-trend__selected" cx={selected.x} cy={selected.y} r="3.8" />
              </g>
            )}
          </svg>
          {selected && selectedChange && (
            <GoldTrendTip
              point={selected}
              time={selectedTime}
              price={selected.price.toFixed(2)}
              percent={selectedChange.percent}
              direction={selectedChange.direction}
            />
          )}
          <span className="gold-trend__announcement" aria-live="polite">
            {selection?.keyboard ? selectedAnnouncement : null}
          </span>
        </div>
        <div className="gold-trend__xaxis" aria-hidden="true">
          <span>{formatTrendTime(coords[0].at)}</span>
          {mid && coords.length > 4 && <span>{formatTrendTime(mid.at)}</span>}
          <span>{formatTrendTime(end.at)}</span>
        </div>
      </div>
    </div>
  );
}
