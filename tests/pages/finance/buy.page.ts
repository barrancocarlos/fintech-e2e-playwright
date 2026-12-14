// ============================================
// FILE 1: pages/finance/buy-fiat.page.ts
// ============================================

/**
 * Finance app Fiat Buy page object.
 * Handles buying crypto with fiat via modal.
 * Flow: Homepage → Trading → Buy/Sell → Select destination wallet → Select payment method → Enter amount → Continue → Confirm Purchase
 */

import type { Page } from '@playwright/test';
import { verifyOperation } from './verify-operation.dialog';
import {
  waitForCompletionOutcome,
  type CompletionOutcome,
} from '../../utils/transaction-assertions';
import {
  getPersonaAccounts,
  requireAccount,
  type PersonaAccounts,
} from '../../fixtures/accounts';

const SELECTORS = {
  // Navigation
  tradingButton: 'button:has-text("Trading")',
  buySellMenuItem: 'button[role="menuitem"]:has-text("Buy/Sell")',
  
  // Amount input
  amountInput: 'input[id^="amount-input-"]', // no longer type="number"
  // EUR/crypto toggle beside the amount input. Both modals let you type either
  // the fiat amount or the crypto amount; these tests always enter EUR.
  // The class list is what separates it from the account combobox, which also
  // reads "EUR".
  eurToggle: 'button.font-bold.rounded-md:has-text("EUR")',
  
  // Buttons
  continueButton: 'button:has-text("Continue")',
  confirmPurchaseButton: 'button:has-text("Confirm Purchase")',
  
  // Success/Processing
  processingHeading: /still processing your order/i, // matched by role - the tag varies (h2/h3) between flows
  // Matched by role - the tag varies (h2/h3). Two terminal screens are both
  // success: the order either parks for backoffice review ("Awaiting approval")
  // or is auto-approved and settles outright ("Purchase successful").
  awaitingApprovalHeading: /awaiting approval/i,
  successHeading: /awaiting approval|purchase successful/i,
} as const;

export interface BuyFiatOptions {
  amount?: number; // EUR to spend, not crypto units - selectEurCurrency() runs first. Default: 2
  asset?: string; // Crypto to buy, matched against the wallet option. Default: 'DMC'
  otpSecret?: string; // TOTP secret for the in-transaction "Verify operation" dialog
  accounts?: PersonaAccounts; // Persona's DMC wallet / EUR account. Default: personal's
}

export class FinanceBuyFiatPage {
  constructor(
    private readonly page: Page,
    private readonly baseUrl: string
  ) {}

  /**
   * Navigates to Buy/Sell section via Trading menu.
   */
  async navigateToBuySell(): Promise<void> {
    console.log('=== Navigating to Buy/Sell ===');
    
    const tradingButton = this.page.locator(SELECTORS.tradingButton);
    await tradingButton.waitFor({ state: 'visible', timeout: 15000 });
    await tradingButton.click();
    console.log('Trading menu opened');
    
    await this.page.waitForTimeout(500);
    
    const buySellMenuItem = this.page.locator(SELECTORS.buySellMenuItem);
    await buySellMenuItem.waitFor({ state: 'visible', timeout: 5000 });
    await buySellMenuItem.click();
    console.log('Buy/Sell selected');
    
    await this.page.waitForTimeout(1500);
    console.log('Buy/Sell modal opened');
  }

