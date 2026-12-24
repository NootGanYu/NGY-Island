package com.ngyisland.mobile.shared.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface IsolatedSampleDao {
    @Query("SELECT * FROM isolated_sample_records ORDER BY updatedAtMs DESC")
    fun observeAll(): Flow<List<IsolatedSampleEntity>>

    @Query("SELECT * FROM isolated_sample_records ORDER BY updatedAtMs DESC LIMIT 1")
    fun observeLatest(): Flow<IsolatedSampleEntity?>

    @Query("SELECT * FROM isolated_sample_records WHERE id = :id LIMIT 1")
    suspend fun findById(id: String): IsolatedSampleEntity?

    @Upsert
    suspend fun upsert(entity: IsolatedSampleEntity)

    @Query("DELETE FROM isolated_sample_records")
    suspend fun deleteAll()
}
