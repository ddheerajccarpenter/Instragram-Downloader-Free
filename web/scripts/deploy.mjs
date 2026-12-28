// Manual Cloudflare Pages deployment script for `instragramdownloaderfree.pages.dev`.
// Usage (inside web/):  npm run deploy
//
// One-time project creation (run manually with `cf` CLI):
//   cf pages create --name instragramdownloaderfree --production-branch main
//
// Why `npx wrangler pages deploy` is invoked for the upload step:
//   In `cf` v1.0.0-rc.7 (beta), `cf pages deploy` only validates arguments and
//   does not upload local static directories. Calling `npx wrangler pages deploy`
//   uploads the built static output without adding a Wrangler config file.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const PROJECT_NAME = process.env.CF_PAGES_PROJECT || 'instragramdownloaderfree';
const BRANCH = process.env.CF_PAGES_BRANCH || 'main';
const candidates = [process.env.CF_PAGES_DIR, 'dist', 'out'].filter(Boolean);
const outputDir = candidates.find((dir) => existsSync(resolve(process.cwd(), dir)));

if (!outputDir) {
  console.error(
    `No static build output directory found (checked: ${candidates.join(', ')}).\n` +
      'Build the web app first (`npm run build` with Vite `dist/` or Next.js static export `out/`),\n' +
      'or set CF_PAGES_DIR=<dir> and re-run `npm run deploy`.',
  );
  process.exit(1);
}

// Guard against accidentally shipping local dev Supabase/site URLs to production.
const assetsDir = resolve(process.cwd(), outputDir, 'assets');
if (existsSync(assetsDir)) {
  for (const file of readdirSync(assetsDir)) {
    if (!file.endsWith('.js')) continue;
    const text = readFileSync(join(assetsDir, file), 'utf8');
    if (text.includes('http://127.0.0.1:54321')) {
      console.error(
        `ABORTING DEPLOY: ${file} contains local Supabase URL http://127.0.0.1:54321.\n` +
          'Check web/.env.production.local and rebuild with `npm run build`.',
      );
      process.exit(1);
    }
  }
}

console.log(`Deploying ./${outputDir} to Cloudflare Pages project "${PROJECT_NAME}" (branch: ${BRANCH})...`);
const result = spawnSync(
  'npx',
  [
    '--yes',
    'wrangler',
    'pages',
    'deploy',
    outputDir,
    `--project-name=${PROJECT_NAME}`,
    `--branch=${BRANCH}`,
  ],
  { stdio: 'inherit' },
);

if (result.error) {
  console.error(`Failed to run deploy command: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
