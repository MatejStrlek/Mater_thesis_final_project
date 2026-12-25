import { expect as webFirst, type Locator, type Page } from '@playwright/test';

/**
 * The suite's `expect`. Normally Playwright's own, whose web-first assertions
 * retry until they pass. In variant P3 of the ablation study
 * (docs/article/PROTOCOL.md) the four web-first assertions the compared specs
 * use become a manual wait followed by one plain, non-retrying check.
 */
const manual = {
  toBeVisible: async (locator: Locator) => {
    await locator.waitFor({ state: 'visible' });
    webFirst(await locator.isVisible()).toBe(true);
  },
  toHaveCount: async (locator: Locator, count: number) => {
    if (count !== 0) throw new Error('P3 supports only toHaveCount(0)');
    await locator.waitFor({ state: 'detached' });
    webFirst(await locator.count()).toBe(0);
  },
  toContainText: async (locator: Locator, text: string) => {
    await locator.filter({ hasText: text }).waitFor({ state: 'visible' });
    webFirst(await locator.innerText()).toContain(text);
  },
  toHaveURL: async (page: Page, url: RegExp) => {
    await page.waitForURL(url);
    webFirst(page.url()).toMatch(url);
  },
};

function manualExpect(actual: unknown) {
  const isPageOrLocator = typeof actual === 'object' && actual !== null && ('waitForURL' in actual || 'waitFor' in actual);
  if (!isPageOrLocator) return webFirst(actual);
  return Object.fromEntries(
    Object.entries(manual).map(([name, check]) => [name, (expected: never) => check(actual as never, expected)]),
  );
}

export const expect = (process.env.VARIANT === 'P3' ? manualExpect : webFirst) as typeof webFirst;
