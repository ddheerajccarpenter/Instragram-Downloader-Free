#!/usr/bin/env bash
# Deploy SQL migrations (or a single SQL file) to Supabase directly from the terminal.
#
# Usage:
#   ./scripts/supabase-sql-deploy.sh                  # Preview + confirm + push all migrations to linked remote project
#   ./scripts/supabase-sql-deploy.sh --dry-run        # Preview only (remote)
#   ./scripts/supabase-sql-deploy.sh --yes            # Push all migrations to remote without prompt
#   ./scripts/supabase-sql-deploy.sh --local          # Push all migrations to local Supabase DB
#   ./scripts/supabase-sql-deploy.sh --file path.sql  # Run a single SQL file against remote DB
#   ./scripts/supabase-sql-deploy.sh --local --file path.sql
#
# Optional shell alias (add to ~/.zshrc):
#   alias supabase-sql-deploy='"/Users/dheerajcarpenter/Coding Projects/The Buissness Folder/Instragram Downloader/scripts/supabase-sql-deploy.sh"'
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_ARGS=(--remote)
IS_REMOTE=true
DRY_RUN=false
AUTO_YES=false
SQL_FILE=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local)
      TARGET_ARGS=()
      IS_REMOTE=false
      shift
      ;;
    --remote)
      TARGET_ARGS=(--remote)
      IS_REMOTE=true
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --yes|-y)
      AUTO_YES=true
      shift
      ;;
    --file|-f)
      if [[ $# -lt 2 ]]; then
        echo "Missing file path after $1" >&2
        exit 1
      fi
      SQL_FILE="$2"
      shift 2
      ;;
    --help|-h)
      sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (try --help)" >&2
      exit 1
      ;;
  esac
done

if ! command -v supabase >/dev/null 2>&1; then
  echo "Supabase CLI is not installed or not in PATH." >&2
  exit 1
fi

cd "$ROOT"

if [[ -n "$SQL_FILE" ]]; then
  if [[ ! -f "$SQL_FILE" ]]; then
    echo "SQL file not found: $SQL_FILE" >&2
    exit 1
  fi
  if [[ "$DRY_RUN" == "true" ]]; then
    if [[ "$IS_REMOTE" == "true" ]]; then
      echo "Dry run: would run 'supabase db query --remote -f $SQL_FILE'"
    else
      echo "Dry run: would run 'supabase db query -f $SQL_FILE'"
    fi
    exit 0
  fi
  if [[ "$IS_REMOTE" == "true" && "$AUTO_YES" == "false" ]]; then
    echo "About to execute SQL file on REMOTE linked Supabase project: $SQL_FILE"
    read -r -p "Continue? [y/N] " reply
    [[ "$reply" =~ ^[Yy]$ ]] || { echo "Aborted."; exit 0; }
  fi
  if [[ "$IS_REMOTE" == "true" ]]; then
    if [[ "$AUTO_YES" == "true" ]]; then
      supabase db query --remote -f "$SQL_FILE" --yes
    else
      supabase db query --remote -f "$SQL_FILE"
    fi
  else
    if [[ "$AUTO_YES" == "true" ]]; then
      supabase db query -f "$SQL_FILE" --yes
    else
      supabase db query -f "$SQL_FILE"
    fi
  fi
  exit 0
fi

TARGET_LABEL="local"
if [[ "$IS_REMOTE" == "true" ]]; then
  TARGET_LABEL="remote"
fi
echo "==> Previewing pending migrations ($TARGET_LABEL)..."
if [[ "$IS_REMOTE" == "true" ]]; then
  supabase db push --remote --dry-run
else
  supabase db push --dry-run
fi

if [[ "$DRY_RUN" == "true" ]]; then
  exit 0
fi

if [[ "$IS_REMOTE" == "true" && "$AUTO_YES" == "false" ]]; then
  read -r -p "Apply these migrations to the linked REMOTE Supabase project? [y/N] " reply
  [[ "$reply" =~ ^[Yy]$ ]] || { echo "Aborted."; exit 0; }
fi

if [[ "$IS_REMOTE" == "true" ]]; then
  echo "==> Pushing migrations to linked remote Supabase project..."
  if [[ "$AUTO_YES" == "true" ]]; then
    supabase db push --remote --yes
  else
    supabase db push --remote
  fi
  echo "==> Running remote database advisors..."
  supabase db advisors --remote || true
else
  echo "==> Pushing migrations to local Supabase database..."
  if [[ "$AUTO_YES" == "true" ]]; then
    supabase db push --yes
  else
    supabase db push
  fi
  echo "==> Running local database advisors..."
  supabase db advisors || true
fi

echo "==> Done."
