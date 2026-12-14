/**
 * Finance app Fiat Withdraw page object.
 * Handles fiat withdrawal flow via modal.
 * Flow: Homepage → Payments → Withdraw → Select currency → Enter amount → Select origin bank account → Select destination bank account → Continue → Confirm Withdrawal
 */

import type { Locator, Page } from '@playwright/test';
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
  paymentsButton: 'button:has-text("Payments")',
  withdrawMenuItem: 'button[role="menuitem"]:has-text("Withdraw")',
  
  // Modal tabs
  fiatTab: 'button[role="tab"]:has-text("Fiat")',
  
  // Amount input
  amountInput: 'input[placeholder="0.00"]', // no longer type="number"
  
  // Bank account selection - origin uses "Select account", destination uses "Select bank account"
  bankAccountOption: '[role="option"]',
  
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
  // Anchored so it matches the reference <p> and not the card that contains it.
  referenceLine: /^Reference:\s*\S+$/i,
} as const;

export interface WithdrawOptions {
  amount?: number; // Random between 5-20 if not provided
  otpSecret?: string; // TOTP secret for the in-transaction "Verify operation" dialog
  accounts?: PersonaAccounts; // Persona's EUR account / bank recipient. Default: personal's
}

export class FinanceWithdrawFiatPage {
  constructor(
    private readonly page: Page,
    private readonly baseUrl: string
  ) {}

  /**
   * Navigates to Withdraw section via Payments menu.
   * Handles menu by clicking (since hover might be unreliable).
   */
  async navigateToWithdraw(): Promise<void> {
    console.log('=== Navigating to Withdraw ===');
    
    // await this.page.waitForLoadState('networkidle');
    // await this.page.waitForTimeout(1000);
    
    // Click Payments button to open menu
    const paymentsButton = this.page.locator(SELECTORS.paymentsButton);
    await paymentsButton.waitFor({ state: 'visible', timeout: 15000 });
    await paymentsButton.click();
    console.log('Payments menu opened');
    
    await this.page.waitForTimeout(500);
    
    // Click Withdraw menu item
    const withdrawMenuItem = this.page.locator(SELECTORS.withdrawMenuItem);
    await withdrawMenuItem.waitFor({ state: 'visible', timeout: 5000 });
    await withdrawMenuItem.click();
    console.log('Withdraw selected');
    
    // Wait for modal to appear
    await this.page.waitForTimeout(1500);
    
    // Ensure Fiat tab is visible
    const fiatTab = this.page.locator(SELECTORS.fiatTab);
    await fiatTab.waitFor({ state: 'visible', timeout: 15000 });
    console.log('Withdraw modal opened');
  }

  /**
   * Ensures Fiat tab is selected (should be default).
   */
  async selectFiatTab(): Promise<void> {
    console.log('=== Selecting Fiat tab ===');
    
    const fiatTab = this.page.locator(SELECTORS.fiatTab);
    const isActive = await fiatTab.evaluate(el => el.getAttribute('data-state') === 'active');
    
    if (!isActive) {
      await fiatTab.click();
      console.log('Fiat tab clicked');
      await this.page.waitForTimeout(500);
    } else {
      console.log('Fiat tab already active');
    }
  }

