/**
 * "Verify operation" dialog - in-transaction 2FA.
 *
 * The dialog is NOT stable across app builds:
 *   - July build:      step 1 is a method chooser (Authenticator app / Email,
 *                      pre-checked / SMS) + Continue, step 2 is code entry.
 *   - September build: no chooser at all, opens straight on code entry.
 *
 * So the step is detected, never assumed and never probed with a fixed sleep.
 *
 * Code entry: six <input inputmode="numeric" maxlength="1"> with no id/name/
 * testid, a "Code expires in m:ss" countdown, and a Verify button that starts
 * disabled.
 *
 * Uses the same TOTP secret as login, via tests/utils/totp.ts.
 */

import type { Locator, Page } from '@playwright/test';
import { generateFreshTotp } from '../../utils/totp';

const SELECTORS = {
  dialog: '[role="dialog"]',
  title: 'Verify operation',
  anyMethodRadio: 'input[type="radio"][name="method"]',
  methodRadio: (method: string) => `input[type="radio"][name="method"][value="${method}"]`,
  methodLabel: (method: string) => `label:has(input[name="method"][value="${method}"])`,
  continueButton: 'button:has-text("Continue")',
  codeInput: 'input[inputmode="numeric"][maxlength="1"]',
  verifyButton: 'button:has-text("Verify")',

  /**
   * The app is Radix/shadcn + Tailwind and a real rejection has never been
   * captured, so this list is deliberately wide. It is only a fast path -
   * detectErrorText() also diffs the dialog's own text, which catches an error
   * rendered with markup nobody here anticipated.
   */
  errorNode: [
    '[role="alert"]',
    '[data-slot="form-message"]',
    '[aria-live="polite"]',
    '[aria-live="assertive"]',
    '.text-destructive',
    '.text-red-500',
    '.text-red-400',
  ].join(', '),

  /** Page-level, outside the dialog. Same convention as transaction-assertions.ts. */
  errorToast: '.Toastify__toast--error',
} as const;

/** Anything new in the dialog that reads like this counts as a rejection. */
const ERROR_TEXT = /invalid|incorrect|expired|wrong|failed|denied|not match|try again|unauthori[sz]ed/i;
const AUTHENTICATOR_TEXT = /authenticator/i;
const EMAIL_TEXT = /e-?mail/i;
const SMS_TEXT = /\bsms\b|text message|phone number/i;

const CODE_LENGTH = 6;
const POLL_INTERVAL_MS = 300;
/**
 * Cap for every read-only text probe. Without it these inherit the project's
 * 15s actionTimeout and a single polling pass can burn a minute waiting on
 * elements that are simply not there.
 */
const PROBE_TIMEOUT_MS = 1000;

export type VerificationMethod = 'TOTP' | 'EMAIL' | 'SMS';

export type VerifyStep =
  | 'waiting-for-dialog'
  | 'detecting-step'
  | 'method-chooser'
  | 'code-entry'
  | 'awaiting-outcome';

export type VerifyVerdict = 'accepted' | 'rejected' | 'unknown';

/** Failure that says which step it was on, the verdict, and what the dialog said. */
export class VerifyOperationError extends Error {
  constructor(
    readonly step: VerifyStep,
    readonly verdict: VerifyVerdict,
    readonly reason: string,
    readonly dialogText: string,
    readonly attempt = 1,
    readonly maxAttempts = 1
  ) {
    super(
      [
        `"Verify operation" failed at step "${step}" (attempt ${attempt}/${maxAttempts}).`,
        `Code verdict: ${verdict}.`,
        `Reason: ${reason}`,
        'Dialog text at failure:',
        '--------------------------------',
        dialogText || '<dialog not present / no text>',
        '--------------------------------',
      ].join('\n')
    );
    this.name = 'VerifyOperationError';
  }
}

interface Outcome {
  verdict: VerifyVerdict;
  detail: string;
}

