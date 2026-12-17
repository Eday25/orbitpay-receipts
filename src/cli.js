#!/usr/bin/env node
'use strict';
/**
 * OrbitPay CLI.
 *
 *   node src/cli.js demo                     full testnet flow (fund, request, pay, verify)
 *   node src/cli.js request --destination G… --amount 0.25 --resource <id>
 *   node src/cli.js pay --request req.json   (secret via ORBITPAY_PAYER_SECRET)
 *   node src/cli.js verify --request req.json --tx <hash>
 *   node src/cli.js verify-example           re-verify the recorded example on testnet
 *
 * Secrets are read from the environment or a local .env (chmod 600,
 * gitignored) and are never printed.
 */
const fs = require('node:fs');
const path = require('node:path');
const StellarSdk = require('@stellar/stellar-sdk');
const { createRequest, requestHash } = require('./request');
const { verifyReceipt } = require('./verify');
const { fundTestnetAccount, payRequest } = require('./pay');

const ROOT = path.join(__dirname, '..');

function arg(name, fallback = undefined) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  const out = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m) out[m[1]] = m[2].trim();
    }
  }
  return out;
}

/** Demo accounts persist in .env so re-runs reuse the same seller/buyer. */
function demoAccounts() {
  const env = loadEnvFile();
  if (env.ORBITPAY_SELLER_SECRET && env.ORBITPAY_BUYER_SECRET) {
    return {
      seller: StellarSdk.Keypair.fromSecret(env.ORBITPAY_SELLER_SECRET),
      buyer: StellarSdk.Keypair.fromSecret(env.ORBITPAY_BUYER_SECRET),
    };
  }
  const seller = StellarSdk.Keypair.random();
  const buyer = StellarSdk.Keypair.random();
  const envPath = path.join(ROOT, '.env');
  fs.writeFileSync(envPath,
    `# OrbitPay demo testnet accounts — never commit, never use on mainnet.\n` +
    `ORBITPAY_SELLER_SECRET=${seller.secret()}\nORBITPAY_BUYER_SECRET=${buyer.secret()}\n`,
    { mode: 0o600 });
  fs.chmodSync(envPath, 0o600);
  return { seller, buyer };
}

async function demo() {
  const amount = arg('amount', '0.25');
  const resource = arg('resource', 'orbitpay://demo/agent-research-report');
  const { seller, buyer } = demoAccounts();
  console.log(`seller (payee): ${seller.publicKey()}`);
  console.log(`buyer  (payer): ${buyer.publicKey()}`);
  console.log('funding both accounts via Friendbot (testnet)…');
  await fundTestnetAccount(seller.publicKey());
  await fundTestnetAccount(buyer.publicKey());

  const req = createRequest({
    resource,
    description: 'Demo: an agent pays for a research report; the memo hash is the receipt.',
    amountXlm: amount,
    destination: seller.publicKey(),
    payer: buyer.publicKey(),
    network: 'testnet',
    ttlSeconds: 3600,
  });
  console.log(`\npayment request (hash ${requestHash(req)}):`);
  console.log(JSON.stringify(req, null, 2));

  console.log('\npaying on Stellar testnet…');
  const paid = await payRequest(req, buyer.secret());
  console.log(`tx hash: ${paid.txHash}`);
  console.log(`ledger:  ${paid.ledger}`);
  console.log(`explorer: https://stellar.expert/explorer/testnet/tx/${paid.txHash}`);

  const receipt = await verifyReceipt(req, paid.txHash);
  console.log('\nverification:');
  for (const c of receipt.checks) console.log(`  ${c.pass ? 'PASS' : 'FAIL'}  ${c.name} — ${c.detail}`);
  console.log(`\nverified: ${receipt.verified}`);

  fs.mkdirSync(path.join(ROOT, 'examples'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'examples', 'request.json'), JSON.stringify(req, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'examples', 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  fs.mkdirSync(path.join(ROOT, 'demo'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'demo', 'example-data.js'),
    `// Public demo data written by \`npm run demo\` (no secrets).\n` +
    `window.ORBITPAY_EXAMPLE = ${JSON.stringify({ request: req, txHash: paid.txHash }, null, 2)};\n`);
  console.log('\nwrote examples/request.json, examples/receipt.json, demo/example-data.js');
  if (!receipt.verified) process.exitCode = 1;
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === 'demo') return demo();
  if (cmd === 'request') {
    const req = createRequest({
      resource: arg('resource'),
      description: arg('description', ''),
      amountXlm: arg('amount'),
      destination: arg('destination'),
      payer: arg('payer', null),
      network: arg('network', 'testnet'),
      ttlSeconds: Number(arg('ttl', '3600')),
    });
    console.log(JSON.stringify(req, null, 2));
    console.error(`request hash (memo): ${requestHash(req)}`);
    return;
  }
  if (cmd === 'pay') {
    const req = JSON.parse(fs.readFileSync(arg('request'), 'utf8'));
    const secret = process.env.ORBITPAY_PAYER_SECRET || loadEnvFile().ORBITPAY_BUYER_SECRET;
    if (!secret) throw new Error('set ORBITPAY_PAYER_SECRET (never pass secrets as CLI args)');
    const paid = await payRequest(req, secret);
    console.log(JSON.stringify(paid, null, 2));
    return;
  }
  if (cmd === 'verify' || cmd === 'verify-example') {
    let req; let txHash;
    if (cmd === 'verify-example') {
      req = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'request.json'), 'utf8'));
      txHash = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'receipt.json'), 'utf8')).txHash;
    } else {
      req = JSON.parse(fs.readFileSync(arg('request'), 'utf8'));
      txHash = arg('tx');
    }
    const receipt = await verifyReceipt(req, txHash);
    console.log(JSON.stringify(receipt, null, 2));
    if (!receipt.verified) process.exitCode = 1;
    return;
  }
  console.error('usage: orbitpay <demo|request|pay|verify|verify-example> [options]');
  process.exitCode = 2;
}

main().catch((err) => {
  console.error(`error: ${err.message}`);
  if (err.response && err.response.data) console.error(JSON.stringify(err.response.data, null, 2));
  process.exitCode = 1;
});
