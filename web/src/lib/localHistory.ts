// Local browser history for optional signed-out (guest) usage.
// Kept strictly in this browser until cleared by the user.

import type { HistoryRecord } from '../services/instavault';

const STORAGE_KEY = 'instavault:local_history';
const MAX_LOCAL_RECORDS = 100;

export function readLocalHistory(): HistoryRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryRecord[]) : [];
  } catch {
    return [];
  }
}

export function addLocalHistory(entry: {
  source_url: string | null;
  source_type: 'instagram_url' | 'upload';
  title: string;
  caption: string;
  media_count: number;
  downloaded_count: number;
  has_enhanced?: boolean;
  status: HistoryRecord['status'];
  items: HistoryRecord['items'];
}): HistoryRecord {
  const now = new Date().toISOString();
  const record: HistoryRecord = {
    id: crypto.randomUUID(),
    user_id: 'local',
    source_url: entry.source_url,
    source_type: entry.source_type,
    title: entry.title,
    caption: entry.caption,
    media_count: entry.media_count,
    downloaded_count: entry.downloaded_count,
    has_enhanced: entry.has_enhanced ?? false,
    status: entry.status,
    items: entry.items,
    created_at: now,
    updated_at: now,
  };
  const next = [record, ...readLocalHistory()].slice(0, MAX_LOCAL_RECORDS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return record;
}

export function deleteLocalHistory(id: string): void {
  const next = readLocalHistory().filter((r) => r.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function clearLocalHistory(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
