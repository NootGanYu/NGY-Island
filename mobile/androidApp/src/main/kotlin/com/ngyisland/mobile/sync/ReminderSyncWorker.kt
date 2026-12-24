package com.ngyisland.mobile.sync

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.ngyisland.mobile.NgyIslandApp
import com.ngyisland.mobile.shared.reminder.RegistrationState
import com.ngyisland.mobile.shared.sync.ReminderReceiptDto
import com.ngyisland.mobile.shared.sync.SessionLifecycleState
import com.ngyisland.mobile.shared.sync.SyncApiError
import java.util.concurrent.TimeUnit

/**
 * 后台轻量增量同步 Worker（Ticket 10/11/12/26）：
 * - 仅在开启提醒且会话有效时由系统约每 15 分钟尝试一次
 * - 只拉取 /api/mobile/v1/reminders/delta，绝不拉取整份 4 MiB 账号文档
 * - 无常驻服务、无持续长连接，退出登录或被撤销时立即取消
 */
class ReminderSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    companion object {
        const val UNIQUE_WORK_NAME = "ngy_island_periodic_reminder_delta"

        fun schedule(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<ReminderSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_WORK_NAME)
        }
    }

    override suspend fun doWork(): Result {
        val app = applicationContext as NgyIslandApp
        val sessionStore = app.sessionStore
        if (sessionStore.lifecycleState() != SessionLifecycleState.ACTIVE) {
            cancel(applicationContext)
            return Result.success()
        }
        val token = sessionStore.loadToken() ?: return Result.success()
        val session = sessionStore.loadSession() ?: return Result.success()

        val prefs = applicationContext.getSharedPreferences("ngy_sync_meta", Context.MODE_PRIVATE)
        val sinceMs = prefs.getLong("delta_since_${session.accountKey}", 0L)

        val deltaResult = app.syncApiClient.fetchRemindersDelta(
            serverUrl = session.serverUrl,
            token = token,
            sinceMs = sinceMs,
            installId = session.installId,
        )

        return deltaResult.fold(
            onSuccess = { delta ->
                delta.plans.forEach { remote ->
                    app.reminderEngine.upsertTodoReminder(
                        accountScope = session.accountKey,
                        todoId = remote.todoId,
                        title = "",
                        businessDate = remote.businessDate,
                        remindAtMs = remote.remindAt,
                        completed = remote.completed,
                        deleted = remote.deleted,
                        explicitReminderVersion = remote.reminderVersion,
                    )
                }
                app.reminderEngine.reconcileAll(session.accountKey)
                prefs.edit().putLong("delta_since_${session.accountKey}", delta.serverTime).apply()

                val allPlans = app.database.reminderPlanDao().listAllForAccount(session.accountKey)
                val receipts = allPlans.mapNotNull { entity ->
                    val status = when (entity.registrationState) {
                        RegistrationState.REGISTERED.name -> "registered"
                        RegistrationState.CANCELLED.name -> "cancelled"
                        RegistrationState.BLOCKED_PERMISSION.name -> "restricted"
                        else -> return@mapNotNull null
                    }
                    ReminderReceiptDto(
                        todoId = entity.todoId,
                        reminderVersion = entity.registeredVersion ?: entity.reminderVersion,
                        status = status,
                        reason = if (status == "restricted") app.reminderPermissions.currentState().restrictionReason.name else null,
                        confirmedAt = entity.registeredAtMs ?: System.currentTimeMillis(),
                    )
                }
                if (receipts.isNotEmpty()) {
                    val perm = app.reminderPermissions.currentState()
                    app.syncApiClient.postReminderReceipts(
                        serverUrl = session.serverUrl,
                        token = token,
                        installId = session.installId,
                        permissionState = if (perm.canScheduleExactReminders) "ok" else perm.restrictionReason.name.lowercase(),
                        receipts = receipts,
                    )
                }
                Result.success()
            },
            onFailure = { err ->
                when (err) {
                    is SyncApiError.SessionRevoked -> {
                        app.handleSessionRevoked(session.accountKey)
                        Result.success()
                    }
                    is SyncApiError.SessionExpired -> {
                        sessionStore.markExpiredLocked()
                        Result.success()
                    }
                    else -> Result.retry()
                }
            },
        )
    }
}
