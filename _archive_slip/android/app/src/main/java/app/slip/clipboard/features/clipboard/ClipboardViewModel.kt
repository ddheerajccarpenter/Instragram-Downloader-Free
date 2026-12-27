package app.slip.clipboard.features.clipboard

import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.slip.clipboard.SlipApplication
import app.slip.clipboard.core.database.ClipboardEntity
import app.slip.clipboard.core.database.SyncState
import app.slip.clipboard.core.network.SlipBackend
import app.slip.clipboard.core.security.SensitiveFilter
import app.slip.clipboard.core.sync.SyncWorker
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.UUID

private const val FIFTEEN_DAYS_MS = 15L * 24L * 60L * 60L * 1000L

data class ClipboardUiState(
    val userId: String? = null,
    val userEmail: String? = null,
    val items: List<ClipboardEntity> = emptyList(),
    val searchQuery: String = "",
    val syncPaused: Boolean = false,
    val guestItemsPendingMigration: Int = 0,
    val statusMessage: String? = null,
    val copiedItemId: String? = null,
)

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class ClipboardViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as SlipApplication
    private val dao = app.database.clipboardDao()
    private val prefs = app.preferences
    private val backend = SlipBackend()

    private val authUid = MutableStateFlow(currentFirebaseUser()?.uid)
    private val authEmail = MutableStateFlow(currentFirebaseUser()?.email)
    private val searchQuery = MutableStateFlow("")
    private val statusMessage = MutableStateFlow<String?>(null)
    private val copiedItemId = MutableStateFlow<String?>(null)
    private val guestMigrationCount = MutableStateFlow(0)

    private val authListener = FirebaseAuth.AuthStateListener { auth ->
        val nextUser = auth.currentUser
        val prevUid = authUid.value
        if (prevUid != null && prevUid != nextUser?.uid) {
            // Prevent previous account's cached entries from appearing on a shared phone.
            viewModelScope.launch { dao.clearForOwner(prevUid) }
        }
        authUid.value = nextUser?.uid
        authEmail.value = nextUser?.email
        viewModelScope.launch {
            prefs.setLastUserId(nextUser?.uid)
            if (nextUser != null) {
                guestMigrationCount.value = dao.countGuestLive(System.currentTimeMillis())
                SyncWorker.enqueueNow(app)
            } else {
                guestMigrationCount.value = 0
            }
        }
    }

    private val liveItemsFlow = authUid.flatMapLatest { uid ->
        dao.observeLive(uid, System.currentTimeMillis())
    }

    val uiState: StateFlow<ClipboardUiState> = combine(
        authUid,
        authEmail,
        liveItemsFlow,
        searchQuery,
        prefs.syncPaused,
        guestMigrationCount,
        statusMessage,
        copiedItemId,
    ) { values ->
        val uid = values[0] as String?
        val email = values[1] as String?
        @Suppress("UNCHECKED_CAST")
        val items = values[2] as List<ClipboardEntity>
        val query = values[3] as String
        val paused = values[4] as Boolean
        val migration = values[5] as Int
        val status = values[6] as String?
        val copied = values[7] as String?

        val filtered = if (query.isBlank()) {
            items
        } else {
            val q = query.trim().lowercase()
            items.filter { it.content.lowercase().contains(q) }
        }

        ClipboardUiState(
            userId = uid,
            userEmail = email,
            items = filtered,
            searchQuery = query,
            syncPaused = paused,
            guestItemsPendingMigration = migration,
            statusMessage = status,
            copiedItemId = copied,
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = ClipboardUiState(),
    )

    init {
        runCatching {
            FirebaseAuth.getInstance().addAuthStateListener(authListener)
        }
        viewModelScope.launch {
            dao.purgeExpired(System.currentTimeMillis())
        }
    }

    override fun onCleared() {
        runCatching {
            FirebaseAuth.getInstance().removeAuthStateListener(authListener)
        }
    }

    fun onSearchChange(value: String) {
        searchQuery.value = value
    }

    fun clearStatus() {
        statusMessage.value = null
    }

    /**
     * Reads clipboard while app has focus (Android 10+ compliant).
     * Never silently uploads items flagged sensitive by the OS or local filter.
     */
    fun captureFromClipboard(context: Context) {
        val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = manager.primaryClip ?: run {
            statusMessage.value = "Clipboard is empty."
            return
        }
        if (clip.itemCount == 0) {
            statusMessage.value = "Clipboard is empty."
            return
        }
        if (SensitiveFilter.isMarkedSensitive(clip.description)) {
            statusMessage.value = "Clipboard is marked sensitive by Android and was kept off Slip."
            return
        }
        val text = clip.getItemAt(0).coerceToText(context)?.toString()?.trim().orEmpty()
        if (text.isEmpty()) {
            statusMessage.value = "No text found on clipboard."
            return
        }
        saveEntry(text, origin = "android")
    }

    fun saveEntry(rawContent: String, origin: String = "android") {
        val content = rawContent.trim().take(10_000)
        if (content.isEmpty()) return

        if (SensitiveFilter.looksSensitive(content)) {
            statusMessage.value =
                "Looks sensitive (OTP, password, key, or card). Blocked from cloud sync."
            return
        }

        viewModelScope.launch {
            val uid = authUid.value
            val deviceId = prefs.getOrCreateDeviceId()
            val nowMs = System.currentTimeMillis()
            val entity = ClipboardEntity(
                id = UUID.randomUUID().toString(),
                ownerId = uid,
                deviceId = deviceId,
                content = content,
                contentType = SensitiveFilter.classifyContent(content),
                origin = origin,
                capturedAtMs = nowMs,
                expiresAtMs = nowMs + FIFTEEN_DAYS_MS,
                syncState = if (uid != null) SyncState.PENDING else SyncState.LOCAL_ONLY,
            )
            dao.upsert(entity)
            if (uid != null) {
                SyncWorker.enqueueNow(app)
                statusMessage.value = "Saved locally and queued for sync."
            } else {
                statusMessage.value = "Saved locally (Guest mode)."
            }
        }
    }

    fun copyToSystemClipboard(context: Context, item: ClipboardEntity) {
        val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        manager.setPrimaryClip(ClipData.newPlainText("Slip", item.content))
        copiedItemId.value = item.id
        statusMessage.value = "Copied to clipboard."
    }

    fun deleteItem(item: ClipboardEntity) {
        viewModelScope.launch {
            dao.deleteById(item.id)
            if (item.ownerId != null && backend.isConfigured) {
                val deviceId = prefs.getOrCreateDeviceId()
                runCatching { backend.deleteItem(item.id, deviceId) }
            }
        }
    }

    fun clearHistory() {
        viewModelScope.launch {
            val uid = authUid.value
            dao.clearForOwner(uid)
            if (uid != null && backend.isConfigured) {
                val deviceId = prefs.getOrCreateDeviceId()
                runCatching { backend.clearHistory(deviceId) }
            }
            statusMessage.value = "Clipboard history cleared."
        }
    }

    fun toggleSyncPaused(paused: Boolean) {
        viewModelScope.launch {
            prefs.setSyncPaused(paused)
            if (authUid.value != null && backend.isConfigured) {
                runCatching { backend.setSyncPaused(paused) }
                if (!paused) SyncWorker.enqueueNow(app)
            }
            statusMessage.value = if (paused) "Sync paused." else "Sync resumed."
        }
    }

    fun triggerSyncNow() {
        if (authUid.value == null) {
            statusMessage.value = "Sign in to sync across devices."
            return
        }
        SyncWorker.enqueueNow(app)
        statusMessage.value = "Sync started."
    }

    fun migrateGuestHistory() {
        val uid = authUid.value ?: return
        viewModelScope.launch {
            val migrated = dao.migrateGuestToOwner(uid, System.currentTimeMillis())
            guestMigrationCount.value = 0
            if (migrated > 0) {
                SyncWorker.enqueueNow(app)
                statusMessage.value = "Migrated $migrated local entries to your cloud account."
            }
        }
    }

    fun dismissGuestMigration() {
        guestMigrationCount.value = 0
    }

    fun signOut() {
        val prevUid = authUid.value
        viewModelScope.launch {
            if (prevUid != null) dao.clearForOwner(prevUid)
            runCatching { FirebaseAuth.getInstance().signOut() }
            statusMessage.value = "Signed out. Local account cache cleared."
        }
    }

    private fun currentFirebaseUser() = runCatching { FirebaseAuth.getInstance().currentUser }.getOrNull()
}
