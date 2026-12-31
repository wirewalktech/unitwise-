import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../api/router.js';
import { openDb } from '../dev/d1-shim.js';
import { hmacSha256hex } from '../api/util.js';
import { buildReview } from '../api/review.js';

function makeEnv(extra = {}) {
  const DB = openDb(':memory:', new URL('../db/schema.sql', import.meta.url).pathname);
  DB.raw.exec(`INSERT INTO buildings (source, source_key, state, county, city, address, zip, ownership_type, year_built, floors, units_res, units_total, bldg_area, com_area)
    VALUES ('test', 'T1', 'NY', 'New York', 'Manhattan', '1 TEST PLAZA', '10001', 'condo', 1985, 20, 100, 102, 100000, 5000),
           ('test', 'T2', 'NY', 'Kings', 'Brooklyn', '2 SAMPLE STREET', '11201', 'coop', 1930, 6, 40, 40, 40000, 0)`);
  for (let i = 3; i <= 10; i++) DB.raw.exec(`INSERT INTO buildings (source, source_key, state, address, ownership_type, units_res) VALUES ('test', 'T${i}', 'FL', '${i} DEMO AVE', 'condo', ${i})`);
  return { DB, ALLOWED_ORIGINS: 'https://wirewalktech.github.io', ...extra };
}
const call = (env, method, path, body, token, headers = {}) => handle(new Request('http://x' + path, {
  method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
async function signup(env, email = 'a@example.com') {
  const r = await call(env, 'POST', '/api/auth/register', { email, password: 'correct-horse-battery', name: 'A', role: 'lender' });
  return (await r.json());
}

test('register, login, session, logout', async () => {
  const env = makeEnv();
  const reg = await signup(env);
  assert.ok(reg.token); assert.equal(reg.user.plan, 'free'); assert.equal(reg.user.pw_hash, undefined);
  assert.equal((await call(env, 'POST', '/api/auth/register', { email: 'a@example.com', password: 'correct-horse-battery' })).status, 409);
  assert.equal((await call(env, 'POST', '/api/auth/register', { email: 'b@example.com', password: 'short' })).status, 400);
  assert.equal((await call(env, 'POST', '/api/auth/login', { email: 'a@example.com', password: 'wrong-password-x' })).status, 401);
  const login = await (await call(env, 'POST', '/api/auth/login', { email: 'A@Example.com', password: 'correct-horse-battery' })).json();
  assert.equal((await call(env, 'GET', '/api/me', undefined, login.token)).status, 200);
  assert.equal((await call(env, 'GET', '/api/me')).status, 401);
  assert.equal((await call(env, 'GET', '/api/buildings')).status, 401);
  await call(env, 'POST', '/api/auth/logout', undefined, login.token);
  assert.equal((await call(env, 'GET', '/api/me', undefined, login.token)).status, 401);
  const stored = env.DB.raw.prepare('SELECT pw_hash FROM users').get();
  assert.ok(!stored.pw_hash.includes('correct-horse'));
});

test('login lockout after repeated failures', async () => {
  const env = makeEnv(); await signup(env);
  for (let i = 0; i < 8; i++) await call(env, 'POST', '/api/auth/login', { email: 'a@example.com', password: 'nope-nope-nope' });
  assert.equal((await call(env, 'POST', '/api/auth/login', { email: 'a@example.com', password: 'correct-horse-battery' })).status, 429);
});

test('search, detail, user data and review', async () => {
  const env = makeEnv(); const { token } = await signup(env);
  const s = await (await call(env, 'GET', '/api/buildings?q=test+plaza', undefined, token)).json();
  assert.equal(s.total, 1);
  const id = s.results[0].id;
  assert.equal((await (await call(env, 'GET', '/api/buildings?type=coop', undefined, token)).json()).total, 1);
  assert.equal((await call(env, 'PUT', `/api/buildings/${id}/financials`, { fiscal_year: 2026, assessment_income: 1200000, reserve_contribution: 96000, units_delinquent_60: 4, largest_owner_units: 30, reserve_study_year: 2025 }, token)).status, 200);
  assert.equal((await call(env, 'PUT', `/api/buildings/${id}/insurance`, { coverage: 'property', coverage_limit: 30000000, replacement_cost: 30000000, deductible: 50000, expires: '2099-01-01' }, token)).status, 200);
  assert.equal((await call(env, 'PUT', `/api/buildings/${id}/insurance`, { coverage: 'liability', coverage_limit: 500000 }, token)).status, 200);
  assert.equal((await call(env, 'PUT', `/api/buildings/${id}/questionnaire`, { answers: { litigation: 'no', critical_repairs: 'yes', bogus: 'x' } }, token)).status, 200);
  const d = await (await call(env, 'GET', `/api/buildings/${id}`, undefined, token)).json();
  const get = (t) => d.review.checks.find((c) => c.title === t).status;
  assert.equal(get('Reserve allocation'), 'fail');            // 8% < 10%
  assert.equal(get('Assessment delinquencies'), 'pass');      // 4%
  assert.equal(get('Single-entity ownership'), 'fail');       // 30%
  assert.equal(get('Commercial space'), 'pass');              // 5%
  assert.equal(get('Master property policy'), 'pass');
  assert.equal(get('General liability'), 'fail');
  assert.equal(get('Pending litigation'), 'pass');
  assert.equal(get('Critical repairs / deferred maintenance'), 'fail');
  assert.equal(d.answers.bogus, undefined);
  // another user must not see this user's entries
  const other = await signup(env, 'c@example.com');
  const d2 = await (await call(env, 'GET', `/api/buildings/${id}`, undefined, other.token)).json();
  assert.equal(d2.financials.length, 0); assert.equal(d2.insurance.length, 0);
});

test('reserve minimum moves from 10% to 15% on 2027-01-04', () => {
  const base = { building: { units_res: 50, ownership_type: 'condo' }, financials: { assessment_income: 100, reserve_contribution: 12 } };
  const st = (asOf) => buildReview({ ...base, asOf }).checks.find((c) => c.title === 'Reserve allocation').status;
  assert.equal(st('2027-01-03'), 'pass'); assert.equal(st('2027-01-04'), 'fail');
});

test('free plan meters building profiles; paid plan does not', async () => {
  const env = makeEnv(); const { token } = await signup(env);
  const ids = (await (await call(env, 'GET', '/api/buildings?limit=10', undefined, token)).json()).results.map((r) => r.id);
  for (const id of ids.slice(0, 5)) assert.equal((await call(env, 'GET', `/api/buildings/${id}`, undefined, token)).status, 200);
  assert.equal((await call(env, 'GET', `/api/buildings/${ids[0]}`, undefined, token)).status, 200); // repeat view is free
  const blocked = await call(env, 'GET', `/api/buildings/${ids[5]}`, undefined, token);
  assert.equal(blocked.status, 402); assert.equal((await blocked.json()).upgrade, true);
  env.DB.raw.exec("UPDATE users SET plan = 'pro'");
  assert.equal((await call(env, 'GET', `/api/buildings/${ids[5]}`, undefined, token)).status, 200);
});

test('stripe checkout and signed webhook', async () => {
  const sent = [];
  const env = makeEnv({ STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_PRICE_PRO: 'price_pro', STRIPE_PRICE_TEAM: 'price_team',
    SITE_URL: 'https://wirewalktech.github.io/unitwise',
    fetch: async (url, init) => { sent.push({ url, body: new URLSearchParams(init.body) }); return new Response(JSON.stringify({ url: 'https://checkout.stripe.test/s/1' }), { status: 200 }); } });
  const { token, user } = await signup(env);
  const co = await (await call(env, 'POST', '/api/billing/checkout', { plan: 'pro' }, token)).json();
  assert.equal(co.url, 'https://checkout.stripe.test/s/1');
  assert.equal(sent[0].body.get('line_items[0][price]'), 'price_pro');
  assert.equal(sent[0].body.get('client_reference_id'), String(user.id));
  assert.equal((await call(env, 'POST', '/api/billing/checkout', { plan: 'gold' }, token)).status, 400);

  const event = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: String(user.id), customer: 'cus_1', subscription: 'sub_1', metadata: { plan: 'pro' } } } });
  const t = Math.floor(Date.now() / 1000);
  const sig = `t=${t},v1=${await hmacSha256hex('whsec_test', `${t}.${event}`)}`;
  assert.equal((await call(env, 'POST', '/api/stripe/webhook', event, null, { 'stripe-signature': `t=${t},v1=deadbeef` })).status, 400);
  assert.equal((await call(env, 'POST', '/api/stripe/webhook', event, null, { 'stripe-signature': sig })).status, 200);
  assert.equal((await (await call(env, 'GET', '/api/me', undefined, token)).json()).user.plan, 'pro');
  assert.equal((await (await call(env, 'POST', '/api/stripe/webhook', event, null, { 'stripe-signature': sig })).json()).duplicate, true);

  const cancel = JSON.stringify({ id: 'evt_2', type: 'customer.subscription.deleted', data: { object: { customer: 'cus_1', status: 'canceled' } } });
  const sig2 = `t=${t},v1=${await hmacSha256hex('whsec_test', `${t}.${cancel}`)}`;
  await call(env, 'POST', '/api/stripe/webhook', cancel, null, { 'stripe-signature': sig2 });
  assert.equal((await (await call(env, 'GET', '/api/me', undefined, token)).json()).user.plan, 'free');
});

test('billing reports not configured without keys; CORS only for allowed origins', async () => {
  const env = makeEnv(); const { token } = await signup(env);
  assert.equal((await call(env, 'POST', '/api/billing/checkout', { plan: 'pro' }, token)).status, 503);
  const ok = await call(env, 'GET', '/api/health', undefined, null, { origin: 'https://wirewalktech.github.io' });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://wirewalktech.github.io');
  const bad = await call(env, 'GET', '/api/health', undefined, null, { origin: 'https://evil.example' });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});
