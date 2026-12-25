package com.ngyisland.mobile.reminder

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.ngyisland.mobile.shared.reminder.ReminderPermissionState
import com.ngyisland.mobile.shared.reminder.RestrictionReason

class AndroidReminderPermissions(private val context: Context) {
    private val prefs = context.getSharedPreferences("ngy_reminder_prefs", Context.MODE_PRIVATE)

    var localRemindersEnabled: Boolean
        get() = prefs.getBoolean("local_reminders_enabled", true)
        set(value) = prefs.edit().putBoolean("local_reminders_enabled", value).apply()

    var soundEnabled: Boolean
        get() = prefs.getBoolean("sound_enabled", true)
        set(value) = prefs.edit().putBoolean("sound_enabled", value).apply()

    var vibrationEnabled: Boolean
        get() = prefs.getBoolean("vibration_enabled", true)
        set(value) = prefs.edit().putBoolean("vibration_enabled", value).apply()

    // Android preserves channel sound and vibration after creation.
    val channelId: String
        get() = AndroidReminderNotifier.CHANNEL_REMINDERS +
            (if (soundEnabled) "" else "_silent") + (if (vibrationEnabled) "" else "_still")

    fun currentState(): ReminderPermissionState {
        val notificationsGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = nm.getNotificationChannel(channelId)
        val channelEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled() &&
            (channel == null || channel.importance != NotificationManager.IMPORTANCE_NONE)

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val exactAlarmAllowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }

        return ReminderPermissionState(
            localRemindersEnabled = localRemindersEnabled,
            notificationsGranted = notificationsGranted,
            channelEnabled = channelEnabled,
            exactAlarmAllowed = exactAlarmAllowed,
        )
    }

    fun buildRecoveryIntent(reason: RestrictionReason): Intent {
        return when (reason) {
            RestrictionReason.EXACT_ALARM_DENIED -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                        data = Uri.parse("package:${context.packageName}")
                    }
                } else {
                    appDetailsIntent()
                }
            }
            RestrictionReason.CHANNEL_DISABLED -> {
                Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    putExtra(Settings.EXTRA_CHANNEL_ID, channelId)
                }
            }
            RestrictionReason.NOTIFICATION_PERMISSION_DENIED -> {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                }
            }
            else -> appDetailsIntent()
        }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    private fun appDetailsIntent(): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:${context.packageName}")
        }
}
