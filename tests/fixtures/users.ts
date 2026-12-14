/**
 * DEV login credentials per persona, read from .env.
 * Variables follow DEV_<PERSONAL|BUSINESS|LINKED>_<USERNAME|PASSWORD|OTP_SECRET>.
 */

import type { UserType } from '../config/users-config';

export interface UserCredentials {
  username: string;
  password: string;
  otpSecret: string;
}

const ENV_PREFIX: Record<UserType, string> = {
  personal: 'DEV_PERSONAL',
  enduserBusiness: 'DEV_BUSINESS',
  linkedBusiness: 'DEV_LINKED',
};

/** Raw credentials for a persona; missing values come back empty. */
export function getCredentials(userType: UserType): UserCredentials {
  const prefix = ENV_PREFIX[userType];
  return {
    username: process.env[`${prefix}_USERNAME`] ?? '',
    password: process.env[`${prefix}_PASSWORD`] ?? '',
    otpSecret: process.env[`${prefix}_OTP_SECRET`] ?? '',
  };
}

/**
 * Credentials a persona logs in with. Business personas log in as the personal
 * user and switch accounts in the spec, so they use their own DEV_BUSINESS_* /
 * DEV_LINKED_* login only when one is configured, otherwise DEV_PERSONAL_*.
 * Throws naming the missing variable instead of attempting an empty login.
 */
export function resolveLoginCredentials(userType: UserType): UserCredentials {
  const own = getCredentials(userType);
  const loginAs: UserType = own.username && own.password ? userType : 'personal';
  const creds = loginAs === userType ? own : getCredentials('personal');
  const prefix = ENV_PREFIX[loginAs];

  for (const [field, suffix] of [
    ['username', 'USERNAME'],
    ['password', 'PASSWORD'],
    ['otpSecret', 'OTP_SECRET'],
  ] as const) {
    if (!creds[field]) {
      throw new Error(`${prefix}_${suffix} is not set - copy .env.example to .env and fill it in`);
    }
  }
  return creds;
}
