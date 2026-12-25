package com.ngyisland.mobile.reminder

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.ngyisland.mobile.shared.reminder.SystemAlarmScheduler

class AndroidAlarmScheduler(private val context: Context) : SystemAlarmScheduler {
    private val alarmManager: AlarmManager
        get() = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    override fun scheduleExactAlarm(
        accountScope: String,
        todoId: String,
        reminderVersion: Long,
        triggerAtMs: Long,
    ): Result<Unit> = runCatching {
        val intent = Intent(context, ReminderAlarmReceiver::class.java).apply {
            action = ReminderAlarmReceiver.ACTION_REMINDER_DUE
            data = alarmUri(accountScope,todoId)
            putExtra(ReminderAlarmReceiver.EXTRA_ACCOUNT_SCOPE, accountScope)
            putExtra(ReminderAlarmReceiver.EXTRA_TODO_ID, todoId)
            putExtra(ReminderAlarmReceiver.EXTRA_REMINDER_VERSION, reminderVersion)
            putExtra(ReminderAlarmReceiver.EXTRA_MINUTE_BUCKET, triggerAtMs / 60_000L)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            alarmRequestCode(accountScope, todoId),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
    }

    override fun cancelAlarm(accountScope: String, todoId: String) {
        val intent = Intent(context, ReminderAlarmReceiver::class.java).apply {
            action = ReminderAlarmReceiver.ACTION_REMINDER_DUE
            data = alarmUri(accountScope,todoId)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            alarmRequestCode(accountScope, todoId),
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        )
        if (pi != null) {
            alarmManager.cancel(pi)
            pi.cancel()
        }
    }

    override fun scheduleLocalSnooze(
        snoozeId: String,
        accountScope: String,
        todoId: String,
        parentReminderVersion: Long,
        triggerAtMs: Long,
    ): Result<Unit> = runCatching {
        val intent = Intent(context, ReminderAlarmReceiver::class.java).apply {
            action = ReminderAlarmReceiver.ACTION_SNOOZE_DUE
            data = alarmUri("snooze",snoozeId)
            putExtra(ReminderAlarmReceiver.EXTRA_SNOOZE_ID, snoozeId)
            putExtra(ReminderAlarmReceiver.EXTRA_ACCOUNT_SCOPE, accountScope)
            putExtra(ReminderAlarmReceiver.EXTRA_TODO_ID, todoId)
            putExtra(ReminderAlarmReceiver.EXTRA_REMINDER_VERSION, parentReminderVersion)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            snoozeId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
    }

    override fun cancelLocalSnooze(snoozeId: String) {
        val intent = Intent(context, ReminderAlarmReceiver::class.java).apply {
            action = ReminderAlarmReceiver.ACTION_SNOOZE_DUE
            data = alarmUri("snooze",snoozeId)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            snoozeId.hashCode(),
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        )
        if (pi != null) {
            alarmManager.cancel(pi)
            pi.cancel()
        }
    }

    private fun alarmUri(scope: String, id: String) =
        android.net.Uri.Builder().scheme("ngy-island").authority("alarm").appendPath(scope).appendPath(id).build()

    private fun alarmRequestCode(accountScope: String, todoId: String): Int =
        "$accountScope::$todoId".hashCode()
}
