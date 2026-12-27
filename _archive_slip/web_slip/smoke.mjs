// Smoke test for Slip — Universal Clipboard (Firebase Auth + Supabase DB).
//
// Prerequisites:
//   1. Supabase Third-Party Auth configured for your Firebase project ID
//      (supabase/config.jsonc -> auth.third_party.firebase).
//   2. Firebase users receive the custom claim `{ role: "authenticated" }`.
//   3. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and
//      NEXT_PUBLIC_FIREBASE_API_KEY (or FIREBASE_WEB_API_KEY) in web/.env.local
//      or the environment.

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

function parseEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    out[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return out;
}

const env = {
  ...parseEnv(new URL('../.env.local', import.meta.url)),
  ...process.env,
};

const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const firebaseApiKey = env.NEXT_PUBLIC_FIREBASE_API_KEY || env.FIREBASE_WEB_API_KEY;

if (!supabaseUrl || !supabaseKey || !firebaseApiKey) {
  console.error(
    'Missing required env vars: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_FIREBASE_API_KEY.',
  );
  process.exit(1);
}

async function firebaseSignUp(email, password) {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const data = await res.json();
  if (!res.ok || !data.idToken) {
    throw new Error(`Firebase signUp failed: ${data.error?.message ?? res.status}`);
  }
  return { uid: data.localId, idToken: data.idToken };
}

const mk = (idToken) =>
  createClient(supabaseUrl, supabaseKey, {
    accessToken: async () => idToken,
  });

const emailA = `smokeA_${Date.now()}@example.com`;
const emailB = `smokeB_${Date.now()}@example.com`;
const pw = 'Passw0rd!Test';

const userA = await firebaseSignUp(emailA, pw);
const userB = await firebaseSignUp(emailB, pw);
console.log('firebase signup A ok', userA.uid);
console.log('firebase signup B ok', userB.uid);

const A = mk(userA.idToken);
const B = mk(userB.idToken);

console.log('ctx', JSON.stringify((await A.rpc('get_account_context')).data));
const devA = crypto.randomUUID();
let r = await A.rpc('register_device', {
  p_device_id: devA,
  p_name: 'Pixel Test',
  p_platform: 'android',
  p_app_version: '1.0.0',
});
console.log('register', JSON.stringify(r.data), r.error?.message ?? '');

const now = new Date();
const items = [
  { id: crypto.randomUUID(), content: 'Hello from Android 👋', captured_at: now.toISOString() },
  { id: crypto.randomUUID(), content: 'https://example.com/docs', captured_at: new Date(now - 3600e3).toISOString() },
  { id: crypto.randomUUID(), content: '123456', captured_at: now.toISOString() },
  { id: crypto.randomUUID(), content: 'old item', captured_at: new Date(now - 16 * 86400e3).toISOString() },
  { id: crypto.randomUUID(), content: 'Hello from Android 👋', captured_at: now.toISOString() },
];

r = await A.rpc('push_clipboard_items', { p_device_id: devA, p_items: items });
console.log(
  'push',
  r.error?.message ?? JSON.stringify(r.data.results.map((x) => [x.status, x.reason, x.item?.origin])),
);
const dupId = items[0].id;
r = await A.rpc('push_clipboard_items', { p_device_id: devA, p_items: [items[0]] });
console.log('push idem', r.data.results.map((x) => x.status));
r = await A.rpc('pull_clipboard_items', { p_device_id: devA, p_limit: 100 });
console.log('pull', r.data.ok, r.data.complete, r.data.items.length, r.data.items.map((i) => i.content_type));
console.log('B sees items:', (await B.from('clipboard_items').select('id')).data?.length);
r = await B.rpc('delete_clipboard_item', { p_item_id: dupId });
console.log('B delete A item', JSON.stringify(r.data));
r = await B.rpc('push_clipboard_items', { p_device_id: devA, p_items: [items[0]] });
console.log('B push with A device', JSON.stringify(r.data));
r = await A.rpc('admin_verify_context', { p_admin_id: userA.uid, p_mfa_verified: false });
console.log('A calls admin rpc:', r.error?.code ?? JSON.stringify(r.data));
r = await A.rpc('delete_clipboard_item', { p_item_id: dupId });
console.log('A delete', JSON.stringify(r.data));
console.log('A ctx admin?', (await A.rpc('get_account_context')).data.is_admin);
