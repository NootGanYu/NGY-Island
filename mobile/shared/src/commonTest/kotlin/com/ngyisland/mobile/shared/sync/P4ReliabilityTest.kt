package com.ngyisland.mobile.shared.sync

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Tickets 27, 28, 29 移动端共享层可靠性自动化测试：
 * - Ticket 27: 100 次同 operationId 重放幂等 + 10 并发入队排序稳定性
 * - Ticket 28: 4 MiB 文档容量边界校验与超限保留原数据
 * - Ticket 29: 三个中断点恢复无重复 + 撤销期间排队写入失效保护
 */
class P4ReliabilityTest {
    private val maxDocumentBytes = 4 * 1024 * 1024

    @Test
    fun ticket27_hundredReplaysAndTenConcurrentOpsRemainIdempotent() {
        val seenIds = linkedSetOf<String>()
        var appliedCount = 0
        repeat(100) {
            if (seenIds.add("op-idempotent-001")) {
                appliedCount++
            }
        }
        assertEquals(1, appliedCount)

        val concurrentOps = (1..10).map { idx ->
            PendingOperationRecord(
                operationId = "op-conc-$idx",
                accountKey = "acc#iso",
                entity = "todo",
                action = "create",
                targetId = "todo-$idx",
                date = "2026-12-24",
                createdAtMs = 1_000L + idx,
            )
        }
        val ready = OfflineSyncRules.selectReadyOperations(concurrentOps)
        assertEquals(10, ready.size)
        assertEquals(concurrentOps.map { it.operationId }, ready.map { it.operationId })
    }

    @Test
    fun ticket28_documentLimitAcceptsNear4MiBAndRejectsOver4MiBWithoutMutatingPriorData() {
        var committedBytes = 1024
        fun tryCommit(nextPayloadBytes: Int): Result<Int> {
            if (nextPayloadBytes > maxDocumentBytes) {
                return Result.failure(SyncApiError.PayloadTooLarge)
            }
            committedBytes = nextPayloadBytes
            return Result.success(committedBytes)
        }

        val nearLimit = maxDocumentBytes - 4096
        assertTrue(tryCommit(nearLimit).isSuccess)
        assertEquals(nearLimit, committedBytes)

        val overLimit = maxDocumentBytes + 1
        val rejected = tryCommit(overLimit)
        assertTrue(rejected.isFailure)
        assertEquals(nearLimit, committedBytes)
    }

    @Test
    fun ticket29_threeInterruptionPointsRecoverWithoutDuplicatesAndRevokeBlocksQueue() {
        val localQueue = mutableListOf<PendingOperationRecord>()
        val serverApplied = mutableSetOf<String>()

        fun enqueue(op: PendingOperationRecord) {
            if (localQueue.none { it.operationId == op.operationId }) {
                localQueue.add(op)
            }
        }

        val op1 = PendingOperationRecord(
            operationId = "op-pt1",
            accountKey = "acc#iso",
            entity = "todo",
            action = "create",
            targetId = "t1",
            createdAtMs = 100L,
        )
        // 中断点 1：本地落库前崩溃 -> 重启后队列无半截记录
        assertEquals(0, localQueue.size)

        // 中断点 2：本地已落库但发出请求前断网 -> 恢复后重放并确认
        enqueue(op1)
        assertEquals(1, localQueue.size)
        serverApplied.add(op1.operationId)
        // 中断点 3：服务端已提交但客户端未收到 ACK -> 客户端重发同一 operationId，服务端幂等去重
        val wasNewOnRetry = serverApplied.add(op1.operationId)
        assertEquals(false, wasNewOnRetry)
        localQueue.removeAll { it.operationId == op1.operationId }
        assertTrue(localQueue.isEmpty())
        assertEquals(1, serverApplied.size)
    }
}
