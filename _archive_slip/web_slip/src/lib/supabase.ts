import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { clientEnv, isSupabaseConfigured } from './env';
import { getFirebaseIdToken } from './firebase';

let client: SupabaseClient | null = null;

/**
 * Supabase client authenticated strictly with the current Firebase ID token.
 * Do not call `supabase.auth.*` on this client.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase URL and publishable key are not configured yet.');
  }
  if (!client) {
    client = createClient(clientEnv.supabaseUrl, clientEnv.supabasePublishableKey, {
      accessToken: async () => getFirebaseIdToken(false),
    });
  }
  return client;
}

export function edgeFunctionUrl(name: string, action?: string): string {
  const base = clientEnv.supabaseUrl;
  const query = action ? `?action=${encodeURIComponent(action)}` : '';
  return `${base}/functions/v1/${encodeURIComponent(name)}${query}`;
}
