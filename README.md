# Crebit

A local peer-to-peer lending exchange prototype for India (INR) and the United States (USD). Use fictional information only. Optional Plaid Sandbox connection uses fictional US bank data only. No real bank connections, money transfers, custody, identity verification or CIBIL checks are performed.

## Run locally

Use Node 22.12+ and npm. From the repository root:

```sh
(cd server && npm ci && npm run seed)
(cd web && npm ci && npm run build)
(cd server && npm start)
```

The release ZIP already includes a built web app; only `cd server && npm ci && npm run seed && npm start` is required when using the archive. Open **http://localhost:4000**. Express serves the React build and the API. To develop with hot reload, also run `npm run dev` in `web` and visit `http://localhost:5173`.

The seed creates fictional accounts: borrower `asha@crebit.test` and lender `meera@crebit.test`, both with the demo password `password123`. The US accounts are borrower `sam@crebit.test` and lender `grace@crebit.test`, with the same password. Use separate browser profiles to try both roles. Do not expose the seeded server publicly.

## Try the exchange

1. As a lender, open **Market** and place a lend order, such as ₹1,00,000 for 12 months at 12% or more.
2. As a borrower with a credit profile, open **Market** and bid, such as ₹40,000 at 13% or less. The orders match and make a loan at 12%, with its money in escrow. The other ₹60,000 keeps waiting.
3. Or skip the order book: a borrower can post a loan request with its own terms, and a lender can browse requests and choose how much to lend to each.
4. As the borrower, draw some or all of the held amount. Or wait: reaching the target does not automatically disburse anything. Later commitments and draws are possible while there is capacity.
5. An undrawn loan can be cancelled to refund commitments. Principal repayments from the demo wallet are allocated to lenders. Interest schedules are illustrative, not a servicing or collection system.

### How orders match

Money is what trades, and its price is the interest rate. Lenders sell at a minimum rate; borrowers buy at a maximum rate. Each currency and loan length (3, 6, 12 or 24 months, repaid monthly) is a separate market.

- The best rate trades first, then the oldest order. A trade happens at the rate of the order that was already waiting.
- An order can fill in parts. Each trade creates one loan between one lender and one borrower.
- Amounts are multiples of ₹1,000 or $10, and rates are multiples of 0.25%.
- An open lend order reserves its unfilled amount in the lender's wallet. That money can't be withdrawn or lent elsewhere until the order fills or is cancelled. A bid reserves nothing.
- A lender can set a minimum self-reported credit score. Borrowers below it don't see or match that offer.
- The order book and trade list show no names. The two sides see each other on the loan itself.

The rules are in `server/src/matching.js`, which the server and the standalone demo share. `server/src/exchange.js` applies them in one database transaction.

## Markets and simulated escrow

Each account belongs to India or the United States, chosen at registration. That sets its currency, credit score range and form labels. Lenders can fund only loans in their own currency; there is no currency conversion. Accounts and loans created before the US market existed are treated as Indian.

Crebit acts as the bank, in simulation only. Loan code moves held money through three operations in `server/src/escrow.js`: **hold** (lender wallet to escrow), **release** (escrow to borrower, oldest commitment first) and **refund** (escrow back to lenders on cancellation). Each writes to an append-only escrow book in the same transaction as the wallet change. `GET /api/escrow` and the Wallet page show the totals for the signed-in user's currency and whether they match every lender commitment. Existing databases get opening escrow entries on first start; back up existing data first. A regulated escrow partner could later replace that file. Plaid only links fictional bank accounts and never holds money.

## Data & verification

The Express server uses SQLite transactions and integer paise or cents. Private profiles and balances persist in `server/data` (ignored by Git). Public listings include self-reported credit information. Use fictional names and addresses only. JWT sessions expire and, by default, restart with a fresh signing key each time the server starts.

Run API tests with `(cd server && npm test)`. They use temporary databases, not your demo data. Run `npm run build` in `web` to verify the browser bundle.

This is **not a live lending product**. Before handling real applicants or money, obtain jurisdiction-specific legal/compliance review of the lending and funds-holding model, appropriate regulated partners, verified onboarding, privacy controls, settlement reconciliation and security review.

## Connect Plaid Sandbox (optional)

