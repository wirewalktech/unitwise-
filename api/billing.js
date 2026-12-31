// Stripe billing: hosted Checkout for subscriptions, the customer portal, and a signed webhook.
// No card data touches this code or the site; Stripe hosts the payment page.
// Required secrets (set with `wrangler secret put`, never committed):
//   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO, STRIPE_PRICE_TEAM
import { HttpError, json, readJson, hmacSha256hex, safeEqual } from './util.js';

export const PLANS = {
  free: { name: 'Free', daily_profiles: 5 },
  pro: { name: 'Pro', daily_profiles: null },
  team: { name: 'Team', daily_profiles: null },
};

const priceFor = (env, plan) => ({ pro: env.STRIPE_PRICE_PRO, team: env.STRIPE_PRICE_TEAM }[plan]);
const planForPrice = (env, price) =>
  price && price === env.STRIPE_PRICE_TEAM ? 'team' : price && price === env.STRIPE_PRICE_PRO ? 'pro' : null;

async function stripe(env, path, params) {
  if (!env.STRIPE_SECRET_KEY) throw new HttpError(503, 'Billing is not configured yet');
  const base = env.STRIPE_API_BASE || 'https://api.stripe.com';
  const res = await (env.fetch || fetch)(`${base}/v1/${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const data = await res.json();
  if (!res.ok) throw new HttpError(502, `Stripe error: ${data?.error?.message || res.status}`);
  return data;
}

export const plans = (_req, env) =>
  json({ plans: PLANS, configured: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_PRO), reports: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_REPORT) });

export async function checkout(request, env, ctx) {
  const { plan } = await readJson(request);
  const oneTime = plan === 'report';
  const price = oneTime ? env.STRIPE_PRICE_REPORT : priceFor(env, plan);
  if (!price) throw new HttpError(env.STRIPE_SECRET_KEY ? 400 : 503, env.STRIPE_SECRET_KEY ? 'Unknown plan' : 'Billing is not configured yet');
  const site = env.SITE_URL || new URL(request.url).origin;
  const u = ctx.user;
  const params = {
    mode: oneTime ? 'payment' : 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    success_url: `${site}/app.html#/account?checkout=success`,
    cancel_url: `${site}/app.html#/account?checkout=cancelled`,
    client_reference_id: String(u.id),
    'metadata[user_id]': String(u.id),
    'metadata[plan]': plan,
    allow_promotion_codes: 'true',
  };
  if (oneTime) params['metadata[kind]'] = 'report'; else params['subscription_data[metadata][user_id]'] = String(u.id);
  if (u.stripe_customer_id) params.customer = u.stripe_customer_id; else params.customer_email = u.email;
  const session = await stripe(env, 'checkout/sessions', params);
  return json({ url: session.url });
}

export async function portal(request, env, ctx) {
  if (!ctx.user.stripe_customer_id) throw new HttpError(400, 'No subscription on this account yet');
  const site = env.SITE_URL || new URL(request.url).origin;
  const session = await stripe(env, 'billing_portal/sessions',
    { customer: ctx.user.stripe_customer_id, return_url: `${site}/app.html#/account` });
  return json({ url: session.url });
}

// Verifies the Stripe-Signature header: HMAC-SHA256 over "<timestamp>.<raw body>".
export async function verifyStripeSignature(rawBody, header, secret, toleranceSec = 300, now = Date.now()) {
  let t = 0;
  const sigs = [];
  for (const part of String(header || '').split(',')) {
    const [k, v] = part.trim().split('=');
    if (k === 't') t = Number(v);
    if (k === 'v1' && v) sigs.push(v);
  }
  if (!t || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = await hmacSha256hex(secret, `${t}.${rawBody}`);
  return sigs.some((v) => safeEqual(v, expected));
}

export async function webhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) throw new HttpError(503, 'Billing is not configured yet');
  const raw = await request.text();
  if (!(await verifyStripeSignature(raw, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET)))
    throw new HttpError(400, 'Invalid signature');
  const event = JSON.parse(raw);
  const seen = await env.DB.prepare('INSERT OR IGNORE INTO stripe_events (id, type) VALUES (?, ?)').bind(event.id, event.type).run();
  if (!seen.meta.changes) return json({ received: true, duplicate: true });

  const o = event.data?.object || {};
  if (event.type === 'checkout.session.completed' && o.mode === 'subscription') {
    const userId = Number(o.client_reference_id || o.metadata?.user_id);
    const plan = PLANS[o.metadata?.plan] ? o.metadata.plan : 'pro';
    if (userId) await env.DB.prepare(
      "UPDATE users SET plan = ?, stripe_customer_id = ?, stripe_subscription_id = ?, subscription_status = 'active' WHERE id = ?")
      .bind(plan, o.customer, o.subscription, userId).run();
  } else if (event.type === 'checkout.session.completed' && o.mode === 'payment' && o.metadata?.kind === 'report') {
    const userId = Number(o.client_reference_id || o.metadata?.user_id);
    if (userId) await env.DB.prepare('UPDATE users SET report_credits = report_credits + 1, stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?').bind(o.customer || null, userId).run();
  } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const active = event.type !== 'customer.subscription.deleted' && ['active', 'trialing', 'past_due'].includes(o.status);
    const plan = active ? planForPrice(env, o.items?.data?.[0]?.price?.id) : 'free';
    if (plan) await env.DB.prepare('UPDATE users SET plan = ?, subscription_status = ? WHERE stripe_customer_id = ?')
      .bind(plan, o.status || 'canceled', o.customer).run();
    else await env.DB.prepare('UPDATE users SET subscription_status = ? WHERE stripe_customer_id = ?').bind(o.status, o.customer).run();
  }
  return json({ received: true });
}
