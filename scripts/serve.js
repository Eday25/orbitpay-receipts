'use strict';
/** Tiny static server for the demo UI: `npm run demo:ui` -> http://localhost:4173 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const DEMO_DIR = path.join(__dirname, '..', 'demo');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

http.createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.replace(/^\//, '').split('?')[0];
  const file = path.join(DEMO_DIR, name);
  if (!file.startsWith(DEMO_DIR) || !fs.existsSync(file)) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' });
  res.end(fs.readFileSync(file));
}).listen(4173, () => console.log('OrbitPay demo UI: http://localhost:4173'));
