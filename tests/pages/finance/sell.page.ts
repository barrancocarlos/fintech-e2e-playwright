/**
 * Finance app Sell page object.
 * Handles selling crypto for fiat via modal (same modal as Buy, different tab).
 * Flow: Homepage → Trading → Buy/Sell → Sell tab → Select crypto → Select destination account → Select EUR → Enter amount → Continue → Confirm Sale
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
  
  // Sell tab
  sellTab: 'button[role="tab"]:has-text("Sell")',
  
  // Amount input
  amountInput: 'input[id^="amount-input-"]', // no longer type="number"
  
  // EUR/crypto toggle beside the amount input. Both modals let you type either
  // the fiat amount or the crypto amount; these tests always enter EUR.
  // The class list is what separates it from the account combobox, which also
  // reads "EUR".
  eurToggle: 'button.font-bold.rounded-md:has-text("EUR")',
  
  // Buttons
  continueButton: 'button:has-text("Continue")',
  confirmSaleButton: 'button:has-text("Confirm Sale")',
  
  // Success/Processing
  processingHeading: /still processing your order/i, // matched by role - the tag varies (h2/h3) between flows
  // Matched by role - the tag varies (h2/h3). Two terminal screens are both
  // success: the order either parks for backoffice review ("Awaiting approval")
  // or is auto-approved and settles outright ("Sale successful").
  awaitingApprovalHeading: /awaiting approval/i,
  successHeading: /awaiting approval|sale successful/i,
} as const;

export interface SellOptions {
  amount?: number; // EUR to sell, not DMC - selectEurCurrency() runs first. Default: 2
  crypto?: string; // Ticker of the crypto to sell. Default: 'DMC' (what the dev account holds)
  otpSecret?: string; // TOTP secret for the in-transaction "Verify operation" dialog
  accounts?: PersonaAccounts; // Persona's EUR account. Default: personal's
}

export class FinanceSellPage {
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
   * Clicks the Sell tab.
   */
  async selectSellTab(): Promise<void> {
    console.log('=== Selecting Sell tab ===');
    
    const sellTab = this.page.locator(SELECTORS.sellTab);
    await sellTab.waitFor({ state: 'visible', timeout: 10000 });
    await sellTab.click();
    console.log('Sell tab clicked');
    
    await this.page.waitForTimeout(1000);
  }

  /**
   * Selects cryptocurrency to sell by its ticker (e.g. 'DMC').
   * Matched case-sensitively as a whole word: a plain :has-text("Demo") also
   * hits the USDX option, whose network label reads "Demo Chain".
   */
  async selectCrypto(crypto: string = 'DMC'): Promise<void> {
    console.log(`=== Selecting crypto: ${crypto} ===`);
    
    const cryptoCombobox = this.page.locator('label:has-text("Select Cryptocurrency to Sell")')
      .locator('xpath=following-sibling::button[@role="combobox"][1]');
    
    await cryptoCombobox.waitFor({ state: 'visible', timeout: 10000 });
    await cryptoCombobox.click();
    console.log('Crypto dropdown opened');
    
    await this.page.waitForTimeout(1000);
    
    const cryptoOption = this.page
      .getByRole('option')
      .filter({ hasText: new RegExp(`\\b${crypto}\\b`) });
    await cryptoOption.scrollIntoViewIfNeeded();
    await cryptoOption.waitFor({ state: 'visible', timeout: 5000 });
    await cryptoOption.click();
    console.log(`${crypto} selected`);
    
    await this.page.waitForTimeout(500);
  }

  /**
   * Selects the persona's EUR account (<PERSONA>_EUR_ACCOUNT) as destination.
   */
  async selectDestinationAccount(accounts: PersonaAccounts = getPersonaAccounts('personal')): Promise<void> {
    console.log('=== Selecting destination account ===');

    const eurAccount = requireAccount(accounts, 'eurAccount');

    const accountEndsWith = eurAccount.slice(-4);
    console.log(`Looking for destination account ending in: ${accountEndsWith}`);
    
    const destinationCombobox = this.page.locator('label:has-text("Destination Account")')
      .locator('xpath=following-sibling::button[@role="combobox"][1]');
    
    await destinationCombobox.waitFor({ state: 'visible', timeout: 10000 });
    await destinationCombobox.click();
    console.log('Destination account dropdown opened');
    
    await this.page.waitForTimeout(1000);
    
    const matchingOption = this.page.locator(`[role="option"]:has-text("${accountEndsWith}")`);
    await matchingOption.scrollIntoViewIfNeeded();
    await matchingOption.waitFor({ state: 'visible', timeout: 5000 });
    
    const optionText = await matchingOption.textContent();
    console.log(`Found matching destination account: ${optionText}`);
    
    await matchingOption.click();
    console.log('Destination account selected');
    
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
   * Enters sell amount, in EUR - selectEurCurrency() must run first.
   * @param amount - EUR worth of crypto to sell (default: 2)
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
   * Confirms the sale.
   */
  async clickConfirmSale(): Promise<void> {
    console.log('=== Confirming sale ===');
    
    const confirmButton = this.page.locator(SELECTORS.confirmSaleButton);
    await confirmButton.waitFor({ state: 'visible', timeout: 10000 });

    // The review screen renders the button disabled and enables it a moment
    // later, so give it time instead of failing on the first check.
    const deadline = Date.now() + 15000;
    while (await confirmButton.isDisabled()) {
      if (Date.now() > deadline) {
        console.log('Confirm Sale button stayed disabled for 15s');
        throw new Error('Confirm Sale button stayed disabled for 15s on the review screen.');
      }
      await this.page.waitForTimeout(250);
    }
    
    await confirmButton.click();
    console.log('Confirm Sale clicked');
    
    await this.page.waitForTimeout(1000);
  }

  /**
   * Waits for the sale to reach a terminal screen and reports which one.
   * Both screens are success; see waitForCompletionOutcome for the details.
   */
  async waitForSaleCompletion(): Promise<CompletionOutcome> {
    console.log('=== Waiting for sale to complete ===');

    return waitForCompletionOutcome(this.page, {
      completion: SELECTORS.successHeading,
      awaitingApproval: SELECTORS.awaitingApprovalHeading,
      processing: SELECTORS.processingHeading,
      label: 'Sale',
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
   * Complete sell flow.
   * @param options - Sell options (amount)
   * @returns which terminal screen the order landed on - both count as success.
   */
  async performSell(options: SellOptions = {}): Promise<CompletionOutcome> {
    // Step 1: Navigate to Buy/Sell
    await this.navigateToBuySell();
    
    // Step 2: Select Sell tab
    await this.selectSellTab();
    
    // Step 3: Select crypto by ticker (default: DMC)
    await this.selectCrypto(options.crypto ?? 'DMC');
    
    // Step 4: Select destination account
    await this.selectDestinationAccount(options.accounts);
    
    // Step 5: Select EUR currency (always click to be safe)
    await this.selectEurCurrency();
    
    // Step 6: Enter amount (default: 2)
    await this.enterAmount(options.amount);
    
    // Step 7: Click Continue
    await this.clickContinue();
    
    // Step 8: Confirm sale
    await this.clickConfirmSale();
    
    // Step 9: Verify operation with TOTP (dialog appears right after confirming)
    await this.verifyOperationOtp(options.otpSecret);

    // Step 10: Wait for a terminal screen - "Awaiting approval" or "Sale successful"
    const outcome = await this.waitForSaleCompletion();

    console.log(`=== Sell flow completed (${outcome}) ===`);
    return outcome;
  }
}