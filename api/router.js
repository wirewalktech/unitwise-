// Request router shared by the Cloudflare Worker and the local dev server.
import { HttpError, json } from './util.js';
import * as auth from './auth.js';
import * as billing from './billing.js';
import * as b from './buildings.js';
import * as alerts from './alerts.js';
import { extract } from './extract.js';

const routes = [
  ['POST', /^\/api\/auth\/register$/, auth.register, { public: true }],
  ['POST', /^\/api\/auth\/login$/, auth.login, { public: true }],
  ['POST', /^\/api\/auth\/logout$/, auth.logout, { public: true }],
  ['GET', /^\/api\/me$/, auth.me],
  ['GET', /^\/api\/health$/, () => json({ ok: true }), { public: true }],
  ['GET', /^\/api\/stats$/, b.stats, { public: true }],
  ['GET', /^\/api\/buildings$/, b.search],
  ['GET', /^\/api\/buildings\/(?<id>\d+)$/, b.detail],
  ['POST', /^\/api\/buildings\/(?<id>\d+)\/enrich$/, b.enrich],
  ['GET', /^\/api\/buildings\/(?<id>\d+)\/review$/, b.review],
  ['PUT', /^\/api\/buildings\/(?<id>\d+)\/financials$/, b.saveFinancials],
  ['PUT', /^\/api\/buildings\/(?<id>\d+)\/insurance$/, b.saveInsurance],
  ['DELETE', /^\/api\/buildings\/(?<id>\d+)\/insurance\/(?<coverage>[a-z]+)$/, b.deleteInsurance],
  ['PUT', /^\/api\/buildings\/(?<id>\d+)\/questionnaire$/, b.saveQuestionnaire],
  ['POST', /^\/api\/buildings\/(?<id>\d+)\/report$/, b.report],
  ['GET', /^\/api\/public\/buildings$/, b.publicSearch, { public: true }],
  ['POST', /^\/api\/extract$/, extract],
  ['GET', /^\/api\/alerts$/, alerts.list],
  ['POST', /^\/api\/alerts\/read$/, alerts.markRead],
  ['POST', /^\/api\/watchlist\/(?<id>\d+)$/, b.watch],
  ['DELETE', /^\/api\/watchlist\/(?<id>\d+)$/, b.watch],
  ['GET', /^\/api\/watchlist$/, b.watchlist],
  ['GET', /^\/api\/billing\/plans$/, billing.plans, { public: true }],
  ['POST', /^\/api\/billing\/checkout$/, billing.checkout],
  ['POST', /^\/api\/billing\/portal$/, billing.portal],
  ['POST', /^\/api\/stripe\/webhook$/, billing.webhook, { public: true }],
];

function corsHeaders(request, env) {
  const origin = request.headers.get('origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return { 'access-control-allow-origin': origin, vary: 'Origin',
    'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'access-control-max-age': '86400' };
}

export async function handle(request, env) {
  const cors = corsHeaders(request, env);
  const url = new URL(request.url);
  let res;
  try {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const route = routes.find(([m, re]) => m === request.method && re.test(url.pathname));
    if (!route) throw new HttpError(404, 'Not found');
    const [, re, handler, opts = {}] = route;
    const ctx = { params: re.exec(url.pathname).groups || {}, user: null };
    if (!opts.public) {
      ctx.user = await auth.currentUser(request, env);
      if (!ctx.user) throw new HttpError(401, 'Sign in required');
    }
    res = await handler(request, env, ctx);
  } catch (e) {
    if (e instanceof HttpError) res = json({ error: e.message, ...e.extra }, e.status);
    else { console.error(e); res = json({ error: 'Internal error' }, 500); }
  }
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  res.headers.set('cache-control', 'no-store');
  return res;
}
