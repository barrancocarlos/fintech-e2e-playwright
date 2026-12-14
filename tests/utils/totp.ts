/**
 * TOTP generation shared by login and the in-transaction "Verify operation"
 * dialog.
 *
 * Two failure modes this exists to prevent, both seen against dev:
 *
 *  1. Expiry - a code generated with a second left in its 30s window is
 *     already stale by the time it has been typed and submitted.
 *  2. Reuse - a TOTP code is single-use. Two tests running back to back, or a
 *     login immediately followed by an operation, generate the *same* code and
 *     the server rejects the second one ("invalid authentication code").
 *
 * generateFreshTotp() waits for the next window in both cases.
 */

import * as OTPAuth from 'otpauth';

const TOTP_PERIOD_SECONDS = 30;
const MIN_REMAINING_SECONDS = 5;

/**
 * Codes already handed out in this worker process, keyed by secret.
 * Playwright workers are separate processes, so this is per-worker state.
 */
const issued = new Map<string, string>();

function secondsRemaining(): number {
  return TOTP_PERIOD_SECONDS - (Math.floor(Date.now() / 1000) % TOTP_PERIOD_SECONDS);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Generates a TOTP that is valid long enough to submit and has not been
 * handed out before in this worker.
 *
 * @param secret - base32 TOTP secret
 * @param label - shown in logs, e.g. 'login' or 'verify operation'
 */
export async function generateFreshTotp(secret: string, label = 'TOTP'): Promise<string> {
  if (!secret) {
    throw new Error(`${label}: no TOTP secret provided`);
  }

  const totp = new OTPAuth.TOTP({ secret });

  // Not enough of the window left to type and submit the code.
  const remaining = secondsRemaining();
  if (remaining < MIN_REMAINING_SECONDS) {
    console.log(`[${label}] window has ${remaining}s left - waiting for the next one`);
    await sleep((remaining + 0.5) * 1000);
  }

  let token = totp.generate();

  // Single-use: the same code was already submitted somewhere in this run.
  if (issued.get(secret) === token) {
    const wait = secondsRemaining();
    console.log(`[${label}] code already used this run - waiting ${wait + 1}s for a new one`);
    await sleep((wait + 1) * 1000);
    token = totp.generate();
  }

  issued.set(secret, token);
  console.log(`[${label}] code generated - valid for ~${secondsRemaining()}s`);
  return token;
}

/**
 * Forgets the last code issued for a secret, so the next call may return the
 * same one. Use when a code was generated but never actually submitted.
 */
export function forgetIssuedTotp(secret: string): void {
  issued.delete(secret);
}
