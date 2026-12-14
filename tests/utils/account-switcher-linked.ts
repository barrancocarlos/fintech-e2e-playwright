/**
 * Account Switcher Utility - Linked Business
 * Provides a one-line function to switch from personal to linked business account.
 */

import type { Page } from '@playwright/test';

const SELECTORS = {
  accountSelector: 'button[aria-haspopup="menu"][title]:not([title="Language"])',
  businessOption: '[role="menuitem"], [role="option"]',
} as const;

/**
 * Switches from personal account to linked business account.
 * Matches company name from DEV_LINKED_COMPANY environment variable.
 * Call this after login to switch context to linked business account.
 * 
 * @param page - Playwright page object
 * 
 * @example
 * ```typescript
 * import { switchToLinkedAccount } from '../../utils/account-switcher-linked';
 * 
 * test('buy as linked business', async ({ authenticatedPage }) => {
 *   await switchToLinkedAccount(authenticatedPage);
 *   // Now in linked business account context
 * });
 * ```
 */
export async function switchToLinkedAccount(page: Page): Promise<void> {
  console.log('=== Switching to linked business account ===');
  
  const companyName = process.env.DEV_LINKED_COMPANY || '';
  if (!companyName) {
    throw new Error('DEV_LINKED_COMPANY environment variable is not set');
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
  console.log(`${companyName} linked business account selected`);
  
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);
  
  console.log('Switched to linked business account successfully');
}