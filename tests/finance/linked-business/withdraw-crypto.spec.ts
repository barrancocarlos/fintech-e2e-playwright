/**
 * Linked Business - Crypto Withdraw.
 *
 * Same flow as tests/finance/personal/withdraw-crypto.spec.ts, run after
 * switching into the linked business account (DEV_LINKED_COMPANY).
 * Withdraws DMC from DEV_LINKED_DMC_WALLET to DEV_LINKED_DMC_RECIPIENT,
 * and passes on either terminal screen:
 *  - "Awaiting approval" - the order needs manual backoffice review.
 *  - "Withdrawal complete" - the order was approved automatically.
 *
 * WARNING: every run performs a REAL 0.01 DMC withdrawal on the shared dev linked
 * business account, and nothing here approves it afterwards.
 */

import { testFinance } from '../../fixtures/test-base';
import { FinanceWithdrawCryptoPage } from '../../pages/finance/withdraw-crypto.page';
import { switchToLinkedAccount } from '../../utils/account-switcher-linked';
import { expectCompletionHeading } from '../../utils/transaction-assertions';

testFinance.describe('Linked Business - Crypto Withdraw', () => {
  // No serial mode: only one test here, and playwright.config.ts already pins
  // fullyParallel:false / workers:1 for these real-money flows.

  testFinance('happy path: withdraw a small amount of DMC as linked business', async ({
    authenticatedPage,
    baseUrl,
    otpSecret,
    accounts,
  }) => {
    testFinance.setTimeout(300000);

    await switchToLinkedAccount(authenticatedPage);

    const withdrawPage = new FinanceWithdrawCryptoPage(authenticatedPage, baseUrl);

    const outcome = await withdrawPage.performWithdraw({ amount: 0.01, otpSecret, accounts });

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
