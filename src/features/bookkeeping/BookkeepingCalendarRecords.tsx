import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { formatCents, localTimeLabel } from "./model.ts";
import type { BookkeepingRecord } from "./types.ts";
import { deleteBookkeepingRecord } from "./useBookkeeping.ts";

type Props = {
  records: readonly BookkeepingRecord[];
  onEdit: (record: BookkeepingRecord) => void;
};

export function BookkeepingCalendarRecords({ records, onEdit }: Props) {
  const t = useTranslation().bookkeeping;
  const [pending, setPending] = useState<BookkeepingRecord | null>(null);
  const [failed, setFailed] = useState(false);

  async function confirmDelete(record: BookkeepingRecord) {
    const result = await deleteBookkeepingRecord(record);
    if (result.ok) setPending(null);
    setFailed(!result.ok);
  }

  return (
    <ul className="bookkeeping-calendar__records">
      {records.map((record) => {
        const confirming = pending === record;
        const time = localTimeLabel(record.occurredAt);
        const amount = (record.kind === "expense" ? "-" : "+") + formatCents(record.amountCents);
        return (
          <li
            key={record.id}
            onKeyDown={(event) => {
              if (confirming && event.key === "Escape") {
                event.stopPropagation();
                setPending(null);
              }
            }}
          >
            <div className="bookkeeping-calendar__line">
              <span title={record.category}>{record.category}</span>
              <strong className={record.kind === "income" ? "bookkeeping-calendar__income" : undefined}>
                {amount}
              </strong>
            </div>
            <div className="bookkeeping-calendar__note">
              <div
                className="bookkeeping-calendar__actions"
                role="group"
                aria-label={[time, record.category, amount, record.note].join(" ")}
                data-confirming={confirming || undefined}
              >
                {confirming ? (
                  <>
                    <button type="button" className="bookkeeping-calendar__confirm" onClick={() => confirmDelete(record)}>
                      {t.confirmDelete}
                    </button>
                    <button key="cancel" type="button" autoFocus onClick={() => setPending(null)}>{t.settings.cancel}</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="bookkeeping-calendar__edit" aria-label={t.settings.edit}
                      title={t.settings.edit} onClick={() => onEdit(record)}>
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                    <button type="button" className="bookkeeping-calendar__delete" aria-label={t.settings.delete}
                      title={t.settings.delete} onClick={() => { setFailed(false); setPending(record); }}>
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
              <time>{time}</time>{record.note}
            </div>
            {confirming && failed && <p className="bookkeeping-panel__error" role="alert">{t.errors.saveFailed}</p>}
          </li>
        );
      })}
    </ul>
  );
}
