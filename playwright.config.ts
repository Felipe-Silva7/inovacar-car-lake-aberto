import { defineConfig } from '@playwright/test';
import { env } from 'node:process';

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  use: { channel: env.PLAYWRIGHT_CHANNEL, baseURL: 'http://localhost:4173', viewport: { width: 1920, height: 1080 } },
  webServer: { command: 'npm run build && npm run preview -- --host localhost --strictPort', url: 'http://localhost:4173', timeout: 60_000, reuseExistingServer: !env.CI },
});
