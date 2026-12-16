import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests of the editor in a real browser, against the playground.
 * Run: npm run e2e (starts the playground on port 5199 and the demo app on 5198).
 * PW_CHROMIUM_PATH points at a Chromium already on the machine, if any.
 */
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5199',
    trace: 'off',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, grepInvert: /@phone-only/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: [
    {
      command: 'npx vite --config playground/vite.config.ts --port 5199 --strictPort',
      url: 'http://localhost:5199',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // The live demo app (e2e/demo.spec.ts).
      command: 'npx vite --config demo/vite.config.ts --port 5198 --strictPort',
      url: 'http://localhost:5198',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
