import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Settings for the ablation study, equal to the Selenium side's: see
 * "Controlled settings" in docs/article/PROTOCOL.md. Run through
 * benchmark/ablation/run.js, which sets VARIANT.
 */
const timeout = 10_000;
const reuseLogin = ['P0', 'P3'].includes(process.env.VARIANT ?? '');
const projects = ['setup', 'public', 'admin', 'professor', 'student', 'shared'];

export default defineConfig({
  ...base,
  retries: 0,
  workers: 1,
  timeout: 30_000,
  expect: { timeout },
  reporter: 'json',
  use: {
    ...base.use,
    // Full Chromium instead of the headless shell: the binary Selenium drives.
    channel: 'chromium',
    actionTimeout: timeout,
    navigationTimeout: timeout,
    trace: 'off',
    screenshot: 'off',
  },
  projects: base
    .projects!.filter((p) => projects.includes(p.name!) && (reuseLogin || p.name !== 'setup'))
    .map((p) => ({
      ...p,
      dependencies: reuseLogin ? p.dependencies : [],
      use: {
        ...p.use,
        viewport: { width: 1920, height: 1080 },
        storageState: reuseLogin ? p.use?.storageState : undefined,
      },
    })),
});
