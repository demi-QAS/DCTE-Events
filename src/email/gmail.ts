// Email goes out from the admin's own Gmail, shown as "Demi · DC Trans Guide". Swap the admin's
// email to DCTE's address later and invites come from there. Permission requested: gmail.send only. The app can't read the inbox.
// Adapted from the QAS Workbook. Tokens are encrypted with GUIDE_SECRET.

import { getDb } from '../db/store.js';
import { encrypt, decrypt } from '../security/crypto.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send'];

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
export const SENDER_LABEL = () => process.env.GUIDE_SENDER_LABEL ?? 'DC Trans Guide';

/** The address links in emails point to. Required in production so a forged Host header can't rewrite links. */
export function publicUrl(fallback?: string): string {
  const u = (process.env.GUIDE_PUBLIC_URL ?? '').replace(/\/+$/, '');
  if (u) return u;
  if (process.env.NODE_ENV === 'production') throw new Error('Set GUIDE_PUBLIC_URL so emailed links are correct.');
  return (fallback ?? 'http://127.0.0.1:8791').replace(/\/+$/, '');
}

export function googleAuthorizeUrl(state: string, loginHint: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: process.env.GOOGLE_REDIRECT_URI!, response_type: 'code',
    scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state, login_hint: loginHint,
  });
  return `${AUTH_URL}?${q}`;
}

interface Tokens { access_token: string; refresh_token: string; expires_at: number }

async function tokenRequest(body: Record<string, string>, fetcher: typeof fetch = fetch) {
  const res = await fetcher(TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Google token error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; id_token?: string; scope?: string };
}

function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8')) as { email?: string; email_verified?: boolean };
    return claims.email && claims.email_verified !== false ? claims.email.toLowerCase() : null;
  } catch { return null; }
}

/** The Gmail account must be the admin's own address. */
export async function connectGmail(adminId: number, adminEmail: string, code: string, fetcher: typeof fetch = fetch): Promise<string> {
  const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: process.env.GOOGLE_REDIRECT_URI! }, fetcher);
  const email = emailFromIdToken(t.id_token);
  if (!email) throw new Error('Google did not say which account this is. Try again.');
  if (email !== adminEmail.toLowerCase()) throw new Error(`That's ${email}. Connect the Gmail for ${adminEmail}.`);
  if (!t.scope?.includes('gmail.send')) throw new Error('Permission to send mail was not granted. Try again and allow "Send email on your behalf".');
  if (!t.refresh_token) throw new Error('Google did not return a long-lived token. Remove the app from your Google account permissions and connect again.');
  const tokens: Tokens = { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + (t.expires_in - 60) * 1000 };
  await (await getDb()).run('UPDATE users SET gmail_token_enc = ?, gmail_address = ? WHERE id = ?', encrypt(JSON.stringify(tokens)), email, adminId);
  return email;
}

export async function disconnectGmail(adminId: number) {
  await (await getDb()).run('UPDATE users SET gmail_token_enc = NULL, gmail_address = NULL WHERE id = ?', adminId);
}

async function accessTokenFor(adminId: number, fetcher: typeof fetch): Promise<{ token: string; from: string; name: string } | null> {
  const db = await getDb();
  const u = await db.get<{ gmail_token_enc: string | null; gmail_address: string | null; name: string }>('SELECT gmail_token_enc, gmail_address, name FROM users WHERE id = ?', adminId);
  if (!u?.gmail_token_enc || !u.gmail_address) return null;
  let t = JSON.parse(decrypt(u.gmail_token_enc)) as Tokens;
  if (Date.now() >= t.expires_at) {
    try {
      const r = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token }, fetcher);
      t = { access_token: r.access_token, refresh_token: r.refresh_token ?? t.refresh_token, expires_at: Date.now() + (r.expires_in - 60) * 1000 };
      await db.run('UPDATE users SET gmail_token_enc = ? WHERE id = ?', encrypt(JSON.stringify(t)), adminId);
    } catch (e) {
      await disconnectGmail(adminId);
      throw new Error(`Gmail needs reconnecting (${(e as Error).message.slice(0, 80)}).`);
    }
  }
  return { token: t.access_token, from: u.gmail_address, name: u.name };
}

// ---------- the message ----------

