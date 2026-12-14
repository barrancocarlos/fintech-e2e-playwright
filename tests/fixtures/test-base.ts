/**
 * Custom fixtures extending the Playwright base test with DEV authentication
 * for the persona the project runs as (dev-personal, dev-business, dev-linked).
 */

import { test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { getDevUrl } from '../config/env';
import { resolveLoginCredentials, type UserCredentials } from './users';
import { getPersonaAccounts, type PersonaAccounts } from './accounts';
import type { UserType } from '../config/users-config';
import { FinanceLoginPage } from '../pages/finance/login.page';

const PROJECT_USER_TYPES: Record<string, UserType> = {
  'dev-personal': 'personal',
  'dev-business': 'enduserBusiness',
  'dev-linked': 'linkedBusiness',
};

function userTypeForProject(projectName: string): UserType {
  const userType = PROJECT_USER_TYPES[projectName];
  if (!userType) {
    throw new Error(
      `Unknown project "${projectName}" - expected one of ${Object.keys(PROJECT_USER_TYPES).join(', ')}`
    );
  }
  return userType;
}

export type AuthenticatedFinanceFixtures = {
  authenticatedPage: Page;
  financeLoginPage: FinanceLoginPage;
  baseUrl: string;
  userType: UserType;
  credentials: UserCredentials;
  otpSecret: string;
  accounts: PersonaAccounts;
};

export const testFinance = base.extend<AuthenticatedFinanceFixtures>({
  userType: async ({}, use, testInfo) => {
    await use(userTypeForProject(testInfo.project.name));
  },
  baseUrl: async ({}, use) => {
    await use(getDevUrl());
  },
  // Login used by this persona; throws if a required variable is missing.
  credentials: async ({ userType }, use) => {
    await use(resolveLoginCredentials(userType));
  },
  // TOTP secret for both login and the in-transaction "Verify operation" dialog.
  otpSecret: async ({ credentials }, use) => {
    await use(credentials.otpSecret);
  },
  // EUR account and wallets of the persona this project runs as.
  accounts: async ({ userType }, use) => {
    await use(getPersonaAccounts(userType));
  },
  financeLoginPage: async ({ page, baseUrl }, use) => {
    await use(new FinanceLoginPage(page, baseUrl));
  },
  authenticatedPage: async ({ page, baseUrl, userType, credentials, financeLoginPage }, use) => {
    await page.goto(baseUrl);
    await financeLoginPage.login(credentials.username, credentials.password, credentials.otpSecret);
    await financeLoginPage.waitForLoggedIn();
    await page.locator('button:has-text("Payments")').waitFor({ state: 'visible', timeout: 15000 });
    console.log(`Authenticated as ${userType} on DEV`);
    await use(page);
  },
});

export const test = testFinance;
