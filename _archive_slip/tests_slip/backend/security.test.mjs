import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  BASE,
  PASSWORD,
  PUBLISHABLE,
  SERVICE,
  callFunction,
  closePool,
  createUser,
  decodeJwt,
  demoteAdmin,
  http,
  makeClient,
  promoteAdmin,
  purgeUser,
  serviceRpc,
  signIn,
  sql,
} from "../helpers.mjs";

let alice;
let bob;
const aliceDevice = randomUUID();
const bobDevice = randomUUID();
let id1;
let id2;

before(async () => {
  alice = await createUser({ prefix: "alice" });
  bob = await createUser({ prefix: "bob" });
});

after(async () => {
  await demoteAdmin(alice?.id).catch(() => {});
  await purgeUser(alice?.id);
  await purgeUser(bob?.id);
  await closePool();
});

test("guests cannot reach tables, RPCs, private schema, or storage", async () => {
  const anon = makeClient();
  const profiles = await anon.from("profiles").select("*");
  assert.ok(profiles.error, "anon must not read profiles");
  const items = await anon.from("clipboard_items").select("*");
  assert.ok(items.error, "anon must not read clipboard_items");

  const ctx = await anon.rpc("get_account_context");
  assert.ok(ctx.error, "anon must not call get_account_context");

  const push = await anon.rpc("push_clipboard_items", {
    p_device_id: randomUUID(),
    p_items: [],
  });
  assert.ok(push.error, "anon must not call push_clipboard_items");

  const restProfiles = await http(`${BASE}/rest/v1/profiles?select=*`);
  assert.ok([401, 403].includes(restProfiles.status), `unexpected ${restProfiles.status}`);

  // Even the service key cannot query the sealed private schema through the API.
  const privateSchema = await http(`${BASE}/rest/v1/user_roles?select=*`, {
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Accept-Profile": "private",
    },
  });
  assert.ok(privateSchema.status >= 400, "private schema must not be exposed via API");

  const roleTable = await http(`${BASE}/rest/v1/user_roles?select=*`);
  assert.ok(roleTable.status >= 400, "user_roles must not exist in public API");

  const publicObject = await fetch(
    `${BASE}/storage/v1/object/public/admin-image-jobs/anything.png`,
  );
  assert.ok(publicObject.status >= 400, "admin-image-jobs bucket must not be public");

  const anonUpload = await fetch(`${BASE}/storage/v1/object/admin-image-jobs/anon.png`, {
    method: "POST",
    headers: {
      apikey: PUBLISHABLE,
      "Content-Type": "image/png",
    },
    body: new Uint8Array([1, 2, 3]),
  });
  assert.ok(anonUpload.status >= 400, "anon must not upload to admin bucket");
});

test("profiles are created lazily on first RPC and only own columns are editable", async () => {
  const ctx = await alice.client.rpc("get_account_context");
  assert.equal(ctx.error, null);
  assert.equal(ctx.data.user_id, alice.id);

  const bobCtx = await bob.client.rpc("get_account_context");
  assert.equal(bobCtx.error, null);

  const own = await alice.client.from("profiles").select("*");
  assert.equal(own.error, null);
  assert.equal(own.data.length, 1);
  assert.equal(own.data[0].id, alice.id);

  const update = await alice.client
    .from("profiles")
    .update({ display_name: "Alice", sync_paused: true })
    .eq("id", alice.id)
    .select("display_name, sync_paused");
  assert.equal(update.error, null);
  assert.equal(update.data[0].display_name, "Alice");
  assert.equal(update.data[0].sync_paused, true);

  // Attempting to change identity / non-granted columns must fail.
  const escalate = await alice.client
    .from("profiles")
    .update({ id: bob.id })
    .eq("id", alice.id);
  assert.ok(escalate.error, "id column must not be updatable");

  // Bob cannot see or change Alice's profile.
  const bobSees = await bob.client.from("profiles").select("id");
  assert.equal(bobSees.error, null);
  assert.deepEqual(bobSees.data.map((r) => r.id), [bob.id]);

  await bob.client.from("profiles").update({ display_name: "Not Alice" }).eq("id", alice.id);
  const aliceRow = await sql(`select display_name from public.profiles where id = $1`, [alice.id]);
  assert.equal(aliceRow[0].display_name, "Alice");
  await alice.client.from("profiles").update({ sync_paused: false }).eq("id", alice.id);
});

