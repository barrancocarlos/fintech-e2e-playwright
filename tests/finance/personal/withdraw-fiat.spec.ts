/**
 * Personal - Fiat Withdraw.
 *
 * Withdraws EUR to a bank account and verifies the operation with TOTP. The
 * order then lands on one of two terminal screens, and whichever comes first
 * marks the test as passed:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Withdrawal complete" - the order was approved automatically.
 *
 * Backoffice approval and the resulting balance delta are deliberately out of
 * scope: this suite only drives the finance app, and nothing here approves
 * the order.
 *
 * WARNING: every run performs a REAL EUR 15 withdrawal on the shared dev
 * account, and nothing here approves it afterwards - so a run that needs
 * manual approval leaves one more order pending in the dev backoffice.
 */

import { expect } from '@playwright/test';
import { testFinance } from '../../fixtures/test-base';
import { FinanceWithdrawFiatPage } from '../../pages/finance/withdraw-fiat.page';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Personal - Fiat Withdraw', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: withdraw EUR via bank transfer', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
  }) => {
    // Budget: login ~25s + form ~20s + up to ~35s waiting for a fresh TOTP
    // window + ~20s for the verdict + 60s for the terminal screen.
    testFinance.setTimeout(180000);

    const withdrawPage = new FinanceWithdrawFiatPage(authenticatedPage, baseUrl);

    const outcome = await withdrawPage.performWithdraw({ amount: 15, otpSecret });

    // Either terminal screen is a pass. performWithdraw already blocked on one
    // of them; asserting again keeps the success criteria visible in the spec,
    // the way the crypto/buy/sell specs state theirs.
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
