import {
  evaluateTodoDeviceStatuses,
  type DeviceReminderBadgeKind,
  type DeviceReminderReceipt,
  type MobileDeviceInstance,
  type SharedReminderPlanSnapshot,
} from "./reminderDeviceStatus";

type Props = {
  plan: SharedReminderPlanSnapshot;
  devices: readonly MobileDeviceInstance[];
  receipts: readonly DeviceReminderReceipt[];
};

const LABEL_BY_KIND: Record<DeviceReminderBadgeKind, string> = {
  scheduled: "手机已安排",
  pending_sync: "待手机同步",
  reschedule_pending: "改期待确认（旧计划可能仍响）",
  cancel_pending: "取消待确认（旧计划可能仍响）",
  restricted: "手机提醒受限",
  disconnected: "未连接手机提醒",
};

/**
 * 桌面端展开态按设备显示手机提醒登记状态（Ticket 13）。
 * 折叠灵动岛不挂载此组件，保持默认展示形态不变。
 */
export function ReminderDeviceStatusBadge({ plan, devices, receipts }: Props) {
  const rows = evaluateTodoDeviceStatuses(plan, devices, receipts);
  if (rows.length === 0) return null;

  return (
    <div className="todo-reminder-device-status" aria-label="手机提醒状态">
      {rows.map((row) => (
        <span
          key={row.installId ?? "disconnected"}
          className={`todo-reminder-device-chip todo-reminder-device-chip--${row.kind}`}
          data-prominent={row.prominent ? "true" : "false"}
          title={row.reason ?? LABEL_BY_KIND[row.kind]}
        >
          {row.deviceLabel ? `${row.deviceLabel}：${LABEL_BY_KIND[row.kind]}` : LABEL_BY_KIND[row.kind]}
        </span>
      ))}
    </div>
  );
}
