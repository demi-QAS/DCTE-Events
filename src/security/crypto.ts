// Secrets at rest (phone numbers, Gmail tokens, share-link tokens), phone matching and tokens.
// Adapted from the QAS Workbook via The People's 990 Community Reports. The key comes from GUIDE_SECRET and is never written to the database.

import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

let cachedKey: Buffer | null = null;
function key(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.GUIDE_SECRET ?? '';
  if (secret.length < 32) {
    if (process.env.NODE_ENV === 'production') throw new Error('GUIDE_SECRET must be set to 32+ random characters in production.');
    cachedKey = scryptSync('local-development-only-not-secret', 'dc-trans-guide', 32);
    return cachedKey;
  }
  cachedKey = scryptSync(secret, 'dc-trans-guide', 32);
  return cachedKey;
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), enc.toString('base64url')].join('.');
}

export function decrypt(token: string): string {
  const [v, iv, tag, data] = token.split('.');
  if (v !== 'v1') throw new Error('Unknown secret format');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

// ---------- phone numbers ----------

/** Digits only. US numbers lose a leading 1. Returns null if it can't be a phone number. */
export function normalizePhone(input: string): string | null {
  let d = String(input ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length < 7 || d.length > 15) return null;
  return d;
}

/** Keyed hash for matching a typed number without decrypting anything. */
export function phoneHash(normalized: string): string {
  return createHmac('sha256', key()).update(`phone:${normalized}`).digest('base64url');
}

export function phonesMatch(storedHash: string, typed: string): boolean {
  const n = normalizePhone(typed);
  if (!n) return false;
  const a = Buffer.from(phoneHash(n));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Shows the last four digits only, e.g. "•••• 0100". */
export function maskPhone(normalized: string): string {
  return `•••• ${normalized.slice(-4)}`;
}

// ---------- tokens ----------

export const newToken = () => randomBytes(24).toString('base64url');
export const tokenHash = (t: string) => createHash('sha256').update(t).digest('base64url');
export const sha256Hex = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
