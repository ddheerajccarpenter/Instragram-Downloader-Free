import { z } from 'zod';

export const EntitlementSchema = z.object({
  feature_key: z.string(),
  label: z.string(),
  source: z.enum(['purchase', 'grant', 'promotion']),
  valid_from: z.string(),
  valid_until: z.string().nullable(),
});

export const AccountContextSchema = z.object({
  user_id: z.string(),
  display_name: z.string().nullable(),
  sync_paused: z.boolean(),
  is_admin: z.boolean(),
  aal: z.string(),
  entitlements: z.array(EntitlementSchema),
  server_time: z.string(),
});

export const ClipboardItemSchema = z.object({
  id: z.string().uuid(),
  content: z.string(),
  content_type: z.enum(['text', 'url', 'email']),
  captured_at: z.string(),
  received_at: z.string(),
  expires_at: z.string(),
  device_id: z.string().uuid(),
  origin: z.enum(['android', 'web']),
});

export const DeviceSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  platform: z.enum(['android', 'web']),
  app_version: z.string().nullable(),
  created_at: z.string(),
  last_seen_at: z.string(),
  revoked_at: z.string().nullable(),
});

export const PullResultSchema = z.object({
  ok: z.boolean(),
  complete: z.boolean().optional(),
  items: z.array(ClipboardItemSchema).optional(),
  sync_paused: z.boolean().optional(),
  server_time: z.string().optional(),
  error: z.string().optional(),
});

export const PushItemResultSchema = z.object({
  index: z.number(),
  id: z.string().nullable(),
  status: z.enum(['synced', 'existing', 'deduplicated', 'rejected']),
  reason: z.string().nullable(),
  item: ClipboardItemSchema.nullable(),
});

export const PushResultSchema = z.object({
  ok: z.boolean(),
  results: z.array(PushItemResultSchema),
  accepted: z.number().optional(),
  error: z.string().optional(),
});

export type AccountContext = z.infer<typeof AccountContextSchema>;
export type ClipboardItem = z.infer<typeof ClipboardItemSchema>;
export type Device = z.infer<typeof DeviceSchema>;
export type PushItemResult = z.infer<typeof PushItemResultSchema>;
