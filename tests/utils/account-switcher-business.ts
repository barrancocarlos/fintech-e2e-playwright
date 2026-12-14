/**
 * Account Switcher Utility - Enduser Business
 * Provides a one-line function to switch from personal to enduser business account.
 */

import type { Page } from '@playwright/test';

const SELECTORS = {
  accountSelector: 'button[aria-haspopup="menu"][title]:not([title="Language"])',
  businessOption: '[role="menuitem"], [role="option"]',
} as const;

/**
 * Switches from personal account to enduser business account.
 * Matches company name from DEV_BUSINESS_COMPANY environment variable.
 * Call this after login to switch context to business account.
 * 
 * @param page - Playwright page object
 * 
 * @example
 * ```typescript
 * import { switchToBusinessAccount } from '../../utils/account-switcher-business';
 * 
 * test('buy as business', async ({ authenticatedPage }) => {
 *   await switchToBusinessAccount(authenticatedPage);
 *   // Now in business account context
 * });
 * ```
 */
export async function switchToBusinessAccount(page: Page): Promise<void> {
  console.log('=== Switching to enduser business account ===');
  
  const companyName = process.env.DEV_BUSINESS_COMPANY || '';
  if (!companyName) {
    throw new Error('DEV_BUSINESS_COMPANY environment variable is not set');
  }
  
  console.log(`Looking for company: ${companyName}`);
  
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  
  // The header has two menu buttons with a title (Notifications is the other);
  // the account switcher is the profile button showing the user's email.
  const accountSelector = page.locator(SELECTORS.accountSelector).filter({ hasText: '@' });
  await accountSelector.waitFor({ state: 'visible', timeout: 10000 });
  await accountSelector.click();
  console.log('Account selector opened');
  
  await page.waitForTimeout(1000);
  
  const businessOption = page.locator(`text="${companyName}"`);
  await businessOption.waitFor({ state: 'visible', timeout: 5000 });
  await businessOption.click();
  console.log(`${companyName} business account selected`);
  
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);
  
  console.log('Switched to enduser business account successfully');
}