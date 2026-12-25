package com.ngyisland.mobile.shared.sample

import com.ngyisland.mobile.shared.db.IsolatedSampleDao
import com.ngyisland.mobile.shared.db.IsolatedSampleEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

data class IsolatedSampleRecord(
    val id: String,
    val title: String,
    val note: String,
    val createdAtMs: Long,
    val updatedAtMs: Long,
)

data class SampleDraft(
    val title: String = "",
    val note: String = "",
)

sealed class SampleWriteError(override val message: String) : Exception(message) {
    data object BlankTitle : SampleWriteError("样例标题不能为空")
    data class StorageFailure(val detail: String) : SampleWriteError("本地写入失败：$detail")
}

interface SampleClock {
    fun nowMs(): Long
}

object SystemSampleClock : SampleClock {
    override fun nowMs(): Long = kotlinx.datetime.Clock.System.now().toEpochMilliseconds()
}

/**
 * 隔离样例仓库（P0 01 号票）：
 * 仅用于本地存储连通性验证，严格与正式账号、同步队列和登录态隔离，
 * 不进入任何云端同步流程，也不形成绕过登录的入口。
 */
class IsolatedSampleRepository(
    private val dao: IsolatedSampleDao,
    private val clock: SampleClock = SystemSampleClock,
) {
    val records: Flow<List<IsolatedSampleRecord>> = dao.observeAll().map { rows ->
        rows.map { it.toDomain() }
    }

    val latestRecord: Flow<IsolatedSampleRecord?> = dao.observeLatest().map { it?.toDomain() }

    suspend fun save(
        draft: SampleDraft,
        id: String = "isolated-sample-${clock.nowMs()}",
    ): Result<IsolatedSampleRecord> {
        val trimmedTitle = draft.title.trim()
        if (trimmedTitle.isEmpty()) {
            return Result.failure(SampleWriteError.BlankTitle)
        }
        val now = clock.nowMs()
        val existing = runCatching { dao.findById(id) }.getOrNull()
        val entity = IsolatedSampleEntity(
            id = id,
            title = trimmedTitle,
            note = draft.note.trim(),
            createdAtMs = existing?.createdAtMs ?: now,
            updatedAtMs = now,
        )
        return try {
            dao.upsert(entity)
            Result.success(entity.toDomain())
        } catch (t: Throwable) {
            Result.failure(SampleWriteError.StorageFailure(t.message ?: "unknown storage error"))
        }
    }

    suspend fun clearAll(): Result<Unit> {
        return try {
            dao.deleteAll()
            Result.success(Unit)
        } catch (t: Throwable) {
            Result.failure(SampleWriteError.StorageFailure(t.message ?: "clear failed"))
        }
    }

    private fun IsolatedSampleEntity.toDomain(): IsolatedSampleRecord = IsolatedSampleRecord(
        id = id,
        title = title,
        note = note,
        createdAtMs = createdAtMs,
        updatedAtMs = updatedAtMs,
    )
}
