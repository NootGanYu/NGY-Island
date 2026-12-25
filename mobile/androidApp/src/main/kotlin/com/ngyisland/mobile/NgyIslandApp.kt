package com.ngyisland.mobile

import android.app.Application
import com.ngyisland.mobile.reminder.AndroidAlarmScheduler
import com.ngyisland.mobile.reminder.AndroidReminderNotifier
import com.ngyisland.mobile.reminder.AndroidReminderPermissions
import com.ngyisland.mobile.shared.db.NgyIslandDatabase
import com.ngyisland.mobile.shared.db.createAndroidDatabase
import com.ngyisland.mobile.shared.reminder.ReminderEngine
import com.ngyisland.mobile.shared.sample.IsolatedSampleRepository
import com.ngyisland.mobile.shared.sync.MobileSyncApiClient
import com.ngyisland.mobile.sync.AndroidKeystoreSessionStore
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
            install(io.ktor.client.plugins.HttpTimeout) {
                requestTimeoutMillis = 15_000
                connectTimeoutMillis = 8_000
            }
        }
        MobileSyncApiClient(http)
    }

    val changes by lazy {
        com.ngyisland.mobile.shared.sync.LocalChanges(database,reminderEngine,
            { java.util.UUID.randomUUID().toString() }, System::currentTimeMillis)
    }
    val account by lazy { com.ngyisland.mobile.sync.AccountController(this) }
}
