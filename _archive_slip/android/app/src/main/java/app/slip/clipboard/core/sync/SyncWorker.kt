package app.slip.clipboard.core.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.slip.clipboard.core.database.ClipboardEntity
import app.slip.clipboard.core.database.SlipDatabase
import app.slip.clipboard.core.database.SyncState
import app.slip.clipboard.core.datastore.SlipPreferences
import app.slip.clipboard.core.network.SlipBackend
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.flow.first
import java.time.Instant
import java.util.concurrent.TimeUnit

/**
 * Battery-safe background synchronization worker.
 * 1. Purges expired local records (never uploads expired entries).
 * 2. Skips cloud calls in Guest mode or when sync is paused.
 * 3. Pushes pending outbox items idempotently.
 * 4. Pulls canonical live snapshot and reconciles safely.
 * Never overwrites the Android system clipboard.
 */
class SyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val db = SlipDatabase.getInstance(applicationContext)
        val dao = db.clipboardDao()
        val prefs = SlipPreferences(applicationContext)
        val nowMs = System.currentTimeMillis()

        // Always enforce local 15-day expiration, even while offline or in Guest mode.
        dao.purgeExpired(nowMs)

        val user = try {
            FirebaseAuth.getInstance().currentUser
        } catch (_: Exception) {
            null
        } ?: return Result.success()

        if (prefs.syncPaused.first()) return Result.success()

        val backend = SlipBackend()
        if (!backend.isConfigured) return Result.success()

        val deviceId = prefs.getOrCreateDeviceId()

        return try {
            val reg = backend.registerDevice(deviceId)
            if (!reg.ok) {
                if (reg.error == "device_revoked") return Result.failure()
                return Result.retry()
            }

            // Push pending non-expired items in a batch.
            val pending = dao.getPendingForUpload(user.uid, nowMs)
            if (pending.isNotEmpty()) {
                val payload = pending.map { item ->
                    SlipBackend.itemPayload(
                        id = item.id,
                        content = item.content,
                        capturedIso = Instant.ofEpochMilli(item.capturedAtMs).toString(),
                    )
                }
                val pushRes = backend.pushItems(deviceId, payload)
                if (!pushRes.ok) {
                    if (pushRes.error == "device_revoked") return Result.failure()
                    return Result.retry()
                }
                pushRes.results.forEach { res ->
                    val original = pending.getOrNull(res.index) ?: return@forEach
                    when (res.status) {
                        "synced", "existing", "deduplicated" -> {
                            val remote = res.item
                            if (remote != null) {
                                if (remote.id != original.id) {
                                    dao.deleteById(original.id)
                                }
                                dao.upsert(
                                    ClipboardEntity(
                                        id = remote.id,
                                        ownerId = user.uid,
                                        deviceId = remote.deviceId,
                                        content = remote.content,
                                        contentType = remote.contentType,
                                        origin = remote.origin,
                                        capturedAtMs = Instant.parse(remote.capturedAt).toEpochMilli(),
                                        expiresAtMs = Instant.parse(remote.expiresAt).toEpochMilli(),
                                        syncState = SyncState.SYNCED,
                                    ),
                                )
                            } else {
                                dao.updateSyncState(original.id, SyncState.SYNCED, null)
                            }
                        }
                        "rejected" -> {
                            dao.updateSyncState(original.id, SyncState.REJECTED, res.reason)
                        }
                    }
                }
            }

            // Pull full snapshot and reconcile safely.
            val pullRes = backend.pullItems(deviceId)
            if (!pullRes.ok) {
                if (pullRes.error == "device_revoked") return Result.failure()
                return Result.retry()
            }
            prefs.setSyncPaused(pullRes.syncPaused)

            val freshNow = System.currentTimeMillis()
            val liveEntities = pullRes.items.mapNotNull { remote ->
                val expiresMs = runCatching { Instant.parse(remote.expiresAt).toEpochMilli() }.getOrNull()
                    ?: return@mapNotNull null
                if (expiresMs <= freshNow) return@mapNotNull null
                val capturedMs = runCatching { Instant.parse(remote.capturedAt).toEpochMilli() }
                    .getOrDefault(freshNow)
                ClipboardEntity(
                    id = remote.id,
                    ownerId = user.uid,
                    deviceId = remote.deviceId,
                    content = remote.content,
                    contentType = remote.contentType,
                    origin = remote.origin,
                    capturedAtMs = capturedMs,
                    expiresAtMs = expiresMs,
                    syncState = SyncState.SYNCED,
                )
            }
            if (liveEntities.isNotEmpty()) {
                dao.upsertAll(liveEntities)
            }
            if (pullRes.complete) {
                if (liveEntities.isNotEmpty()) {
                    dao.pruneSyncedNotIn(user.uid, liveEntities.map { it.id })
                } else {
                    dao.pruneSyncedNotIn(user.uid, listOf("__none__"))
                }
            }

            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    companion object {
        private const val UNIQUE_PERIODIC = "slip-periodic-sync"
        private const val UNIQUE_NOW = "slip-sync-now"

        private val networkConstraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        fun schedulePeriodic(context: Context) {
            val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(networkConstraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_PERIODIC,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        }

        fun enqueueNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<SyncWorker>()
                .setConstraints(networkConstraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_NOW,
                ExistingWorkPolicy.REPLACE,
                request,
            )
        }
    }
}
