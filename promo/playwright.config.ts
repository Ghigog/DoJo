import { defineConfig } from '@playwright/test';

/** PROMO_FORMAT picks the frame: the app's real layout at that size (9x16 is the phone layout at 2x, headed under Xvfb). */
const FORMATS = {
  '16x9': { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  '1x1': { viewport: { width: 1080, height: 1080 }, deviceScaleFactor: 1 },
  '5x4': { viewport: { width: 1350, height: 1080 }, deviceScaleFactor: 1 },
  '9x16': { viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, hasTouch: true },
  'phone-land': { viewport: { width: 960, height: 444 }, deviceScaleFactor: 2, hasTouch: true },
} as const;
const f = FORMATS[(process.env.PROMO_FORMAT ?? '16x9') as keyof typeof FORMATS];
const headed = f.deviceScaleFactor > 1;

export default defineConfig({
  testDir: '.',
  timeout: 400_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    ...f,
    trace: 'off',
    headless: !headed,
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', ...(headed ? [`--force-device-scale-factor=${f.deviceScaleFactor}`] : [])] },
  },
  webServer: { command: 'npx vite --port 5174 --strictPort', cwd: '..', url: 'http://localhost:5174', reuseExistingServer: true, env: { DOJO_YOUTUBE: '0' } },
});
