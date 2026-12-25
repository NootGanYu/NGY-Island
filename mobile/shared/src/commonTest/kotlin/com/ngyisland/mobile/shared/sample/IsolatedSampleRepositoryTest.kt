package com.ngyisland.mobile.shared.sample

import com.ngyisland.mobile.shared.db.IsolatedSampleDao
import com.ngyisland.mobile.shared.db.IsolatedSampleEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

private class FakeIsolatedSampleDao : IsolatedSampleDao {
    private val state = MutableStateFlow<List<IsolatedSampleEntity>>(emptyList())
    var failNextWrite: Boolean = false

    override fun observeAll(): Flow<List<IsolatedSampleEntity>> = state

    override fun observeLatest(): Flow<IsolatedSampleEntity?> = state.map { it.firstOrNull() }

    override suspend fun findById(id: String): IsolatedSampleEntity? = state.value.firstOrNull { it.id == id }

    override suspend fun upsert(entity: IsolatedSampleEntity) {
        if (failNextWrite) {
            failNextWrite = false
            throw IllegalStateException("disk full")
        }
        val next = (state.value.filterNot { it.id == entity.id } + entity)
            .sortedByDescending { it.updatedAtMs }
        state.value = next
    }

    override suspend fun deleteAll() {
        state.value = emptyList()
    }
}

private class FixedClock(private var current: Long) : SampleClock {
    override fun nowMs(): Long = current
    fun advanceBy(deltaMs: Long) {
        current += deltaMs
    }
}

class IsolatedSampleRepositoryTest {
    @Test
    fun saveAndObserveRoundTripsRecord() = runTest {
        val dao = FakeIsolatedSampleDao()
        val clock = FixedClock(1_766_560_000_000L)
        val repo = IsolatedSampleRepository(dao, clock)

        val result = repo.save(SampleDraft(title = "P0 离线样例", note = "仅用于隔离验证"), id = "p0-sample-1")
        assertTrue(result.isSuccess)

        val latest = repo.latestRecord.first()
        assertEquals("p0-sample-1", latest?.id)
        assertEquals("P0 离线样例", latest?.title)
        assertEquals("仅用于隔离验证", latest?.note)
    }

    @Test
    fun blankTitleIsRejectedWithoutFakeSuccess() = runTest {
        val dao = FakeIsolatedSampleDao()
        val repo = IsolatedSampleRepository(dao, FixedClock(1_000L))

        val result = repo.save(SampleDraft(title = "   ", note = "草稿保留"))
        assertTrue(result.isFailure)
        assertIs<SampleWriteError.BlankTitle>(result.exceptionOrNull())
        assertNull(repo.latestRecord.first())
    }

    @Test
    fun storageFailurePreservesInputAndAllowsRetry() = runTest {
        val dao = FakeIsolatedSampleDao().apply { failNextWrite = true }
        val clock = FixedClock(2_000L)
        val repo = IsolatedSampleRepository(dao, clock)
        val draft = SampleDraft(title = "可重试样例", note = "第一次写入失败")

        val failed = repo.save(draft, id = "retry-1")
        assertTrue(failed.isFailure)
        assertIs<SampleWriteError.StorageFailure>(failed.exceptionOrNull())
        assertNull(repo.latestRecord.first())

        clock.advanceBy(500L)
        val retried = repo.save(draft, id = "retry-1")
        assertTrue(retried.isSuccess)
        assertEquals("可重试样例", repo.latestRecord.first()?.title)
    }

    @Test
    fun clearAllRemovesIsolatedSampleRecords() = runTest {
        val dao = FakeIsolatedSampleDao()
        val repo = IsolatedSampleRepository(dao, FixedClock(3_000L))
        repo.save(SampleDraft(title = "待清理样例"), id = "clean-1")
        assertEquals(1, repo.records.first().size)

        assertTrue(repo.clearAll().isSuccess)
        assertTrue(repo.records.first().isEmpty())
    }
}
