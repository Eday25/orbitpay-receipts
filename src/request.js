'use strict';
/**
 * OrbitPay payment requests (protocol "orbitpay/1").
 *
 * A request is a small JSON document a seller/agent hands to a payer
 * (x402-style: "pay this much, to this account, for this resource,
 * before this time"). The payer settles it with a Stellar payment whose
 * memo is the SHA-256 hash of the canonical request, so the on-chain
 * transaction itself becomes a tamper-evident receipt for exactly that
 * request — no database or trusted server needed to verify it later.
 */
const crypto = require('node:crypto');

const PROTOCOL = 'orbitpay/1';
const STROOPS_PER_XLM = 10_000_000n;
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;

/** Deterministic JSON: object keys sorted recursively, no whitespace. */
function canonicalize(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
}

/** Parse an XLM amount string ("1", "0.25", "1.0000001") into stroops (BigInt). */
function xlmToStroops(amount) {
  if (typeof amount !== 'string' || !/^\d+(\.\d{1,7})?$/.test(amount.trim())) {
    throw new Error(`invalid XLM amount: ${JSON.stringify(amount)} (max 7 decimals)`);
  }
  const [whole, frac = ''] = amount.trim().split('.');
  const stroops = BigInt(whole) * STROOPS_PER_XLM + BigInt(frac.padEnd(7, '0') || '0');
  if (stroops <= 0n) throw new Error('amount must be greater than zero');
  return stroops;
}

/** Format stroops (BigInt) as a canonical 7-decimal XLM string. */
function stroopsToXlm(stroops) {
  const whole = stroops / STROOPS_PER_XLM;
  const frac = (stroops % STROOPS_PER_XLM).toString().padStart(7, '0');
  return `${whole}.${frac}`;
}

function normalizeAmount(amount) {
  return stroopsToXlm(xlmToStroops(String(amount)));
}

function assertAccount(label, value) {
  if (typeof value !== 'string' || !ACCOUNT_RE.test(value)) {
    throw new Error(`${label} must be a Stellar account id (G...), got ${JSON.stringify(value)}`);
  }
}

/**
 * Create a payment request. `nonce`, `issuedAt` are injectable for tests.
 * Returns the request object; hash it with requestHash().
 */
function createRequest({
  resource,
  description = '',
  amountXlm,
  destination,
  payer = null,
  network = 'testnet',
  ttlSeconds = 3600,
  nonce = crypto.randomBytes(16).toString('hex'),
  issuedAt = new Date(),
} = {}) {
  if (!resource || typeof resource !== 'string') throw new Error('resource is required');
  assertAccount('destination', destination);
  if (payer !== null) assertAccount('payer', payer);
  if (!['testnet', 'mainnet'].includes(network)) throw new Error(`unknown network: ${network}`);
  if (!/^[0-9a-f]{32}$/.test(nonce)) throw new Error('nonce must be 16 bytes of lowercase hex');
  const issued = issuedAt instanceof Date ? issuedAt : new Date(issuedAt);
  if (Number.isNaN(issued.getTime())) throw new Error('invalid issuedAt');
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) throw new Error('ttlSeconds must be > 0');
  return {
    protocol: PROTOCOL,
    version: 1,
    network,
    resource,
    description,
    amountXlm: normalizeAmount(amountXlm),
    asset: 'XLM',
    destination,
    payer,
    nonce,
    issuedAt: issued.toISOString(),
    expiresAt: new Date(issued.getTime() + ttlSeconds * 1000).toISOString(),
  };
}

/** Validate the shape of a request received from someone else. Throws on problems. */
function validateRequest(req) {
  if (!req || typeof req !== 'object') throw new Error('request must be a JSON object');
  if (req.protocol !== PROTOCOL) throw new Error(`unsupported protocol: ${req.protocol}`);
  if (req.version !== 1) throw new Error(`unsupported version: ${req.version}`);
  if (req.asset !== 'XLM') throw new Error(`unsupported asset: ${req.asset} (only native XLM in v1)`);
  for (const field of ['resource', 'amountXlm', 'destination', 'network', 'nonce', 'issuedAt', 'expiresAt']) {
    if (req[field] === undefined) throw new Error(`request is missing field: ${field}`);
  }
  // Re-running createRequest checks every field and normalizes the amount;
  // the re-built object must hash identically, so reject non-canonical input.
  const rebuilt = createRequest({
    resource: req.resource,
    description: req.description ?? '',
    amountXlm: req.amountXlm,
    destination: req.destination,
    payer: req.payer ?? null,
    network: req.network,
    ttlSeconds: (new Date(req.expiresAt) - new Date(req.issuedAt)) / 1000,
    nonce: req.nonce,
    issuedAt: req.issuedAt,
  });
  if (canonicalize(rebuilt) !== canonicalize(req)) {
    throw new Error('request is not in canonical form (fields missing, extra, or unnormalized)');
  }
  return req;
}

/** SHA-256 hex of the canonical request. This is what goes in the memo hash. */
function requestHash(req) {
  validateRequest(req);
  return crypto.createHash('sha256').update(canonicalize(req), 'utf8').digest('hex');
}

module.exports = {
  PROTOCOL,
  canonicalize,
  xlmToStroops,
  stroopsToXlm,
  normalizeAmount,
  createRequest,
  validateRequest,
  requestHash,
};
