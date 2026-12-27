import { z } from 'zod';
import { edgeFunctionUrl, getSupabaseClient } from '../lib/supabase';
import { getFirebaseIdToken } from '../lib/firebase';

export const MediaItemSchema = z.object({
  id: z.string(),
  index: z.number(),
  media_type: z.enum(['image', 'video']),
  url: z.string(),
  thumbnail_url: z.string().optional(),
  extension: z.string(),
  filename: z.string(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  byte_size: z.number().nullable().optional(),
  localFile: z.instanceof(File).optional(),
  downloaded: z.boolean().optional(),
  enhanced: z.boolean().optional(),
});

export type MediaItem = z.infer<typeof MediaItemSchema>;

export type HistoryRecord = {
  id: string;
  user_id: string;
  source_url: string | null;
  source_type: 'instagram_url' | 'upload';
  title: string;
  caption: string;
  media_count: number;
  downloaded_count: number;
  has_enhanced: boolean;
  status: 'fetched' | 'downloaded' | 'partial' | 'enhanced' | 'failed';
  items: Array<{
    index: number;
    filename: string;
    media_type: string;
    downloaded?: boolean;
    enhanced?: boolean;
  }>;
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  email: string | null;
  display_name: string | null;
  cloud_save_media: boolean;
};

export type SavedMediaRecord = {
  id: string;
  filename: string;
  storage_path: string;
  mime_type: string;
  byte_size: number;
  width: number | null;
  height: number | null;
  kind: 'original' | 'enhanced';
  created_at: string;
};

async function authHeaders(extra: Record<string, string> = {}): Promise<HeadersInit> {
  const token = await getFirebaseIdToken(false);
  if (!token) throw new Error('Please sign in first.');
  return { Authorization: `Bearer ${token}`, ...extra };
}

export async function ensureUserProfile(
  uid: string,
  email: string | null,
  displayName: string | null,
): Promise<Profile> {
  const supabase = getSupabaseClient();
  const { data: existing } = await supabase
    .from('instavault_profiles')
    .select('id, email, display_name, cloud_save_media')
    .eq('id', uid)
    .maybeSingle();

  if (existing) return existing as Profile;

  const { data, error } = await supabase
    .from('instavault_profiles')
    .insert({ id: uid, email, display_name: displayName })
    .select('id, email, display_name, cloud_save_media')
    .single();
  if (error) throw new Error(error.message);
  return data as Profile;
}

export async function updateCloudSavePreference(uid: string, cloudSave: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('instavault_profiles')
    .update({ cloud_save_media: cloudSave })
    .eq('id', uid);
  if (error) throw new Error(error.message);
}

export async function listHistory(): Promise<HistoryRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('instavault_history')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as HistoryRecord[];
}

export async function createHistoryEntry(entry: {
  user_id: string;
  source_url: string | null;
  source_type: 'instagram_url' | 'upload';
  title: string;
  caption: string;
  media_count: number;
  downloaded_count: number;
  has_enhanced?: boolean;
  status: HistoryRecord['status'];
  items: HistoryRecord['items'];
}): Promise<HistoryRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('instavault_history')
    .insert({ ...entry, has_enhanced: entry.has_enhanced ?? false })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as HistoryRecord;
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('instavault_history').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function clearAllHistory(uid: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('instavault_history').delete().eq('user_id', uid);
  if (error) throw new Error(error.message);
}

export type FetchMediaResponse =
  | {
      ok: true;
      provider: string;
      title: string;
      caption: string;
      shortcode: string;
      items: Array<{
        index: number;
        media_type: 'image' | 'video';
        url: string;
        thumbnail_url?: string;
        extension: string;
      }>;
    }
  | {
      ok: false;
      code: string;
      message: string;
    };

export async function fetchInstagramMedia(url: string): Promise<FetchMediaResponse> {
  const res = await fetch(edgeFunctionUrl('fetch-media'), {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ url }),
  });
  const data = await res.json().catch(() => null);
  if (res.ok && data?.ok) return data as FetchMediaResponse;
  if (res.status === 429) {
    const wait = typeof data?.retry_after_seconds === 'number' ? data.retry_after_seconds : 60;
    return {
      ok: false,
      code: 'rate_limited',
      message: `Too many requests. Please wait ${wait} seconds and try again.`,
    };
  }
  return {
    ok: false,
    code:
      typeof data?.code === 'string'
        ? data.code
        : typeof data?.error === 'string'
          ? data.error
          : `http_${res.status}`,
    message:
      typeof data?.message === 'string'
        ? data.message
        : 'Could not retrieve this link through an authorized Instagram API.',
  };
}

export async function listSavedMedia(): Promise<SavedMediaRecord[]> {
  const res = await fetch(edgeFunctionUrl('saved-media', 'list'), {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: '{}',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    if (res.status === 429) {
      throw new Error('Too many requests. Please wait a moment and try again.');
    }
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to load saved media.');
  }
  return (data.items ?? []) as SavedMediaRecord[];
}

export async function uploadSavedMedia(file: File, filename: string): Promise<SavedMediaRecord> {
  const form = new FormData();
  form.append('file', file);
  form.append('filename', filename);
  const res = await fetch(edgeFunctionUrl('saved-media', 'upload'), {
    method: 'POST',
    headers: await authHeaders(),
    body: form,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to upload image.');
  }
  return data.item as SavedMediaRecord;
}

export async function signSavedMediaUrl(id: string): Promise<string> {
  const res = await fetch(edgeFunctionUrl('saved-media', 'sign-url'), {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error('Unable to create download URL.');
  return String(data.url);
}

export async function deleteSavedMedia(id: string): Promise<void> {
  const res = await fetch(edgeFunctionUrl('saved-media', 'delete'), {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error('Unable to delete saved media.');
}