  /**
   * Selects the persona's DMC wallet (<PERSONA>_DMC_WALLET) as destination.
   * Locates combobox via its label "Destination Wallet" since the button
   * shows a pre-selected value, not static placeholder text.
   */
  async selectDestinationWallet(
    asset: string = 'DMC',
    accounts: PersonaAccounts = getPersonaAccounts('personal')
  ): Promise<void> {
    console.log('=== Selecting destination wallet ===');

    const dmcWallet = requireAccount(accounts, 'dmcWallet');

    // Options show the address truncated to its last 4 characters
    // ("DMC - ****AB12"), and several assets can share one address - so
    // match on the asset symbol as well.
    const walletEndsWith = dmcWallet.slice(-4);
    console.log(`Looking for ${asset} wallet ending in: ${walletEndsWith}`);
    
    const walletCombobox = this.page.locator('label:has-text("Destination Wallet")')
      .locator('xpath=following-sibling::button[@role="combobox"][1]');
    
    await walletCombobox.waitFor({ state: 'visible', timeout: 10000 });
    await walletCombobox.click();
    console.log('Destination wallet dropdown opened');
    
    await this.page.waitForTimeout(1000);
    
    const matchingOption = this.page
      .locator(`[role="option"]:has-text("${walletEndsWith}")`)
      .filter({ hasText: new RegExp('^' + asset + ' *-') })
      .first();
    await matchingOption.scrollIntoViewIfNeeded();
    await matchingOption.waitFor({ state: 'visible', timeout: 5000 });
    
    const optionText = await matchingOption.textContent();
    console.log(`Found matching wallet: ${optionText}`);
    
    await matchingOption.click();
    console.log('Destination wallet selected');
    
    await this.page.waitForTimeout(500);
  }

  /**
   * Selects the persona's EUR account (<PERSONA>_EUR_ACCOUNT) as payment method.
   * Locates combobox via its label "Payment Method".
   */
  async selectPaymentMethod(accounts: PersonaAccounts = getPersonaAccounts('personal')): Promise<void> {
    console.log('=== Selecting payment method ===');

    const eurAccount = requireAccount(accounts, 'eurAccount');

    const accountEndsWith = eurAccount.slice(-4);
    console.log(`Looking for payment method ending in: ${accountEndsWith}`);
    
    const paymentCombobox = this.page.locator('label:has-text("Payment Method")')
      .locator('xpath=following-sibling::button[@role="combobox"][1]');
    
    await paymentCombobox.waitFor({ state: 'visible', timeout: 10000 });
    await paymentCombobox.click();
    console.log('Payment method dropdown opened');
    
    await this.page.waitForTimeout(1000);
    
    const matchingOption = this.page.locator(`[role="option"]:has-text("${accountEndsWith}")`);
    await matchingOption.scrollIntoViewIfNeeded();
    await matchingOption.waitFor({ state: 'visible', timeout: 5000 });
    
    const optionText = await matchingOption.textContent();
    console.log(`Found matching payment method: ${optionText}`);
    
    await matchingOption.click();
    console.log('Payment method selected');
    
    await this.page.waitForTimeout(500);
  }

  /**
   * Clicks the EUR side of the amount field's EUR/crypto toggle, so the amount
   * that follows is read as euros rather than as a crypto quantity. Always
   * clicked rather than assumed - the modal does not reliably default to EUR.
   */
  async selectEurCurrency(): Promise<void> {
    console.log('=== Selecting EUR currency ===');

    // hasNot filters out the account combobox, which carries "EUR" too.
    const eurButton = this.page
      .locator(SELECTORS.eurToggle)
      .filter({ hasNot: this.page.locator('[role="combobox"]') });

    await eurButton.waitFor({ state: 'visible', timeout: 5000 });
    await eurButton.click();
    console.log('EUR button clicked');

    await this.page.waitForTimeout(500);
  }

  /**
   * Enters buy amount, in EUR - selectEurCurrency() must run first.
   * @param amount - EUR to spend (default: 2)
   */
  async enterAmount(amount: number = 2): Promise<void> {
    console.log(`=== Entering amount: ${amount.toFixed(2)} ===`);
    
    await this.page.waitForTimeout(500);
    
    const amountInput = this.page.locator(SELECTORS.amountInput).first();
    await amountInput.waitFor({ state: 'visible', timeout: 10000 });
    
    console.log('Amount input found');
    
    await amountInput.click();
    await this.page.waitForTimeout(300);
    
    await amountInput.clear();
    await amountInput.fill(amount.toFixed(2));
    
    const value = await amountInput.inputValue();
    console.log(`Amount entered: ${value}`);
    
    if (!value || parseFloat(value) === 0) {
      throw new Error('Amount was not filled correctly!');
    }
    
    await this.page.keyboard.press('Tab');
    await this.page.waitForTimeout(500);
  }