const EMAIL = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[a-z]{2,}$/i;
export const validEmail = (e: string) => EMAIL.test(e) && e.length <= 254;
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
const encodeWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const quoteName = (s: string) => `"${oneLine(s).replace(/["\\]/g, '')}"`;
const b64lines = (b: Buffer) => b.toString('base64').replace(/.{76}/g, '$&\r\n');

export interface Attachment { filename: string; mime: string; bytes: Uint8Array }

export function buildRaw(m: { fromName: string; from: string; to: string; subject: string; text: string; attachment?: Attachment }): string {
  if (!validEmail(m.from) || !validEmail(m.to)) throw new Error('Invalid email address.');
  const head = [
    `From: ${encodeWord(quoteName(m.fromName))} <${m.from}>`, `To: <${m.to}>`, `Reply-To: <${m.from}>`,
    `Subject: ${encodeWord(oneLine(m.subject))}`, 'MIME-Version: 1.0',
  ];
  const textPart = ['Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(Buffer.from(m.text.replace(/\r?\n/g, '\r\n'), 'utf8'))].join('\r\n');
  let mime: string;
  if (!m.attachment) mime = `${head.join('\r\n')}\r\n${textPart}`;
  else {
    const boundary = `p990_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
    const fname = oneLine(m.attachment.filename).replace(/["\\]/g, '');
    mime = [
      ...head, `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`, textPart, `--${boundary}`,
      `Content-Type: ${m.attachment.mime}; name="${fname}"`, `Content-Disposition: attachment; filename="${fname}"`, 'Content-Transfer-Encoding: base64', '',
      b64lines(Buffer.from(m.attachment.bytes)), `--${boundary}--`, '',
    ].join('\r\n');
  }
  return Buffer.from(mime, 'utf8').toString('base64url');
}

export type SendResult = { status: 'sent' } | { status: 'not-sent'; why: string } | { status: 'failed'; why: string };

/** Never throws: the caller shows the result and can fall back to copying the link. */
export async function sendAs(adminId: number, msg: { to: string; subject: string; text: string; kind: string; attachment?: Attachment }, fetcher: typeof fetch = fetch): Promise<SendResult> {
  const db = await getDb();
  let result: SendResult;
  try {
    if (!validEmail(msg.to)) result = { status: 'failed', why: 'That address doesn\'t look right.' };
    else if (!googleConfigured()) result = { status: 'not-sent', why: 'Gmail sending isn\'t set up on this server yet.' };
    else {
      const a = await accessTokenFor(adminId, fetcher);
      if (!a) result = { status: 'not-sent', why: 'Connect your Gmail (Settings) to send from your address.' };
      else {
        const first = a.name.split(' ')[0];
        const res = await fetcher(SEND_URL, {
          method: 'POST', headers: { Authorization: `Bearer ${a.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw: buildRaw({ fromName: `${first} · ${SENDER_LABEL()}`, from: a.from, to: msg.to, subject: msg.subject, text: msg.text, attachment: msg.attachment }) }),
          signal: AbortSignal.timeout(30_000),
        });
        result = res.ok ? { status: 'sent' } : { status: 'failed', why: `Gmail said ${res.status}: ${(await res.text()).slice(0, 160)}` };
      }
    }
  } catch (e) {
    result = { status: 'failed', why: (e as Error).message };
  }
  await db.run('INSERT INTO email_log (user_id, to_email, kind, subject, status, detail) VALUES (?,?,?,?,?,?)', adminId, msg.to, msg.kind, oneLine(msg.subject), result.status, result.status === 'sent' ? null : result.why);
  return result;
}

/** The first admin who has Gmail connected: used for emails the system sends on its own (receipts). */
export async function defaultSender(): Promise<number | null> {
  const r = await (await getDb()).get<{ id: number }>("SELECT id FROM users WHERE gmail_token_enc IS NOT NULL AND active = 1 AND kind = 'admin' ORDER BY id LIMIT 1");
  return r?.id ?? null;
}

export const templates = {
  invite: (p: { from: string; name: string; link: string; days: number }) => ({
    subject: "You're invited to the DC Trans Guide workspace",
    text: `Hi ${p.name},\n\nYou're invited to the DC Trans Guide workspace, where DC Trans Expansive keeps the events list, the calendar and the weekly roundup.\n\nYour private link: ${p.link}\nOpen it and enter your phone number to get in. No password. It works for ${p.days} days on any of your devices; after that, ask for a fresh one.\n\nPlease don't forward it: the link plus your number is your key.\n\nIn community,\n${p.from}\nDC Trans Expansive`,
  }),
};
