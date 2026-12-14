/**
 * Finance app Login page object.
 * Handles login with OTP/TOTP, logout, and logged-in state checks.
 * Uses real selectors: input[name="username"], input[name="password"], etc.
 */

import type { Page } from '@playwright/test';
import { generateFreshTotp } from '../../utils/totp';

const SELECTORS = {
  usernameInput: 'input[name="username"]',
  passwordInput: 'input[name="password"]',
  submitButton: 'button[type="submit"]',
  otpInput: 'input[name="otp"]',
  otpSubmitButton: '#kc-login',
} as const;

export class FinanceLoginPage {
  constructor(
    private readonly page: Page,
    private readonly baseUrl: string
  ) { }

  async goto(): Promise<void> {
    await this.page.goto(this.baseUrl);
  }

  /**
   * Login with username, password, and optionally OTP/TOTP if required.
   * Automatically detects if OTP is needed by checking if OTP input appears.
   * @param username - Username
   * @param password - Password
   * @param otpSecret - TOTP secret for generating OTP token (required when the OTP step appears)
   */
  async login(username: string, password: string, otpSecret?: string): Promise<void> {
    // Fill username and password
    await this.page.fill(SELECTORS.usernameInput, username);
    await this.page.fill(SELECTORS.passwordInput, password);

    // Submit login form
    await this.page.click(SELECTORS.submitButton);

    // Wait a moment for redirect/OTP page
    await this.page.waitForTimeout(1000);

    // Check if OTP input appears (some environments require OTP, others don't)
    const otpInput = this.page.locator(SELECTORS.otpInput);

    // Use isVisible() with a try-catch to check if OTP is needed
    let needsOtp = false;
    try {
      await otpInput.waitFor({ state: 'visible', timeout: 3000 });
      needsOtp = true;
    } catch {
      needsOtp = false;
    }

    if (needsOtp) {
      console.log('OTP input detected - entering OTP');
      // OTP is required - generate and fill it
      const secret = otpSecret || '';
      if (!secret) {
        throw new Error('An OTP secret is required for login (DEV_PERSONAL_OTP_SECRET in .env).');
      }

      const token = await generateFreshTotp(secret, 'finance login');

      // Fill OTP and submit
      await this.page.fill(SELECTORS.otpInput, token);
      await this.page.click(SELECTORS.otpSubmitButton);

      console.log('OTP submitted');
    } else {
      console.log('No OTP required - login complete');
    }

    // Wait for successful login (Balance heading appears)
    await this.page.waitForTimeout(1000);
  }

  async logout(): Promise<void> {
    // Add logout implementation based on your app's logout flow    
    await this.page.locator('button:has-text("Logout")').click().catch(() => { });
  }

  async isLoggedIn(): Promise<boolean> {
    try {
      const balanceHeading = this.page.getByText('ALL SYSTEMS OPERATIONAL', { exact: true });
      await balanceHeading.waitFor({ state: 'visible', timeout: 15000 });
      return true;
    } catch {
      return false;
    }
  }

  async waitForLoggedIn(): Promise<void> {
    await this.page.getByText('ALL SYSTEMS OPERATIONAL', { exact: true }).waitFor({
    state: 'visible',
    timeout: 15000
    });
  }

  async getErrorMessage(): Promise<string> {
    // Add error message selector based on your app's error display
    const errorSelectors = [
      '.error-message',
      '[role="alert"]',
      '.alert-danger',
    ];

    for (const selector of errorSelectors) {
      const el = this.page.locator(selector).first();
      const visible = await el.isVisible().catch(() => false);
      if (visible) {
        return (await el.textContent()) ?? '';
      }
    }
    return '';
  }
}
