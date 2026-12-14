/**
 * Personal - Crypto Withdraw.
 *
 * Withdraws DMC from DEV_PERSONAL_DMC_WALLET to DEV_PERSONAL_DMC_RECIPIENT and verifies the operation with TOTP. The
 * order then lands on one of two terminal screens, and whichever comes first
 * marks the test as passed:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Withdrawal complete" - the order was approved automatically.
 *
 * Backoffice approval and the resulting balance delta are deliberately out of
 * scope: this suite only drives the finance app, and nothing here approves
 * the order.
 *
 * WARNING: every run performs a REAL 0.01 DMC withdrawal on the shared dev
 * account, and nothing here approves it afterwards - so a run that needs
 * manual approval leaves one more order pending in the dev backoffice.
 */

import { testFinance } from '../../fixtures/test-base';
import { FinanceWithdrawCryptoPage } from '../../pages/finance/withdraw-crypto.page';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Personal - Crypto Withdraw', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: withdraw a small amount of DMC', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
  }) => {
    testFinance.setTimeout(300000);

    const withdrawPage = new FinanceWithdrawCryptoPage(authenticatedPage, baseUrl);

    const outcome = await withdrawPage.performWithdraw({ amount: 0.01, otpSecret });

    // Either terminal screen is a pass. performWithdraw already blocked on one
    // of them; asserting again keeps the success criteria visible in the spec.
    await expectCompletionHeading(
      authenticatedPage,
      /awaiting approval|withdrawal complete/i,
      10000
    );

    console.log(
      outcome === 'awaiting-approval'
        ? '=== Withdrawal accepted for review ==='
        : '=== Withdrawal approved automatically and complete ==='
    );
  });
});
