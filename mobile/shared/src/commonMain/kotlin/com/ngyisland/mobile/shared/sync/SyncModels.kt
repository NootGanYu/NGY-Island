package com.ngyisland.mobile.shared.sync

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

enum class SessionLifecycleState {
    SIGNED_OUT,
    ACTIVE,
    EXPIRED_LOCKED,
    REVOKED,
}

@Serializable
data class MobileAccountSession(
    val serverUrl: String,
    val accountId: String,
    val email: String,
    val timezone: String = "Asia/Shanghai",
    val installId: String,
    val expiresAtMs: Long,
    val scope: List<String> = listOf("bookkeeping", "todos", "projects"),
) {
    val accountKey: String get() = "$serverUrl#$accountId"
}

@Serializable
data class PendingOperationRecord(
    val operationId: String,
    val accountKey: String,
    val entity: String,
    val action: String,
    val targetId: String,
    val date: String? = null,
    val projectId: String? = null,
    val base: JsonObject = JsonObject(emptyMap()),
    val changes: JsonObject = JsonObject(emptyMap()),
    val createdAtMs: Long,
    val attemptCount: Int = 0,
    val lastError: String? = null,
)

@Serializable
data class SyncConflictRecord(
    val conflictId: String,
    val accountKey: String,
    val entity: String,
    val targetId: String,
    val field: String,
    val baseValue: JsonElement? = null,
    val localValue: JsonElement? = null,
    val serverValue: JsonElement? = null,
    val serverRevision: Long,
    val createdAtMs: Long,
)

@Serializable
data class RemoteReminderPlanDto(
    val todoId: String,
    val businessDate: String,
    val remindAt: Long? = null,
    val reminderVersion: Long,
    val completed: Boolean = false,
    val deleted: Boolean = false,
    val updatedAt: Long,
)

@Serializable
data class RemotePendingChangeDto(
    val changeId: Long,
    val todoId: String,
    val reminderVersion: Long,
    val action: String,
    val createdAt: Long,
)

@Serializable
data class ReminderDeltaDto(
    val revision: Long,
    val serverTime: Long,
    val plans: List<RemoteReminderPlanDto> = emptyList(),
    val pendingChanges: List<RemotePendingChangeDto> = emptyList(),
)

@Serializable
data class ReminderReceiptDto(
    val todoId: String,
    val reminderVersion: Long,
    val status: String,
    val reason: String? = null,
    val confirmedAt: Long,
)

@Serializable
data class CarryoverLink(
    val sourceTodoId: String,
    val targetTodoId: String,
    val sourceDate: String,
    val targetDate: String,
)

sealed class CarryoverResolution {
    data class ApplyToTarget(val targetTodoId: String, val targetDate: String) : CarryoverResolution()
    data class KeepPendingManual(val reason: String) : CarryoverResolution()
}

sealed class SyncApiError(val code: String, override val message: String) : Exception(message) {
    data object MobileDisabled : SyncApiError("mobile_disabled", "服务端尚未开启移动入口，请在自建服务配置中启用")
    data object NotEligible : SyncApiError("not_eligible", "当前账号未在移动端准入名单中")
    data object V2SyncRequired : SyncApiError("v2_sync_required", "请先在电脑端完成一次 v2 插件同步后再登录")
    data object InvalidCredentials : SyncApiError("invalid_credentials", "邮箱或密码不正确")
    data object SessionExpired : SyncApiError("session_expired", "登录已过期，请重新验证当前账号以恢复本地草稿和待上传数据")
    data object SessionRevoked : SyncApiError("session_revoked", "该设备授权已被撤销")
    data object OperationIdConflict : SyncApiError("operation_id_conflict", "操作标识冲突，请核对后重试")
    data object PayloadTooLarge : SyncApiError("payload_too_large", "同步文档超出 4 MiB 上限")
    data object LegacyReminderOverwrite : SyncApiError("legacy_reminder_overwrite", "旧版桌面快照可能误清有效提醒，请先升级桌面端")
    data class DeletedConflict(val entity: String, val targetId: String) :
        SyncApiError("deleted", "目标记录已在其他端删除")
    data class FieldConflict(
        val entity: String,
        val targetId: String,
        val revision: Long,
        val serverFields: Map<String, JsonElement>,
    ) : SyncApiError("field_conflict", "检测到同字段并发修改，请从冲突列表选择保留版本")
    data class Network(val detail: String) : SyncApiError("network", "网络不可达：$detail")
    data class Http(val status: Int, val rawCode: String) : SyncApiError(rawCode, "服务返回错误 ($status): $rawCode")
}
