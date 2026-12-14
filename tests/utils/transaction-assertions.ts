/**
 * Shared assertions for transaction specs.
 *
 * Every covered flow - withdraw / buy / sell - renders an optional processing
 * screen followed by a terminal completion heading, which is the success
 * signal these helpers assert on.
 */

import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Balance moves are asserted by direction, not exact amount, because fees vary. */
export type BalanceDirection = 'increase' | 'decrease';

/**
 * Asserts a completion heading is on screen, regardless of its heading level.
 * The page objects disagree on h2 vs h3 for "Withdrawal complete", so match by
 * role and let Playwright handle the level.
 */
export async function expectCompletionHeading(
  page: Page,
  name: RegExp,
  timeout = 180000
): Promise<void> {
  const heading = page.getByRole('heading', { name });
  await expect(heading, `Completion heading ${name} should be visible`).toBeVisible({ timeout });
}

/**
 * Asserts a balance moved in the expected direction.
 * `tolerance` guards against a balance that is unchanged only because of
 * rounding in the UI; anything smaller counts as "did not move".
 */
export function expectBalanceMoved(
  initial: number,
  final: number,
  direction: BalanceDirection,
  label: string,
  tolerance = 0.00000001
): void {
  const delta = final - initial;

  if (direction === 'increase') {
    expect(
      delta,
      `${label} balance should have increased (was ${initial}, now ${final})`
    ).toBeGreaterThan(tolerance);
  } else {
    expect(
      delta,
      `${label} balance should have decreased (was ${initial}, now ${final})`
    ).toBeLessThan(-tolerance);
  }
}

/** Which terminal screen a transaction landed on. Both count as success. */
export type CompletionOutcome = 'awaiting-approval' | 'complete';

export interface CompletionOutcomeOptions {
  /** Matches either terminal heading; the wait resolves on whichever lands first. */
  completion: RegExp;
  /** Matches only the "needs manual approval" heading. */
  awaitingApproval?: RegExp;
  /** Optional interim "processing" heading. Waited for briefly, never required. */
  processing?: RegExp;
  /** How long to wait for a terminal heading. */
  timeout?: number;
  /** Noun used in logs and the failure message, e.g. 'withdrawal', 'purchase'. */
  label?: string;
}

/**
 * Waits for an order to reach a terminal screen and reports which one it was.
 *
 * Every order flow ends on one of two screens, and both are success - whichever
 * lands first wins:
 *  - "Awaiting approval"  - the order needs manual backoffice review.
 *  - the flow's own success heading ("Withdrawal complete", "Purchase
 *    successful", "Sale successful") - the order was approved automatically.
 *
 * The single `completion` regex races both in one locator; `isVisible()` then
 * resolves which one won, the same shape as detectStep() in
 * verify-operation.dialog.ts. Callers branch on the result to decide whether
 * there is anything left to approve.
 */
export async function waitForCompletionOutcome(
  page: Page,
  options: CompletionOutcomeOptions
): Promise<CompletionOutcome> {
  const {
    completion,
    awaitingApproval = /awaiting approval/i,
    processing,
    timeout = 180000,
    label = 'order',
  } = options;

  // The processing screen is optional: an order that needs backoffice approval
  // skips it and lands on "Awaiting approval" directly.
  if (processing) {
    await page
      .getByRole('heading', { name: processing })
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => console.log('Processing screen shown'))
      .catch(() => console.log('No processing screen - order went straight to a terminal screen'));
  }

  try {
    await page
      .getByRole('heading', { name: completion })
      .waitFor({ state: 'visible', timeout });
  } catch {
    // The body text names the screen actually on display, which is the only
    // thing that makes a stall here diagnosable after the fact.
    const body = await page.locator('body').innerText().catch(() => '');
    throw new Error(
      `The ${label} never reached a terminal screen within ${timeout}ms - nothing ` +
        `matching ${completion} appeared. The OTP step reported success, so the ` +
        `order itself stalled.\nVisible page text:\n${body.slice(0, 1500)}`
    );
  }

  // .first() matters: isVisible() throws in strict mode if the regex ever
  // matches two headings, and the caller would read that as "not there".
  const needsApproval = await page
    .getByRole('heading', { name: awaitingApproval })
    .first()
    .isVisible()
    .catch(() => false);

  if (needsApproval) {
    console.log(`${label} submitted - awaiting backoffice review`);
    return 'awaiting-approval';
  }

  console.log(`${label} submitted - approved automatically`);
  return 'complete';
}
