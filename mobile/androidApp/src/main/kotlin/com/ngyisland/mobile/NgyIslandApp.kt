package com.ngyisland.mobile

import android.app.Application
import com.ngyisland.mobile.shared.db.NgyIslandDatabase
import com.ngyisland.mobile.shared.db.createAndroidDatabase
import com.ngyisland.mobile.shared.sample.IsolatedSampleRepository

class NgyIslandApp : Application() {
    val database: NgyIslandDatabase by lazy {
        createAndroidDatabase(this)
    }

    val isolatedSampleRepository: IsolatedSampleRepository by lazy {
        IsolatedSampleRepository(database.isolatedSampleDao())
    }
}
