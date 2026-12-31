package com.ngyisland.mobile.sync

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.ngyisland.mobile.shared.sync.MobileAccountSession
import com.ngyisland.mobile.shared.sync.SessionLifecycleState
import kotlinx.serialization.json.Json
import java.util.UUID

/**
 * 基于 Android Keystore 的加密凭据存储（Ticket 06/12/19）：
 * - 不保存明文密码，不采集硬件唯一标识
 * - 随机 installId 跨覆盖安装保留，卸载后重新生成
 * - 区分自然到期锁定（保留本地数据与草稿）与撤销/主动退出（清理本机数据）
 */
class AndroidKeystoreSessionStore(context: Context) {
    private val json = Json { ignoreUnknownKeys = true }

    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs = EncryptedSharedPreferences.create(
        context,
        "ngy_island_secure_session",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    fun getOrCreateInstallId(): String {
        val existing = prefs.getString("install_id", null)
        if (!existing.isNullOrBlank()) return existing
        val generated = "ngy-and-${UUID.randomUUID()}"
        prefs.edit().putString("install_id", generated).apply()
        return generated
    }

    fun saveSession(token: String, session: MobileAccountSession) {
        prefs.edit()
            .putString("token", token)
            .putString("session_json", json.encodeToString(MobileAccountSession.serializer(), session))
            .putString("lifecycle_state", SessionLifecycleState.ACTIVE.name)
            .apply()
    }

    @Synchronized
    fun draftCount(installId: String) =
        if (isCurrent(installId)) prefs.all.keys.count { it.startsWith("draft:") } else 0

    @Synchronized
    fun loadDraft(installId: String, slot: String): Map<String, String> {
        if (!isCurrent(installId)) return emptyMap()
        val raw = prefs.getString("draft:$slot", null) ?: return emptyMap()
        return json.decodeFromString<Map<String, String>>(raw)
    }

    @Synchronized
    fun saveDraft(installId: String, slot: String, values: Map<String, String>) {
        if (!isCurrent(installId)) return
        val edit = prefs.edit()
        if (values.isEmpty()) edit.remove("draft:$slot")
        else edit.putString("draft:$slot", json.encodeToString(values))
        edit.apply()
    }

    private fun isCurrent(installId: String) =
        lifecycleState() == SessionLifecycleState.ACTIVE && loadSession()?.let {
            it.installId == installId && it.expiresAtMs > System.currentTimeMillis()
        } == true

    fun loadToken(): String? = prefs.getString("token", null)

    fun loadSession(): MobileAccountSession? {
        val raw = prefs.getString("session_json", null) ?: return null
        return runCatching { json.decodeFromString(MobileAccountSession.serializer(), raw) }.getOrNull()
    }

    fun lifecycleState(): SessionLifecycleState {
        val raw = prefs.getString("lifecycle_state", SessionLifecycleState.SIGNED_OUT.name)
        return runCatching { SessionLifecycleState.valueOf(raw!!) }.getOrDefault(SessionLifecycleState.SIGNED_OUT)
    }

    /**
     * 自然到期：仅锁定会话并清除旧令牌，完整保留 session 元数据、本地数据、待上传操作和冲突供同账号重认证恢复。
     */
    @Synchronized
    fun markExpiredLocked() {
        prefs.edit()
            .remove("token")
            .putString("lifecycle_state", SessionLifecycleState.EXPIRED_LOCKED.name)
            .apply()
    }

    /**
     * 撤销或主动退出：清除令牌、会话和旧账号的实例标识，重新登录时重新登记。
     */
    @Synchronized
    fun clearSessionOnRevokeOrLogout(state: SessionLifecycleState = SessionLifecycleState.SIGNED_OUT) {
        prefs.edit().clear()
            .putString("lifecycle_state", state.name)
            .apply()
    }
}
