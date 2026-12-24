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

    @Volatile
    var activeAccountScope: String = ReminderConstants.ISOLATED_LOCAL_ACCOUNT

    suspend fun reconcileActiveReminders() {
        reminderEngine.reconcileAll(activeAccountScope)
    }
}
