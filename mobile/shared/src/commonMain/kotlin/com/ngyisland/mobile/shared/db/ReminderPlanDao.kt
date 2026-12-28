package com.ngyisland.mobile.shared.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface ReminderPlanDao {
    @Query("SELECT * FROM reminder_plans WHERE accountScope = :accountScope AND deleted = 0 ORDER BY remindAtMs ASC")
    fun observeActivePlans(accountScope: String): Flow<List<ReminderPlanEntity>>

    @Query("SELECT * FROM reminder_plans WHERE accountScope = :accountScope")
    suspend fun listAllForAccount(accountScope: String): List<ReminderPlanEntity>

    @Query("SELECT * FROM reminder_plans WHERE accountScope = :accountScope AND todoId = :todoId LIMIT 1")
    suspend fun findPlan(accountScope: String, todoId: String): ReminderPlanEntity?

    @Upsert
    suspend fun upsertPlan(entity: ReminderPlanEntity)

    @Query("DELETE FROM reminder_plans WHERE accountScope = :accountScope")
    suspend fun deleteAllForAccount(accountScope: String)

    @Query("SELECT * FROM local_snoozes WHERE accountScope = :accountScope AND active = 1")
    suspend fun listActiveSnoozes(accountScope: String): List<LocalSnoozeEntity>

    @Query("SELECT * FROM local_snoozes WHERE snoozeId = :snoozeId LIMIT 1")
    suspend fun findSnooze(snoozeId: String): LocalSnoozeEntity?

    @Upsert
    suspend fun upsertSnooze(entity: LocalSnoozeEntity)

    @Query("UPDATE local_snoozes SET active = 0 WHERE accountScope = :accountScope AND todoId = :todoId AND active = 1")
    suspend fun deactivateSnoozesForTodo(accountScope: String, todoId: String)

    @Query("DELETE FROM local_snoozes WHERE accountScope = :accountScope")
    suspend fun deleteAllSnoozesForAccount(accountScope: String)
}
