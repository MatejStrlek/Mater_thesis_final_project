import { test as base, type Page } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { primaryUsers, type Role } from '../utils/test-data';

/** Role projects are named after their role; public/shared tests log in themselves. */
async function loginAsProjectRole(page: Page, project: string): Promise<void> {
  if (!(project in primaryUsers)) return;
  const { username, password } = primaryUsers[project as Role];
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login(username, password);
  await loginPage.expectLoggedIn();
}

export const test = base.extend({
  // A new browser for every test instead of one per worker.
  context: async ({ playwright }, use) => {
    const browser = await playwright.chromium.launch();
    const context = await browser.newContext();
    await use(context);
    await context.close();
    await browser.close();
  },
  page: async ({ page }, use, testInfo) => {
    await loginAsProjectRole(page, testInfo.project.name);
    await use(page);
  },
});