test("device registration validates input and isolates users", async () => {
  const reg = await alice.client.rpc("register_device", {
    p_device_id: aliceDevice,
    p_name: "Alice Pixel",
    p_platform: "android",
    p_app_version: "1.0.0-test",
  });
  assert.equal(reg.error, null);
  assert.equal(reg.data.ok, true);
  assert.equal(reg.data.device.id, aliceDevice);
  assert.equal(reg.data.device.platform, "android");

  const badPlatform = await alice.client.rpc("register_device", {
    p_device_id: randomUUID(),
    p_name: "Bad",
    p_platform: "ios",
  });
  assert.equal(badPlatform.data.ok, false);
  assert.equal(badPlatform.data.error, "invalid_platform");

  const badName = await alice.client.rpc("register_device", {
    p_device_id: randomUUID(),
    p_name: "   ",
    p_platform: "android",
  });
  assert.equal(badName.data.error, "invalid_name");

  const nilId = await alice.client.rpc("register_device", {
    p_device_id: "00000000-0000-0000-0000-000000000000",
    p_name: "Nil",
    p_platform: "android",
  });
  assert.equal(nilId.data.error, "invalid_device_id");

  // Direct writes to devices are not allowed.
  const directInsert = await alice.client
    .from("devices")
    .insert({ user_id: alice.id, id: randomUUID(), name: "x", platform: "android" });
  assert.ok(directInsert.error);

  // Bob cannot rename Alice's device.
  await bob.client.from("devices").update({ name: "hacked" }).eq("id", aliceDevice);
  const deviceRow = await sql(
    `select name from public.devices where user_id = $1 and id = $2`,
    [alice.id, aliceDevice],
  );
  assert.equal(deviceRow[0].name, "Alice Pixel");

  // Bob's own device registration.
  const bobReg = await bob.client.rpc("register_device", {
    p_device_id: bobDevice,
    p_name: "Bob Web",
    p_platform: "web",
  });
  assert.equal(bobReg.data.ok, true);

  // Bob cannot use Alice's device id for his own pushes.
  const bobPush = await bob.client.rpc("push_clipboard_items", {
    p_device_id: aliceDevice,
    p_items: [{ id: randomUUID(), content: "intruder", captured_at: new Date().toISOString() }],
  });
  assert.equal(bobPush.error, null);
  assert.equal(bobPush.data.ok, false);
  assert.equal(bobPush.data.error, "device_not_registered");

  const savedDevice = await sql(
    `select session_id from public.devices where user_id = $1 and id = $2`,
    [alice.id, aliceDevice],
  );
  assert.equal(savedDevice[0].session_id, decodeJwt(alice.token).session_id ?? null);
});

