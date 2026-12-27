# InstaVault — Setup & Architecture Guide

**InstaVault** — *"Save what inspires you."*

A personal Instagram media downloader, smart multi-image saver, and Gemini AI image enhancer built as an installable **Progressive Web App (PWA)**.

## Stack

- **Frontend (`web/`):** React 19, TypeScript, Vite, React Router, TanStack Query, Tailwind CSS v4, Motion (`motion/react`), Zod v4, PWA (`manifest.webmanifest` + Service Worker).
- **Authentication:** **Firebase Authentication** (Google Sign-In) with optional email allowlist (`INSTAVAULT_ALLOWED_EMAILS`).
- **Database & Storage (`supabase/`):** **Supabase Postgres 17** (permanent user-isolated download history via RLS, **no 15-day expiry**) + private **Supabase Storage** bucket (`instavault-media`, 300s signed URLs) + **Edge Functions** (`fetch-media`, `enhance-image`, `saved-media`).
- **AI Enhancement:** **Google Gemini API** (Nano Banana image model, e.g., `gemini-3-pro-image-preview`) called strictly server-side using the `x-goog-api-key` header.
- **Hosting:** **Cloudflare Pages** (`https://instragramdownloaderfree.pages.dev`) via `cd web && npm run build && npm run deploy`.

> Note: Files from the earlier accidentally pasted Universal Clipboard (`Slip`) prompt were safely archived in `_archive_slip/` so nothing was lost.

## Important API & AI Notes

1. **Instagram API Limitations:**
   - The official **Instagram Graph API** only returns media owned by an authorized OAuth-connected Business/Creator account.
   - **Instagram oEmbed** explicitly prohibits extracting or downloading media files.
   - InstaVault does **not** scrape Instagram or bypass access controls. When an arbitrary third-party link cannot be fetched via authorized Graph API access, InstaVault shows an honest message and lets you **upload owned/authorized images** directly to rename, download individually, and AI-enhance.
2. **Gemini Image Enhancement:**
   - Standalone `imagen-4.0-*` endpoints were shut down in August 2026. InstaVault uses the current Gemini image model (`GEMINI_IMAGE_MODEL`, default `gemini-3-pro-image-preview`) with native `2K` / `4K` output.
   - AI upscaling can slightly alter small text, numbers, symbols, labels, charts, or diagrams. Always check the interactive **Before & After** slider before relying on enhanced study notes.

## Quick Commands

### Web App (Local Dev, Tests, Build, Deploy)
```bash
cd web
npm run dev       # Start local dev server (http://localhost:3000)
npm test          # Vitest unit tests (smart filenames, URL parser)
npm run lint      # TypeScript check
npm run build     # Production static build -> web/dist/
npm run deploy    # Manual deploy to instragramdownloaderfree.pages.dev
```

*(First-time Pages project creation: `cf pages create --name instragramdownloaderfree --production-branch main`.)*

### Supabase Database & Edge Functions
```bash
# Switch Supabase account first if needed
supabase logout
supabase login
supabase link --project-ref <NEW_PROJECT_REF>

# Push InstaVault SQL migration directly from terminal
./scripts/supabase-sql-deploy.sh --dry-run
./scripts/supabase-sql-deploy.sh

# Set server-side secrets (never put GEMINI_API_KEY in web/.env.local!)
supabase secrets set --env-file supabase/functions/.env
supabase functions deploy fetch-media enhance-image saved-media
```

## Environment Variables

### `web/.env.local` (Public Browser Keys Only)
Copy `web/.env.example` → `web/.env.local`:
- `NEXT_PUBLIC_SUPABASE_URL` (or `VITE_SUPABASE_URL`)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY`)
- `NEXT_PUBLIC_FIREBASE_API_KEY` (or `VITE_FIREBASE_API_KEY`)
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` (or `VITE_FIREBASE_AUTH_DOMAIN`)
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID` (or `VITE_FIREBASE_PROJECT_ID`)
- `NEXT_PUBLIC_FIREBASE_APP_ID` (or `VITE_FIREBASE_APP_ID`)

### `supabase/functions/.env` (Server-Only Secrets)
Copy `supabase/functions/.env.example` → `supabase/functions/.env`:
- `FIREBASE_PROJECT_ID`
- `INSTAVAULT_ALLOWED_EMAILS` *(optional CSV allowlist for private personal use)*
- `GEMINI_API_KEY` *(server-only, restricted to Generative Language API in Google Cloud)*
- `GEMINI_IMAGE_MODEL` *(default `gemini-3-pro-image-preview`)*
- `INSTAGRAM_GRAPH_ACCESS_TOKEN` & `INSTAGRAM_IG_USER_ID` *(optional, for authorized Business/Creator account media)*
- `ALLOWED_ORIGINS` *(e.g. `http://localhost:3000,https://instragramdownloaderfree.pages.dev`)*

## Firebase Setup Checklist
1. Create a Firebase project and enable **Google Sign-In**.
2. Assign custom claim `{ "role": "authenticated" }` to signed-in users so Supabase RLS grants authenticated access (Blocking Function or `onCreate` Cloud Function — see [Supabase Firebase Auth docs](https://supabase.com/docs/guides/auth/third-party/firebase-auth)).
3. Add your Firebase Project ID under **Supabase Dashboard → Authentication → Third-Party Auth**.
4. Add `instragramdownloaderfree.pages.dev` and `localhost` to **Firebase Console → Authentication → Settings → Authorized domains**.
