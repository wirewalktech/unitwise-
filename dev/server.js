// Local development server: serves site/ and the API on one port, backed by a SQLite file.
//   npm run dev            -> http://localhost:8787
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../api/router.js';
import { openDb } from './d1-shim.js';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const port = Number(process.env.PORT || 8787);
const env = {
  DB: openDb(process.env.DB_PATH || join(root, 'unitwise.sqlite'), join(root, 'db/schema.sql')),
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || '',
  SITE_URL: process.env.SITE_URL || `http://localhost:${port}`,
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  STRIPE_PRICE_REPORT: process.env.STRIPE_PRICE_REPORT, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, STRIPE_PRICE_PRO: process.env.STRIPE_PRICE_PRO, STRIPE_PRICE_TEAM: process.env.STRIPE_PRICE_TEAM,
  SOCRATA_APP_TOKEN: process.env.SOCRATA_APP_TOKEN,
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith('/api/')) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const r = await handle(request, env);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
  const file = join(root, 'site', rel);
  if (!file.startsWith(join(root, 'site'))) { res.writeHead(403).end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); }
}).listen(port, () => console.log(`Unitwise dev server on http://localhost:${port}`));
