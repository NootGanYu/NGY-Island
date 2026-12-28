package com.ngyisland.mobile.shared.sync

import io.ktor.client.HttpClient
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import io.ktor.http.contentType
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

data class LoginSuccessResult(
    val token: String,
    val session: MobileAccountSession,
)

data class OperationApplyResponse(
    val operationId: String,
    val status: String,
    val revision: Long,
    val updatedAt: Long,
    val refreshScopes: List<String>,
)

/**
 * KMP Ktor HTTPS 同步客户端（Ticket 06/08/10/11/12）：
 * - 强制 HTTPS（仅 localhost / 127.0.0.1 允许本地开发 HTTP）
 * - 拒绝内嵌凭据、查询参数与 fragment，不跟随重定向
 * - 绝不在异常或日志中记录密码或令牌
 */
class MobileSyncApiClient(
    private val httpClient: HttpClient,
    private val json: Json = Json { ignoreUnknownKeys = true },
) {
    companion object {
        fun validateServerUrl(raw: String): Result<String> {
            val trimmed = raw.trim().trimEnd('/')
            if (trimmed.isEmpty()) return Result.failure(SyncApiError.Network("服务地址不能为空"))
            val parsed = runCatching { Url(trimmed) }.getOrElse {
                return Result.failure(SyncApiError.Network("服务地址格式无效"))
            }
            if (parsed.user != null || parsed.password != null || parsed.encodedQuery.isNotEmpty() || parsed.fragment.isNotEmpty()) {
                return Result.failure(SyncApiError.Network("服务地址不允许包含凭据、查询参数或片段"))
            }
            val isLocal = parsed.host == "localhost" || parsed.host == "127.0.0.1"
            val validScheme = parsed.protocol.name == "https" || (isLocal && parsed.protocol.name == "http")
            if (!validScheme) {
                return Result.failure(SyncApiError.Network("仅支持 HTTPS 自建服务地址"))
            }
            return Result.success(trimmed)
        }
    }

    suspend fun login(
        serverUrl: String,
        email: String,
        password: String,
        installId: String,
        deviceLabel: String,
        defaultTimezone: String = "Asia/Shanghai",
    ): Result<LoginSuccessResult> {
        val baseUrl = validateServerUrl(serverUrl).getOrElse { return Result.failure(it) }
        return runCatching {
            val resp = httpClient.post("$baseUrl/api/mobile/v1/session") {
                contentType(ContentType.Application.Json)
                setBody(
                    buildJsonObject {
                        put("email", email.trim())
                        put("password", password)
                        put("timezone", defaultTimezone)
                        put("clientType", "android-app")
                        put("installId", installId)
                        put("deviceLabel", deviceLabel)
                    }.toString()
                )
            }
            val text = resp.bodyAsText()
            if (resp.status != HttpStatusCode.Created && resp.status != HttpStatusCode.OK) {
                throw mapError(resp.status.value, text)
            }
            val obj = json.parseToJsonElement(text).jsonObject
            val token = obj["token"]?.jsonPrimitive?.content ?: throw SyncApiError.Http(resp.status.value, "response")
            val expiresAt = obj["expiresAt"]?.jsonPrimitive?.long ?: 0L
            val tz = obj["timezone"]?.jsonPrimitive?.content ?: defaultTimezone
            val account = obj["account"]?.jsonObject ?: throw SyncApiError.Http(resp.status.value, "response")
            val acctId = account["id"]?.jsonPrimitive?.content ?: ""
            val acctEmail = account["email"]?.jsonPrimitive?.content ?: email.trim()
            val scope = obj["scope"]?.jsonArray?.mapNotNull { it.jsonPrimitive.content } ?: listOf("bookkeeping", "todos", "projects")
            LoginSuccessResult(
                token = token,
                session = MobileAccountSession(
                    serverUrl = baseUrl,
                    accountId = acctId,
                    email = acctEmail,
                    timezone = tz,
                    installId = installId,
                    expiresAtMs = expiresAt,
                    scope = scope,
                ),
            )
        }.recoverCatching { throw asSyncError(it) }
    }

    suspend fun logout(serverUrl: String, token: String): Result<Unit> {
        val baseUrl = validateServerUrl(serverUrl).getOrElse { return Result.failure(it) }
        return runCatching {
            val resp = httpClient.delete("$baseUrl/api/mobile/v1/session") {
                header(HttpHeaders.Authorization, "Bearer $token")
            }
            if (resp.status != HttpStatusCode.NoContent && resp.status != HttpStatusCode.OK) {
                throw mapError(resp.status.value, resp.bodyAsText())
            }
        }.recoverCatching { throw asSyncError(it) }
    }

    suspend fun postOperation(
        serverUrl: String,
        token: String,
        op: PendingOperationRecord,
    ): Result<OperationApplyResponse> {
        val baseUrl = validateServerUrl(serverUrl).getOrElse { return Result.failure(it) }
        return runCatching {
            val payload = buildJsonObject {
                put("operationId", op.operationId)
                put("entity", op.entity)
                put("action", op.action)
                put("id", op.targetId)
                if (op.date != null) put("date", op.date)
                if (op.projectId != null) put("projectId", op.projectId)
                put("base", op.base)
                put("changes", op.changes)
            }
            val resp = httpClient.post("$baseUrl/api/mobile/v1/operations") {
                header(HttpHeaders.Authorization, "Bearer $token")
                contentType(ContentType.Application.Json)
                setBody(payload.toString())
            }
            val text = resp.bodyAsText()
            if (resp.status != HttpStatusCode.OK && resp.status != HttpStatusCode.Created) {
                throw mapError(resp.status.value, text)
            }
            val obj = json.parseToJsonElement(text).jsonObject
            OperationApplyResponse(
                operationId = obj["operationId"]?.jsonPrimitive?.content ?: op.operationId,
                status = obj["status"]?.jsonPrimitive?.content ?: "applied",
                revision = obj["revision"]?.jsonPrimitive?.long ?: 0L,
                updatedAt = obj["updatedAt"]?.jsonPrimitive?.long ?: 0L,
                refreshScopes = obj["refreshScopes"]?.jsonArray?.map { it.jsonPrimitive.content } ?: emptyList(),
            )
        }.recoverCatching { throw asSyncError(it) }
    }

    internal suspend fun readPage(session: MobileAccountSession, token: String, path: String, params: Map<String, String>): JsonObject {
        val base = validateServerUrl(session.serverUrl).getOrThrow()
        val resp = httpClient.get("$base/api/mobile/v1/$path") {
            header(HttpHeaders.Authorization, "Bearer $token")
            params.forEach { (key, value) -> parameter(key, value) }
        }
        val text = resp.bodyAsText()
        if (resp.status != HttpStatusCode.OK) throw mapError(resp.status.value, text)
        return json.parseToJsonElement(text).jsonObject
    }

    suspend fun fetchRemindersDelta(
        serverUrl: String,
        token: String,
        sinceMs: Long,
        installId: String,
    ): Result<ReminderDeltaDto> {
        val baseUrl = validateServerUrl(serverUrl).getOrElse { return Result.failure(it) }
        return runCatching {
            val resp = httpClient.get("$baseUrl/api/mobile/v1/reminders/delta") {
                header(HttpHeaders.Authorization, "Bearer $token")
                parameter("since", sinceMs)
                parameter("installId", installId)
            }
            val text = resp.bodyAsText()
            if (resp.status != HttpStatusCode.OK) {
                throw mapError(resp.status.value, text)
            }
            json.decodeFromString(ReminderDeltaDto.serializer(), text)
        }.recoverCatching { throw asSyncError(it) }
    }

    suspend fun postReminderReceipts(
        serverUrl: String,
        token: String,
        installId: String,
        permissionState: String,
        receipts: List<ReminderReceiptDto>,
    ): Result<Pair<Int, Int>> {
        val baseUrl = validateServerUrl(serverUrl).getOrElse { return Result.failure(it) }
        return runCatching {
            val payload = buildJsonObject {
                put("installId", installId)
                put("permissionState", permissionState)
                put(
                    "receipts",
                    buildJsonArray {
                        receipts.forEach { r ->
                            add(
                                buildJsonObject {
                                    put("todoId", r.todoId)
                                    put("reminderVersion", r.reminderVersion)
                                    put("status", r.status)
                                    if (r.reason != null) put("reason", r.reason)
                                    put("confirmedAt", r.confirmedAt)
                                }
                            )
                        }
                    },
                )
            }
            val resp = httpClient.post("$baseUrl/api/mobile/v1/reminders/receipts") {
                header(HttpHeaders.Authorization, "Bearer $token")
                contentType(ContentType.Application.Json)
                setBody(payload.toString())
            }
            val text = resp.bodyAsText()
            if (resp.status != HttpStatusCode.OK) {
                throw mapError(resp.status.value, text)
            }
            val obj = json.parseToJsonElement(text).jsonObject
            val accepted = obj["accepted"]?.jsonPrimitive?.longOrNull?.toInt() ?: 0
            val staleIgnored = obj["staleIgnored"]?.jsonPrimitive?.longOrNull?.toInt() ?: 0
            accepted to staleIgnored
        }.recoverCatching { throw asSyncError(it) }
    }

    private fun mapError(status: Int, body: String): SyncApiError {
        val obj = runCatching { json.parseToJsonElement(body).jsonObject }.getOrNull()
        val code = obj?.get("error")?.jsonPrimitive?.content ?: "http_$status"
        return when (code) {
            "mobile_disabled" -> SyncApiError.MobileDisabled
            "not_eligible" -> SyncApiError.NotEligible
            "v2_sync_required" -> SyncApiError.V2SyncRequired
            "invalid_credentials" -> SyncApiError.InvalidCredentials
            "session_expired" -> SyncApiError.SessionExpired
            "session_revoked" -> SyncApiError.SessionRevoked
            "operation_id_conflict" -> SyncApiError.OperationIdConflict
            "payload_too_large" -> SyncApiError.PayloadTooLarge
            "legacy_reminder_overwrite" -> SyncApiError.LegacyReminderOverwrite
            "deleted" -> SyncApiError.DeletedConflict(
                entity = obj?.get("entity")?.jsonPrimitive?.content ?: "",
                targetId = obj?.get("id")?.jsonPrimitive?.content ?: "",
            )
            "field_conflict" -> {
                val fields = mutableMapOf<String, JsonElement>()
                obj?.get("conflicts")?.jsonArray?.forEach { entry ->
                    val cObj = entry.jsonObject
                    val field = cObj["field"]?.jsonPrimitive?.content ?: return@forEach
                    val srvVal = cObj["serverValue"] ?: JsonPrimitive("")
                    fields[field] = srvVal
                }
                SyncApiError.FieldConflict(
                    entity = obj?.get("entity")?.jsonPrimitive?.content ?: "",
                    targetId = obj?.get("id")?.jsonPrimitive?.content ?: "",
                    revision = obj?.get("revision")?.jsonPrimitive?.longOrNull ?: 0L,
                    serverFields = fields,
                )
            }
            else -> SyncApiError.Http(status, code)
        }
    }

    private fun asSyncError(t: Throwable): SyncApiError =
        when (t) {
            is kotlinx.coroutines.CancellationException -> throw t
            is SyncApiError -> t
            else -> SyncApiError.Network("connection_failed")
        }
}
