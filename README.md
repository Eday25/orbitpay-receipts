# OrbitPay Receipts

**x402-style agent payments on Stellar, with receipts anyone can verify.**

AI agents are starting to pay for things — API calls, data, compute, other
agents' work. The hard part is not moving money; it is *proving afterwards
what was paid for*. A bare transfer says "0.25 XLM moved", not "this agent
paid for that report, under these terms, before the deadline".

OrbitPay fixes that with one trick Stellar already supports: the **memo
hash**. A seller issues a small JSON payment request; the payer settles it
with a Stellar payment whose memo is the SHA-256 hash of the canonical
request. The transaction itself becomes a tamper-evident receipt for exactly
that request. Anyone — the seller, the payer, an auditor, another agent —
can re-verify settlement from just the request JSON + transaction hash
against a public Horizon server. No database, no trusted server, no API key.

Built for **Stellar Hacks: Full Orbit** by Edi Sulistiyanto ([@Eday25](https://github.com/Eday25)).

## Live proof (Stellar testnet)

A real end-to-end run — Friendbot-funded accounts, payment request, on-chain
settlement, independent verification:

- Transaction: [`3f56b337f692e04815e2dd355cc9e5c6d8c18611a4651fffb86adf43e744dcd7`](https://stellar.expert/explorer/testnet/tx/3f56b337f692e04815e2dd355cc9e5c6d8c18611a4651fffb86adf43e744dcd7) (ledger 6289404)
- Request: [`examples/request.json`](examples/request.json) · Receipt: [`examples/receipt.json`](examples/receipt.json)
- Re-verify it yourself, no keys needed: `npm run verify:example`

## Run it (one command)

```bash
npm install && npm run demo
```

That funds two fresh testnet accounts via Friendbot, creates a payment
request, pays it on Stellar testnet, verifies the receipt against Horizon,
and writes `examples/request.json` + `examples/receipt.json`. Demo secrets
live only in a local `.env` (chmod 600, gitignored) and are never printed.
Testnet only — no real funds involved.

Other commands:

```bash
npm test                                   # 18 unit tests, no network needed
npm run verify:example                     # re-verify the recorded example on testnet
npm run demo:ui                            # static verifier UI at http://localhost:4173
node src/cli.js request --destination G… --amount 0.25 --resource orbitpay://api/report
node src/cli.js pay --request req.json     # secret via ORBITPAY_PAYER_SECRET env
node src/cli.js verify --request req.json --tx <hash>   # exit 1 if not verified
```

## How it works

```
seller/agent A                      payer/agent B                     anyone
──────────────                      ─────────────                     ──────
createRequest()  ── request JSON ──▶ payRequest()
  resource, amount,                   Stellar payment:
  destination, payer,                   • native XLM to destination
  nonce, expiry                         • memo = SHA-256(canonical request)
                                              │
                                              ▼
                                        Stellar ledger ── tx hash ──▶ verifyReceipt()
                                                                        checks vs Horizon:
                                                                        ✓ tx successful
                                                                        ✓ memo commits to request
                                                                        ✓ payment to destination
                                                                        ✓ amount covers request
                                                                        ✓ payer matches
                                                                        ✓ inside validity window
```

1. **Request** (`src/request.js`) — a canonical JSON document
   (`orbitpay/1`): resource id, description, amount (exact stroop
   arithmetic, max 7 decimals), destination, optional bound payer, random
   nonce, issue/expiry times. Canonicalization (sorted keys) makes the hash
   independent of JSON formatting; non-canonical or tampered requests are
   rejected before hashing.
2. **Pay** (`src/pay.js`) — the official `@stellar/stellar-sdk` builds,
   signs and submits a native-XLM payment with `Memo.hash(requestHash)`.
   Expired requests and wrong-payer requests are refused client-side.
3. **Verify** (`src/verify.js`) — pure check logic plus a thin Horizon
   fetch. Produces a receipt object listing every check with evidence.
   Changing any field of the request (amount, destination, nonce…) changes
   the hash, so a receipt can never be replayed against different terms —
   the test suite proves this, and the CLI exits non-zero on a tampered
   request.

The static UI (`demo/index.html`, zero build step) runs the same
verification in the browser against Horizon, pre-filled with the recorded
example — it can be hosted on any static host (GitHub Pages, IPFS, …).

## Who is this for?

- **Agent builders** who need pay-per-call APIs (x402-style) on Stellar and
  an audit trail that survives their own server going down.
- **Sellers of digital goods** who want payment proof tied to exact terms
  (what, how much, by when) instead of screenshots of a transfer.
- **Auditors / marketplaces** settling agent-to-agent work: verification is
  permissionless and needs only public Horizon data.

## Design choices & limits (v1)

- **Native XLM only.** Amounts are compared in stroops with `BigInt`, never
  floats. Issued assets (e.g. USDC) are the obvious next step — the request
  format already carries an `asset` field and rejects anything but `XLM`.
- **Memo hash, not memo text.** 32 bytes commits to the whole request;
  text memos (28 bytes) cannot.
- **Overpayment verifies** (amount ≥ requested); underpayment never does.
- **Validity window** is enforced against ledger close time, with 5 minutes
  of skew tolerance before issuance.
- No Soroban contract in v1 on purpose: the receipt property comes from the
  ledger + memo, so there is nothing to deploy, audit, or pay rent for.
  A Soroban escrow/registry is on the roadmap for conditional release.
- Secrets are read from the environment or a gitignored `.env`, never from
  CLI arguments, and never printed.

## Roadmap

- Issued assets (USDC on Stellar) + asset-issuer pinning in the request
- x402 facilitator endpoint (HTTP 402 → request → verify → serve resource)
- Soroban escrow for conditional / milestone release between agents
- Receipt registry + indexer for searchable agent-payment history
- Mainnet mode hardening (fee bumping, muxed accounts for sub-accounting)

## Project structure

```
src/request.js   canonical payment requests + hashing
src/pay.js       Friendbot funding + payment via @stellar/stellar-sdk
src/verify.js    receipt verification against Horizon
src/cli.js       demo / request / pay / verify commands
demo/index.html  static in-browser verifier (no build step)
examples/        recorded testnet request + verified receipt
test/            18 unit tests (node:test, mocked Horizon)
```

## License

MIT — see [LICENSE](LICENSE).
