package com.ngyisland.mobile

import android.app.Application
import com.ngyisland.mobile.reminder.AndroidAlarmScheduler
import com.ngyisland.mobile.reminder.AndroidReminderNotifier
import com.ngyisland.mobile.reminder.AndroidReminderPermissions
import com.ngyisland.mobile.shared.db.NgyIslandDatabase
import com.ngyisland.mobile.shared.db.createAndroidDatabase
import com.ngyisland.mobile.shared.reminder.ReminderConstants
import com.ngyisland.mobile.shared.reminder.ReminderEngine
import com.ngyisland.mobile.shared.sample.IsolatedSampleRepository
import com.ngyisland.mobile.shared.sync.MobileSyncApiClient
import com.ngyisland.mobile.shared.sync.SessionLifecycleState
import com.ngyisland.mobile.sync.AndroidKeystoreSessionStore
import com.ngyisland.mobile.sync.ReminderSyncWorker
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp

class NgyIslandApp : Application() {
    val database: NgyIslandDatabase by lazy {
        createAndroidDatabase(this)
    }

    val isolatedSampleRepository: IsolatedSampleRepository by lazy {
        IsolatedSampleRepository(database.isolatedSampleDao())
    }

    val reminderPermissions: AndroidReminderPermissions by lazy {
        AndroidReminderPermissions(this)
    }

    val alarmScheduler: AndroidAlarmScheduler by lazy {
        AndroidAlarmScheduler(this)
    }

    val reminderNotifier: AndroidReminderNotifier by lazy {
        AndroidReminderNotifier(this, reminderPermissions)
    }

    val reminderEngine: ReminderEngine by lazy {
        ReminderEngine(
            dao = database.reminderPlanDao(),
            alarmScheduler = alarmScheduler,
            notificationGateway = reminderNotifier,
            permissionProvider = { reminderPermissions.currentState() },
        )
    }

    val sessionStore: AndroidKeystoreSessionStore by lazy {
        AndroidKeystoreSessionStore(this)
    }

    val syncApiClient: MobileSyncApiClient by lazy {
        val http = HttpClient(OkHttp) {
            followRedirects = false
        }
        MobileSyncApiClient(http)
    }

    @Volatile
    var activeAccountScope: String = ReminderConstants.ISOLATED_LOCAL_ACCOUNT

    suspend fun reconcileActiveReminders() {
        val session = sessionStore.loadSession()
        val scope = if (session != null && sessionStore.lifecycleState() == SessionLifecycleState.ACTIVE) {
            session.accountKey
        } else {
            activeAccountScope
        }
        reminderEngine.reconcileAll(scope)
    }

    /**
     * Ticket 12: 设备获知被撤销后，停止后台同步、取消所有闹钟/稍后/通知、清理该账号本地数据。
     */
    suspend fun handleSessionRevoked(accountScope: String) {
        ReminderSyncWorker.cancel(this)
        val dao = database.reminderPlanDao()
        val plans = dao.listAllForAccount(accountScope)
        plans.forEach { plan ->
            alarmScheduler.cancelAlarm(accountScope, plan.todoId)
            reminderNotifier.cancelNotification(accountScope, plan.todoId)
        }
        val snoozes = dao.listActiveSnoozes(accountScope)
        snoozes.forEach { alarmScheduler.cancelLocalSnooze(it.snoozeId) }
        dao.deleteAllSnoozesForAccount(accountScope)
        dao.deleteAllForAccount(accountScope)
        sessionStore.clearSessionOnRevokeOrLogout(SessionLifecycleState.REVOKED)
        activeAccountScope = ReminderConstants.ISOLATED_LOCAL_ACCOUNT
    }
}