test("push and pull enforce validation, idempotency, dedupe and expiry", async () => {
  const now = Date.now();
  id1 = randomUUID();
  id2 = randomUUID();
  const captured1 = new Date(now - 60_000).toISOString();
  const captured2 = new Date(now - 3_600_000).toISOString();

  const push = await alice.client.rpc("push_clipboard_items", {
    p_device_id: aliceDevice,
    p_items: [
      { id: id1, content: "Hello from tests", captured_at: captured1 },
      { id: id2, content: "https://example.test/page", captured_at: captured2 },
      { id: randomUUID(), content: "483920", captured_at: captured1 },
      { id: randomUUID(), content: "password: hunter2", captured_at: captured1 },
      { id: randomUUID(), content: "4111 1111 1111 1111", captured_at: captured1 },
      { id: randomUUID(), content: "-----BEGIN PRIVATE KEY----- abc", captured_at: captured1 },
      { id: randomUUID(), content: "sk_live_abcdefghijklmnop", captured_at: captured1 },
      {
        id: randomUUID(),
        content: "too old",
        captured_at: new Date(now - 15 * 86400_000 - 60_000).toISOString(),
      },
      { id: randomUUID(), content: "", captured_at: captured1 },
      { id: randomUUID(), content: "x".repeat(10001), captured_at: captured1 },
      { id: randomUUID(), content: "future item", captured_at: new Date(now + 3_600_000).toISOString() },
      { id: "00000000-0000-0000-0000-000000000000", content: "nil id", captured_at: captured1 },
      "not-an-object",
    ],
  });
  assert.equal(push.error, null);
  assert.equal(push.data.ok, true);
  const results = push.data.results;
  const byIndex = (i) => results.find((r) => r.index === i);
  assert.equal(byIndex(0).status, "synced");
  assert.equal(byIndex(0).item.origin, "android");
  assert.equal(byIndex(0).item.content_type, "text");
  assert.equal(byIndex(1).status, "synced");
  assert.equal(byIndex(1).item.content_type, "url");
  for (const i of [2, 3, 4, 5, 6]) {
    assert.equal(byIndex(i).status, "rejected", `index ${i}`);
    assert.equal(byIndex(i).reason, "sensitive_blocked", `index ${i}`);
    assert.equal(byIndex(i).item, null);
  }
  assert.equal(byIndex(7).reason, "expired");
  assert.equal(byIndex(8).reason, "invalid_content");
  assert.equal(byIndex(9).reason, "invalid_content");
  assert.equal(byIndex(10).status, "synced");
  assert.ok(Date.parse(byIndex(10).item.captured_at) <= Date.now() + 1000, "future clock clamped");
  const clampedExpiry = Date.parse(byIndex(10).item.expires_at) - Date.parse(byIndex(10).item.captured_at);
  assert.equal(clampedExpiry, 15 * 86400_000);
  assert.equal(byIndex(11).status, "rejected");
  assert.equal(byIndex(12).status, "rejected");

  // Exactly 15 days from original capture, checked in Postgres.
  const expiryCheck = await sql(
    `select expires_at = captured_at + interval '15 days' as fixed, content_type
       from public.clipboard_items where id = $1`,
    [id1],
  );
  assert.equal(expiryCheck[0].fixed, true);

  // Sensitive content is never stored and never logged in sync_events metadata.
  const sensitiveRows = await sql(
    `select count(*)::int as n from public.clipboard_items
      where user_id = $1 and content in ('483920','password: hunter2','sk_live_abcdefghijklmnop')`,
    [alice.id],
  );
  assert.equal(sensitiveRows[0].n, 0);
  const eventTexts = await sql(
    `select coalesce(string_agg(metadata::text, ' '), '') as text from public.sync_events where user_id = $1`,
    [alice.id],
  );
  assert.ok(!eventTexts[0].text.includes("483920"));
  assert.ok(!eventTexts[0].text.includes("Hello from tests"));

  // Idempotent re-push of the same id keeps the original expiry and content.
  const before = await sql(
    `select expires_at, received_at from public.clipboard_items where id = $1`,
    [id1],
  );
  const idem = await alice.client.rpc("push_clipboard_items", {
    p_device_id: aliceDevice,
    p_items: [{ id: id1, content: "Hello from tests", captured_at: new Date(now - 30_000).toISOString() }],
  });
  assert.equal(idem.data.results[0].status, "existing");
  const afterIdem = await sql(
    `select expires_at, received_at from public.clipboard_items where id = $1`,
    [id1],
  );
  assert.deepEqual(afterIdem[0], before[0]);

  // Same content from a new id deduplicates to the canonical live item and
  // does NOT extend its expiration.
  const dupId = randomUUID();
  const dup = await alice.client.rpc("push_clipboard_items", {
    p_device_id: aliceDevice,
    p_items: [{ id: dupId, content: "Hello from tests", captured_at: new Date().toISOString() }],
  });
  assert.equal(dup.data.results[0].status, "deduplicated");
  assert.equal(dup.data.results[0].item.id, id1);
  assert.equal(
    Date.parse(dup.data.results[0].item.expires_at),
    before[0].expires_at.getTime(),
  );
  const rows = await sql(
    `select count(*)::int as n from public.clipboard_items where user_id = $1 and content_hash = encode(extensions.digest(convert_to('Hello from tests','UTF8'),'sha256'),'hex')`,
    [alice.id],
  );
  assert.equal(rows[0].n, 1);

  // Payload-level validation.
  const tooMany = Array.from({ length: 101 }, () => ({
    id: randomUUID(),
    content: "item",
    captured_at: new Date().toISOString(),
  }));
  const tooManyRes = await alice.client.rpc("push_clipboard_items", {
    p_device_id: aliceDevice,
    p_items: tooMany,
  });
  assert.equal(tooManyRes.data.ok, false);
  assert.equal(tooManyRes.data.error, "payload_too_large");

  const notArray = await alice.client.rpc("push_clipboard_items", {
    p_device_id: aliceDevice,
    p_items: { id: id1 },
  });
  assert.equal(notArray.data.error, "invalid_payload");

  // Cross-user id collision is rejected, never overwritten.
  const bobConflict = await bob.client.rpc("push_clipboard_items", {
    p_device_id: bobDevice,
    p_items: [{ id: id1, content: "bob tries to steal id", captured_at: new Date().toISOString() }],
  });
  assert.equal(bobConflict.data.results[0].status, "rejected");
  assert.equal(bobConflict.data.results[0].reason, "id_conflict");
  const original = await sql(
    `select user_id, content from public.clipboard_items where id = $1`,
    [id1],
  );
  assert.equal(original[0].user_id, alice.id);
  assert.equal(original[0].content, "Hello from tests");

  // Pull: only own live items; truncation sets complete=false.
  const pullAlice = await alice.client.rpc("pull_clipboard_items", {
    p_device_id: aliceDevice,
    p_limit: 100,
  });
  assert.equal(pullAlice.data.ok, true);
  assert.equal(pullAlice.data.complete, true);
  const contents = pullAlice.data.items.map((i) => i.content).sort();
  assert.ok(contents.includes("Hello from tests"));
  assert.ok(contents.includes("https://example.test/page"));
  assert.ok(contents.includes("future item"));
  assert.equal(pullAlice.data.items.find((i) => i.id === id1).origin, "android");

  const truncated = await alice.client.rpc("pull_clipboard_items", {
    p_device_id: aliceDevice,
    p_limit: 1,
  });
  assert.equal(truncated.data.complete, false);
  assert.equal(truncated.data.items.length, 1);

  const pullBob = await bob.client.rpc("pull_clipboard_items", { p_device_id: bobDevice });
  assert.equal(pullBob.data.items.length, 0);
  const bobTable = await bob.client.from("clipboard_items").select("*");
  assert.equal(bobTable.error, null);
  assert.equal(bobTable.data.length, 0);

  // Bob cannot delete Alice's item.
  const bobDelete = await bob.client.rpc("delete_clipboard_item", { p_item_id: id1 });
  assert.equal(bobDelete.data.deleted, false);
  const stillThere = await sql(`select count(*)::int as n from public.clipboard_items where id = $1`, [id1]);
  assert.equal(stillThere[0].n, 1);
});