In `server/`, provision `PLAID_ENV=sandbox`, `PLAID_CLIENT_ID` and `PLAID_SECRET` using your server secret settings, or run `plaid keys write --env sandbox --gitignore` with a signed-in Plaid CLI. Alternatively set those variables privately in `server/.env` (owner read/write only). Never share or commit that file. No keys or connected Items are included in this artifact. Restart the server after configuration. Other environments are rejected.

1. Run `npm run sandbox:smoke` in `server/` to create a disposable Sandbox Item, fetch its test accounts and remove it. This is an API test, not a browser Link test.
2. Sign in to Crebit and open **Wallet → Connect test bank → Open Plaid Link**. Use a non-OAuth test institution (e.g. First Platypus Bank) and Plaid's published Sandbox persona `user_good` / `pass_good`. Never enter real bank credentials. Link needs internet access.
3. The wallet shows masked account summaries. Use **Reconnect** if bank login is required, or **Disconnect** to remove the Sandbox Item. Linking never credits a wallet or triggers a loan draw.

## Ledger receipts and verification

Each financial journal entry has a unique SHA-256 receipt committing to its predecessor, row ID, user and loan IDs, type, signed paise amount, resulting balance, note and timestamp. SQLite triggers issue receipts atomically with journal inserts and reject normal edits/deletes. On startup and before issuing a checkpoint the verifier recomputes the journal, compares stored receipts, and reconciles wallet balances. For an existing database the first migration establishes a baseline from its current entries, not proof that earlier history was authentic. Back up existing data first.

**Wallet → Verify & download checkpoint** saves a small JSON receipt without customer details. Keep it on a different device or in independently controlled write-once storage. To verify later using a trusted copy of this release, from `server/`:

```sh
node scripts/check-ledger.js /path/to/trusted-checkpoint.json
```

The CLI opens the database read-only, accepts legitimate later appends and exits nonzero on a mismatch. Set `CREBIT_DB` to check an offline copy (use a consistent SQLite backup). Without a saved checkpoint it verifies internal consistency only. Repeat exports to cover later activity. A checkpoint held only beside the database is not independent evidence.

**Limits:** This is a centralized, tamper-evident financial journal, not a public blockchain, cryptocurrency or legal ownership token. A privileged operator can replace files, balances, code and local receipts; the separately saved checkpoint detects changes to its committed prefix, not fraudulent new entries. The chain does not authenticate loan terms, borrower profiles, bank links or all application tables. Production would need independent controls, protected backups and external, durable checkpoint publication. The demo's locally stored vault key is not an independent trust anchor.

## Interface

The app is designed for phones first and has three places: **My money**, **Market** and **Me**.

Its one recurring picture is a sum of money split by where it is. Colour always means the same thing: white is free, blue is on offer in the market, marigold is waiting in escrow, plum is with a borrower, stripes are not raised yet and green has come back. Lenders drag across what a loan still needs; borrowers fill in a sentence. `web/src/components.jsx` holds the picture and `web/src/styles.css` the colours.

- **Live Loans** lists requests in the lender's currency that still need funding, with filtering, sorting and selection. **Available to fund** is requested minus funded. **Term left** starts on the first draw; before that it shows the full term.
- **Confirm loan** lends up to one amount per selected loan. A loan that needs less gets only what it still needs. `POST /api/loans/fund-many` funds all selected loans in one transaction, so if any one fails, none are funded.
- **Estimated repayment** includes interest over the full term, as an illustration. The demo collects principal only. `web/src/returns.js` mirrors the server's schedule, and `tests/returns.test.mjs` checks that they agree.

`preview/exchange-board.html` is the standalone, simulated loan list. Rebuild it with `(cd web && node scripts/preview.mjs)`. It contains fictional requests and does not call the API.

`preview/crebit-app.html` is the whole app in one file, with a switcher between fictional lenders and borrowers. It needs no server: `web/src/demo/bank.js` keeps the data in memory and follows the server's rules, and `tests/demo.test.mjs` checks the two agree. Rebuild it with `(cd web && node scripts/demo.mjs)`. `tests/demo_smoke.py` taps through it and also needs no server.

## Browser tests

`tests/browser_smoke.py`, `tests/us_market_smoke.py` and `tests/mobile_ui_smoke.py` use Playwright for Python. Run each one against its own freshly seeded, disposable database, and set `CREBIT_TEST_URL` to the server's address.
