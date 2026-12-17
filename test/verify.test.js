'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequest, requestHash } = require('../src/request');
const { memoToHex, verifyAgainstTx, verifyReceipt } = require('../src/verify');

const DEST = 'G' + 'A'.repeat(55);
const PAYER = 'G' + 'B'.repeat(55);
const OTHER = 'G' + 'C'.repeat(55);
const req = createRequest({
  resource: 'orbitpay://demo/report',
  amountXlm: '0.25',
  destination: DEST,
  payer: PAYER,
  nonce: '0123456789abcdef0123456789abcdef',
  issuedAt: '2026-12-17T00:00:00.000Z',
  ttlSeconds: 3600,
});
const HASH = requestHash(req);
const TX_HASH = 'a'.repeat(64);

function goodTx(overrides = {}) {
  return {
    hash: TX_HASH,
    successful: true,
    ledger: 12345,
    created_at: '2026-12-17T00:10:00Z',
    memo_type: 'hash',
    memo: Buffer.from(HASH, 'hex').toString('base64'), // how Horizon renders it
    ...overrides,
  };
}
function goodOps(overrides = {}) {
  return [{
    type: 'payment', from: PAYER, to: DEST, asset_type: 'native', amount: '0.2500000',
    ...overrides,
  }];
}

test('memoToHex accepts base64 (Horizon) and hex, rejects others', () => {
  assert.equal(memoToHex('hash', Buffer.from(HASH, 'hex').toString('base64')), HASH);
  assert.equal(memoToHex('hash', HASH.toUpperCase()), HASH);
  assert.equal(memoToHex('text', HASH), null);
  assert.equal(memoToHex('hash', 'aGVsbG8='), null); // 5 bytes, not 32
  assert.equal(memoToHex('none', undefined), null);
});

test('a correct settlement verifies with all checks green', () => {
  const receipt = verifyAgainstTx(req, goodTx(), goodOps());
  assert.equal(receipt.verified, true);
  assert.ok(receipt.checks.every((c) => c.pass));
  assert.equal(receipt.amountPaidXlm, '0.2500000');
  assert.equal(receipt.payer, PAYER);
  assert.match(receipt.explorerUrl, /stellar\.expert\/explorer\/testnet\/tx\/a{64}/);
});

test('overpayment still verifies (amount covers request)', () => {
  assert.equal(verifyAgainstTx(req, goodTx(), goodOps({ amount: '1.0000000' })).verified, true);
});

test('underpayment fails', () => {
  const r = verifyAgainstTx(req, goodTx(), goodOps({ amount: '0.2499999' }));
  assert.equal(r.verified, false);
  assert.equal(r.checks.find((c) => c.name.includes('amount')).pass, false);
});

test('wrong destination fails', () => {
  const r = verifyAgainstTx(req, goodTx(), goodOps({ to: OTHER }));
  assert.equal(r.verified, false);
});

test('non-native asset fails', () => {
  const r = verifyAgainstTx(req, goodTx(), goodOps({ asset_type: 'credit_alphanum4' }));
  assert.equal(r.verified, false);
});

test('memo for a different request fails (receipt cannot be replayed)', () => {
  const other = createRequest({ ...req, nonce: 'f'.repeat(32), issuedAt: req.issuedAt });
  const tx = goodTx({ memo: Buffer.from(requestHash(other), 'hex').toString('base64') });
  const r = verifyAgainstTx(req, tx, goodOps());
  assert.equal(r.verified, false);
  assert.equal(r.checks.find((c) => c.name.includes('memo')).pass, false);
});

test('missing memo / failed tx / missing tx fail', () => {
  assert.equal(verifyAgainstTx(req, goodTx({ memo_type: 'none', memo: undefined }), goodOps()).verified, false);
  assert.equal(verifyAgainstTx(req, goodTx({ successful: false }), goodOps()).verified, false);
  assert.equal(verifyAgainstTx(req, null, []).verified, false);
});

test('settlement after expiry fails; payer mismatch fails', () => {
  assert.equal(verifyAgainstTx(req, goodTx({ created_at: '2026-12-17T02:00:00Z' }), goodOps()).verified, false);
  const r = verifyAgainstTx(req, goodTx(), goodOps({ from: OTHER }));
  assert.equal(r.verified, false);
});

test('open request (payer = null) accepts any payer', () => {
  const open = createRequest({
    resource: 'orbitpay://demo/open', amountXlm: '0.25', destination: DEST,
    nonce: '0123456789abcdef0123456789abcdef',
    issuedAt: '2026-12-17T00:00:00.000Z', ttlSeconds: 3600,
  });
  const tx = goodTx({ memo: Buffer.from(requestHash(open), 'hex').toString('base64') });
  assert.equal(verifyAgainstTx(open, tx, goodOps({ from: OTHER })).verified, true);
});

test('verifyReceipt fetches tx + operations from Horizon (mocked)', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    if (url.endsWith('/operations?limit=100')) {
      return { ok: true, status: 200, json: async () => ({ _embedded: { records: goodOps() } }) };
    }
    return { ok: true, status: 200, json: async () => goodTx() };
  };
  const receipt = await verifyReceipt(req, TX_HASH, { fetchFn });
  assert.equal(receipt.verified, true);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /horizon-testnet\.stellar\.org\/transactions\/a{64}$/);
});

test('verifyReceipt: unknown tx hash yields unverified receipt, bad hash throws', async () => {
  const fetchFn = async () => ({ ok: false, status: 404, json: async () => ({}) });
  const receipt = await verifyReceipt(req, TX_HASH, { fetchFn });
  assert.equal(receipt.verified, false);
  await assert.rejects(() => verifyReceipt(req, 'not-a-hash', { fetchFn }), /64 hex/);
});
