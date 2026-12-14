/**
 * Enduser Business - Fiat Withdraw.
 *
 * Same flow as tests/finance/personal/withdraw-fiat.spec.ts, run after
 * switching into the enduser business account (DEV_BUSINESS_COMPANY).
 * Withdraws EUR from DEV_BUSINESS_EUR_ACCOUNT to DEV_BUSINESS_EUR_RECIPIENT,
 * and passes on either terminal screen:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Withdrawal complete" - the order was approved automatically.
 *
 * WARNING: every run performs a REAL EUR 15 withdrawal on the shared dev
 * business account, and nothing here approves it afterwards.
 */

import { expect } from '@playwright/test';
import { testFinance } from '../../fixtures/test-base';
import { FinanceWithdrawFiatPage } from '../../pages/finance/withdraw-fiat.page';
import { switchToBusinessAccount } from '../../utils/account-switcher-business';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Enduser Business - Fiat Withdraw', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: withdraw EUR via bank transfer as enduser business', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
    accounts,
  }) => {
    // Personal budget (180s) plus room for the account switch.
    testFinance.setTimeout(240000);

    await switchToBusinessAccount(authenticatedPage);

    const withdrawPage = new FinanceWithdrawFiatPage(authenticatedPage, baseUrl);

    const outcome = await withdrawPage.performWithdraw({ amount: 15, otpSecret, accounts });

    // Either terminal screen is a pass. performWithdraw already blocked on one
    // of them; asserting again keeps the success criteria visible in the spec.
    await expectCompletionHeading(
      authenticatedPage,
      /awaiting approval|withdrawal complete/i,
      10000
    );

    if (outcome === 'awaiting-approval') {
      const reference = await withdrawPage.getOrderReference();
      expect(reference, 'The awaiting-approval screen should show an order reference').not.toBe('');
      console.log(`=== Withdrawal accepted for review - reference ${reference} ===`);
    } else {
      // The auto-approved screen is not known to carry a reference, so a
      // missing one must not fail an otherwise successful withdrawal.
      const reference = await withdrawPage.getOrderReference().catch(() => '');
      console.log(
        `=== Withdrawal approved automatically and complete${reference ? ` - reference ${reference}` : ''} ===`
      );
    }
  });
});
