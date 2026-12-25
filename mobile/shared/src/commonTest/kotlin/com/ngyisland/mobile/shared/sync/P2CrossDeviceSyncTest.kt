package com.ngyisland.mobile.shared.sync

import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class P2CrossDeviceSyncTest {
    @Test
    fun offlineQueueOrdersParentProjectBeforeChildItemsWithoutBlockingIndependentOps() {
        val childItem = PendingOperationRecord(
            operationId = "op-child",
            accountKey = "acc#1",
            entity = "projectItem",
            action = "create",
            targetId = "item-1",
            projectId = "proj-1",
            createdAtMs = 1_000L,
        )
        val independentTodo = PendingOperationRecord(
            operationId = "op-todo",
            accountKey = "acc#1",
            entity = "todo",
            action = "create",
            targetId = "todo-1",
            date = "2026-12-24",
            createdAtMs = 1_100L,
        )
        val parentProject = PendingOperationRecord(
            operationId = "op-proj",
            accountKey = "acc#1",
            entity = "project",
            action = "create",
            targetId = "proj-1",
            createdAtMs = 1_200L,
        )

        val sorted = OfflineSyncRules.sortQueueRespectingDependencies(
            listOf(childItem, independentTodo, parentProject)
        )
        assertEquals(listOf("op-proj", "op-todo", "op-child"), sorted.map { it.operationId })

        val ready = OfflineSyncRules.selectReadyOperations(sorted)
        assertEquals(listOf("op-proj", "op-todo"), ready.map { it.operationId })
    }

    @Test
    fun threeWayMergeMergesDifferentFieldsPreservesSameFieldConflictAndHonorsDeleteWins() {
        val base = mapOf(
            "title" to JsonPrimitive("原始标题"),
            "remindAt" to JsonPrimitive(1_766_500_000_000L),
            "completed" to JsonPrimitive(false),
        )
        val localDiff = mapOf(
            "title" to JsonPrimitive("手机改标题"),
            "remindAt" to JsonPrimitive(1_766_500_000_000L),
            "completed" to JsonPrimitive(false),
        )
        val remoteDiff = mapOf(
            "title" to JsonPrimitive("原始标题"),
            "remindAt" to JsonPrimitive(1_766_500_600_000L),
            "completed" to JsonPrimitive(false),
        )
        val merged = OfflineSyncRules.threeWayMergeTodo(
            accountKey = "acc#1",
            todoId = "todo-1",
            base = base,
            local = localDiff,
            remote = remoteDiff,
            remoteDeleted = false,
            serverRevision = 5L,
            nowMs = 1_766_500_100_000L,
        )
        assertTrue(merged.conflicts.isEmpty())
        assertEquals(JsonPrimitive("手机改标题"), merged.mergedFields["title"])
        assertEquals(1_766_500_600_000L, merged.effectiveRemindAtMs)

        // Same-field reminder conflict: keep both candidates, execute server time before manual choice
        val localSame = base + ("remindAt" to JsonPrimitive(1_766_500_300_000L))
        val conflictOutcome = OfflineSyncRules.threeWayMergeTodo(
            accountKey = "acc#1",
            todoId = "todo-1",
            base = base,
            local = localSame,
            remote = remoteDiff,
            remoteDeleted = false,
            serverRevision = 6L,
            nowMs = 1_766_500_200_000L,
        )
        assertEquals(1, conflictOutcome.conflicts.size)
        assertEquals("remindAt", conflictOutcome.conflicts.single().field)
        assertEquals(1_766_500_600_000L, conflictOutcome.effectiveRemindAtMs)

        // Delete wins over late local edit
        val deletedOutcome = OfflineSyncRules.threeWayMergeTodo(
            accountKey = "acc#1",
            todoId = "todo-1",
            base = base,
            local = localSame,
            remote = remoteDiff,
            remoteDeleted = true,
            serverRevision = 7L,
            nowMs = 1_766_500_300_000L,
        )
        assertTrue(deletedOutcome.deletedWins)
        assertNull(deletedOutcome.effectiveRemindAtMs)
    }

    @Test
    fun businessDateAndOfflineMidnightCarryoverResolution() {
        // 2026-12-24 16:30:00Z == 2026-12-25 00:30:00 Asia/Shanghai
        val utcMs = 1_798_129_800_000L
        assertEquals("2026-12-25", OfflineSyncRules.accountBusinessDate(utcMs, "Asia/Shanghai"))
        assertEquals("2026-12-24", OfflineSyncRules.accountBusinessDate(utcMs, "UTC"))

        val link = CarryoverLink(
            sourceTodoId = "todo-yesterday",
            targetTodoId = "todo-today",
            sourceDate = "2026-12-24",
            targetDate = "2026-12-25",
        )
        val resolved = OfflineSyncRules.resolveOfflineMidnightCompletion(
            sourceTodoId = "todo-yesterday",
            carryoverLinks = listOf(link),
            activeTargetIds = setOf("todo-today"),
        )
        val applied = assertIs<CarryoverResolution.ApplyToTarget>(resolved)
        assertEquals("todo-today", applied.targetTodoId)
        assertEquals("2026-12-25", applied.targetDate)

        // Missing link must keep manual instead of guessing by title
        val missing = OfflineSyncRules.resolveOfflineMidnightCompletion(
            sourceTodoId = "todo-unlinked",
            carryoverLinks = listOf(link),
            activeTargetIds = setOf("todo-today"),
        )
        assertIs<CarryoverResolution.KeepPendingManual>(missing)

        // Ambiguous links must keep manual
        val ambiguous = OfflineSyncRules.resolveOfflineMidnightCompletion(
            sourceTodoId = "todo-yesterday",
            carryoverLinks = listOf(
                link,
                link.copy(targetTodoId = "todo-today-2"),
            ),
            activeTargetIds = setOf("todo-today", "todo-today-2"),
        )
        assertIs<CarryoverResolution.KeepPendingManual>(ambiguous)
    }

    @Test
    fun accountSessionKeyIsolatesDifferentServerAndAccountPairs() {
        val scheme = "https"
        val hostA = "$scheme://sync-a.example"
        val hostB = "$scheme://sync-b.example"
        val sessionA = MobileAccountSession(
            serverUrl = hostA,
            accountId = "u1",
            email = "a@example.test",
            installId = "install-1",
            expiresAtMs = 9_999_999L,
        )
        val sessionB = sessionA.copy(serverUrl = hostB)
        assertTrue(sessionA.accountKey != sessionB.accountKey)
        assertEquals(listOf("bookkeeping", "todos", "projects"), sessionA.scope)
    }
}
