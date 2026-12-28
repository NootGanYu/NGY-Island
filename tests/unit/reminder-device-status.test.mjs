import test from "node:test";
import assert from "node:assert/strict";
import { evaluateTodoDeviceStatuses, permissionLabelKey, registrationTotals } from "../../src/features/todos/reminderDeviceStatus.ts";

test("excludes wechat-mini and revoked apps from ringable phone statuses", () => {
  const result = evaluateTodoDeviceStatuses(
    { todoId: "t1", remindAt: 1798074000000, reminderVersion: 1, completed: false, deleted: false },
    [
      { installId: "wx-1", clientType: "wechat-mini", deviceLabel: "小程序", active: true, lastSyncAt: 100, permissionState: "ok", revokedAt: null },
      { installId: "app-revoked", clientType: "android-app", deviceLabel: "旧手机", active: false, lastSyncAt: 100, permissionState: "ok", revokedAt: 200 },
    ],
    [
      { installId: "app-revoked", todoId: "t1", confirmedVersion: 1, status: "registered", confirmedAt: 150 },
    ],
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, "disconnected");
});

test("distinguishes scheduled, reschedule_pending, cancel_pending and restricted states", () => {
  const devices = [
    { installId: "mi14", clientType: "android-app", deviceLabel: "Xiaomi 14", active: true, lastSyncAt: 1000, permissionState: "ok", revokedAt: null },
  ];

  // Exact version match -> scheduled (weak/non-prominent)
  const scheduled = evaluateTodoDeviceStatuses(
    { todoId: "t1", remindAt: 1798074000000, reminderVersion: 2, completed: false, deleted: false },
    devices,
    [{ installId: "mi14", todoId: "t1", confirmedVersion: 2, status: "registered", confirmedAt: 900 }],
  );
  assert.equal(scheduled[0].kind, "scheduled");
  assert.equal(scheduled[0].prominent, false);
  assert.equal(scheduled[0].oldPlanMayStillRing, false);

  // Stale v1 receipt when cloud is v2 -> reschedule_pending + oldPlanMayStillRing
  const reschedule = evaluateTodoDeviceStatuses(
    { todoId: "t1", remindAt: 1798077600000, reminderVersion: 2, completed: false, deleted: false },
    devices,
    [{ installId: "mi14", todoId: "t1", confirmedVersion: 1, status: "registered", confirmedAt: 800 }],
  );
  assert.equal(reschedule[0].kind, "reschedule_pending");
  assert.equal(reschedule[0].prominent, true);
  assert.equal(reschedule[0].oldPlanMayStillRing, true);

  // Cloud cancelled while phone still confirmed v2 -> cancel_pending + oldPlanMayStillRing
  const cancel = evaluateTodoDeviceStatuses(
    { todoId: "t1", remindAt: null, reminderVersion: 3, completed: false, deleted: false },
    devices,
    [{ installId: "mi14", todoId: "t1", confirmedVersion: 2, status: "registered", confirmedAt: 900 }],
  );
  assert.equal(cancel[0].kind, "cancel_pending");
  assert.equal(cancel[0].prominent, true);
  assert.equal(cancel[0].oldPlanMayStillRing, true);

  // Device permission restricted -> restricted
  const restricted = evaluateTodoDeviceStatuses(
    { todoId: "t1", remindAt: 1798077600000, reminderVersion: 2, completed: false, deleted: false },
    [{ ...devices[0], permissionState: "exact_alarm_denied" }],
    [],
  );
  assert.equal(restricted[0].kind, "restricted");
  assert.equal(restricted[0].prominent, true);
  assert.equal(restricted[0].reason, "exact_alarm_denied");
});
test("a confirmed cancellation never looks like an armed phone", () => {
  const [row] = evaluateTodoDeviceStatuses(
    { todoId: "a", completed: true, deleted: false, remindAt: 50, reminderVersion: 2 },
    [{ installId: "p", clientType: "android-app", active: true, deviceLabel: "phone", revokedAt: null, permissionState: "ok" }],
    [{ installId: "p", todoId: "a", confirmedVersion: 2, status: "cancelled", confirmedAt: 30 }],
  );
  assert.equal(row.kind, "cancelled");
  assert.equal(row.oldPlanMayStillRing, false);
});

test("settings count only future registered rounds on the selected device", () => {
  const device = { installId: "mi", active: true, permissionState: "ok", revokedAt: null };
  const plan = { todoId: "a", reminderVersion: 2, remindAt: 200, completed: false, deleted: false };
  const plans = [plan, { ...plan, todoId: "b" }, { ...plan, todoId: "c", remindAt: 50 }, { ...plan, completed: true }];
  const receipt = { todoId: "a", installId: "mi", status: "registered", confirmedVersion: 2 };
  const receipts = [receipt, { ...receipt, todoId: "b", confirmedVersion: 1 }, { ...receipt, todoId: "b", installId: "other" }];
  assert.deepEqual(registrationTotals(device, plans, receipts, 100), { scheduled: 1, total: 2 });
  assert.equal(registrationTotals({ ...device, active: false }, plans, receipts, 100).scheduled, 0);
  assert.equal(permissionLabelKey("EXACT_ALARM_DENIED"), "exact_alarm_denied");
});
