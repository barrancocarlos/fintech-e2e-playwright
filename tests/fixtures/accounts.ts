/**
 * Per-persona account identifiers read from .env.
 *
 * Each persona transacts from its own EUR account and wallets, so the page
 * objects take these instead of reading DEV_PERSONAL_* directly. Variables follow
 * DEV_<PERSONAL|BUSINESS|LINKED>_<EUR_ACCOUNT|EUR_RECIPIENT|DMC_WALLET|DMC_RECIPIENT>.
 */

import type { UserType } from '../config/users-config';

const FIELD_SUFFIX = {
  eurAccount: 'EUR_ACCOUNT', // Own EUR account - buy payment method, sell destination, withdraw origin
  eurRecipient: 'EUR_RECIPIENT', // External bank recipient for fiat withdrawals
  dmcWallet: 'DMC_WALLET', // Own DMC wallet - buy destination, DMC withdraw source
  dmcRecipient: 'DMC_RECIPIENT', // External DMC wallet for crypto withdrawals
} as const;

export type AccountField = keyof typeof FIELD_SUFFIX;

export type PersonaAccounts = Record<AccountField, string> & {
  envPrefix: string; // e.g. DEV_BUSINESS - lets errors name the exact missing variable
};

const ENV_PREFIX: Record<UserType, string> = {
  personal: 'DEV_PERSONAL',
  enduserBusiness: 'DEV_BUSINESS',
  linkedBusiness: 'DEV_LINKED',
};

/**
 * Reads the account identifiers for a persona. Missing values come back empty;
 * requireAccount() throws only when a flow actually needs one, so a persona
 * without, say, a DMC recipient can still run its buy/sell specs.
 */
export function getPersonaAccounts(userType: UserType = 'personal'): PersonaAccounts {
  const envPrefix = ENV_PREFIX[userType];
  const accounts = { envPrefix } as PersonaAccounts;
  for (const [field, suffix] of Object.entries(FIELD_SUFFIX) as [AccountField, string][]) {
    accounts[field] = process.env[`${envPrefix}_${suffix}`] ?? '';
  }
  return accounts;
}

/**
 * Returns one identifier, or throws naming the env variable to set.
 */
export function requireAccount(accounts: PersonaAccounts, field: AccountField): string {
  const value = accounts[field];
  if (!value) {
    throw new Error(`${accounts.envPrefix}_${FIELD_SUFFIX[field]} environment variable is not set`);
  }
  return value;
}
