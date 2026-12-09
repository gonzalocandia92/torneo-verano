import { defineConfig } from '@playwright/test';

// Run with: npm run test:e2e  (starts Firebase emulators, then Playwright)
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3100',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npx vite --port 3100 --host 127.0.0.1',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: false,
    env: { VITE_USE_EMULATORS: 'true' },
    timeout: 60_000,
  },
});
