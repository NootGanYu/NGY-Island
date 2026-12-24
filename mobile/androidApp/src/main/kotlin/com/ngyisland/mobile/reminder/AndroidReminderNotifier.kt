package com.ngyisland.mobile.reminder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.ngyisland.mobile.MainActivity
import com.ngyisland.mobile.R
import com.ngyisland.mobile.shared.reminder.ReminderNotificationBatch
import com.ngyisland.mobile.shared.reminder.ReminderNotificationGateway
import com.ngyisland.mobile.shared.reminder.ReminderNotificationItem

class AndroidReminderNotifier(
    private val context: Context,
    private val permissions: AndroidReminderPermissions,
) : ReminderNotificationGateway {

    companion object {
        const val CHANNEL_REMINDERS = "ngy_island_reminders"
        const val CHANNEL_TEST = "ngy_island_test"
        private const val TEST_NOTIFICATION_ID = 900_001
    }

    fun ensureChannels() {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val reminderChannel = NotificationChannel(
            CHANNEL_REMINDERS,
            "待办提醒",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "ngy-island 待办到点通知（锁屏隐藏正文，同分钟成组只响一次）"
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            enableVibration(permissions.vibrationEnabled)
        }
        nm.createNotificationChannel(reminderChannel)

        val testChannel = NotificationChannel(
            CHANNEL_TEST,
            "测试通知",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "手动测试通知（不创建业务待办或登记回执）"
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        }
        nm.createNotificationChannel(testChannel)
    }

    override fun showBatch(batch: ReminderNotificationBatch) {
        ensureChannels()
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return

        val isMulti = batch.items.size > 1
        batch.items.forEach { item ->
            val notification = buildItemNotification(item, batch.groupKey, suppressAlert = isMulti)
            try {
                manager.notify(notificationIdFor(item.accountScope, item.todoId), notification)
            } catch (_: SecurityException) {
                return
            }
        }

        if (isMulti) {
            val summaryPublic = NotificationCompat.Builder(context, CHANNEL_REMINDERS)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("ngy-island")
                .setContentText("你有 ${batch.items.size} 条待办提醒")
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .build()

            val summary = NotificationCompat.Builder(context, CHANNEL_REMINDERS)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("ngy-island")
                .setContentText("本分钟共有 ${batch.items.size} 条待办到期")
                .setGroup(batch.groupKey)
                .setGroupSummary(true)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(summaryPublic)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setAutoCancel(true)
                .apply {
                    if (!permissions.soundEnabled) setSilent(true)
                }
                .build()

            try {
                manager.notify(batch.groupKey.hashCode(), summary)
            } catch (_: SecurityException) {
                // 权限被撤回时静默放弃，不崩溃
            }
        }
    }

    override fun cancelNotification(accountScope: String, todoId: String) {
        NotificationManagerCompat.from(context).cancel(notificationIdFor(accountScope, todoId))
    }

    override fun showTestNotification() {
        ensureChannels()
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val notification = NotificationCompat.Builder(context, CHANNEL_TEST)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("ngy-island · 测试通知")
            .setContentText("仅用于检查系统通知与声音通道，不会创建待办或登记回执")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .build()
        try {
            manager.notify(TEST_NOTIFICATION_ID, notification)
        } catch (_: SecurityException) {
            // 忽略未授权异常
        }
    }

    private fun buildItemNotification(
        item: ReminderNotificationItem,
        groupKey: String,
        suppressAlert: Boolean,
    ): Notification {
        val publicLockscreen = NotificationCompat.Builder(context, CHANNEL_REMINDERS)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("ngy-island")
            .setContentText(item.lockscreenSummary)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .build()

        val viewIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(ReminderActionActivity.EXTRA_TODO_ID, item.todoId)
            putExtra(ReminderActionActivity.EXTRA_ACCOUNT_SCOPE, item.accountScope)
        }
        val viewPi = PendingIntent.getActivity(
            context,
            ("view::" + item.accountScope + "::" + item.todoId).hashCode(),
            viewIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val completePi = buildUnlockActionIntent(
            action = ReminderActionActivity.ACTION_COMPLETE,
            item = item,
        )
        val snoozePi = buildUnlockActionIntent(
            action = ReminderActionActivity.ACTION_SNOOZE_10M,
            item = item,
        )

        return NotificationCompat.Builder(context, CHANNEL_REMINDERS)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("ngy-island")
            .setContentText(item.unlockedDisplayTitle)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicLockscreen)
            .setGroup(groupKey)
            .setGroupAlertBehavior(
                if (suppressAlert) NotificationCompat.GROUP_ALERT_SUMMARY else NotificationCompat.GROUP_ALERT_ALL
            )
            .setContentIntent(viewPi)
            .addAction(0, "完成", completePi)
            .addAction(0, "稍后10分钟", snoozePi)
            .setAutoCancel(true)
            .apply {
                if (suppressAlert || !permissions.soundEnabled) setSilent(true)
            }
            .build()
    }

    private fun buildUnlockActionIntent(
        action: String,
        item: ReminderNotificationItem,
    ): PendingIntent {
        val intent = Intent(context, ReminderActionActivity::class.java).apply {
            this.action = action
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS
            putExtra(ReminderActionActivity.EXTRA_ACCOUNT_SCOPE, item.accountScope)
            putExtra(ReminderActionActivity.EXTRA_TODO_ID, item.todoId)
            putExtra(ReminderActionActivity.EXTRA_REMINDER_VERSION, item.reminderVersion)
        }
        return PendingIntent.getActivity(
            context,
            ("$action::${item.accountScope}::${item.todoId}::${item.reminderVersion}").hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun notificationIdFor(accountScope: String, todoId: String): Int =
        ("notif::$accountScope::$todoId").hashCode()
}
