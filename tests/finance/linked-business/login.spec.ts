/**
 * Linked Business - Login and account switch.
 * Logs in as the personal user (or the DEV_LINKED_* login, if one is
 * configured), then switches into the linked business account named by
 * DEV_LINKED_COMPANY and checks the company is now shown.
 */

import { expect } from '@playwright/test';
import { requireEnv } from '../../config/env';
import { testFinance } from '../../fixtures/test-base';
import { switchToLinkedAccount } from '../../utils/account-switcher-linked';

testFinance.describe('Linked Business - Login', () => {
  testFinance('happy path: login and switch to linked business account', async ({
    page,
    financeLoginPage,
    credentials,
  }) => {
    const company = requireEnv('DEV_LINKED_COMPANY');

    await financeLoginPage.goto();
    await financeLoginPage.login(credentials.username, credentials.password, credentials.otpSecret);

    const isLoggedIn = await financeLoginPage.isLoggedIn();
    expect(isLoggedIn, 'User should be logged in successfully').toBeTruthy();

    await switchToLinkedAccount(page);

    await expect(
      page.getByText(company, { exact: true }).first(),
      `Should be switched to the ${company} account`
    ).toBeVisible();
  });
});
