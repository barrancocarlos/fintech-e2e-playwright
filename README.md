# Playwright reference suite for a financial app

End-to-end test suite for the customer app of **Acme Bank**, a fictional bank and crypto exchange, written in Playwright and TypeScript with the Page Object Model.

> **Educational reference only.** This suite doesn't test anything real: Acme Bank, its app, its users, accounts, wallets, the "Demo Chain" network and its coins (DMC, USDX) are all fictional, and there is no app behind `https://app.example.test`. It was extracted from a real QA project and stripped of all company data. It's published to show **how to structure and write Playwright tests for a financial app**: personas, page objects, one-time codes, verification dialogs and transaction outcomes. The specs won't pass unless you adapt them to an app of your own, in a **test environment only, never production**.

Comments in the code still describe how the original suite behaved against its real test environment (for example "every run performs a real sale"). Read them as part of the example.

## What you can learn from it

| Topic | Where |
|---|---|
| **One Playwright project per persona** (personal user, own business, linked business), each running only its own specs | `playwright.config.ts`, `tests/fixtures/test-base.ts` |
| **Page Object Model** for every flow: login, buy, sell, crypto withdrawal, fiat withdrawal | `tests/pages/finance/` |
| **A verification dialog with several variants** (method chooser, single code field or one box per digit), detected at run time, with clear errors when the markup changes | `tests/pages/finance/verify-operation.dialog.ts` |
| **TOTP handling**: never send a code about to expire, never reuse one | `tests/utils/totp.ts` |
| **Account switching** into a business account after a personal login | `tests/utils/account-switcher-*.ts` |
| **Transaction outcomes**: pass on "Awaiting approval" or on the flow's success screen, nothing in between | `tests/utils/transaction-assertions.ts` |
| **Environment-driven test data**: each persona's accounts and wallets come from `.env`, and a missing value fails with an error naming it | `tests/fixtures/accounts.ts`, `tests/config/env.ts` |
| **Safety rails**: DEV only (`TEST_ENV`), one worker so two orders never race on the same balance | `playwright.config.ts` |

## Users (personas)

| User | Playwright project | How it logs in |
|---|---|---|
| Personal | `dev-personal` | Its own login, with TOTP |
| Enduser business | `dev-business` | As the personal user, then switches to the `DEV_BUSINESS_COMPANY` account |
| Linked business | `dev-linked` | As the personal user, then switches to the `DEV_LINKED_COMPANY` account |

A business user can have its own login instead: set its `USERNAME`, `PASSWORD` and `OTP_SECRET` in `.env`.

## Transactions

Every user has the same five tests (15 in total):

| Test | What it does | Amount |
|---|---|---|
| Login | Logs in with TOTP; business users also switch into their company | – |
| Buy | Buys **DMC** with EUR, into the user's DMC wallet | EUR 2 |
| Sell | Sells **DMC** for EUR, into the user's EUR account | EUR 2 worth of DMC |
| Crypto withdraw | Sends **DMC** from the user's DMC wallet to an external DMC wallet | 0.01 DMC |
| Fiat withdraw | Sends EUR from the user's EUR account to a bank account | EUR 15 |

- **One coin only.** Every crypto transaction uses DMC on the Demo Chain network.
- **Verification.** Each transaction confirms the order with the "Verify operation" TOTP dialog.
- **Pass condition.** A transaction passes when the order reaches either "Awaiting approval" or the flow's success screen. Approving orders in a backoffice is out of scope, and balances aren't checked.

## Explore it without an app

```bash
npm install
cp .env.example .env              # Windows: copy .env.example .env
npm run typecheck                 # the whole suite compiles
npx playwright test --list        # lists all 15 tests per persona
```

`.env.example` sets `DEV_URL` to the placeholder `https://app.example.test`, which is enough for these two commands. Running the specs needs a real app (see below).

## Adapting it to your own app

1. `npx playwright install` (browsers).
2. In `.env`, set `DEV_URL` to your **test** app and fill in test accounts (see the table below).
3. Update the selectors and texts in `tests/pages/finance/` to match your app's screens.

| Variable | Used for |
|---|---|
| `DEV_URL` | The test app URL |
| `DEV_PERSONAL_USERNAME`, `_PASSWORD`, `_OTP_SECRET` | Personal login (business users use it too) |
| `DEV_BUSINESS_COMPANY`, `DEV_LINKED_COMPANY` | Company name exactly as shown in the account switcher |
| `DEV_<USER>_EUR_ACCOUNT` | Own EUR account: pays for buys, receives sells, source of fiat withdrawals |
| `DEV_<USER>_EUR_RECIPIENT` | Saved bank account for fiat withdrawals (full IBAN) |
| `DEV_<USER>_DMC_WALLET` | Own DMC wallet: receives buys, source of sells and crypto withdrawals |
| `DEV_<USER>_DMC_RECIPIENT` | Saved external DMC wallet for crypto withdrawals |

`<USER>` is `PERSONAL`, `BUSINESS` or `LINKED`. Accounts and wallets are matched on their last 4 characters, and `EUR_RECIPIENT` on its full text. Quote any value containing `#`.

## Running (against your own app)

```bash
npm run test:personal        # all personal tests
npm run test:business        # all enduser business tests
npm run test:linked          # all linked business tests
npm test                     # everything
npx playwright test --project=dev-business tests/finance/enduser-business/buy.spec.ts
npm run report               # open the last HTML report
```

Tests run one at a time (`workers: 1`) so two orders never race on the same balance.

## Project structure

```
tests/
├── config/       env.ts, users-config.ts
├── fixtures/     test-base.ts, users.ts, accounts.ts
├── pages/finance login, buy, sell, withdraw-crypto, withdraw-fiat,
│                 verify-operation.dialog
├── utils/        totp, transaction-assertions, account switchers
└── finance/      personal/, enduser-business/, linked-business/
                  (login, buy, sell, withdraw-crypto, withdraw-fiat in each)
```

All TOTP codes go through `tests/utils/totp.ts`, which waits for a fresh code when the current one is about to expire or has already been used.

## License

[MIT](LICENSE) · by [barrancocarlos](https://github.com/barrancocarlos)
