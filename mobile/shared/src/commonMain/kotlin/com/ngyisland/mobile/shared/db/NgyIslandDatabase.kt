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
    ],
    version = 2,
    exportSchema = true,
)
@ConstructedBy(NgyIslandDatabaseConstructor::class)
abstract class NgyIslandDatabase : RoomDatabase() {
    abstract fun isolatedSampleDao(): IsolatedSampleDao
    abstract fun reminderPlanDao(): ReminderPlanDao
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

fun configureDatabase(builder: RoomDatabase.Builder<NgyIslandDatabase>): NgyIslandDatabase {
    return builder
        .addMigrations(MIGRATION_1_2)
        .setDriver(BundledSQLiteDriver())
        .setQueryCoroutineContext(ioDispatcher)
        .build()
}
