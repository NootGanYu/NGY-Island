package com.ngyisland.mobile.shared.db

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "isolated_sample_records")
data class IsolatedSampleEntity(
    @PrimaryKey val id: String,
    val title: String,
    val note: String,
    val createdAtMs: Long,
    val updatedAtMs: Long,
)
