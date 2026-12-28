package com.ngyisland.mobile.shared.db

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "reminder_plans",
    indices = [
        Index(value = ["accountScope", "todoId"], unique = true),
        Index(value = ["accountScope", "remindAtMs"]),
    ],
)
data class ReminderPlanEntity(
    @PrimaryKey val planKey: String,
    val accountScope: String,
    val todoId: String,
    val title: String,
    val businessDate: String,
    val remindAtMs: Long?,
    val reminderVersion: Long,
    val completed: Boolean,
    val deleted: Boolean,
    val registrationState: String,
    val registeredVersion: Long?,
    val registeredAtMs: Long?,
    val lastFiredVersion: Long?,
    val lastFiredAtMs: Long?,
    val overdueFlag: Boolean,
    val updatedAtMs: Long,
)

@Entity(
    tableName = "local_snoozes",
    indices = [
        Index(value = ["accountScope", "todoId"]),
    ],
)
data class LocalSnoozeEntity(
    @PrimaryKey val snoozeId: String,
    val accountScope: String,
    val todoId: String,
    val parentReminderVersion: Long,
    val snoozeUntilMs: Long,
    val active: Boolean,
    val firedAtMs: Long?,
)
