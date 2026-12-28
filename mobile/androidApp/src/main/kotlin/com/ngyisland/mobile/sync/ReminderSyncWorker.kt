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
        if (!app.reminderPermissions.localRemindersEnabled) return Result.success()
        return if (app.account.sync(background = true)) Result.success() else Result.retry()
    }
}
