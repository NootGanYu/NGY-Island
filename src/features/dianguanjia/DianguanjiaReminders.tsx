import { useMemo, useState } from "react";
import { BellOff, Check, CheckCheck, ExternalLink } from "lucide-react";
import { useTranslation } from "../../i18n";
import { filterDianguanjiaEvents, isSafeHttpsUrl } from "./model.ts";
import type { DianguanjiaEvent, DianguanjiaNotifyFilter } from "./types";
import "./DianguanjiaReminders.css";

type DianguanjiaRemindersProps = {
  events: readonly DianguanjiaEvent[];
  readIds: readonly string[];
  unreadCount: number;
  now: number;
  onMarkRead: (eventId: string) => void;
  onMarkAllRead: () => void;
  onOpenUrl: (url: string) => void;
};

function formatRelativeTime(
  occurredAt: number,
  now: number,
  copy: ReturnType<typeof useTranslation>["dianguanjia"]["reminders"],
): string {
  const diffMin = Math.max(0, Math.floor((now - occurredAt) / 60_000));
  if (diffMin < 1) return copy.justNow;
  if (diffMin < 60) return copy.minutesAgo(diffMin);
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return copy.hoursAgo(diffHour);
  return copy.daysAgo(Math.floor(diffHour / 24));
}

export function DianguanjiaReminders({
  events,
  readIds,
  unreadCount,
  now,
  onMarkRead,
  onMarkAllRead,
  onOpenUrl,
}: DianguanjiaRemindersProps) {
  const t = useTranslation().dianguanjia.reminders;
  const [filter, setFilter] = useState<DianguanjiaNotifyFilter>("all");
  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const visible = useMemo(() => filterDianguanjiaEvents(events, filter), [events, filter]);

  return (
    <div className="dgj-reminders">
      <div className="dgj-reminders__toolbar">
        <div className="dgj-filter-pills" role="tablist" aria-label={t.filterAll}>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "all"}
            className={`dgj-filter-pill${filter === "all" ? " dgj-filter-pill--active" : ""}`}
            onClick={() => setFilter("all")}
          >
            {t.filterAll}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "important"}
            className={`dgj-filter-pill${filter === "important" ? " dgj-filter-pill--active" : ""}`}
            onClick={() => setFilter("important")}
          >
            {t.filterImportant}
          </button>
        </div>
        <button
          type="button"
          className="dgj-text-btn"
          disabled={unreadCount === 0}
          onClick={onMarkAllRead}
        >
          <CheckCheck size={13} strokeWidth={1.9} aria-hidden="true" />
          <span>{t.markAllRead}</span>
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="dgj-empty">
          <BellOff className="dgj-empty__icon" size={20} strokeWidth={1.7} aria-hidden="true" />
          <div className="dgj-empty__title">{t.emptyTitle}</div>
          <p className="dgj-empty__hint">{t.emptyHint}</p>
        </div>
      ) : (
        <div className="dgj-event-list">
          {visible.map((event) => {
            const isRead = readSet.has(event.eventId);
            const safeUrl = isSafeHttpsUrl(event.url) ? event.url : null;
            return (
              <article
                key={event.eventId}
                className={`dgj-event dgj-event--${event.level}${isRead ? " dgj-event--read" : ""}`}
              >
                <span className="dgj-event__bar" aria-hidden="true" />
                <div className="dgj-event__content">
                  <div className="dgj-event__meta">
                    <span className={`dgj-level dgj-level--${event.level}`}>{t.levels[event.level]}</span>
                    <span className="dgj-event__category">{event.category}</span>
                    <span className="dgj-event__time">{formatRelativeTime(event.occurredAt, now, t)}</span>
                  </div>
                  <div className="dgj-event__title">{event.title}</div>
                  {event.body && <div className="dgj-event__body">{event.body}</div>}
                  <div className="dgj-event__actions">
                    {safeUrl && (
                      <button
                        type="button"
                        className="dgj-event__action"
                        onClick={() => {
                          if (!isRead) onMarkRead(event.eventId);
                          onOpenUrl(safeUrl);
                        }}
                      >
                        <ExternalLink size={12} strokeWidth={1.9} aria-hidden="true" />
                        <span>{t.openDetail}</span>
                      </button>
                    )}
                    {!isRead ? (
                      <button
                        type="button"
                        className="dgj-event__action"
                        onClick={() => onMarkRead(event.eventId)}
                      >
                        <Check size={12} strokeWidth={2} aria-hidden="true" />
                        <span>{t.markRead}</span>
                      </button>
                    ) : (
                      <span className="dgj-event__read-tag">{t.read}</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
