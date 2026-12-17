# STATUS — OrbitPay Receipts (Stellar Hacks: Full Orbit)

Built 17 Dec 2026 (WIB) for Edi Sulistiyanto / GitHub Eday25.
Deadline: 29 Dec 2026 20:00 UTC. Testnet only; no mainnet funds used.

## Live testnet proof (real transaction)

- Tx hash: `3f56b337f692e04815e2dd355cc9e5c6d8c18611a4651fffb86adf43e744dcd7`
- Explorer: https://stellar.expert/explorer/testnet/tx/3f56b337f692e04815e2dd355cc9e5c6d8c18611a4651fffb86adf43e744dcd7
- Ledger: 6289404 · Settled: 2026-12-17T01:24:34Z · Successful: true · Fee charged: 100 stroops
- Memo type: hash · Memo (Horizon base64): `d0EzOACUO38GHtCjblk/G90Qw1BGRp5pD7eElHJEezE=`
  (= request hash `7741333800943b7f061ed0a36e593f1bdd10c35046469e690fb7849472447b31`)
- Payer (buyer): `GBQ62S5XWJOSK6CKYUM73W7I2PUEXTYKBYMQHD5GF35OMJCESPIB6BNC`
- Payee (seller): `GC5DYNJRPK46OQJRTIZQGFDNBVKMTK64IYUAXM6PFIGGLJQ4EOEKJ3OI`
- Amount: 0.2500000 XLM · Resource: `orbitpay://demo/agent-research-report`
- Accounts funded via Friendbot; secrets only in local `.env` (chmod 600, gitignored, never printed/committed).
- Independently re-verified after the run: `npm run verify:example` → all 6 checks PASS, exit 0.
- Tamper test: same tx against a request with amount changed to 9 XLM → `verified: false`, exit 1
  (memo + amount checks fail), as designed.

## What exists

- `src/request.js` — canonical `orbitpay/1` payment requests, stroop-exact amounts, SHA-256 request hash.
- `src/pay.js` — Friendbot funding + payment with `Memo.hash` via official `@stellar/stellar-sdk@13.3.0`.
- `src/verify.js` — receipt verification vs Horizon (6 checks), pure logic + injectable fetch.
- `src/cli.js` — `demo`, `request`, `pay`, `verify`, `verify-example`.
- `demo/index.html` — static in-browser verifier (pre-filled with the recorded example via `demo/example-data.js`); `npm run demo:ui` serves it on :4173 (smoke-tested HTTP 200).
- `examples/request.json`, `examples/receipt.json` — recorded live run.
- `test/` — 18 unit tests, all passing (`npm test`), no network needed.
- `README.md`, `LICENSE` (MIT), `.gitignore` (node_modules, .env).

## Not done yet (parent / user steps)

1. DONE 17 Dec 2026: public repo https://github.com/Eday25/orbitpay-receipts (commit 9329892 pushed, .env/secret verified absent from tracked files); GitHub Pages demo live https://eday25.github.io/orbitpay-receipts/demo/ (HTTP 200).
2. Submit on DoraHacks before 29 Dec 2026 20:00 UTC — draft text in `SUBMISSION.md`.
3. Optional: record a short demo video/GIF.
4. KYC/tax only if selected as a winner (per hackathon terms given).
