/**
 * DEV-only environment access. The suite never runs anywhere else, and a
 * missing variable fails fast instead of falling back to a placeholder.
 * dotenv is loaded in playwright.config.ts.
 */

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set - copy .env.example to .env and fill it in`);
  }
  return value;
}

/** Base URL of the DEV finance app. */
export function getDevUrl(): string {
  return requireEnv('DEV_URL');
}
