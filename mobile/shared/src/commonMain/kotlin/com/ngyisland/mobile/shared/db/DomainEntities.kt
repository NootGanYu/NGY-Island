package com.ngyisland.mobile.shared.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query

@Entity(tableName = "todo_items")
data class TodoItemEntity(
    @PrimaryKey val id: String,
    val accountKey: String,
    val businessDate: String,
    val title: String,
    val completed: Boolean,
    val remindAtMs: Long?,
    val reminderVersion: Long,
    val deleted: Boolean,
    val updatedAtMs: Long,
)

@Entity(tableName = "ledger_entries")
data class LedgerEntryEntity(
    @PrimaryKey val id: String,
    val accountKey: String,
    val kind: String,
    val category: String,
    val amountCents: Long,
    val note: String,
    val businessDate: String,
    val occurredAtMs: Long,
    val deleted: Boolean,
)

@Entity(tableName = "projects")
data class ProjectEntity(
    @PrimaryKey val id: String,
    val accountKey: String,
    val name: String,
    val description: String,
    val archived: Boolean,
    val deleted: Boolean,
    val updatedAtMs: Long,
)

@Entity(tableName = "project_items")
data class ProjectItemEntity(
    @PrimaryKey val id: String,
    val accountKey: String,
    val projectId: String,
    val title: String,
    val detail: String,
    val status: String,
    val deleted: Boolean,
    val updatedAtMs: Long,
)

@Entity(tableName = "pending_operations")
data class PendingOperationEntity(
    @PrimaryKey val operationId: String,
    val accountKey: String,
    val entity: String,
    val action: String,
    val targetId: String,
    val payloadJson: String,
    val createdAtMs: Long,
    val attemptCount: Int,
    val lastError: String?,
)

@Entity(tableName = "sync_conflicts")
data class SyncConflictEntity(
    @PrimaryKey val conflictId: String,
    val accountKey: String,
    val entity: String,
    val targetId: String,
    val field: String,
    val localValueJson: String?,
    val serverValueJson: String?,
    val serverRevision: Long,
    val createdAtMs: Long,
)

@Dao
interface DomainDataDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTodo(item: TodoItemEntity)

    @Query("SELECT * FROM todo_items WHERE accountKey = :accountKey AND deleted = 0 ORDER BY businessDate DESC, updatedAtMs DESC")
    suspend fun listTodos(accountKey: String): List<TodoItemEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertLedger(entry: LedgerEntryEntity)

    @Query("SELECT * FROM ledger_entries WHERE accountKey = :accountKey AND deleted = 0 ORDER BY occurredAtMs DESC")
    suspend fun listLedger(accountKey: String): List<LedgerEntryEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertProject(project: ProjectEntity)

    @Query("SELECT * FROM projects WHERE accountKey = :accountKey AND deleted = 0 ORDER BY updatedAtMs DESC")
    suspend fun listProjects(accountKey: String): List<ProjectEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertProjectItem(item: ProjectItemEntity)

    @Query("SELECT * FROM project_items WHERE accountKey = :accountKey AND deleted = 0 ORDER BY updatedAtMs DESC")
    suspend fun listProjectItems(accountKey: String): List<ProjectItemEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPendingOp(op: PendingOperationEntity)

    @Query("SELECT * FROM pending_operations WHERE accountKey = :accountKey ORDER BY createdAtMs ASC")
    suspend fun listPendingOps(accountKey: String): List<PendingOperationEntity>

    @Query("DELETE FROM pending_operations WHERE operationId = :operationId")
    suspend fun deletePendingOp(operationId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertConflict(conflict: SyncConflictEntity)

    @Query("SELECT * FROM sync_conflicts WHERE accountKey = :accountKey ORDER BY createdAtMs DESC")
    suspend fun listConflicts(accountKey: String): List<SyncConflictEntity>

    @Query("DELETE FROM sync_conflicts WHERE conflictId = :conflictId")
    suspend fun deleteConflict(conflictId: String)
}
