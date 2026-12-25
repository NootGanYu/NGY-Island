/**
 * 桌面展开态单条待办的手机提醒状态判定（Ticket 13）：
 * - 仅将 clientType === "android-app" 且未撤销的安装实例视为可响铃手机（小程序不计入）
 * - 仅匹配当前 todoId 与当前 reminderVersion 的有效回执可判定为已安排
 * - 改期或取消后手机尚未确认新版时，明确标示旧计划仍可能响的风险
 */

export type MobileDeviceInstance = {
  installId: string;
  clientType: "android-app" | "wechat-mini" | string;
  deviceLabel: string;
  active: boolean;
  lastSyncAt: number | null;
  permissionState: string;
  revokedAt: number | null;
};

export type SharedReminderPlanSnapshot = {
  todoId: string;
  remindAt: number | null;
  reminderVersion: number;
  completed: boolean;
  deleted: boolean;
};

export type DeviceReminderReceipt = {
  installId: string;
  todoId: string;
  confirmedVersion: number;
  status: "registered" | "cancelled" | "restricted" | "failed" | string;
  reason?: string | null;
  confirmedAt: number;
};

export type DeviceReminderBadgeKind =
  | "cancelled"
  | "fired"
  | "missed"
  | "scheduled"
  | "pending_sync"
  | "reschedule_pending"
  | "cancel_pending"
  | "restricted"
  | "disconnected";

export type DeviceReminderStatusView = {
  installId: string | null;
  deviceLabel: string;
  kind: DeviceReminderBadgeKind;
  prominent: boolean;
  oldPlanMayStillRing: boolean;
  lastConfirmedAt: number | null;
  reason: string | null;
};

export function evaluateTodoDeviceStatuses(
  plan: SharedReminderPlanSnapshot,
  devices: readonly MobileDeviceInstance[],
  receipts: readonly DeviceReminderReceipt[],
): DeviceReminderStatusView[] {
  const activeApps = devices.filter(
    (d) => d.clientType === "android-app" && d.active && d.revokedAt === null,
  );
  if (activeApps.length === 0) {
    return [
      {
        installId: null,
        deviceLabel: "",
        kind: "disconnected",
        prominent: false,
        oldPlanMayStillRing: false,
        lastConfirmedAt: null,
        reason: null,
      },
    ];
  }

  return activeApps.map((device) => {
    const receipt = receipts.find(
      (r) => r.installId === device.installId && r.todoId === plan.todoId,
    );
    const label = device.deviceLabel || device.installId.slice(0, 8);
    const isCancelledOrDone = plan.deleted || plan.completed || plan.remindAt === null;

    if (device.permissionState !== "ok" && device.permissionState !== "unknown" && !isCancelledOrDone) {
      return {
        installId: device.installId,
        deviceLabel: label,
        kind: "restricted",
        prominent: true,
        oldPlanMayStillRing: false,
        lastConfirmedAt: receipt?.confirmedAt ?? null,
        reason: device.permissionState,
      };
    }

    if (receipt && receipt.status === "restricted" && !isCancelledOrDone) {
      return {
        installId: device.installId,
        deviceLabel: label,
        kind: "restricted",
        prominent: true,
        oldPlanMayStillRing: false,
        lastConfirmedAt: receipt.confirmedAt,
        reason: receipt.reason ?? "permission_restricted",
      };
    }

    if (isCancelledOrDone) {
      if (receipt && receipt.confirmedVersion === plan.reminderVersion && receipt.status === "cancelled") {
        return {
          installId: device.installId,
          deviceLabel: label,
          kind: "cancelled",
          prominent: false,
          oldPlanMayStillRing: false,
          lastConfirmedAt: receipt.confirmedAt,
          reason: null,
        };
      }
      if (receipt && receipt.status === "registered") {
        return {
          installId: device.installId,
          deviceLabel: label,
          kind: "cancel_pending",
          prominent: true,
          oldPlanMayStillRing: true,
          lastConfirmedAt: receipt.confirmedAt,
          reason: "old_plan_may_still_ring",
        };
      }
      return {
        installId: device.installId,
        deviceLabel: label,
        kind: "pending_sync",
        prominent: false,
        oldPlanMayStillRing: false,
        lastConfirmedAt: receipt?.confirmedAt ?? null,
        reason: null,
      };
    }

    if (receipt && receipt.confirmedVersion === plan.reminderVersion &&
      (receipt.status === "fired" || receipt.status === "missed" || receipt.status === "registered")) {
      return {
        installId: device.installId,
        deviceLabel: label,
        kind: receipt.status === "registered" ? "scheduled" : receipt.status,
        prominent: receipt.status === "missed",
        oldPlanMayStillRing: false,
        lastConfirmedAt: receipt.confirmedAt,
        reason: null,
      };
    }

    if (receipt && receipt.confirmedVersion < plan.reminderVersion && receipt.status === "registered") {
      return {
        installId: device.installId,
        deviceLabel: label,
        kind: "reschedule_pending",
        prominent: true,
        oldPlanMayStillRing: true,
        lastConfirmedAt: receipt.confirmedAt,
        reason: "old_plan_may_still_ring",
      };
    }

    return {
      installId: device.installId,
      deviceLabel: label,
      kind: "pending_sync",
      prominent: true,
      oldPlanMayStillRing: false,
      lastConfirmedAt: receipt?.confirmedAt ?? null,
      reason: null,
    };
  });
}

export function permissionLabelKey(state: string) {
  switch (state.toLowerCase()) {
    case "ok": return "ok";
    case "unknown": return "unknown";
    case "local_switch_off": return "local_switch_off";
    case "notification_permission_denied": return "notification_permission_denied";
    case "channel_disabled": return "channel_disabled";
    case "exact_alarm_denied": return "exact_alarm_denied";
    case "schedule_failed": return "schedule_failed";
    default: return "restricted";
  }
}

export function registrationTotals(
  device: MobileDeviceInstance,
  plans: readonly SharedReminderPlanSnapshot[],
  receipts: readonly DeviceReminderReceipt[],
  now: number,
) {
  const byTodo = new Map(receipts.filter(r => r.installId === device.installId).map(r => [r.todoId, r]));
  let scheduled = 0;
  let total = 0;
  for (const plan of plans) {
    if (plan.completed || plan.deleted || plan.remindAt === null || plan.remindAt <= now) continue;
    total++;
    const receipt = byTodo.get(plan.todoId);
    if (device.active && !device.revokedAt && device.permissionState === "ok" &&
        receipt?.status === "registered" && receipt.confirmedVersion === plan.reminderVersion) scheduled++;
  }
  return { scheduled, total };
}
