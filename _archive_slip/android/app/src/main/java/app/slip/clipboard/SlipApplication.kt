package app.slip.clipboard

import android.app.Application
import app.slip.clipboard.core.database.SlipDatabase
import app.slip.clipboard.core.datastore.SlipPreferences
import app.slip.clipboard.core.sync.SyncWorker

class SlipApplication : Application() {
    val database: SlipDatabase by lazy { SlipDatabase.getInstance(this) }
    val preferences: SlipPreferences by lazy { SlipPreferences(this) }

    override fun onCreate() {
        super.onCreate()
        SyncWorker.schedulePeriodic(this)
    }
}
