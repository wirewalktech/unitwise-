import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../api/router.js';
import { openDb } from '../dev/d1-shim.js';
import { hmacSha256hex } from '../api/util.js';
import { extractFields } from '../api/extract.js';
import { runAlerts } from '../api/alerts.js';

function makeEnv(extra = {}) {
  const DB = openDb(':memory:', new URL('../db/schema.sql', import.meta.url).pathname);
  DB.raw.exec(`INSERT INTO buildings (source, source_key, state, city, address, name, ownership_type, units_res, association) VALUES
    ('nyc_pluto', '1000640008', 'NY', 'Manhattan', '53 LIBERTY STREET', NULL, 'coop', 87, NULL),
    ('fl_dbpr', 'PR1', 'FL', 'Miami', '1 OCEAN DR', 'OCEAN TOWERS', 'condo', 200, 'OCEAN TOWERS CONDO ASSN INC')`);
  DB.raw.exec(`INSERT INTO assoc_financials (state, association, fiscal_year_end, op_revenue, op_expenses, reserve_fund_balance) VALUES ('FL', 'OCEAN TOWERS CONDO ASSN INC', '2025-12-31', 900000, 880000, 0)`);
  return { DB, ...extra };
}
const call = (env, method, path, body, token, headers = {}) => handle(new Request('http://x' + path, { method,
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
const signup = async (env, email) => (await (await call(env, 'POST', '/api/auth/register', { email, password: 'correct-horse-battery' })).json());

test('document reader pulls budget and insurance figures', () => {
  const budget = extractFields(`OCEAN TOWERS CONDOMINIUM ASSOCIATION\nApproved Budget for Fiscal Year 2027\nTotal Assessments   1,800,000   2,400,000\nTotal Operating Expenses   2,050,000\nReserve Contribution   $ 216,000\nEnding Reserve Balance  1,125,400\nSpecial Assessment - roof   350,000\nAs of year end 7 units were more than 60 days delinquent.\nReserve study completed by ABC Engineers in 2025.`);
  assert.equal(budget.financials.fiscal_year, 2027);
  assert.equal(budget.financials.assessment_income, 2400000);
  assert.equal(budget.financials.reserve_contribution, 216000);
  assert.equal(budget.financials.reserve_balance, 1125400);
  assert.equal(budget.financials.special_assessment_total, 350000);
  assert.equal(budget.financials.units_delinquent_60, 7);
  assert.equal(budget.financials.reserve_study_year, 2025);
  const cert = extractFields(`CERTIFICATE OF PROPERTY INSURANCE\nPolicy Expiration 06/01/2027\nBuilding Limit $45,000,000  Replacement Cost\nDeductible $25,000\nGeneral Liability Each Occurrence $1,000,000\nCrime / Fidelity $750,000\nDirectors & Officers $2,000,000`);
  const by = Object.fromEntries(cert.insurance.map((p) => [p.coverage, p]));
  assert.equal(by.property.coverage_limit, 45000000); assert.equal(by.property.deductible, 25000); assert.equal(by.property.expires, '2027-06-01');
  assert.equal(by.liability.coverage_limit, 1000000); assert.equal(by.fidelity.coverage_limit, 750000); assert.equal(by.do.coverage_limit, 2000000);
});

test('extract endpoint needs sign-in and readable text', async () => {
  const env = makeEnv(); const { token } = await signup(env, 'a@example.com');
  assert.equal((await call(env, 'POST', '/api/extract', { text: 'x' })).status, 401);
  assert.equal((await call(env, 'POST', '/api/extract', { text: 'too short' }, token)).status, 400);
  const r = await (await call(env, 'POST', '/api/extract', { text: 'Budget 2027\nTotal Assessments 1,200,000\nTransfer to reserves 180,000\n' }, token)).json();
  assert.equal(r.financials.reserve_contribution, 180000); assert.equal(r.method, 'rules');
});

test('shared figures reach other users only when the contributor opts in', async () => {
  const env = makeEnv(); const a = await signup(env, 'a@example.com'); const b = await signup(env, 'b@example.com');
  await call(env, 'PUT', '/api/buildings/2/financials', { fiscal_year: 2026, assessment_income: 1000000, reserve_contribution: 160000, notes: 'private note' }, a.token);
  let d = await (await call(env, 'GET', '/api/buildings/2', undefined, b.token)).json();
  assert.equal(d.community.financials, undefined);
  await call(env, 'PUT', '/api/buildings/2/financials', { fiscal_year: 2026, assessment_income: 1000000, reserve_contribution: 160000, notes: 'private note', shared: true }, a.token);
  d = await (await call(env, 'GET', '/api/buildings/2', undefined, b.token)).json();
  assert.equal(d.community.financials.reserve_contribution, 160000);
  assert.equal(d.community.financials.notes, undefined); assert.equal(d.community.financials.user_id, undefined);
  assert.equal(d.review.checks.find((c) => c.title === 'Reserve allocation').status, 'pass');
  assert.equal(d.review.checks.find((c) => c.title === 'Reserve fund balance (state filing)').status, 'warn');
});

test('lender packet: credit purchase through Stripe, then unlock', async () => {
  const env = makeEnv({ STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_PRICE_REPORT: 'price_report',
    fetch: async (_u, init) => new Response(JSON.stringify({ url: 'https://checkout.stripe.test/r', sent: Object.fromEntries(new URLSearchParams(init.body)) })) });
  const { token, user } = await signup(env, 'a@example.com');
  assert.equal((await call(env, 'POST', '/api/buildings/2/report', undefined, token)).status, 402);
  assert.equal((await (await call(env, 'POST', '/api/billing/checkout', { plan: 'report' }, token)).json()).url, 'https://checkout.stripe.test/r');
  const event = JSON.stringify({ id: 'evt_r1', type: 'checkout.session.completed', data: { object: { mode: 'payment', client_reference_id: String(user.id), customer: 'cus_9', metadata: { kind: 'report' } } } });
  const t = Math.floor(Date.now() / 1000);
  await call(env, 'POST', '/api/stripe/webhook', event, null, { 'stripe-signature': `t=${t},v1=${await hmacSha256hex('whsec_test', `${t}.${event}`)}` });
  assert.equal((await (await call(env, 'GET', '/api/me', undefined, token)).json()).user.report_credits, 1);
  assert.equal((await call(env, 'POST', '/api/buildings/2/report', undefined, token)).status, 200);
  assert.equal((await call(env, 'POST', '/api/buildings/2/report', undefined, token)).status, 200); // already unlocked
  assert.equal((await call(env, 'POST', '/api/buildings/1/report', undefined, token)).status, 402); // credit used
});

test('daily check raises alerts for new violations on watched buildings', async () => {
  let violations = [{ number: 'V1', issue_date: '20260101', violation_category: 'V-DOB VIOLATION - ACTIVE', violation_type: 'E', description: 'x' }];
  const env = makeEnv({ fetch: async (url) => new Response(JSON.stringify(String(url).includes('3h2n-5cm9') ? violations : [])) });
  const { token } = await signup(env, 'a@example.com');
  await call(env, 'POST', '/api/watchlist/1', undefined, token);
  assert.equal((await runAlerts(env)).raised, 0); // first run is the baseline
  violations = [...violations, { number: 'V2', issue_date: '20261201', violation_category: 'V-DOB VIOLATION - ACTIVE', violation_type: 'E', description: 'y' }];
  assert.equal((await runAlerts(env)).raised, 1);
  const a = await (await call(env, 'GET', '/api/alerts', undefined, token)).json();
  assert.equal(a.unread, 1); assert.match(a.alerts[0].message, /1 new violation/);
  await call(env, 'POST', '/api/alerts/read', undefined, token);
  assert.equal((await (await call(env, 'GET', '/api/alerts', undefined, token)).json()).unread, 0);
});

test('public lookup needs no sign-in and returns basic fields only', async () => {
  const env = makeEnv();
  const r = await (await call(env, 'GET', '/api/public/buildings?q=ocean')).json();
  assert.equal(r.results.length, 1); assert.deepEqual(Object.keys(r.results[0]).sort(), ['address', 'city', 'id', 'name', 'ownership_type', 'state', 'units_res']);
});
