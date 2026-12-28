package com.ngyisland.mobile.reminder

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.ngyisland.mobile.NgyIslandApp
import com.ngyisland.mobile.shared.reminder.ReminderConstants
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class ReminderAlarmReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_REMINDER_DUE = "com.ngyisland.mobile.action.REMINDER_DUE"
        const val ACTION_SNOOZE_DUE = "com.ngyisland.mobile.action.SNOOZE_DUE"
        const val EXTRA_ACCOUNT_SCOPE = "extra_account_scope"
        const val EXTRA_TODO_ID = "extra_todo_id"
        const val EXTRA_REMINDER_VERSION = "extra_reminder_version"
        const val EXTRA_MINUTE_BUCKET = "extra_minute_bucket"
        const val EXTRA_SNOOZE_ID = "extra_snooze_id"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val pendingResult = goAsync()
        val app = context.applicationContext as NgyIslandApp
        CoroutineScope(Dispatchers.IO).launch {
            try {
                when (intent.action) {
                    "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> app.account.restore(rebuildAlarms = true)
                    ACTION_REMINDER_DUE -> {
                        val scope = intent.getStringExtra(EXTRA_ACCOUNT_SCOPE)
                            ?: ReminderConstants.ISOLATED_LOCAL_ACCOUNT
                        val todoId = intent.getStringExtra(EXTRA_TODO_ID)
                        val version = intent.getLongExtra(EXTRA_REMINDER_VERSION, -1L)
                            .takeIf { it >= 0L }
                        val bucket = intent.getLongExtra(EXTRA_MINUTE_BUCKET, -1L)
                        if (bucket >= 0L && app.account.permitsReminder(scope)) {
                            app.reminderEngine.onAlarmFired(
                                accountScope = scope,
                                minuteBucket = bucket,
                                expectedTodoId = todoId,
                                expectedVersion = version,
                            )
                        }
                    }

                    ACTION_SNOOZE_DUE -> {
                        val snoozeId = intent.getStringExtra(EXTRA_SNOOZE_ID)
                        if (!snoozeId.isNullOrBlank() && app.account.permitsReminder(intent.getStringExtra(EXTRA_ACCOUNT_SCOPE))) {
                            app.reminderEngine.onLocalSnoozeFired(snoozeId)
                        }
                    }

                    Intent.ACTION_BOOT_COMPLETED,
                    Intent.ACTION_LOCKED_BOOT_COMPLETED,
                    Intent.ACTION_USER_UNLOCKED,
                    Intent.ACTION_TIMEZONE_CHANGED,
                    Intent.ACTION_TIME_CHANGED,
                    Intent.ACTION_MY_PACKAGE_REPLACED -> {
                        app.account.restore(rebuildAlarms = true)
                    }
                }
            } catch (_: Exception) {
                // The next foreground or background reconciliation retries persisted plans.
            } finally {
                pendingResult.finish()
            }
        }
    }
}
