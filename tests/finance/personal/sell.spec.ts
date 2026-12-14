/**
 * Personal - Sell.
 *
 * Sells DMC into the EUR account and verifies the operation with TOTP.
 *
 * The amount is denominated in EUR, not in DMC: performSell clicks the EUR
 * toggle before filling the amount, so `amount: 2` sells EUR 2 worth of DMC.
 *
 * The order then lands on one of two terminal screens, and whichever comes
 * first marks the test as passed:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Sale successful" - the order was approved automatically.
 *
 * Backoffice approval and the resulting balance delta are deliberately out of
 * scope: this suite only drives the finance app, and nothing here approves
 * the order.
 *
 * WARNING: every run performs a REAL sale of EUR 2 worth of DMC on the
 * shared dev account, and nothing here approves it afterwards - so a run that
 * needs manual approval leaves one more order pending in the dev backoffice.
 */

import { testFinance } from '../../fixtures/test-base';
import { FinanceSellPage } from '../../pages/finance/sell.page';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Personal - Sell', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: sell DMC for EUR', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
  }) => {
    testFinance.setTimeout(360000);

    const sellPage = new FinanceSellPage(authenticatedPage, baseUrl);

    // DMC is what the dev account actually holds. Pass the ticker, not
    // 'Demo' - that also matches USDX's "Demo Chain" network label.
    const outcome = await sellPage.performSell({ amount: 2, crypto: 'DMC', otpSecret });

    // Either terminal screen is a pass. performSell already blocked on one of
    // them; asserting again keeps the success criteria visible in the spec.
    await expectCompletionHeading(
      authenticatedPage,
      /awaiting approval|sale successful/i,
      10000
    );

    console.log(
      outcome === 'awaiting-approval'
        ? '=== Sale accepted for review ==='
        : '=== Sale approved automatically and complete ==='
    );
  });
});
