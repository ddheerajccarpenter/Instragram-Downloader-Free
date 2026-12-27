package app.slip.clipboard.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ClipboardDao {
    @Query(
        """
        SELECT * FROM clipboard_items
        WHERE ((:ownerId IS NULL AND ownerId IS NULL) OR ownerId = :ownerId)
          AND expiresAtMs > :nowMs
        ORDER BY capturedAtMs DESC
        """,
    )
    fun observeLive(ownerId: String?, nowMs: Long): Flow<List<ClipboardEntity>>

    @Query(
        """
        SELECT * FROM clipboard_items
        WHERE ownerId = :ownerId
          AND syncState = 'pending'
          AND expiresAtMs > :nowMs
        ORDER BY capturedAtMs ASC
        LIMIT :limit
        """,
    )
    suspend fun getPendingForUpload(
        ownerId: String,
        nowMs: Long,
        limit: Int = 100,
    ): List<ClipboardEntity>

    @Query(
        """
        SELECT COUNT(*) FROM clipboard_items
        WHERE ownerId IS NULL AND expiresAtMs > :nowMs
        """,
    )
    suspend fun countGuestLive(nowMs: Long): Int

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<ClipboardEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: ClipboardEntity)

    @Query("DELETE FROM clipboard_items WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query(
        """
        DELETE FROM clipboard_items
        WHERE ((:ownerId IS NULL AND ownerId IS NULL) OR ownerId = :ownerId)
        """,
    )
    suspend fun clearForOwner(ownerId: String?)

    @Query(
        """
        DELETE FROM clipboard_items
        WHERE ownerId = :ownerId AND syncState = 'synced' AND id NOT IN (:liveIds)
        """,
    )
    suspend fun pruneSyncedNotIn(ownerId: String, liveIds: List<String>)

    @Query("DELETE FROM clipboard_items WHERE expiresAtMs <= :nowMs")
    suspend fun purgeExpired(nowMs: Long): Int

    @Query(
        """
        UPDATE clipboard_items
        SET syncState = :state, rejectReason = :reason
        WHERE id = :id
        """,
    )
    suspend fun updateSyncState(id: String, state: String, reason: String?)

    @Query(
        """
        UPDATE clipboard_items
        SET ownerId = :ownerId, syncState = 'pending'
        WHERE ownerId IS NULL AND expiresAtMs > :nowMs
        """,
    )
    suspend fun migrateGuestToOwner(ownerId: String, nowMs: Long): Int
}
