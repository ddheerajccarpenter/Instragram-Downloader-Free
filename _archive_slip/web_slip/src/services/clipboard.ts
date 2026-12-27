import { z } from 'zod';
import { edgeFunctionUrl, getSupabaseClient } from '../lib/supabase';
import { getFirebaseIdToken } from '../lib/firebase';
import { detectWebDeviceName, getWebDeviceId } from '../lib/device';
import { isExpired } from '../lib/sensitive';
import {
  AccountContextSchema,
  DeviceSchema,
  PullResultSchema,
  PushResultSchema,
  type AccountContext,
  type ClipboardItem,
  type Device,
  type PushItemResult,
} from '../lib/schemas';

export async function getAccountContext(): Promise<AccountContext> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('get_account_context');
  if (error) throw new Error(error.message);
  return AccountContextSchema.parse(data);
}

export async function registerWebDevice(): Promise<Device> {
  const supabase = getSupabaseClient();
  const deviceId = getWebDeviceId();
  const { data, error } = await supabase.rpc('register_device', {
    p_device_id: deviceId,
    p_name: detectWebDeviceName(),
    p_platform: 'web',
    p_app_version: '1.0.0',
  });
  if (error) throw new Error(error.message);
  if (!data?.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'device_register_failed');
  }
  return DeviceSchema.parse(data.device);
}

export async function listDevices(): Promise<Device[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('devices')
    .select('id, name, platform, app_version, created_at, last_seen_at, revoked_at')
    .order('last_seen_at', { ascending: false });
  if (error) throw new Error(error.message);
  return z.array(DeviceSchema).parse(data ?? []);
}

export async function renameDevice(deviceId: string, name: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('devices')
    .update({ name: name.trim() })
    .eq('id', deviceId);
  if (error) throw new Error(error.message);
}

export async function revokeDevice(deviceId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('revoke_device', { p_device_id: deviceId });
  if (error) throw new Error(error.message);
  if (!data?.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'device_revoke_failed');
  }
}

export async function pullClipboardItems(): Promise<{
  items: ClipboardItem[];
  complete: boolean;
  syncPaused: boolean;
}> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('pull_clipboard_items', {
    p_device_id: getWebDeviceId(),
    p_limit: 1000,
  });
  if (error) throw new Error(error.message);
  const parsed = PullResultSchema.parse(data);
  if (!parsed.ok) {
    throw new Error(parsed.error ?? 'pull_failed');
  }
  const now = Date.now();
  return {
    items: (parsed.items ?? []).filter((item) => !isExpired(item.expires_at, now)),
    complete: Boolean(parsed.complete),
    syncPaused: Boolean(parsed.sync_paused),
  };
}

export async function pushClipboardEntry(content: string): Promise<PushItemResult> {
  const supabase = getSupabaseClient();
  const id = crypto.randomUUID();
  const { data, error } = await supabase.rpc('push_clipboard_items', {
    p_device_id: getWebDeviceId(),
    p_items: [
      {
        id,
        content,
        captured_at: new Date().toISOString(),
      },
    ],
  });
  if (error) throw new Error(error.message);
  const parsed = PushResultSchema.parse(data);
  if (!parsed.ok) {
    throw new Error(parsed.error ?? 'push_failed');
  }
  const result = parsed.results[0];
  if (!result) throw new Error('empty_push_result');
  return result;
}

export async function deleteClipboardItem(itemId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('delete_clipboard_item', {
    p_item_id: itemId,
    p_device_id: getWebDeviceId(),
  });
  if (error) throw new Error(error.message);
  if (!data?.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'delete_failed');
  }
}

export async function clearClipboardHistory(): Promise<number> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('clear_clipboard_history', {
    p_device_id: getWebDeviceId(),
  });
  if (error) throw new Error(error.message);
  if (!data?.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'clear_failed');
  }
  return typeof data.deleted === 'number' ? data.deleted : 0;
}

export async function setSyncPaused(paused: boolean): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('set_sync_paused', { p_paused: paused });
  if (error) throw new Error(error.message);
  if (!data?.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'pause_update_failed');
  }
  return Boolean(data.sync_paused);
}

export async function updateDisplayName(displayName: string | null): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('profiles')
    .update({ display_name: displayName && displayName.trim() ? displayName.trim() : null })
    .not('id', 'is', null);
  if (error) throw new Error(error.message);
}

export async function deleteAccount(): Promise<{ firebaseUserDeleted: boolean }> {
  const token = await getFirebaseIdToken(true);
  if (!token) throw new Error('missing_token');
  const res = await fetch(edgeFunctionUrl('account-delete'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'account_delete_failed');
  }
  return { firebaseUserDeleted: Boolean(data.firebase_user_deleted) };
}

export function subscribeClipboardChanges(
  userId: string,
  onChange: () => void,
  onStatus: (status: 'live' | 'connecting' | 'disconnected') => void,
): () => void {
  const supabase = getSupabaseClient();
  onStatus('connecting');
  const channel = supabase
    .channel(`clipboard:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'clipboard_items',
        filter: `user_id=eq.${userId}`,
      },
      () => onChange(),
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') onStatus('live');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        onStatus('disconnected');
      } else {
        onStatus('connecting');
      }
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}
