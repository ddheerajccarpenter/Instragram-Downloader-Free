package app.slip.clipboard

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import app.slip.clipboard.core.database.ClipboardEntity
import app.slip.clipboard.core.database.SyncState
import app.slip.clipboard.core.security.SensitiveFilter
import app.slip.clipboard.core.sync.SyncWorker
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.util.UUID

private const val FIFTEEN_DAYS_MS = 15L * 24L * 60L * 60L * 1000L

/**
 * Policy-compliant Android Share Sheet capture receiver (`ACTION_SEND`, text/plain).
 * Works in both Guest mode (local-only) and authenticated mode (queued for sync).
 */
class ShareCaptureActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val sharedText = if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()?.take(10_000).orEmpty()
        } else {
            ""
        }

        if (sharedText.isEmpty()) {
            finish()
            return
        }

        if (SensitiveFilter.looksSensitive(sharedText)) {
            Toast.makeText(
                this,
                "Blocked: looks sensitive and will not be synced.",
                Toast.LENGTH_SHORT,
            ).show()
            finish()
            return
        }

        val app = application as SlipApplication
        val pendingResult = this
        CoroutineScope(Dispatchers.IO).launch {
            val uid = runCatching { FirebaseAuth.getInstance().currentUser?.uid }.getOrNull()
            val deviceId = app.preferences.getOrCreateDeviceId()
            val nowMs = System.currentTimeMillis()
            app.database.clipboardDao().upsert(
                ClipboardEntity(
                    id = UUID.randomUUID().toString(),
                    ownerId = uid,
                    deviceId = deviceId,
                    content = sharedText,
                    contentType = SensitiveFilter.classifyContent(sharedText),
                    origin = "android",
                    capturedAtMs = nowMs,
                    expiresAtMs = nowMs + FIFTEEN_DAYS_MS,
                    syncState = if (uid != null) SyncState.PENDING else SyncState.LOCAL_ONLY,
                ),
            )
            if (uid != null) SyncWorker.enqueueNow(app)
            runOnUiThread {
                Toast.makeText(
                    pendingResult,
                    if (uid != null) "Saved to Slip and queued for sync." else "Saved locally to Slip.",
                    Toast.LENGTH_SHORT,
                ).show()
                finish()
            }
        }
    }
}