export interface VerifyOperationOptions {
  /** Verification method to pick when the chooser is shown. Default: 'TOTP'. */
  method?: VerificationMethod;
  /** How long to wait for the dialog to show up at all. Default: 10000. */
  appearTimeout?: number;
  /** How long to wait for it to settle into chooser or code entry. Default: 15000. */
  settleTimeout?: number;
  /** Throw when the dialog never appears, instead of returning false. Default: false. */
  required?: boolean;
  /** Attempts at entering a code. 2 means one retry in the next TOTP window. Default: 2. */
  maxAttempts?: number;
  /** How long to wait for a verdict after clicking Verify. Default: 20000. */
  acceptedTimeout?: number;
  /**
   * Flow-specific proof that the operation really went through, checked once the
   * dialog closes. Without it, "the dialog closed" is the best signal available -
   * which is exactly the false positive this class used to produce.
   */
  successSignal?: Locator;
  /** How long to wait on successSignal after the dialog closes. Default: 15000. */
  confirmTimeout?: number;
}

export class VerifyOperationDialog {
  constructor(private readonly page: Page) {}

  /**
   * The dialog, scoped by its "Verify operation" heading so it can never
   * resolve to the transaction modal underneath (which has its own Continue
   * button and would trip strict mode).
   */
  get dialog(): Locator {
    return this.page
      .locator(SELECTORS.dialog)
      .filter({ has: this.page.getByRole('heading', { name: SELECTORS.title }) })
      .last();
  }

  private get methodRadios(): Locator {
    return this.dialog.locator(SELECTORS.anyMethodRadio);
  }

  private get codeInputs(): Locator {
    return this.dialog.locator(SELECTORS.codeInput);
  }

  /**
   * Text of a locator's first match, or '' when there is no match.
   *
   * count() first, and an explicit short timeout, are both load-bearing:
   * innerText() auto-waits for its element, so on a locator that matches
   * nothing it blocks for the whole `actionTimeout` (15s in this project).
   * Three of those in a polling loop is a minute of dead time - which is
   * exactly how this helper used to stall right after "Verify clicked".
   */
  private async firstText(locator: Locator, timeout: number = PROBE_TIMEOUT_MS): Promise<string> {
    if ((await locator.count()) === 0) return '';
    const text = await locator.first().innerText({ timeout }).catch(() => '');
    return text.trim();
  }

  /** True when the dialog is in the DOM and visible. Never auto-waits. */
  private async dialogPresent(): Promise<boolean> {
    if ((await this.dialog.count()) === 0) return false;
    return this.dialog.isVisible().catch(() => false);
  }

  /** The dialog's visible text; empty string when it is gone. Never blocks. */
  private async dialogText(): Promise<string> {
    if ((await this.dialog.count()) === 0) return '';

    const inner = await this.dialog.innerText({ timeout: PROBE_TIMEOUT_MS }).catch(() => '');
    if (inner.trim()) return inner.trim();

    const content = await this.dialog
      .textContent({ timeout: PROBE_TIMEOUT_MS })
      .catch(() => '');
    return (content ?? '').trim();
  }

