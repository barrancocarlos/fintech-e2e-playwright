/**
 * Personal - Buy.
 *
 * Buys crypto with the EUR balance and verifies the operation with TOTP. The
 * order then lands on one of two terminal screens, and whichever comes first
 * marks the test as passed:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Purchase successful" - the order was approved automatically.
 *
 * The destination wallet comes from DEV_PERSONAL_DMC_WALLET, so this buys DMC -
 * the Buy modal has no asset picker.
 *
 * The amount is denominated in EUR, not in DMC: performBuy clicks the EUR side
 * of the amount field's EUR/crypto toggle before filling it, so `amount: 2`
 * spends EUR 2.
 *
 * Backoffice approval and the resulting balance delta are deliberately out of
 * scope: this suite only drives the finance app, and nothing here approves
 * the order.
 *
 * WARNING: every run performs a REAL EUR 2 purchase on the shared dev account,
 * and nothing here approves it afterwards - so a run that needs manual
 * approval leaves one more order pending in the dev backoffice.
 */

import { testFinance } from '../../fixtures/test-base';
import { FinanceBuyFiatPage } from '../../pages/finance/buy.page';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Personal - Buy', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: buy crypto with EUR', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
  }) => {
    testFinance.setTimeout(360000);

    const buyPage = new FinanceBuyFiatPage(authenticatedPage, baseUrl);

    const outcome = await buyPage.performBuy({ amount: 2, otpSecret });

    // Either terminal screen is a pass. performBuy already blocked on one of
    // them; asserting again keeps the success criteria visible in the spec.
    await expectCompletionHeading(
      authenticatedPage,
      /awaiting approval|purchase successful/i,
      10000
    );

    console.log(
      outcome === 'awaiting-approval'
        ? '=== Purchase accepted for review ==='
        : '=== Purchase approved automatically and complete ==='
    );
  });
});
