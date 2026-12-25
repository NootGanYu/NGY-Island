import { useContext, useState } from "react";
import { useTranslation } from "../../i18n";
import { evaluateTodoDeviceStatuses, permissionLabelKey } from "./reminderDeviceStatus";
import { PhoneReminders } from "./usePhoneReminders";
import "./ReminderDeviceStatusBadge.css";

type Props = {
  todo: { id: string; completed?: boolean; remindAt?: number; date?: string; kind?: string };
};

export function ReminderDeviceStatusBadge({ todo }: Props) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const { snapshot: data, edit } = useContext(PhoneReminders);
  const cloud = data?.plans.find(p => p.todoId === todo.id);
  const editable = edit && !todo.completed && !todo.kind;
  const empty = !todo.remindAt && !cloud;
  if (!editable && empty) return null;
  const when = todo.remindAt ?? null;
  const done = todo.completed ?? false;
  const saved = cloud && !cloud.deleted && cloud.completed === done && cloud.remindAt === when;
  const labels = t.notebook.phoneStatus;
  const rows = data && !empty ? evaluateTodoDeviceStatuses({
    todoId: todo.id, completed: done, deleted: false, remindAt: when,
    reminderVersion: saved ? cloud.reminderVersion : (cloud?.reminderVersion ?? 0) + 1,
  }, data.devices, data.receipts) : [];
  const title = rows.map(r => [
    r.deviceLabel, labels[r.kind], r.reason && !r.oldPlanMayStillRing ? labels[permissionLabelKey(r.reason)] : null,
    r.lastConfirmedAt && labels.confirmed + " " + new Date(r.lastConfirmedAt).toLocaleString(t.localeTag),
  ].filter(Boolean).join(" · ")).join("\n");
  const summary = rows.find(r => r.prominent) ?? rows[0];
  const date = when === null ? null : new Date(when);
  const time = date ? [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, "0")).join(":") : "";
  return <span className="todo-phone-meta" data-empty={empty}>
    {editable ? <input type="time" aria-label={t.notebook.reminderTime}
      value={time} onChange={event => edit(todo.id, event.currentTarget.value, todo.date)} />
      : date && <time dateTime={date.toISOString()}>
        {date.toLocaleTimeString(t.localeTag, {hour:"2-digit", minute:"2-digit"})}
      </time>}
    {summary && <button type="button" className="todo-phone-status" data-warning={summary.prominent}
      aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}>
      {saved ? labels.saved : labels.saving} · {labels[summary.kind]}
      {open && <span>{title}</span>}
    </button>}
  </span>;
}