  /** True when the dialog is currently on screen. */
  async isOpen(timeout: number = 3000): Promise<boolean> {
    try {
      await this.dialog.waitFor({ state: 'visible', timeout });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Waits ONCE for the dialog to settle into either shape, then reports which.
   *
   * Replaces a 3s try/catch probe on the TOTP radio, which cost 3s on every
   * September-build run and, when the chooser merely rendered slowly, skipped it
   * and left enterCode() to fail with a meaningless "found 0 inputs".
   */
  private async detectStep(timeout: number): Promise<'method-chooser' | 'code-entry'> {
    const chooser = this.methodRadios.first();
    const codeEntry = this.codeInputs.first();

    try {
      await chooser.or(codeEntry).first().waitFor({ state: 'visible', timeout });
    } catch {
      throw new VerifyOperationError(
        'detecting-step',
        'unknown',
        `The dialog never settled into the method chooser (${SELECTORS.anyMethodRadio}) ` +
          `or the code-entry step (${SELECTORS.codeInput}) within ${timeout}ms. ` +
          'The dialog markup probably changed again.',
        await this.dialogText()
      );
    }

    if (await chooser.isVisible().catch(() => false)) {
      console.log('Dialog settled on: method chooser (July-style build)');
      return 'method-chooser';
    }

    console.log('Dialog settled on: code entry (no method chooser in this build)');
    return 'code-entry';
  }

  /**
   * Step 1: pick the verification method and advance to code entry.
   *
   * EMAIL is pre-checked, so not actively selecting TOTP makes the app send an
   * emailed code that a TOTP can never satisfy. check() asserts the selection
   * stuck; the label fallback covers the styled <label> intercepting clicks.
   */
  private async chooseMethod(
    method: VerificationMethod,
    attempt: number,
    maxAttempts: number
  ): Promise<void> {
    console.log(`=== Selecting verification method: ${method} ===`);

    const radio = this.dialog.locator(SELECTORS.methodRadio(method));

    try {
      await radio.check({ timeout: 5000 });
    } catch {
      console.log('Radio not directly clickable - clicking the wrapping label');
      await this.dialog.locator(SELECTORS.methodLabel(method)).click({ timeout: 5000 });
    }

    if (!(await radio.isChecked().catch(() => false))) {
      throw new VerifyOperationError(
        'method-chooser',
        'unknown',
        `Could not select the "${method}" method. EMAIL is pre-checked in this build, so ` +
          'continuing would send an emailed code that a TOTP can never satisfy.',
        await this.dialogText(),
        attempt,
        maxAttempts
      );
    }
    console.log(`${method} selected`);

    await this.dialog.locator(SELECTORS.continueButton).click({ timeout: 10000 });
    console.log('Continue clicked');

    await this.codeInputs.first().waitFor({ state: 'visible', timeout: 10000 });
  }

  /**
   * The code-entry paragraph names the channel:
   *   "Enter the code from your Authenticator app."  -> a TOTP will work
   *   "...sent to your email" / "...by SMS"          -> a TOTP is always rejected
   *
   * Fail here rather than burning a real code and a 20s wait on a mismatch.
   */
  private async assertChannelMatches(
    method: VerificationMethod,
    attempt: number,
    maxAttempts: number
  ): Promise<void> {
    if (method !== 'TOTP') {
      console.log(`Code entry step reached (method=${method}, channel assertion skipped)`);
      return;
    }

    const text = await this.dialogText();
    if (AUTHENTICATOR_TEXT.test(text)) {
      console.log('Code entry is the authenticator variant');
      return;
    }

    const detected = EMAIL_TEXT.test(text) ? 'EMAIL' : SMS_TEXT.test(text) ? 'SMS' : 'unrecognised';
    throw new VerifyOperationError(
      'code-entry',
      'unknown',
      `The dialog is asking for a ${detected} code, not an authenticator (TOTP) code. ` +
        'Submitting a TOTP here can only ever be rejected. ' +
        (detected === 'EMAIL'
          ? 'This is the method-chooser default leaking through - the chooser was not shown, ' +
            'or TOTP was not selected.'
          : 'Check whether the app changed its default verification channel.'),
      text,
      attempt,
      maxAttempts
    );
  }

  /** Reads the six inputs back as a single string. */
  private async readCode(): Promise<string> {
    const values = await this.codeInputs.evaluateAll((els) =>
      els.map((el) => (el as HTMLInputElement).value)
    );
    return values.join('');
  }

  private async clearCode(): Promise<void> {
    const inputs = this.codeInputs;
    const count = await inputs.count();
    for (let i = count - 1; i >= 0; i--) {
      await inputs.nth(i).click();
      await this.page.keyboard.press('Backspace'); // components that only clear on keydown
      await inputs.nth(i).fill('');
    }
  }

  /**
   * Step 2: type a six-digit code into the split inputs.
   *
   * Per-index fill() focuses each input itself, which makes it immune to the
   * component's auto-advance. Re-resolving the locator every iteration also
   * survives the re-render from the expiry countdown. The digits are read back
   * and retyped with the keyboard if they did not land.
   */
  async enterCode(code: string): Promise<void> {
    console.log('=== Entering verification code ===');

    await this.codeInputs.first().waitFor({ state: 'visible', timeout: 10000 });

    const count = await this.codeInputs.count();
    if (count !== CODE_LENGTH) {
      throw new VerifyOperationError(
        'code-entry',
        'unknown',
        `Expected ${CODE_LENGTH} inputs matching ${SELECTORS.codeInput}, found ${count}. ` +
          (count === 0
            ? 'The dialog is not on the code-entry step - the chooser may still be open, ' +
              'or the inputs changed shape.'
            : 'The code input component changed shape.'),
        await this.dialogText()
      );
    }

    for (let i = 0; i < CODE_LENGTH; i++) {
      await this.codeInputs.nth(i).fill(code[i]);
      await this.page.waitForTimeout(50);
    }

    let typed = await this.readCode();
    if (typed !== code) {
      console.log(`Code read back as "${typed}" - retyping with the keyboard`);
      await this.clearCode();
      await this.codeInputs.first().click();
      await this.page.keyboard.type(code, { delay: 120 });
      typed = await this.readCode();
    }

    if (typed !== code) {
      throw new VerifyOperationError(
        'code-entry',
        'unknown',
        `Failed to enter the ${CODE_LENGTH}-digit code - the inputs read "${typed}". ` +
          'Neither fill() nor keyboard typing stuck, so the component rejects both.',
        await this.dialogText()
      );
    }
    console.log('Code entered');
  }

  /**
   * Clicks Verify. The button starts disabled; click()'s actionability check
   * already waits for it to become enabled once all six digits are present.
   */
  async submit(): Promise<void> {
    console.log('=== Submitting verification code ===');
    await this.dialog.locator(SELECTORS.verifyButton).click({ timeout: 15000 });
    console.log('Verify clicked');
  }

  /**
   * Rejection text, cheapest first: a known error node in the dialog, then the
   * page-level error toast, then anything NEW in the dialog text that reads
   * like an error.
   *
   * The last one is the safety net for markup nobody has catalogued yet. The
   * expiry countdown changes every second and so is always "new", but it never
   * matches ERROR_TEXT, so it cannot produce a false rejection.
   */
  private async detectErrorText(baselineLines: Set<string>): Promise<string> {
    const node = await this.firstText(
      this.dialog.locator(SELECTORS.errorNode).filter({ hasText: /\S/ })
    );
    if (node) return node;

    const toast = await this.firstText(this.page.locator(SELECTORS.errorToast));
    if (toast) return toast;

    const added = (await this.dialogText())
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !baselineLines.has(l) && ERROR_TEXT.test(l));

    return added.join(' | ');
  }

  /**
   * The dialog closing is necessary but NOT sufficient: a rejected code can
   * unmount or re-render it too. With a successSignal, closure is only believed
   * once the flow visibly advanced.
   */
  private async confirmAfterClose(
    successSignal: Locator | undefined,
    confirmTimeout: number,
    baselineLines: Set<string>
  ): Promise<Outcome> {
    const toast = this.page.locator(SELECTORS.errorToast).first();

    if (!successSignal) {
      // No flow-specific proof available: give a late error toast a moment to land.
      await this.page.waitForTimeout(1500);
      const late = await this.firstText(toast);
      if (late) return { verdict: 'rejected', detail: late };
      console.log('Dialog closed and no error toast appeared - treating as accepted');
      return { verdict: 'accepted', detail: 'dialog closed, no error toast' };
    }

    console.log('Dialog closed - confirming with the flow success signal');
    const deadline = Date.now() + confirmTimeout;

    while (Date.now() < deadline) {
      // isVisible() does not auto-wait, so this returns straight away.
      if (await successSignal.isVisible().catch(() => false)) {
        return { verdict: 'accepted', detail: 'flow advanced past the dialog' };
      }

      const late = await this.firstText(toast);
      if (late) return { verdict: 'rejected', detail: late };

      if (await this.dialogPresent()) {
        const err = await this.detectErrorText(baselineLines);
        return { verdict: 'rejected', detail: err || 'the dialog re-opened after closing' };
      }

      await this.page.waitForTimeout(POLL_INTERVAL_MS);
    }

    return {
      verdict: 'unknown',
      detail:
        `The dialog closed but the flow success signal never appeared within ${confirmTimeout}ms ` +
        'and no error was shown. The operation may have been rejected silently.',
    };
  }

  /**
   * Races three outcomes after Verify is clicked: an error surfaces (rejected),
   * the dialog goes away (accepted, subject to confirmAfterClose), or neither
   * happens before the timeout (unknown).
   */
  private async waitForOutcome(
    timeout: number,
    baselineLines: Set<string>,
    successSignal?: Locator,
    confirmTimeout: number = 15000
  ): Promise<Outcome> {
    const deadline = Date.now() + timeout;

    while (Date.now() < deadline) {
      // Dialog-gone is checked FIRST and is the cheapest check there is. The
      // error probes below read text, and on the happy path - where the dialog
      // has already gone - there is nothing left for them to read.
      if (!(await this.dialogPresent())) {
        return this.confirmAfterClose(successSignal, confirmTimeout, baselineLines);
      }

      const error = await this.detectErrorText(baselineLines);
      if (error) return { verdict: 'rejected', detail: error };

      await this.page.waitForTimeout(POLL_INTERVAL_MS);
    }

    return {
      verdict: 'unknown',
      detail:
        `The dialog was still open ${timeout}ms after Verify with no recognisable error. ` +
        'Either the request is still in flight, or the rejection is rendered with markup ' +
        'that neither SELECTORS.errorNode nor the text heuristic recognises.',
    };
  }

  /**
   * Prints everything that could explain a failure. Only runs on failure.
   * Re-run with OTP_DEBUG_HTML=1 to dump the dialog markup, then add whatever
   * renders the rejection to SELECTORS.errorNode.
   */
  private async dumpDiagnostics(label: string): Promise<string> {
    const text = await this.dialogText();
    console.log(`--- ${label}: dialog text ---\n${text || '<dialog gone>'}`);

    const toasts = await this.page.locator('.Toastify__toast').allInnerTexts().catch(() => []);
    if (toasts.length) console.log(`--- ${label}: toasts --- ${toasts.join(' | ')}`);

    const alerts = await this.dialog.locator(SELECTORS.errorNode).allInnerTexts().catch(() => []);
    if (alerts.length) console.log(`--- ${label}: candidate error nodes --- ${alerts.join(' | ')}`);

    const invalid = await this.dialog.locator('[aria-invalid="true"]').count().catch(() => 0);
    if (invalid) console.log(`--- ${label}: ${invalid} node(s) carry aria-invalid="true"`);

    if (process.env.OTP_DEBUG_HTML && (await this.dialog.count()) > 0) {
      const html = await this.dialog
        .evaluate((el) => el.outerHTML, undefined, { timeout: PROBE_TIMEOUT_MS })
        .catch(() => '');
      console.log(`--- ${label}: dialog HTML (first 4000 chars) ---\n${html.slice(0, 4000)}`);
    }

    return text;
  }

  private async waitForNextWindow(): Promise<void> {
    const remaining = 30 - (Math.floor(Date.now() / 1000) % 30);
    console.log(`Waiting ${remaining + 1}s for a fresh TOTP window`);
    await this.page.waitForTimeout((remaining + 1) * 1000);
  }

  /**
   * Full flow: wait for the dialog, pick the method if asked, enter a fresh
   * code, submit, and establish a real verdict.
   *
   * @returns true when a dialog appeared and was verified, false when none appeared.
   */
  async verify(otpSecret?: string, options: VerifyOperationOptions = {}): Promise<boolean> {
    const {
      method = 'TOTP',
      appearTimeout = 10000,
      settleTimeout = 15000,
      required = false,
      maxAttempts = 2,
      acceptedTimeout = 20000,
      successSignal,
      confirmTimeout = 15000,
    } = options;

    console.log('=== Verifying operation (OTP) ===');

    if (!(await this.isOpen(appearTimeout))) {
      if (required) {
        throw new VerifyOperationError(
          'waiting-for-dialog',
          'unknown',
          `No [role="dialog"] containing the heading "${SELECTORS.title}" appeared within ` +
            `${appearTimeout}ms after the confirm button. The operation was either ` +
            'submitted without 2FA or never submitted at all.',
          ''
        );
      }
      console.log('No "Verify operation" dialog - continuing without OTP');
      return false;
    }

    const secret = otpSecret || '';
    if (!secret) {
      throw new VerifyOperationError(
        'waiting-for-dialog',
        'unknown',
        'The dialog appeared but no TOTP secret was provided. Pass otpSecret into the page ' +
          'object (the otpSecret fixture resolves DEV_PERSONAL_OTP_SECRET).',
        await this.dialogText()
      );
    }

    let lastOutcome: Outcome = { verdict: 'unknown', detail: 'no attempt completed' };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // Re-detected every attempt: a rejection can re-render the dialog back to
      // the chooser, and assuming "we already passed step 1" would then hang.
      const step = await this.detectStep(settleTimeout);
      if (step === 'method-chooser') {
        await this.chooseMethod(method, attempt, maxAttempts);
      }

      await this.assertChannelMatches(method, attempt, maxAttempts);

      const baselineLines = new Set(
        (await this.dialogText()).split('\n').map((l) => l.trim())
      );

      const token = await generateFreshTotp(secret, 'verify operation');
      await this.enterCode(token);
      await this.submit();

      lastOutcome = await this.waitForOutcome(
        acceptedTimeout,
        baselineLines,
        successSignal,
        confirmTimeout
      );

      if (lastOutcome.verdict === 'accepted') {
        console.log(`=== Operation verified (accepted: ${lastOutcome.detail}) ===`);
        return true;
      }

      console.log(`Attempt ${attempt}/${maxAttempts} -> ${lastOutcome.verdict}: ${lastOutcome.detail}`);
      const dialogText = await this.dumpDiagnostics(`attempt ${attempt} ${lastOutcome.verdict}`);

      // Unknown and the dialog is already gone: retrying would type into nothing.
      // Fail now rather than let the caller hang on a screen that never arrives.
      const stillOpen = await this.isOpen(1000);

      if (attempt < maxAttempts && stillOpen) {
        console.log(`Retrying verification (attempt ${attempt + 1}/${maxAttempts})`);
        await this.waitForNextWindow(); // a same-window retry would reuse the code
        await this.clearCode();
        continue;
      }

      throw new VerifyOperationError(
        'awaiting-outcome',
        lastOutcome.verdict,
        lastOutcome.detail,
        dialogText,
        attempt,
        maxAttempts
      );
    }

    throw new VerifyOperationError(
      'awaiting-outcome',
      lastOutcome.verdict,
      `Exhausted ${maxAttempts} attempt(s). Last: ${lastOutcome.detail}`,
      await this.dialogText(),
      maxAttempts,
      maxAttempts
    );
  }

