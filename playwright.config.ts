/**
 * Playwright configuration - DEV only.
 * Loads .env and defines one project per persona. Any other environment, or a
 * missing DEV_URL, fails before a single test is collected.
 */

import path from 'path';
import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

// Load environment variables from .env
dotenv.config({ path: path.resolve(__dirname, '.env') });

const targetEnv = (process.env.TEST_ENV ?? 'dev').toLowerCase();
if (targetEnv !== 'dev') {
  throw new Error(
    `This suite only runs against DEV (TEST_ENV='${process.env.TEST_ENV}'). ` +
      'Sandbox and prod are not supported - unset TEST_ENV or set it to "dev".'
  );
}

const DEV_URL = process.env.DEV_URL;
if (!DEV_URL) {
  throw new Error('DEV_URL is not set - copy .env.example to .env and fill it in.');
}

/**
 * Each persona only runs its own specs. Without this every project picks up
 * every spec under testDir, so `--project=dev-personal` would also run the
 * linked-business and enduser-business suites logged in as personal.
 * Project names must match PROJECT_USER_TYPES in tests/fixtures/test-base.ts.
 */
const PERSONAS = [
  { name: 'dev-personal', folder: 'personal' },
  { name: 'dev-business', folder: 'enduser-business' },
  { name: 'dev-linked', folder: 'linked-business' },
] as const;

const projects = PERSONAS.map(({ name, folder }) => ({
  name,
  testMatch: [`**/tests/finance/${folder}/**/*.spec.ts`],
  use: { ...devices['Desktop Chrome'], baseURL: DEV_URL },
}));

export default defineConfig({
  testDir: './tests',
  // These tests move real money on shared DEV accounts. They are network-bound
  // on 30-180s settlement waits, so serialising costs almost no wall-clock and
  // keeps two orders from racing on the same balance.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
  ],
  use: {
    baseURL: DEV_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
    actionTimeout: 15000,
    navigationTimeout: 15000,
  },
  timeout: 30000,
  expect: { timeout: 10000 },
  projects,
});
