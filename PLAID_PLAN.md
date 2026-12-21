# Crebit Sandbox integration

## Decisions made
Direct implementation, on the existing Express server. Wallet links a fictional US account using a non-OAuth Sandbox test institution. Crebit amounts remain simulated INR; no bank balance is credited, no ACH details are requested via /auth/get, no ownership or credit decisions are made. This does not provide Indian bank connectivity.

## Server and client
GUIDE-001/002/003/004/005/006/010/015: sandbox-only SDK, environment credentials, authenticated link/exchange and read/disconnect routes under `/api/bank`; only masked account summaries cross to the browser. Access tokens are encrypted at rest in SQLite using a local 0600 key. Link and public tokens are transient. WEB-020/021: Link hook gated on readiness. Update mode reuses the existing Item without a second exchange. Account metadata is fetched on user interaction, not polled. No webhook, recurring transaction sync, OAuth redirect, payment initiation, microdeposit workflow or production launch in scope.

## Human tasks
- Verified: connected Dashboard reports Sandbox and Auth enabled.
- Needs human (TASK-010): provision Sandbox-only credentials on the trusted server. CLI absent and live credential preflight not configured in build workspace. Do not paste secrets into chat. See README; use https://dashboard.plaid.com/developers/keys if CLI unavailable.
- Needs human: run `npm run sandbox:smoke`, then exercise Link against a test institution. A mock exchange is not a live Sandbox run.
- Not applicable: production access, redirect allowlisting and webhook registration for this narrow demo.
