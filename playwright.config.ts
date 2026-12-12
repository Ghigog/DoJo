import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests (`npm run e2e`): the real app in Chromium, driven by mouse and keys on generated test
 * tracks, checking what the trick engine scores. They run in real time, one at a time.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  workers: 1,
  fullyParallel: false,
  // Real-time audio on a shared runner: one retry in CI for a hiccup, none locally.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    viewport: { width: 1440, height: 900 },
    trace: 'off',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: {
    command: 'npx vite --port 5174 --strictPort',
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
    env: { DOJO_YOUTUBE: '0' },
  },
});
