import { defineConfig } from '@playwright/test';

/**
 * MM179 phone pass - WORKSTATION-ONLY (never in `npm test` or the gates; see
 * e2e/README.md). `npm run e2e:mobile`.
 *
 * Drives `next dev` (or any build) at phone width with the API mocked inside the browser
 * (`page.route`, e2e/mobile/mock-api.ts), so it needs no stack, no account and no fixture
 * files. Start the mock server (for the UI server's own reads, e.g. /pricing's tiers) and the
 * UI, pointed at the mock origin so nothing reaches a real API:
 *
 *   npx tsx e2e/mobile/mock-server.ts 4179 &
 *   NEXT_PUBLIC_API_BASE_URL=http://localhost:4179/api \
 *   NEXT_PUBLIC_ANALYTICS_BASE_URL=http://localhost:4179 npx next dev -p 3179
 *   E2E_BASE_URL=http://localhost:3179 E2E_MOCK_ORIGIN=http://localhost:4179 npm run e2e:mobile
 *
 * Environment (all optional):
 *   E2E_BASE_URL       the UI origin (default http://localhost:3179)
 *   E2E_MOCK_ORIGIN    the API/analytics origin the UI was started with; every request to it
 *                      is answered by the mock (default http://localhost:4179)
 *   E2E_SHOTS          a directory for screenshots (none when unset)
 *   E2E_REPORT         a JSON file for the measured numbers (none when unset)
 */
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3179';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  outputDir: './results',
  reporter: [['list']],
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // `next dev` compiles each route on first visit.
  timeout: 5 * 60_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL,
    channel: 'chromium',
    headless: true,
    // iPhone 14/15 class: 390 x 844 CSS px, DPR 3, touch.
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'phone' }],
});
