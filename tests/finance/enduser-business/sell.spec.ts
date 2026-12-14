/**
 * Enduser Business - Sell.
 *
 * Same flow as tests/finance/personal/sell.spec.ts, run after switching into
 * the enduser business account (DEV_BUSINESS_COMPANY). Sells DMC into
 * DEV_BUSINESS_EUR_ACCOUNT, and passes on either terminal screen:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Sale successful" - the order was approved automatically.
 *
 * The amount is denominated in EUR: `amount: 2` sells EUR 2 worth of DMC.
 *
 * WARNING: every run performs a REAL sale of EUR 2 worth of DMC on the shared
 * dev business account, and nothing here approves it afterwards.
 */

import { testFinance } from '../../fixtures/test-base';
import { FinanceSellPage } from '../../pages/finance/sell.page';
import { switchToBusinessAccount } from '../../utils/account-switcher-business';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Enduser Business - Sell', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: sell DMC for EUR as enduser business', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
    accounts,
  }) => {
    testFinance.setTimeout(360000);

    await switchToBusinessAccount(authenticatedPage);

    const sellPage = new FinanceSellPage(authenticatedPage, baseUrl);

    // Pass the ticker, not 'Demo' - that also matches USDX's "Demo Chain" label.
    const outcome = await sellPage.performSell({ amount: 2, crypto: 'DMC', otpSecret, accounts });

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
