package com.ngyisland.mobile.shared.db

import android.content.Context
import androidx.room.Room

fun createAndroidDatabase(context: Context, dbName: String = "ngy_island.db"): NgyIslandDatabase {
    val appContext = context.applicationContext
    val dbFile = appContext.getDatabasePath(dbName)
    return configureDatabase(
        Room.databaseBuilder<NgyIslandDatabase>(
            context = appContext,
            name = dbFile.absolutePath,
        )
    )
}
