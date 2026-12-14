/**
 * Finance app Crypto Withdraw page object.
 * Handles crypto withdrawal flow via modal (same modal as fiat withdraw, Crypto tab).
 * Flow: Homepage → Payments → Withdraw → Crypto tab → Select asset → Select destination wallet → Enter amount → Continue → Confirm Withdrawal
 *
 * Withdraws DMC from the persona's own wallet (<PERSONA>_DMC_WALLET) to its
 * external recipient (<PERSONA>_DMC_RECIPIENT).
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

const ASSET = 'DMC';

const SELECTORS = {
  // Navigation
  paymentsButton: 'button:has-text("Payments")',
  withdrawMenuItem: 'button[role="menuitem"]:has-text("Withdraw")',
  
  // Modal tabs
  cryptoTab: 'button[role="tab"]:has-text("Crypto")',
  
  // Amount input
  amountInput: 'input[inputmode="decimal"][placeholder="0.00"]',
  
  // Buttons
  continueButton: 'button:has-text("Continue")',
  confirmWithdrawalButton: 'button:has-text("Confirm Withdrawal")',
  
  // Success/Processing
  processingHeading: /processing your withdrawal/i, // matched by role - the tag varies (h2/h3) between flows
  // Matched by role - the tag varies (h2/h3). Two terminal screens are both
  // success: the order either parks for backoffice review ("Awaiting approval")
  // or is auto-approved and settles outright ("Withdrawal complete").
  awaitingApprovalHeading: /awaiting approval/i,
  completionHeading: /awaiting approval|withdrawal complete/i,
} as const;

export interface CryptoWithdrawOptions {
  amount?: number; // Default: very small amount to avoid insufficient funds
  otpSecret?: string; // TOTP secret for the in-transaction "Verify operation" dialog
  accounts?: PersonaAccounts; // Persona's DMC wallet / DMC recipient. Default: personal's
}

export class FinanceWithdrawCryptoPage {
  constructor(
    private readonly page: Page,
    private readonly baseUrl: string
  ) {}

  /**
   * Navigates to Withdraw section via Payments menu.
   */
  async navigateToWithdraw(): Promise<void> {
    console.log('=== Navigating to Withdraw ===');
    
    const paymentsButton = this.page.locator(SELECTORS.paymentsButton);
    await paymentsButton.waitFor({ state: 'visible', timeout: 15000 });
    await paymentsButton.click();
    console.log('Payments menu opened');
    
    await this.page.waitForTimeout(500);
    
    const withdrawMenuItem = this.page.locator(SELECTORS.withdrawMenuItem);
    await withdrawMenuItem.waitFor({ state: 'visible', timeout: 5000 });
    await withdrawMenuItem.click();
    console.log('Withdraw selected');
    
    await this.page.waitForTimeout(1500);
    console.log('Withdraw modal opened');
  }

  /**
   * Ensures Crypto tab is selected (should be default).
   */
  async selectCryptoTab(): Promise<void> {
    console.log('=== Selecting Crypto tab ===');
    
    const cryptoTab = this.page.locator(SELECTORS.cryptoTab);
    await cryptoTab.waitFor({ state: 'visible', timeout: 10000 });
    
    const isActive = await cryptoTab.evaluate(el => el.getAttribute('data-state') === 'active');
    
    if (!isActive) {
      await cryptoTab.click();
      console.log('Crypto tab clicked');
      await this.page.waitForTimeout(500);
    } else {
      console.log('Crypto tab already active');
    }
  }

  /**
   * Selects DMC on the persona's wallet (<PERSONA>_DMC_WALLET).
   * Locates combobox via its position (first combobox in the form) since
   * it shows a pre-selected value, not static placeholder text.
   */
  async selectAsset(accounts: PersonaAccounts = getPersonaAccounts('personal')): Promise<void> {
  console.log(`=== Selecting crypto asset: ${ASSET} ===`);

  const dmcWallet = requireAccount(accounts, 'dmcWallet');

  const walletEndsWith = dmcWallet.slice(-4);
  console.log(`Looking for ${ASSET} asset matching: ${walletEndsWith}`);
  
  const assetCombobox = this.page.locator('button[role="combobox"]').first();
  await assetCombobox.waitFor({ state: 'visible', timeout: 10000 });
  await assetCombobox.click();
  console.log('Asset dropdown opened');
  
  await this.page.waitForTimeout(1000);
  
  // Match the ticker as a case-sensitive whole word plus the wallet suffix:
  // other assets (like USDX) share the same address, and a plain substring
  // match on 'Demo' would also hit USDX's "Demo Chain" network label.
  const matchingOption = this.page.locator('[role="option"]')
    .filter({ hasText: new RegExp(`\\b${ASSET}\\b`) })
    .filter({ hasText: walletEndsWith });
  
  await matchingOption.scrollIntoViewIfNeeded();
  await matchingOption.waitFor({ state: 'visible', timeout: 5000 });
  
  const optionText = await matchingOption.textContent();
  console.log(`Found matching asset: ${optionText}`);
  
  await matchingOption.click();
  console.log('Asset selected');
  
  await this.page.waitForTimeout(500);
}

  /**
   * Selects the persona's external DMC wallet (<PERSONA>_DMC_RECIPIENT) as destination.
   */
  async selectDestinationWallet(accounts: PersonaAccounts = getPersonaAccounts('personal')): Promise<void> {
    console.log('=== Selecting destination wallet ===');

    const dmcRecipient = requireAccount(accounts, 'dmcRecipient');

    const recipientEndsWith = dmcRecipient.slice(-4);
    console.log(`Looking for destination wallet matching: ${recipientEndsWith}`);
    
    const destinationCombobox = this.page.locator('button[role="combobox"]:has-text("Select wallet")');
    await destinationCombobox.waitFor({ state: 'visible', timeout: 10000 });
    await destinationCombobox.click();
    console.log('Destination wallet dropdown opened');
    
    await this.page.waitForTimeout(1000);
    
    const matchingOption = this.page.locator(`[role="option"]:has-text("${recipientEndsWith}")`);
    await matchingOption.scrollIntoViewIfNeeded();
    await matchingOption.waitFor({ state: 'visible', timeout: 5000 });
    
    const optionText = await matchingOption.textContent();
    console.log(`Found matching destination wallet: ${optionText}`);
    
    await matchingOption.click();
    console.log('Destination wallet selected');
    
    await this.page.waitForTimeout(500);
  }

  /**
   * Enters withdrawal amount. Must be very small to avoid insufficient funds error.
   * @param amount - DMC to withdraw (default: 0.01)
   */
  async enterAmount(amount: number = 0.01): Promise<void> {
    console.log(`=== Entering amount: ${amount} ===`);
    
    await this.page.waitForTimeout(500);
    
    const amountInput = this.page.locator(SELECTORS.amountInput);
    await amountInput.waitFor({ state: 'visible', timeout: 10000 });
    
    console.log('Amount input found');
    
    await amountInput.click();
    await this.page.waitForTimeout(300);
    
    await amountInput.clear();
    await amountInput.fill(amount.toString());
    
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
   * Confirms the withdrawal.
   */
  async clickConfirmWithdrawal(): Promise<void> {
    console.log('=== Confirming withdrawal ===');
    
    const confirmButton = this.page.locator(SELECTORS.confirmWithdrawalButton);
    await confirmButton.waitFor({ state: 'visible', timeout: 10000 });
    await confirmButton.click();
    console.log('Confirm Withdrawal clicked');
    
    await this.page.waitForTimeout(1000);
  }

  /**
   * Waits for the withdrawal to reach a terminal screen and reports which one.
   * Both screens are success; see waitForCompletionOutcome for the details.
   */
  async waitForWithdrawalCompletion(): Promise<CompletionOutcome> {
    console.log('=== Waiting for withdrawal to complete ===');

    return waitForCompletionOutcome(this.page, {
      completion: SELECTORS.completionHeading,
      awaitingApproval: SELECTORS.awaitingApprovalHeading,
      processing: SELECTORS.processingHeading,
      label: 'Crypto withdrawal',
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
   * Complete crypto withdrawal flow.
   * @param options - Withdrawal options (amount)
   * @returns which terminal screen the order landed on - both count as success.
   */
  async performWithdraw(options: CryptoWithdrawOptions = {}): Promise<CompletionOutcome> {
    // Step 1: Navigate to withdraw
    await this.navigateToWithdraw();
    
    // Step 2: Ensure Crypto tab is selected
    await this.selectCryptoTab();
    
    // Step 3: Select asset
    await this.selectAsset(options.accounts);

    // Step 4: Select destination wallet
    await this.selectDestinationWallet(options.accounts);
    
    // Step 5: Enter amount (default: very small)
    await this.enterAmount(options.amount);
    
    // Step 6: Click Continue
    await this.clickContinue();
    
    // Step 7: Confirm withdrawal
    await this.clickConfirmWithdrawal();
    
    // Step 8: Verify operation with TOTP (dialog appears right after confirming)
    await this.verifyOperationOtp(options.otpSecret);

    // Step 9: Wait for a terminal screen - "Awaiting approval" or "Withdrawal complete"
    const outcome = await this.waitForWithdrawalCompletion();

    console.log(`=== Crypto withdrawal flow completed (${outcome}) ===`);
    return outcome;
  }
}