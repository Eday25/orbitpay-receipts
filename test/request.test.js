'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  canonicalize, xlmToStroops, stroopsToXlm, createRequest, validateRequest, requestHash,
} = require('../src/request');

const DEST = 'G' + 'A'.repeat(55);
const PAYER = 'G' + 'B'.repeat(55);
const base = {
  resource: 'orbitpay://demo/report',
  amountXlm: '0.25',
  destination: DEST,
  payer: PAYER,
  nonce: '0123456789abcdef0123456789abcdef',
  issuedAt: '2026-12-17T00:00:00.000Z',
  ttlSeconds: 3600,
};

test('canonicalize is key-order independent', () => {
  assert.equal(canonicalize({ b: 1, a: { d: 2, c: 3 } }), canonicalize({ a: { c: 3, d: 2 }, b: 1 }));
  assert.equal(canonicalize({ a: [1, { z: 2, y: 3 }] }), '{"a":[1,{"y":3,"z":2}]}');
});

test('amount parsing: exact stroops, rejects junk', () => {
  assert.equal(xlmToStroops('1'), 10_000_000n);
  assert.equal(xlmToStroops('0.25'), 2_500_000n);
  assert.equal(xlmToStroops('0.0000001'), 1n);
  assert.equal(xlmToStroops('123.4567891'), 1_234_567_891n);
  assert.throws(() => xlmToStroops('0'), /greater than zero/);
  assert.throws(() => xlmToStroops('-1'), /invalid/);
  assert.throws(() => xlmToStroops('1.00000001'), /invalid/); // 8 decimals
  assert.throws(() => xlmToStroops('1e3'), /invalid/);
  assert.throws(() => xlmToStroops(''), /invalid/);
  assert.equal(stroopsToXlm(2_500_000n), '0.2500000');
  assert.equal(stroopsToXlm(10_000_000n), '1.0000000');
});

test('createRequest normalizes amount and sets expiry', () => {
  const req = createRequest(base);
  assert.equal(req.amountXlm, '0.2500000');
  assert.equal(req.expiresAt, '2026-12-17T01:00:00.000Z');
  assert.equal(req.protocol, 'orbitpay/1');
  assert.equal(req.asset, 'XLM');
});

test('createRequest rejects bad input', () => {
  assert.throws(() => createRequest({ ...base, destination: 'not-an-account' }), /destination/);
  assert.throws(() => createRequest({ ...base, payer: 'SSECRET' }), /payer/);
  assert.throws(() => createRequest({ ...base, nonce: 'xyz' }), /nonce/);
  assert.throws(() => createRequest({ ...base, amountXlm: '0' }), /greater than zero/);
  assert.throws(() => createRequest({ ...base, resource: '' }), /resource/);
  assert.throws(() => createRequest({ ...base, network: 'devnet' }), /network/);
});

test('requestHash is deterministic and sensitive to every field', () => {
  const req = createRequest(base);
  const h = requestHash(req);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(requestHash(createRequest(base)), h);
  // Same fields, different key order in the JSON object -> same hash.
  const shuffled = Object.fromEntries(Object.entries(req).reverse());
  assert.equal(requestHash(shuffled), h);
  // Changing amount / destination / nonce changes the commitment.
  assert.notEqual(requestHash(createRequest({ ...base, amountXlm: '0.26' })), h);
  assert.notEqual(requestHash(createRequest({ ...base, destination: PAYER })), h);
  assert.notEqual(requestHash(createRequest({ ...base, nonce: 'f'.repeat(32) })), h);
});

test('validateRequest rejects tampered or non-canonical requests', () => {
  const req = createRequest(base);
  assert.equal(validateRequest(req), req);
  assert.throws(() => validateRequest({ ...req, amountXlm: '0.25' }), /canonical/);
  assert.throws(() => validateRequest({ ...req, extra: 1 }), /canonical/);
  const { nonce, ...missing } = req;
  assert.throws(() => validateRequest(missing), /nonce/);
  assert.throws(() => validateRequest({ ...req, protocol: 'other/1' }), /protocol/);
  assert.throws(() => validateRequest({ ...req, asset: 'USDC' }), /asset/);
});
