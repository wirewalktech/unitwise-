// Registration, login and session handling.
// Passwords: PBKDF2-SHA256, 100k iterations (the Workers runtime cap), per-user random salt.
// Sessions: random 256-bit bearer token; only its SHA-256 hash is stored.
import { HttpError, b64url, fromB64url, sha256hex, safeEqual, readJson, json, str } from './util.js';

const ITERATIONS = 100_000;
const SESSION_DAYS = 14;
const ROLES = ['lender', 'insurer', 'attorney', 'board', 'manager', 'buyer', 'other'];

async function hashPassword(password, saltB64) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64url(saltB64), iterations: ITERATIONS }, key, 256);
  return b64url(bits);
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, org: u.org, role: u.role, plan: u.plan,
  subscription_status: u.subscription_status, report_credits: u.report_credits || 0, created_at: u.created_at });

async function startSession(db, userId) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256hex(token), userId, expires).run();
  return { token, expires_at: expires };
}

export async function register(request, env) {
  const body = await readJson(request);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address');
  if (password.length < 10) throw new HttpError(400, 'Password must be at least 10 characters');
  if (password.length > 200) throw new HttpError(400, 'Password is too long');
  const role = ROLES.includes(body.role) ? body.role : 'other';
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first())
    throw new HttpError(409, 'An account with that email already exists');
  const salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const res = await env.DB.prepare('INSERT INTO users (email, name, org, role, pw_hash, pw_salt) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(email, str(body.name, 120), str(body.org, 160), role, await hashPassword(password, salt), salt).run();
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(res.meta.last_row_id).first();
  return json({ user: publicUser(user), ...(await startSession(env.DB, user.id)) }, 201);
}

export async function login(request, env) {
  const body = await readJson(request);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM login_attempts WHERE email = ? AND at > datetime('now', '-15 minutes')").bind(email).first();
  if (recent.n >= 8) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  // Hash even when the user is missing so response time does not reveal which emails exist.
  const hash = await hashPassword(password, user ? user.pw_salt : 'AAAAAAAAAAAAAAAAAAAAAA');
  if (!user || !safeEqual(hash, user.pw_hash)) {
    await env.DB.prepare('INSERT INTO login_attempts (email) VALUES (?)').bind(email).run();
    throw new HttpError(401, 'Email or password is incorrect');
  }
  await env.DB.prepare('DELETE FROM login_attempts WHERE email = ?').bind(email).run();
  return json({ user: publicUser(user), ...(await startSession(env.DB, user.id)) });
}

export async function currentUser(request, env) {
  const m = /^Bearer\s+([\w-]{20,})$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  return env.DB.prepare(
    "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .bind(await sha256hex(m[1]), new Date().toISOString()).first();
}

export async function logout(request, env) {
  const m = /^Bearer\s+([\w-]{20,})$/.exec(request.headers.get('authorization') || '');
  if (m) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256hex(m[1])).run();
  return json({ ok: true });
}

export const me = (_req, _env, ctx) => json({ user: publicUser(ctx.user) });
export { publicUser };
