import { defineConfig, devices } from '@playwright/test';
import { baseURL } from './utils/env';

const timeout = 10_000;
const browser = { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 1920, height: 1080 } };

export default defineConfig({
  testDir: './tests',
  retries: 0,
  workers: 1,
  timeout: 30_000,
  expect: { timeout },
  use: { baseURL, actionTimeout: timeout, navigationTimeout: timeout },
  projects: [
    { name: 'public', testMatch: 'public/**/*.spec.ts', use: browser },
    { name: 'admin', testMatch: 'admin/**/*.spec.ts', use: browser },
    { name: 'professor', testMatch: 'professor/**/*.spec.ts', use: browser },
    { name: 'student', testMatch: 'student/**/*.spec.ts', use: browser },
    { name: 'shared', testMatch: 'shared/**/*.spec.ts', use: browser },
  ],
});
