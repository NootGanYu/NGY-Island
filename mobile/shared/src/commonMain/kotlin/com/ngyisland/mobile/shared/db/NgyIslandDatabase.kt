package com.ngyisland.mobile.shared.db

import androidx.room.ConstructedBy
import androidx.room.Database
import androidx.room.RoomDatabase
import androidx.room.RoomDatabaseConstructor
import androidx.room.migration.Migration
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL

@Database(
    entities = [
        IsolatedSampleEntity::class,
        ReminderPlanEntity::class,
        LocalSnoozeEntity::class,
        TodoItemEntity::class,
        LedgerEntryEntity::class,
        ProjectEntity::class,
        ProjectItemEntity::class,
        PendingOperationEntity::class,
        SyncConflictEntity::class,
    ],
    version = 3,
    exportSchema = true,
)
@ConstructedBy(NgyIslandDatabaseConstructor::class)
abstract class NgyIslandDatabase : RoomDatabase() {
    abstract fun isolatedSampleDao(): IsolatedSampleDao
    abstract fun reminderPlanDao(): ReminderPlanDao
    abstract fun domainDataDao(): DomainDataDao
}

@Suppress("NO_ACTUAL_FOR_EXPECT")
expect object NgyIslandDatabaseConstructor : RoomDatabaseConstructor<NgyIslandDatabase> {
    override fun initialize(): NgyIslandDatabase
}

val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(connection: SQLiteConnection) {
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `reminder_plans` (
                `planKey` TEXT NOT NULL,
                `accountScope` TEXT NOT NULL,
                `todoId` TEXT NOT NULL,
                `title` TEXT NOT NULL,
                `businessDate` TEXT NOT NULL,
                `remindAtMs` INTEGER,
                `reminderVersion` INTEGER NOT NULL,
                `completed` INTEGER NOT NULL,
                `deleted` INTEGER NOT NULL,
                `registrationState` TEXT NOT NULL,
                `registeredVersion` INTEGER,
                `registeredAtMs` INTEGER,
                `lastFiredVersion` INTEGER,
                `lastFiredAtMs` INTEGER,
                `overdueFlag` INTEGER NOT NULL,
                `updatedAtMs` INTEGER NOT NULL,
                PRIMARY KEY(`planKey`)
            )
            """.trimIndent()
        )
        connection.execSQL(
            "CREATE UNIQUE INDEX IF NOT EXISTS `index_reminder_plans_accountScope_todoId` ON `reminder_plans` (`accountScope`, `todoId`)"
        )
        connection.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_reminder_plans_accountScope_remindAtMs` ON `reminder_plans` (`accountScope`, `remindAtMs`)"
        )
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `local_snoozes` (
                `snoozeId` TEXT NOT NULL,
                `accountScope` TEXT NOT NULL,
                `todoId` TEXT NOT NULL,
                `parentReminderVersion` INTEGER NOT NULL,
                `snoozeUntilMs` INTEGER NOT NULL,
                `active` INTEGER NOT NULL,
                `firedAtMs` INTEGER,
                PRIMARY KEY(`snoozeId`)
            )
            """.trimIndent()
        )
        connection.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_local_snoozes_accountScope_todoId` ON `local_snoozes` (`accountScope`, `todoId`)"
        )
    }
}

val MIGRATION_2_3 = object : Migration(2, 3) {
    override fun migrate(connection: SQLiteConnection) {
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `todo_items` (
                `id` TEXT NOT NULL,
                `accountKey` TEXT NOT NULL,
                `businessDate` TEXT NOT NULL,
                `title` TEXT NOT NULL,
                `completed` INTEGER NOT NULL,
                `remindAtMs` INTEGER,
                `reminderVersion` INTEGER NOT NULL,
                `deleted` INTEGER NOT NULL,
                `updatedAtMs` INTEGER NOT NULL,
                PRIMARY KEY(`id`)
            )
            """.trimIndent()
        )
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `ledger_entries` (
                `id` TEXT NOT NULL,
                `accountKey` TEXT NOT NULL,
                `kind` TEXT NOT NULL,
                `category` TEXT NOT NULL,
                `amountCents` INTEGER NOT NULL,
                `note` TEXT NOT NULL,
                `businessDate` TEXT NOT NULL,
                `occurredAtMs` INTEGER NOT NULL,
                `deleted` INTEGER NOT NULL,
                PRIMARY KEY(`id`)
            )
            """.trimIndent()
        )
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `projects` (
                `id` TEXT NOT NULL,
                `accountKey` TEXT NOT NULL,
                `name` TEXT NOT NULL,
                `description` TEXT NOT NULL,
                `archived` INTEGER NOT NULL,
                `deleted` INTEGER NOT NULL,
                `updatedAtMs` INTEGER NOT NULL,
                PRIMARY KEY(`id`)
            )
            """.trimIndent()
        )
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `project_items` (
                `id` TEXT NOT NULL,
                `accountKey` TEXT NOT NULL,
                `projectId` TEXT NOT NULL,
                `title` TEXT NOT NULL,
                `detail` TEXT NOT NULL,
                `status` TEXT NOT NULL,
                `deleted` INTEGER NOT NULL,
                `updatedAtMs` INTEGER NOT NULL,
                PRIMARY KEY(`id`)
            )
            """.trimIndent()
        )
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `pending_operations` (
                `operationId` TEXT NOT NULL,
                `accountKey` TEXT NOT NULL,
                `entity` TEXT NOT NULL,
                `action` TEXT NOT NULL,
                `targetId` TEXT NOT NULL,
                `payloadJson` TEXT NOT NULL,
                `createdAtMs` INTEGER NOT NULL,
                `attemptCount` INTEGER NOT NULL,
                `lastError` TEXT,
                PRIMARY KEY(`operationId`)
            )
            """.trimIndent()
        )
        connection.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `sync_conflicts` (
                `conflictId` TEXT NOT NULL,
                `accountKey` TEXT NOT NULL,
                `entity` TEXT NOT NULL,
                `targetId` TEXT NOT NULL,
                `field` TEXT NOT NULL,
                `localValueJson` TEXT,
                `serverValueJson` TEXT,
                `serverRevision` INTEGER NOT NULL,
                `createdAtMs` INTEGER NOT NULL,
                PRIMARY KEY(`conflictId`)
            )
            """.trimIndent()
        )
    }
}

fun configureDatabase(builder: RoomDatabase.Builder<NgyIslandDatabase>): NgyIslandDatabase {
    return builder
        .addMigrations(MIGRATION_1_2, MIGRATION_2_3)
        .setDriver(BundledSQLiteDriver())
        .setQueryCoroutineContext(ioDispatcher)
        .build()
}
