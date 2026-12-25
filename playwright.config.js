import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.js',
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8331/clinicaltests/' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // The room that a phone browser leaves on a common phone. layout.spec.js sets its own sizes.
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 664 } }, testIgnore: 'layout.spec.js' },
  ],
  webServer: {
    command: 'node tests/server.js',
    url: 'http://127.0.0.1:8331/clinicaltests/',
  },
});
