import * as fs from 'fs';
import { test as base, type Page } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { primaryUsers, type Role } from '../utils/test-data';

/**
 * Suite-design variants of the ablation study (docs/article/PROTOCOL.md).
 * Specs are identical in all of them. Without VARIANT this file changes
 * nothing: the plain Playwright `test` is exported.
 *
 *   P0  one browser per worker, new context per test, storageState login
 *   P1  as P0, but UI login in every role test (config drops storageState)
 *   P2  as P1, but a new browser per test
 *   P3  as P0, but manual waits instead of web-first assertions (utils/expect.ts)
 *
 * With TIMING_FILE set, one JSON line per test splits its time into session
 * (browser/context/page), login, close and body (the rest, including hooks),
 * the same phases the Selenium suite records in utils/timing.ts.
 */
const variant = process.env.VARIANT;
const reusesLogin = (v?: string) => v === 'P0' || v === 'P3';

type Clock = { session: number; login: number; close: number; bodyEnd: number };

function record(entry: object): void {
  if (process.env.TIMING_FILE) fs.appendFileSync(process.env.TIMING_FILE, JSON.stringify(entry) + '\n');
}

/** Role projects are named after their role; public/shared tests log in themselves. */
async function loginAsProjectRole(page: Page, project: string): Promise<void> {
  if (!(project in primaryUsers)) return;
  const { username, password } = primaryUsers[project as Role];
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login(username, password);
  await loginPage.expectLoggedIn();
}

const timedTest = base.extend<{ clock: Clock }, object>({
  // Same launch as the built-in fixture, but timed. Unused by P2.
  browser: [
    async ({ playwright }, use) => {
      const t = performance.now();
      const browser = await playwright.chromium.launch();
      const session = performance.now() - t;
      await use(browser);
      const closing = performance.now();
      await browser.close();
      const close = performance.now() - closing;
      record({ test: null, session, login: 0, close, body: 0, total: session + close });
    },
    { scope: 'worker' },
  ],

  // Auto fixture: set up before the page and torn down after it.
  clock: [
    async ({}, use, testInfo) => {
      const start = performance.now();
      const clock: Clock = { session: start, login: 0, close: 0, bodyEnd: start };
      await use(clock);
      const end = performance.now();
      const close = end - clock.bodyEnd;
      const body = end - start - clock.session - clock.login - close;
      const isSetup = testInfo.project.name === 'setup';
      record({
        test: `[${testInfo.project.name}] ${testInfo.titlePath.slice(1).join(' > ')}`,
        session: clock.session,
        login: isSetup ? body : clock.login, // the setup project's tests are the logins
        close,
        body: isSetup ? 0 : body,
        total: end - start,
      });
    },
    { auto: true },
  ],

  page: async ({ clock, page }, use, testInfo) => {
    const ready = performance.now();
    clock.session = ready - clock.session;
    if (!reusesLogin(variant)) await loginAsProjectRole(page, testInfo.project.name);
    clock.login = performance.now() - ready;
    await use(page);
    clock.bodyEnd = performance.now();
  },
});

const browserPerTest = timedTest.extend({
  context: async ({ playwright }, use) => {
    const browser = await playwright.chromium.launch();
    const context = await browser.newContext();
    await use(context);
    await context.close();
    await browser.close();
  },
});

function select() {
  switch (variant) {
    case undefined:
      return base;
    case 'P0':
    case 'P1':
    case 'P3':
      return timedTest;
    case 'P2':
      return browserPerTest;
    default:
      throw new Error(`Unknown Playwright variant "${variant}"`);
  }
}

export const test = select() as typeof base;