test("direct writes are denied and sync pause / clear / delete are owner-scoped", async () => {
  const insert = await alice.client.from("clipboard_items").insert({
    id: randomUUID(),
    user_id: alice.id,
    device_id: aliceDevice,
    content: "direct",
    content_type: "text",
    content_hash: "0".repeat(64),
    captured_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 1000).toISOString(),
  });
  assert.ok(insert.error, "direct insert must fail");

  const updateItem = await alice.client
    .from("clipboard_items")
    .update({ content: "tampered" })
    .eq("id", id1);
  assert.ok(updateItem.error, "direct update must fail");

  const deleteItem = await alice.client.from("clipboard_items").delete().eq("id", id1);
  assert.ok(deleteItem.error, "direct delete must fail");

  const eventsInsert = await alice.client.from("sync_events").insert({
    user_id: alice.id,
    event_type: "created",
  });
  assert.ok(eventsInsert.error);

  const entInsert = await alice.client.from("user_entitlements").insert({
    user_id: alice.id,
    feature_key: "advanced_search",
    status: "active",
    source: "grant",
  });
  assert.ok(entInsert.error, "clients must never write entitlements");

  const bobEvents = await bob.client.from("sync_events").select("id, user_id");
  assert.equal(bobEvents.error, null);
  assert.ok(bobEvents.data.length >= 1, "bob sees his own device event");
  assert.ok(bobEvents.data.every((row) => row.user_id === bob.id), "RLS hides other users' events");
  const bobVisible = await sql(
    `select count(*)::int as n from public.sync_events where user_id = $1`,
    [bob.id],
  );
  assert.equal(bobEvents.data.length, bobVisible[0].n);
  const aliceTotal = await sql(
    `select count(*)::int as n from public.sync_events where user_id = $1`,
    [alice.id],
  );
  assert.ok(aliceTotal[0].n > 0);

  // Pause flag round-trips and only affects the owner.
  const paused = await alice.client.rpc("set_sync_paused", { p_paused: true });
  assert.equal(paused.data.ok, true);
  const pulled = await alice.client.rpc("pull_clipboard_items", { p_device_id: aliceDevice });
  assert.equal(pulled.data.sync_paused, true);
  const bobPulled = await bob.client.rpc("pull_clipboard_items", { p_device_id: bobDevice });
  assert.equal(bobPulled.data.sync_paused, false);
  await alice.client.rpc("set_sync_paused", { p_paused: false });

  // Bob's item must survive Alice clearing her history.
  const bobItem = randomUUID();
  const bobPush = await bob.client.rpc("push_clipboard_items", {
    p_device_id: bobDevice,
    p_items: [{ id: bobItem, content: "Bob private note", captured_at: new Date().toISOString() }],
  });
  assert.equal(bobPush.data.results[0].status, "synced");

  const cleared = await alice.client.rpc("clear_clipboard_history", { p_device_id: aliceDevice });
  assert.equal(cleared.data.ok, true);
  assert.ok(cleared.data.deleted >= 1);
  const aliceRows = await sql(`select count(*)::int as n from public.clipboard_items where user_id = $1`, [alice.id]);
  assert.equal(aliceRows[0].n, 0);
  const bobRows = await sql(`select count(*)::int as n from public.clipboard_items where user_id = $1`, [bob.id]);
  assert.equal(bobRows[0].n, 1);

  // Delete one item by id.
  const del = await bob.client.rpc("delete_clipboard_item", {
    p_item_id: bobItem,
    p_device_id: bobDevice,
  });
  assert.equal(del.data.deleted, true);
  const bobAfter = await sql(`select count(*)::int as n from public.clipboard_items where user_id = $1`, [bob.id]);
  assert.equal(bobAfter[0].n, 0);
});

