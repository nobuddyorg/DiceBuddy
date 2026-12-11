import { defineConfig, devices } from '@playwright/test';

import { EXPORT_BASE_PATH } from './next.config';

// Unset, the suite serves the local export; with E2E_BASE_URL it runs read-only against a deployed site.
const PORT = Number(process.env.E2E_PORT ?? 4174);

// Trailing slash: a relative goto() resolves against this, and without it the base path segment is dropped.
const localURL = `http://127.0.0.1:${PORT}${EXPORT_BASE_PATH}/`;
const baseURL = process.env.E2E_BASE_URL ?? localURL;
const isRemote = Boolean(process.env.E2E_BASE_URL);

// The camera, Bluetooth, motion sensors, clipboard and service worker exist only in a secure context: https, or a
// loopback address (the local server). Against a plain-http site those tests would fail for want of the API, not a bug.
const target = new URL(baseURL);
if (
  target.protocol !== 'https:' &&
  !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
)
  throw new Error(
    `E2E_BASE_URL ${baseURL} is not a secure context; use its https:// address.`,
  );

// A container may ship only a Chromium of another revision; CI downloads the matching one and leaves this unset.
const chromiumExecutable = process.env.CHROMIUM_EXECUTABLE_PATH;
// Firefox and WebKit on request only: CI runs the two Chromium projects the suite was written and verified against.
const allEngines = Boolean(process.env.E2E_ALL_ENGINES);
// Two pages of one browser connect over WebRTC with plain host candidates: mDNS names would need a resolver the CI runner lacks.
// insecure.test reaches the local server under a name Chromium does not treat as secure, as a plain-http site is.
const chromiumArgs = [
  '--disable-features=WebRtcHideLocalIpsWithMdns',
  '--host-resolver-rules=MAP insecure.test 127.0.0.1',
];
const chromiumLaunch = {
  launchOptions: {
    args: chromiumArgs,
    ...(chromiumExecutable ? { executablePath: chromiumExecutable } : {}),
  },
};

export default defineConfig({
  testDir: './e2e',
  // Every test opens its own browser context, so tests of one file may run side by side, and CI's parts split by test, not by file.
  fullyParallel: true,
  // No retries locally, they hide flakes; remotely one distinguishes a broken deploy from a dropped connection.
  retries: isRemote ? 2 : 0,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['github'], ['list'], ['html', { open: 'never' }]]
    : [['list']],
  use: {
    baseURL,
    // Rolls show their numbers at once, as for anyone who asks for reduced motion; roll3d.spec.ts lets the dice fly.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...chromiumLaunch },
    },
    // Phones are where most rolls happen, so a phone is a target, not a variation.
    { name: 'mobile', use: { ...devices['Pixel 7'], ...chromiumLaunch } },
    // Firefox and WebKit with E2E_ALL_ENGINES; a local checkout needs only Chromium installed.
    ...(allEngines
      ? [
          {
            name: 'firefox',
            use: { ...devices['Desktop Firefox'] },
            testIgnore: /share\.spec/,
          },
          {
            name: 'webkit-mobile',
            use: { ...devices['iPhone 14'] },
            testIgnore: /share\.spec/,
          },
        ]
      : []),
  ],
  webServer: isRemote
    ? undefined
    : {
        command: `node scripts/serve-export.mjs ${PORT} ${EXPORT_BASE_PATH}`,
        url: localURL,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
