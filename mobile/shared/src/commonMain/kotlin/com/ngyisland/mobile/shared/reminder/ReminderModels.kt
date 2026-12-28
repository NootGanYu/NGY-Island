package com.ngyisland.mobile.shared.reminder

import kotlinx.datetime.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime

enum class RegistrationState {
    PENDING,
    REGISTERED,
    FAILED,
    CANCELLED,
    BLOCKED_PERMISSION,
}

enum class RestrictionReason {
    NONE,
    LOCAL_SWITCH_OFF,
    NOTIFICATION_PERMISSION_DENIED,
    CHANNEL_DISABLED,
    EXACT_ALARM_DENIED,
}

data class ReminderPermissionState(
    val localRemindersEnabled: Boolean,
    val notificationsGranted: Boolean,
    val channelEnabled: Boolean,
    val exactAlarmAllowed: Boolean,
) {
    val restrictionReason: RestrictionReason
        get() = when {
            !localRemindersEnabled -> RestrictionReason.LOCAL_SWITCH_OFF
            !notificationsGranted -> RestrictionReason.NOTIFICATION_PERMISSION_DENIED
            !channelEnabled -> RestrictionReason.CHANNEL_DISABLED
            !exactAlarmAllowed -> RestrictionReason.EXACT_ALARM_DENIED
            else -> RestrictionReason.NONE
        }

    val canScheduleExactReminders: Boolean
        get() = restrictionReason == RestrictionReason.NONE
}

data class ReminderPlan(
    val accountScope: String,
    val todoId: String,
    val title: String,
    val businessDate: String,
    val remindAtMs: Long?,
    val reminderVersion: Long,
    val completed: Boolean,
    val deleted: Boolean,
    val registrationState: RegistrationState,
    val registeredVersion: Long?,
    val registeredAtMs: Long?,
    val lastFiredVersion: Long?,
    val lastFiredAtMs: Long?,
    val overdueFlag: Boolean,
    val updatedAtMs: Long,
) {
    val isActiveForScheduling: Boolean
        get() = !completed && !deleted && remindAtMs != null

    val minuteBucket: Long?
        get() = remindAtMs?.div(60_000L)
}

data class LocalSnooze(
    val snoozeId: String,
    val accountScope: String,
    val todoId: String,
    val parentReminderVersion: Long,
    val snoozeUntilMs: Long,
    val active: Boolean,
    val firedAtMs: Long?,
)

data class ReminderNotificationItem(
    val accountScope: String,
    val todoId: String,
    val reminderVersion: Long,
    val targetAtMs: Long,
    val unlockedTitle: String?,
    val isSnooze: Boolean = false,
    val snoozeId: String? = null,
    val isCompensation: Boolean = false,
) {
    val lockscreenSummary: String
        get() = "ngy-island · 你有待办提醒"

    val unlockedDisplayTitle: String
        get() = unlockedTitle?.takeIf { it.isNotBlank() } ?: "待办提醒（本地详情暂不可用）"

    val groupKey: String
        get() = if (isCompensation) {
            "ngy_reminder_comp_${targetAtMs / 60_000L}"
        } else {
            "ngy_reminder_min_${targetAtMs / 60_000L}"
        }
}

data class ReminderNotificationBatch(
    val groupKey: String,
    val alertOnce: Boolean,
    val items: List<ReminderNotificationItem>,
)

enum class ReminderLatencyVerdict {
    EARLY_FAILURE,
    ON_TIME_PASS,
    LATE_TIMEOUT_FAILURE,
    UNREGISTERED_COMPENSATED,
    UNREGISTERED_OVERDUE,
}

data class ReminderLatencyRecord(
    val todoId: String,
    val reminderVersion: Long,
    val wasRegisteredBeforeDue: Boolean,
    val targetAtMs: Long,
    val firstVisibleAtMs: Long?,
    val delayMs: Long?,
    val verdict: ReminderLatencyVerdict,
)

object ReminderConstants {
    const val ON_TIME_MAX_DELAY_MS = 60_000L
    const val COMPENSATION_WINDOW_MS = 15L * 60_000L
    const val SNOOZE_DURATION_MS = 10L * 60_000L
    const val ISOLATED_LOCAL_ACCOUNT = "isolated-local"
}

object ReminderDisplayFormatter {
    /**
     * 按设备当地时区格式化绝对提醒时刻；不改动 remindAtMs 与 businessDate。
     */
    fun formatForDeviceZone(remindAtMs: Long, deviceTimeZoneId: String, businessDate: String): String {
        val zone = TimeZone.of(deviceTimeZoneId)
        val local = Instant.fromEpochMilliseconds(remindAtMs).toLocalDateTime(zone)
        val dateStr = "${local.year.toString().padStart(4, '0')}-" +
            "${local.monthNumber.toString().padStart(2, '0')}-" +
            "${local.dayOfMonth.toString().padStart(2, '0')}"
        val timeStr = "${local.hour.toString().padStart(2, '0')}:" +
            "${local.minute.toString().padStart(2, '0')}"
        return if (dateStr == businessDate) timeStr else "$dateStr $timeStr"
    }
}

object ReminderTelemetryEvaluator {
    fun evaluateRegisteredDelivery(
        todoId: String,
        reminderVersion: Long,
        targetAtMs: Long,
        firstVisibleAtMs: Long,
    ): ReminderLatencyRecord {
        val delay = firstVisibleAtMs - targetAtMs
        val verdict = when {
            delay < 0L -> ReminderLatencyVerdict.EARLY_FAILURE
            delay <= ReminderConstants.ON_TIME_MAX_DELAY_MS -> ReminderLatencyVerdict.ON_TIME_PASS
            else -> ReminderLatencyVerdict.LATE_TIMEOUT_FAILURE
        }
        return ReminderLatencyRecord(
            todoId = todoId,
            reminderVersion = reminderVersion,
            wasRegisteredBeforeDue = true,
            targetAtMs = targetAtMs,
            firstVisibleAtMs = firstVisibleAtMs,
            delayMs = delay,
            verdict = verdict,
        )
    }

    fun evaluateUnregisteredDiscovery(
        todoId: String,
        reminderVersion: Long,
        targetAtMs: Long,
        discoveredAtMs: Long,
    ): ReminderLatencyRecord {
        val delay = discoveredAtMs - targetAtMs
        val verdict = if (delay <= ReminderConstants.COMPENSATION_WINDOW_MS) {
            ReminderLatencyVerdict.UNREGISTERED_COMPENSATED
        } else {
            ReminderLatencyVerdict.UNREGISTERED_OVERDUE
        }
        return ReminderLatencyRecord(
            todoId = todoId,
            reminderVersion = reminderVersion,
            wasRegisteredBeforeDue = false,
            targetAtMs = targetAtMs,
            firstVisibleAtMs = if (verdict == ReminderLatencyVerdict.UNREGISTERED_COMPENSATED) discoveredAtMs else null,
            delayMs = delay,
            verdict = verdict,
        )
    }
}
