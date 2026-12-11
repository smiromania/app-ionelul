import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

// Runs against the prerendered production build (npm run build), served the way Cloudflare does.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    locale: 'en-GB',
    timezoneId: 'Europe/Bucharest',
    // The offline cache would answer requests the tests mock or block; offline.spec.js turns it on.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /\.webkit\.spec\.js$/ },
    // Safari's engine, as on every iPhone browser: for behaviour only WebKit has.
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /\.webkit\.spec\.js$/ },
  ],
  webServer: {
    command: 'npm run preview',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT) },
  },
});
