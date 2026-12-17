'use strict';
/**
 * Paying a request on Stellar (testnet by default) with the official SDK.
 * The payment carries Memo.hash(requestHash) — that memo is the receipt.
 */
const StellarSdk = require('@stellar/stellar-sdk');
const { requestHash } = require('./request');
const { HORIZON } = require('./verify');

function serverFor(network) {
  return new StellarSdk.Horizon.Server(HORIZON[network]);
}
function passphraseFor(network) {
  return network === 'mainnet' ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
}

/** Fund a testnet account via Friendbot. No-op if it already exists. Testnet only. */
async function fundTestnetAccount(publicKey, { fetchFn = fetch } = {}) {
  const res = await fetchFn(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (res.ok) return { funded: true };
  // Friendbot errors when the account already exists; confirm via Horizon.
  const acct = await fetchFn(`${HORIZON.testnet}/accounts/${publicKey}`);
  if (acct.ok) return { funded: false, alreadyExisted: true };
  throw new Error(`Friendbot funding failed: HTTP ${res.status}`);
}

/**
 * Build, sign and submit the payment for `req` from `payerSecret`.
 * Returns { txHash, ledger, requestHash }.
 */
async function payRequest(req, payerSecret) {
  const hash = requestHash(req);
  const keypair = StellarSdk.Keypair.fromSecret(payerSecret);
  if (req.payer !== null && req.payer !== keypair.publicKey()) {
    throw new Error(`request is addressed to payer ${req.payer}, not ${keypair.publicKey()}`);
  }
  if (new Date(req.expiresAt).getTime() < Date.now()) throw new Error('request has expired');
  const server = serverFor(req.network);
  const account = await server.loadAccount(keypair.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: '1000', // stroops; comfortably above testnet base fee
    networkPassphrase: passphraseFor(req.network),
  })
    .addOperation(StellarSdk.Operation.payment({
      destination: req.destination,
      asset: StellarSdk.Asset.native(),
      amount: req.amountXlm,
    }))
    .addMemo(StellarSdk.Memo.hash(Buffer.from(hash, 'hex')))
    .setTimeout(180)
    .build();
  tx.sign(keypair);
  const result = await server.submitTransaction(tx);
  return { txHash: result.hash, ledger: result.ledger, requestHash: hash };
}

module.exports = { fundTestnetAccount, payRequest, serverFor, passphraseFor };
