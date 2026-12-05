// Sign-in. Adapted from The People's 990 Community Reports.
//  - Admin (Demi): email + password. One admin. 12-hour sessions. Five wrong tries in 15 minutes locks sign-in.
//  - Members (DCTE volunteers): a private link + the phone number on file. No passwords. 30-day sessions.
// Every POST carries a per-session CSRF token.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { getDb } from '../db/store.js';

export interface User { id: number; kind: 'admin' | 'member'; name: string; email: string | null }

declare module 'hono' {
  interface ContextVariableMap { user: User; csrf: string }
}

const COOKIE = 'guide_session';
const HOURS = { admin: 12, member: 24 * 30 } as const;

const secure = (c: Context) => new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https';

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltHex, hashHex] = stored.split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, 'hex');
  const got = scryptSync(pw, Buffer.from(saltHex, 'hex'), want.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(want, got);
}
export function passwordProblem(pw: string): string | null {
  if (pw.length < 12) return 'Use at least 12 characters.';
  if (/^(.)\1+$/.test(pw)) return 'That password is too simple.';
  return null;
}

// 5 failures per key per 15 minutes.
const failures = new Map<string, number[]>();
export function throttled(key: string): boolean {
  const now = Date.now();
  const recent = (failures.get(key) ?? []).filter((t) => now - t < 15 * 60_000);
  failures.set(key, recent);
  return recent.length >= 5;
}
export const noteFailure = (key: string) => failures.set(key, [...(failures.get(key) ?? []), Date.now()]);
export const clearFailures = (key: string) => failures.delete(key);

const safeEq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Size first, then the CSRF token from the header or the form. */
async function checkPost(c: Context, csrf: string, capBytes: number): Promise<Response | null> {
  const len = Number(c.req.header('content-length') ?? NaN);
  if (!Number.isFinite(len)) return c.text('Requests need a Content-Length.', 411);
  if (len > capBytes) return c.text('That is too large.', 413);
  let token = c.req.header('x-csrf-token') ?? '';
  const ct = c.req.header('content-type') ?? '';
  if (!token && (ct.includes('form') || ct.includes('multipart'))) token = String((await c.req.parseBody())._csrf ?? '');
  if (!safeEq(token, csrf)) return c.text('This page expired. Refresh and try again.', 403);
  return null;
}

export async function createSession(c: Context, userId: number, kind: 'admin' | 'member') {
  const db = await getDb();
  const id = randomBytes(32).toString('base64url');
  await db.run('INSERT INTO sessions (id, user_id, csrf, expires_at) VALUES (?,?,?,?)', id, userId, randomBytes(24).toString('base64url'), new Date(Date.now() + HOURS[kind] * 3600_000).toISOString());
  await db.run("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?", userId);
  setCookie(c, COOKIE, id, { httpOnly: true, sameSite: 'Lax', secure: secure(c), path: '/', maxAge: HOURS[kind] * 3600 });
}

export async function destroySession(c: Context) {
  const id = getCookie(c, COOKIE);
  if (id) await (await getDb()).run('DELETE FROM sessions WHERE id = ?', id);
  deleteCookie(c, COOKIE, { path: '/' });
}

async function load(c: Context) {
  const id = getCookie(c, COOKIE);
  if (!id) return undefined;
  return (await getDb()).get<{ id: number; kind: 'admin' | 'member'; name: string; email: string | null; active: number; csrf: string; expires_at: string }>(
    'SELECT u.id, u.kind, u.name, u.email, u.active, s.csrf, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?', id);
}

const wantsJson = (c: Context) => c.req.method !== 'GET' || (c.req.header('accept') ?? '').includes('application/json') || c.req.path.startsWith('/api/');

/** Anyone signed in: the admin or a member. */
export const requireUser = (role: 'any' | 'admin' = 'any') => async (c: Context, next: Next) => {
  const row = await load(c);
  if (!row || !row.active || row.expires_at < new Date().toISOString()) {
    if (wantsJson(c)) return c.json({ ok: false, error: 'Your session ended. Sign in again.' }, 401);
    return c.redirect(`/login?next=${encodeURIComponent(new URL(c.req.url).pathname)}`);
  }
  if (role === 'admin' && row.kind !== 'admin') {
    return wantsJson(c) ? c.json({ ok: false, error: 'Only the admin can do that.' }, 403) : c.text('Only the admin can open this page.', 403);
  }
  if (c.req.method === 'POST' || c.req.method === 'PATCH' || c.req.method === 'DELETE') {
    const bad = await checkPost(c, row.csrf, (c.req.header('content-type') ?? '').includes('multipart') ? 10 * 1024 * 1024 : 1024 * 1024);
    if (bad) return bad;
  }
  c.set('user', { id: row.id, kind: row.kind, name: row.name, email: row.email });
  c.set('csrf', row.csrf);
  await next();
};

export const actorOf = (c: Context) => `user:${c.get('user').id}` as const;
