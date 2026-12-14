/**
 * Personal - Login.
 * Logs in with DEV_PERSONAL_USERNAME / DEV_PERSONAL_PASSWORD and completes the
 * TOTP step with DEV_PERSONAL_OTP_SECRET.
 */

import { expect } from '@playwright/test';
import { testFinance } from '../../fixtures/test-base';

testFinance.describe('Personal - Login', () => {
  testFinance('happy path: login with OTP', async ({ financeLoginPage, credentials }) => {
    await financeLoginPage.goto();
    await financeLoginPage.login(credentials.username, credentials.password, credentials.otpSecret);

    const isLoggedIn = await financeLoginPage.isLoggedIn();
    expect(isLoggedIn, 'User should be logged in successfully').toBeTruthy();
  });
});
