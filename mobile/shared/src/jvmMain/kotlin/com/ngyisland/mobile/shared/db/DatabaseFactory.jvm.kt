package com.ngyisland.mobile.shared.db

import androidx.room.Room
import java.io.File

fun createJvmDatabase(dbPath: String): NgyIslandDatabase {
    val file = File(dbPath)
    file.parentFile?.mkdirs()
    return configureDatabase(
        Room.databaseBuilder<NgyIslandDatabase>(
            name = file.absolutePath,
        )
    )
}
