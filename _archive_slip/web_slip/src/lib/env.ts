const raw = import.meta.env as Record<string, string | undefined>;

function readEnv(...keys: string[]): string {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return '';
}

export const clientEnv = {
  supabaseUrl: readEnv('VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL').replace(/\/+$/, ''),
  supabasePublishableKey: readEnv(
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  ),
  siteUrl: readEnv('VITE_SITE_URL', 'NEXT_PUBLIC_SITE_URL') || window.location.origin,
  firebaseApiKey: readEnv('VITE_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_API_KEY'),
  firebaseAuthDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'),
  firebaseProjectId: readEnv('VITE_FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID'),
  firebaseAppId: readEnv('VITE_FIREBASE_APP_ID', 'NEXT_PUBLIC_FIREBASE_APP_ID'),
};

export const isFirebaseConfigured = Boolean(
  clientEnv.firebaseApiKey &&
    clientEnv.firebaseAuthDomain &&
    clientEnv.firebaseProjectId &&
    clientEnv.firebaseAppId,
);

export const isSupabaseConfigured = Boolean(
  clientEnv.supabaseUrl && clientEnv.supabasePublishableKey,
);
