/**
 * Enduser Business - Buy.
 *
 * Same flow as tests/finance/personal/buy.spec.ts, run after switching into
 * the enduser business account (DEV_BUSINESS_COMPANY). Buys DMC into
 * DEV_BUSINESS_DMC_WALLET paying from DEV_BUSINESS_EUR_ACCOUNT, and passes on
 * either terminal screen:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Purchase successful" - the order was approved automatically.
 *
 * The amount is denominated in EUR: `amount: 2` spends EUR 2.
 *
 * WARNING: every run performs a REAL EUR 2 purchase on the shared dev business
 * account, and nothing here approves it afterwards.
 */

import { testFinance } from '../../fixtures/test-base';
import { FinanceBuyFiatPage } from '../../pages/finance/buy.page';
import { switchToBusinessAccount } from '../../utils/account-switcher-business';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Enduser Business - Buy', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: buy crypto with EUR as enduser business', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
    accounts,
  }) => {
    testFinance.setTimeout(360000);

    await switchToBusinessAccount(authenticatedPage);

    const buyPage = new FinanceBuyFiatPage(authenticatedPage, baseUrl);

    const outcome = await buyPage.performBuy({ amount: 2, otpSecret, accounts });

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
