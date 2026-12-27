package app.slip.clipboard.core.datastore

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import java.util.UUID

private val Context.slipDataStore by preferencesDataStore(name = "slip_prefs")

class SlipPreferences(private val context: Context) {
    private object Keys {
        val DEVICE_ID = stringPreferencesKey("device_id")
        val SYNC_PAUSED = booleanPreferencesKey("sync_paused")
        val FOREGROUND_CAPTURE = booleanPreferencesKey("foreground_capture")
        val LAST_USER_ID = stringPreferencesKey("last_user_id")
    }

    val syncPaused: Flow<Boolean> = context.slipDataStore.data.map { it[Keys.SYNC_PAUSED] ?: false }
    val foregroundCapture: Flow<Boolean> =
        context.slipDataStore.data.map { it[Keys.FOREGROUND_CAPTURE] ?: true }
    val lastUserId: Flow<String?> = context.slipDataStore.data.map { it[Keys.LAST_USER_ID] }

    suspend fun getOrCreateDeviceId(): String {
        val current = context.slipDataStore.data.first()[Keys.DEVICE_ID]
        if (!current.isNullOrBlank()) return current
        val created = UUID.randomUUID().toString()
        context.slipDataStore.edit { it[Keys.DEVICE_ID] = created }
        return created
    }

    suspend fun setSyncPaused(paused: Boolean) {
        context.slipDataStore.edit { it[Keys.SYNC_PAUSED] = paused }
    }

    suspend fun setForegroundCapture(enabled: Boolean) {
        context.slipDataStore.edit { it[Keys.FOREGROUND_CAPTURE] = enabled }
    }

    suspend fun setLastUserId(uid: String?) {
        context.slipDataStore.edit {
            if (uid == null) it.remove(Keys.LAST_USER_ID)
            else it[Keys.LAST_USER_ID] = uid
        }
    }
}