  /**
   * Clicks Continue button to proceed to confirmation.
   */
  /**
   * Whether the Continue button is currently clickable.
   * Lets a validation spec assert on the disabled state, which clickContinue()
   * cannot do because it throws.
   */
  async isContinueEnabled(): Promise<boolean> {
    const continueButton = this.page.locator(SELECTORS.continueButton);
    await continueButton.waitFor({ state: 'visible', timeout: 10000 });
    return continueButton.isEnabled();
  }

  async clickContinue(): Promise<void> {
    console.log('=== Clicking Continue ===');
    
    const continueButton = this.page.locator(SELECTORS.continueButton);
    await continueButton.waitFor({ state: 'visible', timeout: 10000 });
    
    const isDisabled = await continueButton.isDisabled();
    if (isDisabled) {
      console.log('Continue button is disabled');
      throw new Error('Continue button is disabled. Check if all required fields are filled.');
    }
    
    await continueButton.click();
    console.log('Continue clicked');
    
    await this.page.waitForTimeout(1500);
  }

  /**
   * Confirms the purchase.
   */
  async clickConfirmPurchase(): Promise<void> {
    console.log('=== Confirming purchase ===');
    
    const confirmButton = this.page.locator(SELECTORS.confirmPurchaseButton);
    await confirmButton.waitFor({ state: 'visible', timeout: 10000 });

    // The review screen renders the button disabled and enables it a moment
    // later, so give it time instead of failing on the first check.
    const deadline = Date.now() + 15000;
    while (await confirmButton.isDisabled()) {
      if (Date.now() > deadline) {
        console.log('Confirm Purchase button stayed disabled for 15s');
        throw new Error('Confirm Purchase button stayed disabled for 15s on the review screen.');
      }
      await this.page.waitForTimeout(250);
    }
    
    await confirmButton.click();
    console.log('Confirm Purchase clicked');
    
    await this.page.waitForTimeout(1000);
  }

  /**
   * Waits for the purchase to reach a terminal screen and reports which one.
   * Both screens are success; see waitForCompletionOutcome for the details.
   */
  async waitForPurchaseCompletion(): Promise<CompletionOutcome> {
    console.log('=== Waiting for purchase to complete ===');

    return waitForCompletionOutcome(this.page, {
      completion: SELECTORS.successHeading,
      awaitingApproval: SELECTORS.awaitingApprovalHeading,
      processing: SELECTORS.processingHeading,
      label: 'Purchase',
    });
  }


  /**
   * Handles the in-transaction "Verify operation" dialog (TOTP).
   * Selects "Authenticator app", enters a fresh code and submits.
   * No-op when the dialog does not appear.
   */
  async verifyOperationOtp(otpSecret?: string): Promise<void> {
    await verifyOperation(this.page, otpSecret);
  }
  /**
   * Complete fiat buy flow.
   * @param options - Buy options (amount)
   * @returns which terminal screen the order landed on - both count as success.
   */
  async performBuy(options: BuyFiatOptions = {}): Promise<CompletionOutcome> {
    // Step 1: Navigate to Buy/Sell
    await this.navigateToBuySell();
    
    // Step 2: Select destination wallet
    await this.selectDestinationWallet(options.asset ?? 'DMC', options.accounts);

    // Step 3: Select payment method
    await this.selectPaymentMethod(options.accounts);

    // Step 4: Select EUR currency (always click to be safe)
    await this.selectEurCurrency();

    // Step 5: Enter amount in EUR (default: 2)
    await this.enterAmount(options.amount);

    // Step 6: Click Continue
    await this.clickContinue();

    // Step 7: Confirm purchase
    await this.clickConfirmPurchase();

    // Step 8: Verify operation with TOTP (dialog appears right after confirming)
    await this.verifyOperationOtp(options.otpSecret);

    // Step 9: Wait for a terminal screen - "Awaiting approval" or "Purchase successful"
    const outcome = await this.waitForPurchaseCompletion();

    console.log(`=== Fiat buy flow completed (${outcome}) ===`);
    return outcome;
  }
}