import { WebDriver } from 'selenium-webdriver';
import { LoginPage } from '../pages/LoginPage';
import { createDriver } from './driver';
import { primaryUsers } from './test-data';

export type Role = keyof typeof primaryUsers;

let driver: WebDriver | undefined;

async function login(d: WebDriver, role: Role): Promise<void> {
  const loginPage = new LoginPage(d);
  await loginPage.open();
  await loginPage.login(primaryUsers[role].username, primaryUsers[role].password);
  await loginPage.expectLoggedIn();
}

/** Returns a new browser, logged in as `role` when one is given. */
export async function openSession(role?: Role): Promise<WebDriver> {
  driver = await createDriver();
  if (role) await login(driver, role);
  return driver;
}

export async function closeSession(): Promise<void> {
  const old = driver;
  driver = undefined;
  await old?.quit();
}
