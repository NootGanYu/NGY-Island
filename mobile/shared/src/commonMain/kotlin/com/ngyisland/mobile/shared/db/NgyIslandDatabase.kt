package com.ngyisland.mobile.shared.db

import androidx.room.ConstructedBy
import androidx.room.Database
import androidx.room.RoomDatabase
import androidx.room.RoomDatabaseConstructor
import androidx.sqlite.driver.bundled.BundledSQLiteDriver

@Database(
    entities = [
        IsolatedSampleEntity::class,
    ],
    version = 1,
    exportSchema = true,
)
@ConstructedBy(NgyIslandDatabaseConstructor::class)
abstract class NgyIslandDatabase : RoomDatabase() {
    abstract fun isolatedSampleDao(): IsolatedSampleDao
}

@Suppress("NO_ACTUAL_FOR_EXPECT")
expect object NgyIslandDatabaseConstructor : RoomDatabaseConstructor<NgyIslandDatabase> {
    override fun initialize(): NgyIslandDatabase
}

fun configureDatabase(builder: RoomDatabase.Builder<NgyIslandDatabase>): NgyIslandDatabase {
    return builder
        .setDriver(BundledSQLiteDriver())
        .setQueryCoroutineContext(ioDispatcher)
        .build()
}
