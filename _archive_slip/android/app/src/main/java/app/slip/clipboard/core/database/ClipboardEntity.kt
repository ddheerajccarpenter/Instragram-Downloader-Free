package app.slip.clipboard.core.database

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

object SyncState {
    const val LOCAL_ONLY = "local_only"
    const val PENDING = "pending"
    const val SYNCED = "synced"
    const val REJECTED = "rejected"
}

@Entity(
    tableName = "clipboard_items",
    indices = [
        Index(value = ["ownerId", "expiresAtMs"]),
        Index(value = ["syncState"]),
    ],
)
data class ClipboardEntity(
    @PrimaryKey val id: String,
    /** Null for Guest (local-only) entries; Firebase UID string when signed in. */
    val ownerId: String?,
    val deviceId: String,
    val content: String,
    val contentType: String,
    val origin: String,
    val capturedAtMs: Long,
    val expiresAtMs: Long,
    val syncState: String,
    val rejectReason: String? = null,
)
