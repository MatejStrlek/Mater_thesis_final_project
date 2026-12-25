import { IWebDriverOptionsCookie, WebDriver } from 'selenium-webdriver';
import { LoginPage } from '../pages/LoginPage';
import { createDriver } from './driver';
import { primaryUsers } from './test-data';
import { baseURL } from './env';

export type Role = keyof typeof primaryUsers;

let driver: WebDriver | undefined;
let driverFile: string | undefined;
let currentFile: string | undefined;
const roleCookies = new Map<Role, IWebDriverOptionsCookie[]>();

async function quitDriver(): Promise<void> {
  const old = driver;
  driver = undefined;
  await old?.quit();
}

async function login(d: WebDriver, role: Role): Promise<void> {
  const loginPage = new LoginPage(d);
  await loginPage.open();
  const saved = roleCookies.get(role);
  if (saved) {
    // Already on the app's origin, which addCookie() requires.
    for (const cookie of saved) await d.manage().addCookie(cookie);
    return;
  }
  await loginPage.login(primaryUsers[role].username, primaryUsers[role].password);
  await loginPage.expectLoggedIn();
  roleCookies.set(role, await d.manage().getCookies());
}

/** Returns the spec file's browser, logged in as `role` when one is given. */
export async function openSession(role?: Role): Promise<WebDriver> {
  if (driver && driverFile !== currentFile) await quitDriver();
  driver ??= await createDriver();
  driverFile = currentFile;
  if (role) await login(driver, role);
  return driver;
}

/** Resets the shared browser for the next test. */
export async function closeSession(): Promise<void> {
  if (!driver) return;
  try {
    // Cookies and storage are per origin, so make sure we are on the app's.
    if (!(await driver.getCurrentUrl()).startsWith(baseURL)) await driver.get(`${baseURL}/login`);
    await driver.executeScript('localStorage.clear(); sessionStorage.clear();');
    await driver.manage().deleteAllCookies();
  } catch {
    // Not resettable (e.g. an open dialog after a failed test): start fresh.
    await quitDriver();
  }
}

export const mochaHooks = {
  beforeEach(this: Mocha.Context): void {
    currentFile = this.currentTest?.file;
  },
  async afterAll(): Promise<void> {
    await quitDriver();
  },
};
