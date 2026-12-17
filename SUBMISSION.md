# DoraHacks submission draft — Stellar Hacks: Full Orbit

> Parent: fill in the GitHub repo URL (and demo URL if hosted) before submitting.
> Deadline 29 Dec 2026 20:00 UTC.

**Project name:** OrbitPay Receipts

**Tagline:** x402-style agent payments on Stellar with receipts anyone can verify.

**Description:**

AI agents are starting to pay for API calls, data, and each other's work —
but a bare transfer only proves money moved, not what it was for. OrbitPay
Receipts ties payment to terms: a seller issues a small JSON payment request
(resource, amount, destination, optional bound payer, nonce, expiry), and the
payer settles it with a Stellar payment whose memo hash is the SHA-256 of the
canonical request. The transaction itself becomes a tamper-evident receipt.
Anyone can re-verify settlement from just the request JSON + tx hash against
public Horizon — no database, no trusted server, no API key.

Includes: a CLI (create request / pay / verify / full demo), a zero-build
static verifier UI that runs the same checks in the browser, 18 unit tests,
and stroop-exact amount handling with BigInt. Built with the official
@stellar/stellar-sdk.

**Live on Stellar testnet:**
- Tx: 3f56b337f692e04815e2dd355cc9e5c6d8c18611a4651fffb86adf43e744dcd7
  https://stellar.expert/explorer/testnet/tx/3f56b337f692e04815e2dd355cc9e5c6d8c18611a4651fffb86adf43e744dcd7
- Re-verify with one command: `npm run verify:example` (all 6 checks pass:
  tx successful, memo commits to request, payment to destination, amount
  covers request, payer matches, inside validity window).
- Tampering with the request (e.g. changing the amount) makes verification
  fail — receipts cannot be replayed against different terms.

**Run it:** `npm install && npm run demo` (funds testnet accounts via
Friendbot, pays a request on testnet, verifies the receipt).

**Repo:** https://github.com/Eday25/orbitpay-receipts
**Demo UI:** https://eday25.github.io/orbitpay-receipts/demo/
**Tracks/tags:** agent payments, x402, receipts, developer tools

**Roadmap:** issued assets (USDC), x402 facilitator endpoint, Soroban escrow
for conditional release, receipt registry/indexer.