test("service-only RPCs cannot be called with a user token", async () => {
  const fns = [
    "admin_verify_context",
    "run_cleanup_expired",
    "service_apply_entitlement_event",
    "service_delete_account",
    "service_account_image_paths",
    "service_begin_storage_sweep",
    "admin_list_image_jobs",
    "admin_create_image_job",
    "service_update_image_job",
  ];
  for (const fn of fns) {
    const res = await http(`${BASE}/rest/v1/rpc/${fn}`, {
      method: "POST",
      token: alice.token,
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.ok(res.status >= 400, `${fn} must be denied to users (got ${res.status})`);
  }
  const svc = await serviceRpc("run_cleanup_expired", { p_trigger: "test" });
  assert.equal(svc.status, 200, JSON.stringify(svc.data));
  assert.equal(svc.data.ok, true);
});

test("revoking a device blocks its sync RPCs immediately", async () => {
  const victim = await signIn(alice.email, PASSWORD);
  const victimDevice = randomUUID();
  const victimReg = await victim.client.rpc("register_device", {
    p_device_id: victimDevice,
    p_name: "Lost phone",
    p_platform: "android",
  });
  assert.equal(victimReg.data.ok, true);

  // Bob cannot revoke Alice's device.
  const bobRevoke = await bob.client.rpc("revoke_device", { p_device_id: victimDevice });
  assert.equal(bobRevoke.data.ok, false);
  assert.equal(bobRevoke.data.error, "device_not_found");

  const revoked = await alice.client.rpc("revoke_device", { p_device_id: victimDevice });
  assert.equal(revoked.data.ok, true);
  assert.equal(revoked.data.revoked, true);

  const push = await victim.client.rpc("push_clipboard_items", {
    p_device_id: victimDevice,
    p_items: [{ id: randomUUID(), content: "after revoke", captured_at: new Date().toISOString() }],
  });
  assert.equal(push.data.ok, false);
  assert.equal(push.data.error, "device_revoked");

  const pull = await victim.client.rpc("pull_clipboard_items", { p_device_id: victimDevice });
  assert.equal(pull.data.ok, false);
  assert.equal(pull.data.error, "device_revoked");

  const deviceRow = await sql(
    `select revoked_at from public.devices where user_id = $1 and id = $2`,
    [alice.id, victimDevice],
  );
  assert.ok(deviceRow[0].revoked_at, "device must be marked revoked");

  // Primary Alice device still works.
  const stillWorks = await alice.client.rpc("pull_clipboard_items", { p_device_id: aliceDevice });
  assert.equal(stillWorks.data.ok, true);
});

test("account context reports server-side admin role and account deletion removes everything", async () => {
  const before = await alice.client.rpc("get_account_context");
  assert.equal(before.data.is_admin, false);
  await promoteAdmin(alice.id);
  const asAdmin = await alice.client.rpc("get_account_context");
  assert.equal(asAdmin.data.is_admin, true);
  await demoteAdmin(alice.id);
  const afterDemote = await alice.client.rpc("get_account_context");
  assert.equal(afterDemote.data.is_admin, false);

  const carol = await createUser({ prefix: "carol" });
  const carolDevice = randomUUID();
  await carol.client.rpc("register_device", {
    p_device_id: carolDevice,
    p_name: "Carol device",
    p_platform: "android",
  });
  await carol.client.rpc("push_clipboard_items", {
    p_device_id: carolDevice,
    p_items: [{ id: randomUUID(), content: "carol secret", captured_at: new Date().toISOString() }],
  });

  const noToken = await callFunction("account-delete", "", {
    method: "POST",
    body: {},
  });
  assert.equal(noToken.status, 401);

  const deleted = await callFunction("account-delete", "", {
    method: "POST",
    token: carol.token,
    body: {},
  });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
  assert.equal(deleted.data.deleted, true);
  assert.equal(typeof deleted.data.firebase_user_deleted, "boolean");

  const checkTables = [
    ["profiles", "id"],
    ["devices", "user_id"],
    ["clipboard_items", "user_id"],
    ["sync_events", "user_id"],
    ["user_entitlements", "user_id"],
  ];
  for (const [table, column] of checkTables) {
    const row = await sql(`select count(*)::int as n from public.${table} where ${column} = $1`, [carol.id]);
    assert.equal(row[0].n, 0, `${table} rows must be removed`);
  }
  if (deleted.data.firebase_user_deleted) {
    const afterDelete = await callFunction("account-delete", "", {
      method: "POST",
      token: carol.token,
      body: {},
    });
    assert.ok([200, 401, 403].includes(afterDelete.status));
  }
});
