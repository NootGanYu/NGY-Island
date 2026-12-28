package com.ngyisland.mobile.shared.sync

import kotlinx.datetime.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * 离线队列排序、并发合并、冲突判定与跨日结转规则引擎（覆盖 Tickets 08/12/14/15）：
 * - 父项目创建严格排在子事项创建之前；同一目标按序，不同独立目标互不阻塞
 * - 不同字段自动三方合并；删除优先（迟到编辑不能使记录复活）
 * - 同字段冲突持久化两个候选；提醒时间冲突在人工选择前执行云端时间
 * - 跨日按账号业务时区归日；离线完成仅凭显式 sourceTodoId->targetTodoId 唯一承接，歧义或缺失保留人工处理
 */
object OfflineSyncRules {
    fun sortQueueRespectingDependencies(ops: List<PendingOperationRecord>): List<PendingOperationRecord> {
        val pendingProjectCreates = ops
            .filter { it.entity == "project" && it.action == "create" }
            .map { it.targetId }
            .toSet()

        return ops.sortedWith(
            compareBy<PendingOperationRecord>(
                { op ->
                    when {
                        op.entity == "project" && op.action == "create" -> 0
                        op.entity == "projectItem" && op.projectId in pendingProjectCreates -> 2
                        else -> 1
                    }
                },
                { it.createdAtMs },
            )
        )
    }

    /**
     * 过滤掉依赖未创建父项目的子事项，避免越序上传，同时不阻塞其他独立记录。
     */
    fun selectReadyOperations(ops: List<PendingOperationRecord>): List<PendingOperationRecord> {
        val sorted = sortQueueRespectingDependencies(ops)
        val uncreatedProjects = sorted
            .filter { it.entity == "project" && it.action == "create" }
            .map { it.targetId }
            .toSet()

        val seenTargets = mutableSetOf<String>()
        val ready = mutableListOf<PendingOperationRecord>()
        for (op in sorted) {
            if (op.entity == "projectItem" && op.action == "create" && op.projectId in uncreatedProjects) {
                continue
            }
            val entityKey = "${op.entity}::${op.targetId}"
            if (entityKey in seenTargets) continue // 同一对象严格按序
            seenTargets.add(entityKey)
            ready.add(op)
        }
        return ready
    }

    data class MergeOutcome(
        val mergedFields: Map<String, JsonElement>,
        val conflicts: List<SyncConflictRecord>,
        val effectiveRemindAtMs: Long?,
        val deletedWins: Boolean,
    )

    fun threeWayMergeTodo(
        accountKey: String,
        todoId: String,
        base: Map<String, JsonElement>,
        local: Map<String, JsonElement>,
        remote: Map<String, JsonElement>,
        remoteDeleted: Boolean,
        serverRevision: Long,
        nowMs: Long,
    ): MergeOutcome {
        if (remoteDeleted) {
            return MergeOutcome(
                mergedFields = emptyMap(),
                conflicts = emptyList(),
                effectiveRemindAtMs = null,
                deletedWins = true,
            )
        }

        val allKeys = (base.keys + local.keys + remote.keys).toSet()
        val merged = mutableMapOf<String, JsonElement>()
        val conflicts = mutableListOf<SyncConflictRecord>()

        for (key in allKeys) {
            val b = base[key]
            val l = local[key]
            val r = remote[key]
            when {
                l == r -> if (l != null) merged[key] = l
                l == b -> if (r != null) merged[key] = r
                r == b -> if (l != null) merged[key] = l
                else -> {
                    // 同字段并发冲突：保留两个候选，暂以云端值生效（提醒冲突暂执行云端时间）
                    if (r != null) merged[key] = r
                    conflicts.add(
                        SyncConflictRecord(
                            conflictId = "conflict_${todoId}_${key}_$serverRevision",
                            accountKey = accountKey,
                            entity = "todo",
                            targetId = todoId,
                            field = key,
                            baseValue = b,
                            localValue = l,
                            serverValue = r,
                            serverRevision = serverRevision,
                            createdAtMs = nowMs,
                        )
                    )
                }
            }
        }

        val isCompleted = merged["completed"]?.toString() == "true"
        val effectiveRemindAt = if (isCompleted) {
            null
        } else {
            merged["remindAt"]?.toString()?.toLongOrNull()
        }

        return MergeOutcome(
            mergedFields = merged,
            conflicts = conflicts,
            effectiveRemindAtMs = effectiveRemindAt,
            deletedWins = false,
        )
    }

    fun accountBusinessDate(epochMs: Long, accountTimeZoneId: String = "Asia/Shanghai"): String {
        val tz = runCatching { TimeZone.of(accountTimeZoneId) }.getOrDefault(TimeZone.of("Asia/Shanghai"))
        val dt = Instant.fromEpochMilliseconds(epochMs).toLocalDateTime(tz)
        return "${dt.year.toString().padStart(4, '0')}-" +
            "${dt.monthNumber.toString().padStart(2, '0')}-" +
            "${dt.dayOfMonth.toString().padStart(2, '0')}"
    }

    /**
     * Ticket 15: 离线跨午夜完成待办的承接项解析：
     * - 仅凭显式 sourceTodoId -> targetTodoId 关联唯一匹配时应用到承接项（绝不回写历史）
     * - 缺失关联或存在多个候选时返回 KeepPendingManual，绝不按标题猜测或另建副本
     */
    fun resolveOfflineMidnightCompletion(
        sourceTodoId: String,
        carryoverLinks: List<CarryoverLink>,
        activeTargetIds: Set<String>,
    ): CarryoverResolution {
        val matches = carryoverLinks.filter { it.sourceTodoId == sourceTodoId }
        if (matches.isEmpty()) {
            return CarryoverResolution.KeepPendingManual("missing_carryover_link")
        }
        val validMatches = matches.filter { it.targetTodoId in activeTargetIds }
        return when (validMatches.size) {
            1 -> CarryoverResolution.ApplyToTarget(
                targetTodoId = validMatches.single().targetTodoId,
                targetDate = validMatches.single().targetDate,
            )
            0 -> CarryoverResolution.KeepPendingManual("carryover_target_missing")
            else -> CarryoverResolution.KeepPendingManual("ambiguous_carryover_targets")
        }
    }
}
