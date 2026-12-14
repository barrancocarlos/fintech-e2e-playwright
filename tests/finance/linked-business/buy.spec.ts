/**
 * Linked Business - Buy.
 *
 * Same flow as tests/finance/personal/buy.spec.ts, run after switching into
 * the linked business account (DEV_LINKED_COMPANY). Buys DMC into
 * DEV_LINKED_DMC_WALLET paying from DEV_LINKED_EUR_ACCOUNT, and passes on
 * either terminal screen:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Purchase successful" - the order was approved automatically.
 *
 * The amount is denominated in EUR: `amount: 2` spends EUR 2.
 *
 * WARNING: every run performs a REAL EUR 2 purchase on the shared dev linked
 * business account, and nothing here approves it afterwards.
 */

import { testFinance } from '../../fixtures/test-base';
import { FinanceBuyFiatPage } from '../../pages/finance/buy.page';
import { switchToLinkedAccount } from '../../utils/account-switcher-linked';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Linked Business - Buy', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: buy crypto with EUR as linked business', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
    accounts,
  }) => {
    testFinance.setTimeout(360000);

    await switchToLinkedAccount(authenticatedPage);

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