  /** Advances past the method chooser when this build shows one. */
  async selectMethod(method: VerificationMethod = 'TOTP', settleTimeout = 15000): Promise<void> {
    if ((await this.detectStep(settleTimeout)) === 'method-chooser') {
      await this.chooseMethod(method, 1, 1);
    }
  }

  /** Prefer verify(). True only when the dialog closed without an error. */
  async waitForAccepted(timeout: number = 20000): Promise<boolean> {
    const baseline = new Set((await this.dialogText()).split('\n').map((l) => l.trim()));
    const outcome = await this.waitForOutcome(timeout, baseline);
    if (outcome.verdict !== 'accepted') {
      console.log(`Not accepted (${outcome.verdict}): ${outcome.detail}`);
    }
    return outcome.verdict === 'accepted';
  }
}

/**
 * One-line entry point for page objects.
 * @returns true when a dialog appeared and was verified, false when none appeared.
 */
export async function verifyOperation(
  page: Page,
  otpSecret?: string,
  options?: VerifyOperationOptions
): Promise<boolean> {
  return new VerifyOperationDialog(page).verify(otpSecret, options);
}

/**
 * Submits an arbitrary code at the dialog - for negative tests that check a
 * wrong code is rejected. Returns true when the code was accepted.
 */
export async function submitOperationOtp(
  page: Page,
  code: string,
  method: VerificationMethod = 'TOTP'
): Promise<boolean> {
  const dialog = new VerifyOperationDialog(page);
  await dialog.selectMethod(method);
  await dialog.enterCode(code);
  await dialog.submit();
  return dialog.waitForAccepted();
}
