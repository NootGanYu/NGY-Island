package com.ngyisland.mobile.reminder

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.os.Bundle
import com.ngyisland.mobile.NgyIslandApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * 通知栏动作的解锁门控 Activity：
 * 「完成」与「稍后 10 分钟」必须先解锁设备，取消解锁则不执行任何数据修改。
 */
class ReminderActionActivity : Activity() {
    companion object {
        const val ACTION_COMPLETE = "com.ngyisland.mobile.action.NOTIFICATION_COMPLETE"
        const val ACTION_SNOOZE_10M = "com.ngyisland.mobile.action.NOTIFICATION_SNOOZE_10M"
        const val EXTRA_ACCOUNT_SCOPE = "extra_account_scope"
        const val EXTRA_TODO_ID = "extra_todo_id"
        const val EXTRA_REMINDER_VERSION = "extra_reminder_version"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (keyguard.isKeyguardLocked) {
            keyguard.requestDismissKeyguard(
                this,
                object : KeyguardManager.KeyguardDismissCallback() {
                    override fun onDismissSucceeded() {
                        executeAction(isUnlocked = true)
                    }

                    override fun onDismissCancelled() {
                        finish()
                    }

                    override fun onDismissError() {
                        finish()
                    }
                },
            )
        } else {
            executeAction(isUnlocked = true)
        }
    }

    private fun executeAction(isUnlocked: Boolean) {
        val accountScope = intent.getStringExtra(EXTRA_ACCOUNT_SCOPE) ?: run {
            finish()
            return
        }
        val todoId = intent.getStringExtra(EXTRA_TODO_ID) ?: run {
            finish()
            return
        }
        val version = intent.getLongExtra(EXTRA_REMINDER_VERSION, -1L)
        if (version < 0L) {
            finish()
            return
        }

        val app = application as NgyIslandApp
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (!isUnlocked || !app.account.matches(accountScope)) return@launch
                when (intent.action) {
                    ACTION_COMPLETE -> app.account.complete(todoId, version)
                    ACTION_SNOOZE_10M -> app.reminderEngine.snoozeFromNotification(accountScope, todoId, version, true)
                }
            } catch (_: Exception) {
                runOnUiThread {
                    android.widget.Toast.makeText(this@ReminderActionActivity, "操作未完成，请打开待办核对", android.widget.Toast.LENGTH_LONG).show()
                }
            } finally {
                runOnUiThread { finish() }
            }
        }
    }
}