  /**
   * Enters withdrawal amount.
   * @param amount - Amount to withdraw (default: random between 5-20)
   */
  async enterAmount(amount?: number): Promise<void> {
    const withdrawAmount = amount ?? (5 + Math.random() * 15);
    
    console.log(`=== Entering amount: ${withdrawAmount.toFixed(2)} ===`);
    
    await this.page.waitForTimeout(500);
    
    const amountInput = this.page.locator(SELECTORS.amountInput);
    await amountInput.waitFor({ state: 'visible', timeout: 10000 });
    
    console.log('Amount input found');
    
    await amountInput.click();
    await this.page.waitForTimeout(300);
    
    await amountInput.clear();
    await amountInput.fill(withdrawAmount.toFixed(2));
    
    const value = await amountInput.inputValue();
    console.log(`Amount entered: ${value}`);
    
    if (!value || parseFloat(value) === 0) {
      throw new Error('Amount was not filled correctly!');
    }
    
    await this.page.keyboard.press('Tab');
    await this.page.waitForTimeout(500);
  }

/**
 * Selects the persona's EUR account (<PERSONA>_EUR_ACCOUNT) as origin.
 * Locates the combobox via its label "Select account" since the button text changes
 * to show the currently selected account (not a static placeholder).
 */
async selectOriginAccount(accounts: PersonaAccounts = getPersonaAccounts('personal')): Promise<void> {
  console.log('=== Selecting origin bank account ===');

  const eurAccount = requireAccount(accounts, 'eurAccount');

  const accountEndsWith = eurAccount.slice(-4);
  console.log(`Looking for origin account ending in: ${accountEndsWith}`);
  
  // Locate combobox by its label "Select account", not by button text
  const originCombobox = this.page.locator('label:has-text("Select account")')
    .locator('xpath=following-sibling::button[@role="combobox"][1]');
  
  await originCombobox.waitFor({ state: 'visible', timeout: 10000 });
  await originCombobox.click();
  console.log('Origin account dropdown opened');
  
  await this.page.waitForTimeout(1000);
  
  const matchingOption = this.page.locator(`[role="option"]:has-text("${accountEndsWith}")`);
  
  await matchingOption.scrollIntoViewIfNeeded();
  console.log('Scrolled to matching account option');
  
  await this.page.waitForTimeout(500);
  
  await matchingOption.waitFor({ state: 'visible', timeout: 5000 });
  
  const accountText = await matchingOption.textContent();
  console.log(`Found matching origin account: ${accountText}`);
  
  await matchingOption.click();
  console.log('Origin account selected');
  
  await this.page.waitForTimeout(500);
}

/**
 * Selects the persona's bank recipient (<PERSONA>_EUR_RECIPIENT) as destination.
 * Locates the combobox via its label "Select Bank Account".
 */
async selectDestinationAccount(accounts: PersonaAccounts = getPersonaAccounts('personal')): Promise<void> {
  console.log('=== Selecting destination bank account ===');

  const eurRecipient = requireAccount(accounts, 'eurRecipient');

  console.log(`Looking for destination account: ${eurRecipient}`);
  
  // Locate combobox by its label "Select Bank Account"
  const destinationCombobox = this.page.locator('label:has-text("Select Bank Account")')
    .locator('xpath=following-sibling::button[@role="combobox"][1]');
  
  await destinationCombobox.waitFor({ state: 'visible', timeout: 10000 });
  await destinationCombobox.click();
  console.log('Destination account dropdown opened');
  
  await this.page.waitForTimeout(1000);
  
  // The dropdown can list each saved account twice (seen on dev linked
  // business), so take the first match - duplicates are the same account.
  const matchingOption = this.page.locator(`[role="option"]:has-text("${eurRecipient}")`).first();
  await matchingOption.scrollIntoViewIfNeeded();
  await matchingOption.waitFor({ state: 'visible', timeout: 5000 });
  
  const accountText = await matchingOption.textContent();
  console.log(`Found matching destination account: ${accountText}`);
  
  await matchingOption.click();
  console.log('Destination account selected');
  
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
    await confirmButton.waitFor({ state: 'visible', timeout: 15000 });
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
      // The terminal screen lands ~3s after the OTP. 60s is generous but stays
      // inside the spec's budget, so a stall reports itself instead of the test
      // being torn down mid-wait with a useless "Test ended".
      timeout: 60000,
      label: 'Fiat withdrawal',
    });
  }

  /**
   * Reads the order reference off the terminal "Awaiting approval" screen.
   *
   * The UI truncates it - the real text is literally "Reference: c6403ef3…"
   * with a U+2026 ellipsis - so the trailing ellipsis is stripped and the
   * visible prefix returned. It identifies the order in the report; it is not
   * a value to look anything up with.
   */
  async getOrderReference(timeout: number = 15000): Promise<string> {
    const line = this.page.getByText(SELECTORS.referenceLine).first();
    await line.waitFor({ state: 'visible', timeout });

    const raw = (await line.innerText()).trim();
    // Defensive: if a container ever matched, keep only the Reference line.
    const target =
      raw.split('\n').map((l) => l.trim()).find((l) => /^Reference:/i.test(l)) ?? raw;

    const value = (target.match(/^Reference:\s*(.+)$/i)?.[1] ?? '')
      .replace(/[\s.…]+$/u, '')
      .trim();

    if (!value) {
      throw new Error(
        `Found the reference line but could not read a value from it (raw text: "${raw}")`
      );
    }

    console.log(`Order reference: ${value} (raw: "${target}")`);
    return value;
  }


  /**
   * Locator that proves the withdrawal advanced past the OTP dialog.
   * .first() matters: isVisible() throws in strict mode if the regex ever
   * matches two headings, and the caller would read that as "unknown".
   */
  private get flowAdvancedSignal(): Locator {
    return this.page
      .getByRole('heading', {
        name: /processing your withdrawal|awaiting approval|withdrawal complete/i,
      })
      .first();
  }

  /**
   * Handles the in-transaction "Verify operation" dialog (TOTP).
   * Selects "Authenticator app", enters a fresh code and submits.
   * The dialog is mandatory here - a EUR withdrawal always raises it on dev,
   * so a missing one fails rather than being skipped.
   */
  async verifyOperationOtp(otpSecret?: string): Promise<void> {
    await verifyOperation(this.page, otpSecret, {
      // A EUR withdrawal always raises the dialog on dev, so a missing one is a bug.
      required: true,
      // "The dialog closed" alone is not proof - require the flow to advance.
      successSignal: this.flowAdvancedSignal,
    });
  }
  /**
   * Complete fiat withdrawal flow.
   * @param options - Withdrawal options (amount)
   * @returns which terminal screen the order landed on - both count as success.
   */
  async performWithdraw(options: WithdrawOptions = {}): Promise<CompletionOutcome> {
    // Step 1: Navigate to withdraw
    await this.navigateToWithdraw();
    
    // Step 2: Select Fiat tab
    await this.selectFiatTab();
    
    // Step 3: Select origin bank account (the modal asks for it before the amount)
    await this.selectOriginAccount(options.accounts);

    // Step 4: Enter amount (default: random 5-20)
    await this.enterAmount(options.amount);

    // Step 5: Select destination bank account
    await this.selectDestinationAccount(options.accounts);
    
    // Step 6: Click Continue
    await this.clickContinue();
    
    // Step 7: Confirm withdrawal
    await this.clickConfirmWithdrawal();
    
    // Step 8: Verify operation with TOTP (dialog appears right after confirming)
    await this.verifyOperationOtp(options.otpSecret);

    // Step 9: Wait for a terminal screen - "Awaiting approval" or "Withdrawal complete"
    const outcome = await this.waitForWithdrawalCompletion();

    console.log(`=== Fiat withdrawal flow completed (${outcome}) ===`);
    return outcome;
  }
}