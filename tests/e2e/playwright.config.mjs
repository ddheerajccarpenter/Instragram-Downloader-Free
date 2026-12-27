import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(configDir, '../../web');

export default defineConfig({
  testDir: '.',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:4173',
    headless: true,
    launchOptions:
      process.platform === 'darwin'
        ? { args: ['--use-gl=angle', '--use-angle=metal', '--enable-unsafe-swiftshader'] }
        : undefined,
  },
  webServer: {
    command: `npm --prefix "${webDir}" run preview -- --port 4173 --host 127.0.0.1`,
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});

