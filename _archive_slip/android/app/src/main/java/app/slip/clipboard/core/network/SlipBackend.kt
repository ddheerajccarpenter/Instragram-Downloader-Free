package app.slip.clipboard.core.network

import android.os.Build
import app.slip.clipboard.BuildConfig
import com.google.firebase.auth.FirebaseAuth
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.tasks.await
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

@Serializable
data class RemoteClipboardItem(
    val id: String,
    val content: String,
    @SerialName("content_type") val contentType: String,
    @SerialName("captured_at") val capturedAt: String,
    @SerialName("received_at") val receivedAt: String,
    @SerialName("expires_at") val expiresAt: String,
    @SerialName("device_id") val deviceId: String,
    val origin: String,
)

@Serializable
data class PushItemResult(
    val index: Int,
    val id: String? = null,
    val status: String,
    val reason: String? = null,
    val item: RemoteClipboardItem? = null,
)

@Serializable
data class PushResponse(
    val ok: Boolean,
    val results: List<PushItemResult> = emptyList(),
    val error: String? = null,
)

@Serializable
data class PullResponse(
    val ok: Boolean,
    val complete: Boolean = false,
    val items: List<RemoteClipboardItem> = emptyList(),
    @SerialName("sync_paused") val syncPaused: Boolean = false,
    val error: String? = null,
)

@Serializable
data class SimpleOkResponse(
    val ok: Boolean,
    val error: String? = null,
)

/**
 * Connects native Android to Supabase Postgres RPCs using the signed-in
 * Firebase Auth ID token via `accessToken` (do NOT install supabase-kt Auth).
 */
class SlipBackend {
    val isConfigured: Boolean =
        BuildConfig.SUPABASE_URL.isNotBlank() && BuildConfig.SUPABASE_PUBLISHABLE_KEY.isNotBlank()

    private val client: SupabaseClient? by lazy {
        if (!isConfigured) return@lazy null
        createSupabaseClient(
            supabaseUrl = BuildConfig.SUPABASE_URL,
            supabaseKey = BuildConfig.SUPABASE_PUBLISHABLE_KEY,
        ) {
            install(Postgrest)
            accessToken = {
                try {
                    FirebaseAuth.getInstance().currentUser?.getIdToken(false)?.await()?.token
                } catch (_: Exception) {
                    null
                }
            }
        }
    }

    suspend fun registerDevice(deviceId: String): SimpleOkResponse {
        val c = client ?: return SimpleOkResponse(ok = false, error = "not_configured")
        val name = "${Build.MANUFACTURER} ${Build.MODEL}".trim().take(80).ifBlank { "Android Device" }
        val params = buildJsonObject {
            put("p_device_id", deviceId)
            put("p_name", name)
            put("p_platform", "android")
            put("p_app_version", BuildConfig.VERSION_NAME)
        }
        return c.postgrest.rpc("register_device", params).decodeAs()
    }

    suspend fun pushItems(deviceId: String, items: List<JsonObject>): PushResponse {
        val c = client ?: return PushResponse(ok = false, error = "not_configured")
        val params = buildJsonObject {
            put("p_device_id", deviceId)
            putJsonArray("p_items") {
                items.forEach { add(it) }
            }
        }
        return c.postgrest.rpc("push_clipboard_items", params).decodeAs()
    }

    suspend fun pullItems(deviceId: String, limit: Int = 1000): PullResponse {
        val c = client ?: return PullResponse(ok = false, error = "not_configured")
        val params = buildJsonObject {
            put("p_device_id", deviceId)
            put("p_limit", limit)
        }
        return c.postgrest.rpc("pull_clipboard_items", params).decodeAs()
    }

    suspend fun deleteItem(itemId: String, deviceId: String): SimpleOkResponse {
        val c = client ?: return SimpleOkResponse(ok = false, error = "not_configured")
        val params = buildJsonObject {
            put("p_item_id", itemId)
            put("p_device_id", deviceId)
        }
        return c.postgrest.rpc("delete_clipboard_item", params).decodeAs()
    }

    suspend fun clearHistory(deviceId: String): SimpleOkResponse {
        val c = client ?: return SimpleOkResponse(ok = false, error = "not_configured")
        val params = buildJsonObject {
            put("p_device_id", deviceId)
        }
        return c.postgrest.rpc("clear_clipboard_history", params).decodeAs()
    }

    suspend fun setSyncPaused(paused: Boolean): SimpleOkResponse {
        val c = client ?: return SimpleOkResponse(ok = false, error = "not_configured")
        val params = buildJsonObject {
            put("p_paused", paused)
        }
        return c.postgrest.rpc("set_sync_paused", params).decodeAs()
    }

    companion object {
        fun itemPayload(id: String, content: String, capturedIso: String): JsonObject =
            buildJsonObject {
                put("id", JsonPrimitive(id))
                put("content", JsonPrimitive(content))
                put("captured_at", JsonPrimitive(capturedIso))
            }

        @Suppress("unused")
        fun emptyArray(): JsonArray = JsonArray(emptyList())
    }
}
