// Slip — self-service permanent account deletion.
//
// The caller authenticates with their own Firebase ID token. Stored
// administrator image files are removed first; only then is the Supabase
// profile deleted (cascading to devices, clipboard items, sync events,
// entitlements and image job rows). If Firebase credentials are configured,
// the Firebase Auth user is deleted server-side too; otherwise the response
// sets `firebase_user_deleted: false` so the client calls `currentUser.delete()`.

import {
  HttpError,
  errorResponse,
  handleFunctionError,
  jsonResponse,
  originAllowed,
  preflightResponse,
} from "../_shared/http.ts";
import { deleteFirebaseUser, verifyFirebaseIdToken } from "../_shared/firebase.ts";
import { bearerToken, rpc } from "../_shared/supa.ts";
import { storageDelete } from "../_shared/storage.ts";

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return preflightResponse(req);
  if (!originAllowed(origin)) {
    return errorResponse(403, "origin_not_allowed", origin);
  }
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", origin);

  try {
    const token = bearerToken(req);
    if (!token) throw new HttpError(401, "missing_token");
    const user = await verifyFirebaseIdToken(token);

    // 1. Remove stored image-job files belonging to this user (if any).
    const listed = await rpc("service_account_image_paths", { p_user_id: user.uid });
    if (!listed?.ok) throw new HttpError(502, "account_cleanup_failed");

    const paths: string[] = [];
    for (const job of (listed.jobs ?? []) as Array<{ paths?: unknown }>) {
      if (Array.isArray(job.paths)) {
        for (const path of job.paths) {
          if (typeof path === "string" && path.length > 0) paths.push(path);
        }
      }
    }
    if (paths.length > 0) {
      try {
        await storageDelete(paths);
      } catch {
        // Do not delete the account while stored files remain; the caller can retry.
        throw new HttpError(502, "account_cleanup_failed");
      }
    }

    // 2. Delete the Supabase profile. All owned rows cascade.
    const deleted = await rpc("service_delete_account", { p_user_id: user.uid });
    if (!deleted?.ok && deleted?.error !== "user_not_found") {
      throw new HttpError(500, "account_delete_failed");
    }

    // 3. Delete the Firebase Auth user if server credentials are configured.
    const firebaseUserDeleted = await deleteFirebaseUser(user.uid, token);

    return jsonResponse(
      { ok: true, deleted: true, firebase_user_deleted: firebaseUserDeleted },
      { origin },
    );
  } catch (error) {
    return handleFunctionError(error, origin, "account-delete");
  }
});
