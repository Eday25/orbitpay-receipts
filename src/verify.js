'use strict';
/**
 * Independent receipt verification.
 *
 * Given only (a) a payment request JSON and (b) a transaction hash, anyone
 * can re-check settlement against a public Horizon server: the memo hash
 * must commit to that exact request, and a native-XLM payment operation in
 * the same transaction must pay at least the requested amount to the
 * requested destination, inside the request's validity window.
 */
const { requestHash, xlmToStroops, stroopsToXlm } = require('./request');

const HORIZON = {
  testnet: 'https://horizon-testnet.stellar.org',
  mainnet: 'https://horizon.stellar.org',
};
const EXPLORER = {
  testnet: 'https://stellar.expert/explorer/testnet/tx/',
  mainnet: 'https://stellar.expert/explorer/public/tx/',
};

/** Horizon renders a hash memo base64-encoded; accept hex too. Returns lowercase hex or null. */
function memoToHex(memoType, memo) {
  if (memoType !== 'hash' || typeof memo !== 'string') return null;
  if (/^[0-9a-fA-F]{64}$/.test(memo)) return memo.toLowerCase();
  try {
    const buf = Buffer.from(memo, 'base64');
    return buf.length === 32 ? buf.toString('hex') : null;
  } catch {
    return null;
  }
}

/**
 * Pure check of a request against Horizon transaction + operations payloads.
 * Returns a receipt object; receipt.verified is true only if every check passes.
 */
function verifyAgainstTx(req, tx, operations) {
  const hash = requestHash(req);
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });

  add('transaction successful', tx && tx.successful === true,
    tx ? `successful=${tx.successful}` : 'transaction not found');

  const memoHex = tx ? memoToHex(tx.memo_type, tx.memo) : null;
  add('memo hash commits to this request', memoHex === hash,
    `memo=${memoHex ?? '(none)'} expected=${hash}`);

  const payments = (operations || []).filter((op) => op.type === 'payment');
  const wanted = xlmToStroops(req.amountXlm);
  const match = payments.find((op) =>
    op.to === req.destination &&
    op.asset_type === 'native' &&
    xlmToStroops(String(op.amount)) >= wanted &&
    (req.payer === null || op.from === req.payer));

  const toDest = payments.filter((op) => op.to === req.destination && op.asset_type === 'native');
  add('payment to destination in native XLM', toDest.length > 0,
    toDest.length ? `${toDest.length} payment(s) to ${req.destination}` : `no native payment to ${req.destination}`);
  add('amount covers the request', Boolean(match),
    match ? `paid ${match.amount} XLM >= requested ${req.amountXlm} XLM`
          : `requested ${req.amountXlm} XLM, paid to destination: ${toDest.map((o) => o.amount).join(', ') || 'nothing'}`);
  if (req.payer !== null) {
    add('payer matches the request', Boolean(match && match.from === req.payer),
      match ? `from=${match.from}` : `expected payer ${req.payer}`);
  }

  const created = tx ? new Date(tx.created_at) : null;
  const issued = new Date(req.issuedAt);
  const expires = new Date(req.expiresAt);
  // 5 minutes of clock/ledger skew tolerance before issuance.
  add('settled inside the validity window',
    created && created.getTime() >= issued.getTime() - 300_000 && created.getTime() <= expires.getTime(),
    created ? `settled ${tx.created_at}, window ${req.issuedAt} .. ${req.expiresAt}` : 'no settlement time');

  return {
    protocol: 'orbitpay-receipt/1',
    verified: checks.every((c) => c.pass),
    requestHash: hash,
    txHash: tx ? tx.hash : null,
    network: req.network,
    resource: req.resource,
    destination: req.destination,
    payer: match ? match.from : null,
    amountRequestedXlm: req.amountXlm,
    amountPaidXlm: match ? stroopsToXlm(xlmToStroops(String(match.amount))) : null,
    ledger: tx ? tx.ledger : null,
    settledAt: tx ? tx.created_at : null,
    explorerUrl: tx ? EXPLORER[req.network] + tx.hash : null,
    checks,
  };
}

/** Fetch tx + operations from Horizon and verify. fetchFn is injectable for tests. */
async function verifyReceipt(req, txHash, { fetchFn = fetch, horizonUrl } = {}) {
  const base = (horizonUrl || HORIZON[req.network]).replace(/\/$/, '');
  if (!/^[0-9a-fA-F]{64}$/.test(txHash)) throw new Error('txHash must be 64 hex characters');
  const txRes = await fetchFn(`${base}/transactions/${txHash.toLowerCase()}`);
  if (txRes.status === 404) {
    return verifyAgainstTx(req, null, []);
  }
  if (!txRes.ok) throw new Error(`Horizon transaction lookup failed: HTTP ${txRes.status}`);
  const tx = await txRes.json();
  const opsRes = await fetchFn(`${base}/transactions/${txHash.toLowerCase()}/operations?limit=100`);
  if (!opsRes.ok) throw new Error(`Horizon operations lookup failed: HTTP ${opsRes.status}`);
  const ops = await opsRes.json();
  return verifyAgainstTx(req, tx, ops._embedded ? ops._embedded.records : []);
}

module.exports = { HORIZON, EXPLORER, memoToHex, verifyAgainstTx, verifyReceipt };
