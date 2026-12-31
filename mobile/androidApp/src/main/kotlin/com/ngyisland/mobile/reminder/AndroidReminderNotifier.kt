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
        const val EXTRA_GROUP = "com.ngyisland.mobile.reminder.GROUP"
        const val CHANNEL_REMINDERS = "ngy_island_reminders"
        const val CHANNEL_TEST = "ngy_island_test"
        private const val TASK_ID = 1
        private const val SUMMARY_ID = 2
        private const val MAX_CHILDREN = 8
        private const val TEST_NOTIFICATION_ID = 900_001
    }

    fun ensureChannels() {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val reminderChannel = NotificationChannel(
            permissions.channelId,
            "待办提醒",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "ngy-island 待办到点通知（锁屏隐藏正文，同分钟成组只响一次）"
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            enableVibration(permissions.vibrationEnabled)
            if (!permissions.soundEnabled) setSound(null, null)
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
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) throw SecurityException()
        if (!manager.areNotificationsEnabled() || !permissions.currentState().channelEnabled) throw SecurityException()
        val active = context.getSystemService(NotificationManager::class.java).activeNotifications
            .filter { it.notification.group == batch.groupKey }
        // A later callback in the same minute must keep all earlier members, even after process death.
        val ids = active.flatMap { it.notification.extras.getStringArrayList(EXTRA_GROUP).orEmpty() }
            .toMutableSet().apply { addAll(batch.items.map { it.todoId }) }
        val count = ids.size
        val isMulti = count > 1
        var openGroup: PendingIntent? = null
        if (isMulti) {
            val groupIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                data = android.net.Uri.Builder().scheme("ngy-island").authority("group").appendPath(batch.groupKey).build()
                putExtra(ReminderActionActivity.EXTRA_ACCOUNT_SCOPE, batch.items.first().accountScope)
                putStringArrayListExtra(EXTRA_GROUP, ArrayList(ids))
            }
            val groupPi = PendingIntent.getActivity(context, batch.groupKey.hashCode(), groupIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            openGroup = groupPi
            val summaryPublic = NotificationCompat.Builder(context, permissions.channelId)
                .setSmallIcon(R.drawable.ic_reminder_status)
                .setContentTitle("ngy-island")
                .setContentText("你有 $count 条待办提醒")
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .build()

            val summary = NotificationCompat.Builder(context, permissions.channelId)
                .setSmallIcon(R.drawable.ic_reminder_status)
                .setContentTitle("ngy-island")
                .setContentText("本分钟共有 $count 条待办到期")
                .setOnlyAlertOnce(true)
                .setGroup(batch.groupKey)
                .setGroupSummary(true)
                .setContentIntent(groupPi)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(summaryPublic)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setAutoCancel(true)
                .apply {
                    if (!batch.alertOnce) setSilent(true)
                }
                .build()

            summary.extras.putStringArrayList(EXTRA_GROUP, ArrayList(ids))
            manager.notify(batch.groupKey, SUMMARY_ID, summary)
        }
        // Keep the system tray small. Every child also opens the complete, actionable Room list.
        val available = (MAX_CHILDREN - active.count { it.id == TASK_ID }).coerceAtLeast(0)
        batch.items.take(available).forEach { item ->
            val notification = buildItemNotification(item, batch.groupKey, isMulti || !batch.alertOnce, openGroup)
            notification.extras.putStringArrayList(EXTRA_GROUP, arrayListOf(item.todoId))
            manager.notify(tagFor(item.accountScope, item.todoId), TASK_ID, notification)
        }
    }

    override fun cancelNotification(accountScope: String, todoId: String) {
        NotificationManagerCompat.from(context).cancel(tagFor(accountScope, todoId), TASK_ID)
    }

    override fun showTestNotification() {
        ensureChannels()
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val notification = NotificationCompat.Builder(context, CHANNEL_TEST)
            .setSmallIcon(R.drawable.ic_reminder_status)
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
        openGroup: PendingIntent?,
    ): Notification {
        val active = (context.applicationContext as com.ngyisland.mobile.NgyIslandApp).account.matches(item.accountScope)
        val publicLockscreen = NotificationCompat.Builder(context, permissions.channelId)
            .setSmallIcon(R.drawable.ic_reminder_status)
            .setContentTitle("ngy-island")
            .setContentText(item.lockscreenSummary)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .build()

        val viewIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            data = android.net.Uri.Builder().scheme("ngy-island").authority("todo").appendPath(item.accountScope).appendPath(item.todoId).build()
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

        return NotificationCompat.Builder(context, permissions.channelId)
            .setSmallIcon(R.drawable.ic_reminder_status)
            .setContentTitle("ngy-island")
            .setContentText(if (active) item.unlockedDisplayTitle else "你有待办提醒，请登录后查看")
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicLockscreen)
            .setGroup(groupKey)
            .setGroupAlertBehavior(
                if (suppressAlert) NotificationCompat.GROUP_ALERT_SUMMARY else NotificationCompat.GROUP_ALERT_ALL
            )
            .setContentIntent(viewPi)
            .apply {
                if (active) {
                    addAction(0, "完成", completePi)
                    addAction(0, "稍后10分钟", snoozePi)
                    if (openGroup != null) addAction(0, "查看全部", openGroup)
                }
            }
            .setAutoCancel(true)
            .apply {
                if (suppressAlert) setSilent(true)
            }
            .build()
    }

    private fun buildUnlockActionIntent(
        action: String,
        item: ReminderNotificationItem,
    ): PendingIntent {
        val intent = Intent(context, ReminderActionActivity::class.java).apply {
            this.action = action
            data = android.net.Uri.Builder().scheme("ngy-island").authority("action").appendPath(item.accountScope)
                .appendPath(item.todoId).appendPath(item.reminderVersion.toString()).build()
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

    private fun tagFor(accountScope: String, todoId: String) = "notif::$accountScope::$todoId"
}
