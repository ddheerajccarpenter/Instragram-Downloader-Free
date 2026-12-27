#!/usr/bin/env bash
# Local-only bootstrap for the Supabase stack (run after `supabase start` or
# `supabase db reset`). Seeds the private runtime config that pg_cron uses to
# call the image storage sweep Edge Function. Never run this against a hosted
# project — hosted values are configured by an operator (docs/ADMIN.md).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/supabase/functions/.env"
CONTAINER="${SUPABASE_DB_CONTAINER:-supabase_db_slip}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE. Copy supabase/functions/.env.example and fill in local values." >&2
  exit 1
fi

CRON_SECRET="$(grep -E '^CRON_SECRET=' "$ENV_FILE" | head -1 | cut -d= -f2- || true)"
if [[ -z "$CRON_SECRET" ]]; then
  echo "CRON_SECRET is not set in $ENV_FILE" >&2
  exit 1
fi

URL="${SWEEP_URL:-http://kong:8000/functions/v1/admin-image-enhancer?action=sweep}"

docker exec -i "$CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
  -v sweep_url="$URL" -v sweep_secret="$CRON_SECRET" <<'SQL'
insert into private.runtime_config (key, value)
values ('image_sweep_url', :'sweep_url'),
       ('image_sweep_secret', :'sweep_secret')
on conflict (key) do update
  set value = excluded.value,
      updated_at = now();
SQL

echo "Local runtime_config seeded (image_sweep_url, image_sweep_secret)."
