package com.ngyisland.mobile

import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.ngyisland.mobile.reminder.ReminderActionActivity
import com.ngyisland.mobile.shared.reminder.RestrictionReason
import com.ngyisland.mobile.ui.*
import com.ngyisland.mobile.ui.theme.NgyIslandTheme
import kotlinx.coroutines.*

class MainActivity : ComponentActivity() {
    private val app get() = application as NgyIslandApp
    private var incoming by mutableStateOf<Intent?>(null)
    private var offline by mutableStateOf(false)
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) startActivity(app.reminderPermissions.buildRecoveryIntent(RestrictionReason.NOTIFICATION_PERMISSION_DENIED))
        else recover()
    }

    private fun recover() {
        app.reminderNotifier.ensureChannels()
        val reason = app.reminderPermissions.currentState().restrictionReason
        if (reason == RestrictionReason.NOTIFICATION_PERMISSION_DENIED && android.os.Build.VERSION.SDK_INT >= 33) {
            permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        } else if (reason != RestrictionReason.LOCAL_SWITCH_OFF) {
            startActivity(app.reminderPermissions.buildRecoveryIntent(
                if (reason == RestrictionReason.NONE) RestrictionReason.CHANNEL_DISABLED else reason))
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        incoming = intent
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        incoming = intent
        val account = app.account
        setContent {
            val session by account.current.collectAsState()
            val ready by account.ready.collectAsState()
            NgyIslandTheme {
                val signedIn = session
                if (!ready) LoadingScreen()
                else if (signedIn == null) LoginScreen(app)
                else key(signedIn.accountKey) {
                    val request = incoming
                    val target = request?.takeIf {
                        it.getStringExtra(ReminderActionActivity.EXTRA_ACCOUNT_SCOPE) == signedIn.accountKey
                    }?.getStringExtra(ReminderActionActivity.EXTRA_TODO_ID)
                    val group = request?.takeIf {
                        it.getStringExtra(ReminderActionActivity.EXTRA_ACCOUNT_SCOPE) == signedIn.accountKey
                    }?.getStringArrayListExtra(com.ngyisland.mobile.reminder.AndroidReminderNotifier.EXTRA_GROUP)
                    NgyIslandRootContent(app, signedIn, target, group.orEmpty(), { incoming = null }, ::recover, offline)
                }
            }
        }
        lifecycleScope.launch {
            account.restore()
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                val manager = getSystemService(ConnectivityManager::class.java)
                offline = manager.activeNetwork == null
                val watcher = object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) {
                        offline = false
                        account.request()
                    }
                    override fun onLost(network: Network) {
                        offline = true
                    }
                }
                manager.registerDefaultNetworkCallback(watcher)
                try {
                    while (isActive) {
                        account.current.value?.let {
                            withContext(Dispatchers.IO) { app.reminderEngine.reconcileAll(it.accountKey) }
                            account.request()
                        }
                        delay(30_000)
                    }
                } finally {
                    manager.unregisterNetworkCallback(watcher)
                }
            }
        }
    }
}
