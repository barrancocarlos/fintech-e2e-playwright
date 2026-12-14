/**
 * Enduser Business - Login and account switch.
 * Logs in as the personal user (or the DEV_BUSINESS_* login, if one is
 * configured), then switches into the enduser business account named by
 * DEV_BUSINESS_COMPANY and checks the company is now shown.
 */

import { expect } from '@playwright/test';
import { requireEnv } from '../../config/env';
import { testFinance } from '../../fixtures/test-base';
import { switchToBusinessAccount } from '../../utils/account-switcher-business';

testFinance.describe('Enduser Business - Login', () => {
  testFinance('happy path: login and switch to enduser business account', async ({
    page,
    financeLoginPage,
    credentials,
  }) => {
    const company = requireEnv('DEV_BUSINESS_COMPANY');

    await financeLoginPage.goto();
    await financeLoginPage.login(credentials.username, credentials.password, credentials.otpSecret);

    const isLoggedIn = await financeLoginPage.isLoggedIn();
    expect(isLoggedIn, 'User should be logged in successfully').toBeTruthy();

    await switchToBusinessAccount(page);

    await expect(
      page.getByText(company, { exact: true }).first(),
      `Should be switched to the ${company} account`
    ).toBeVisible();
  });
});
