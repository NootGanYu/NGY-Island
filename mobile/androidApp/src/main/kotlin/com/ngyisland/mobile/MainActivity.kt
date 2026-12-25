package com.ngyisland.mobile

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import com.ngyisland.mobile.ui.NgyIslandRootContent
import com.ngyisland.mobile.ui.theme.NgyIslandTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as NgyIslandApp
        val session = app.sessionStore.loadSession()
        val installId = app.sessionStore.getOrCreateInstallId()
        setContent {
            NgyIslandTheme {
                NgyIslandRootContent(
                    database = app.database,
                    installId = installId,
                    accountKey = session?.accountKey ?: app.activeAccountScope,
                    accountEmail = session?.email,
                    appVersionName = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                    onSendTestNotification = {
                        app.reminderNotifier.showTestNotification()
                    },
                    onOpenReminderSettings = {
                        startActivity(
                            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                            }
                        )
                    },
                )
            }
        }
    }
}
