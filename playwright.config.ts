import { defineConfig } from '@playwright/test';

// Keep records and screenshots outside Playwright's per-run cleanup directory.
const host = '127.0.0.1';
const port = 43741;
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/phase-01/playwright',
  workers: 2,
  use: { baseURL },
  webServer: {
    command: `npm run build && npm run preview -- --host ${host} --port ${port}`,
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
  },
  // Phase 2 Task 0-1 (V4): chromium-only viewport matrix sharing ONE webServer above.
  projects: [
    { name: 'chromium-phone', use: { browserName: 'chromium', viewport: { width: 375, height: 667 } } },
    { name: 'chromium-tablet', use: { browserName: 'chromium', viewport: { width: 768, height: 1024 } } },
    { name: 'chromium-desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
  ],
});
