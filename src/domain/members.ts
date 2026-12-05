// DCTE volunteers. The admin invites them; they get a private link and sign in with their phone number.
// Adapted from Community Reports' organization links.

import { getDb, audit, type Actor } from '../db/store.js';
import { encrypt, decrypt, normalizePhone, phoneHash, newToken, tokenHash } from '../security/crypto.js';

export const LINK_DAYS = Number(process.env.GUIDE_LINK_DAYS ?? 30);

export interface Member { id: number; name: string; email: string | null; phone_enc: string; phone_hash: string; phone_last4: string; active: number; created_at: string; last_seen_at: string | null }
export class MemberError extends Error {}

export async function listMembers(): Promise<Member[]> {
  return (await getDb()).all<Member>("SELECT * FROM users WHERE kind = 'member' ORDER BY active DESC, name COLLATE NOCASE");
}
export async function getMember(id: number) {
  return (await getDb()).get<Member>("SELECT * FROM users WHERE id = ? AND kind = 'member'", id);
}
export const phoneOf = (m: Member) => decrypt(m.phone_enc);

export async function createMember(p: { name: string; email: string | null; phone: string }, by: Actor): Promise<Member> {
  const name = p.name.trim();
  if (!name || name.length > 120) throw new MemberError('Add their name.');
  const phone = normalizePhone(p.phone);
  if (!phone) throw new MemberError("That phone number doesn't look right. Use 10 digits for a US number.");
  const db = await getDb();
  const email = p.email?.trim().toLowerCase() || null;
  if (email && await db.get('SELECT 1 FROM users WHERE email = ?', email)) throw new MemberError('Someone already uses that email.');
  if (await db.get("SELECT 1 FROM users WHERE phone_hash = ? AND kind = 'member'", phoneHash(phone))) throw new MemberError('Someone already uses that phone number.');
  const r = await db.run("INSERT INTO users (kind, name, email, phone_enc, phone_hash, phone_last4) VALUES ('member', ?, ?, ?, ?, ?)", name, email, encrypt(phone), phoneHash(phone), phone.slice(-4));
  await audit(by, `user:${r.lastId}`, 'member.create', { name });
  return (await getMember(r.lastId))!;
}

export async function setMemberActive(id: number, active: boolean, by: Actor) {
  const db = await getDb();
  await db.run("UPDATE users SET active = ? WHERE id = ? AND kind = 'member'", active ? 1 : 0, id);
  if (!active) {
    await db.run('DELETE FROM sessions WHERE user_id = ?', id);
    await db.run("UPDATE links SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL", id);
  }
  await audit(by, `user:${id}`, active ? 'member.reactivate' : 'member.deactivate', null);
}

/** A fresh private link. Older links stop working. Returns the raw token (never stored). */
export async function issueLink(userId: number, by: Actor): Promise<string> {
  const db = await getDb();
  const token = newToken();
  await db.tx(async () => {
    await db.run("UPDATE links SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL", userId);
    await db.run('INSERT INTO links (user_id, token_hash, expires_at) VALUES (?,?,?)', userId, tokenHash(token), new Date(Date.now() + LINK_DAYS * 86400_000).toISOString());
  });
  await audit(by, `user:${userId}`, 'link.issue', { days: LINK_DAYS });
  return token;
}

export type LinkCheck = { ok: true; linkId: number; failures: number; member: Member } | { ok: false; why: 'unknown' | 'expired' | 'revoked' | 'locked' | 'inactive' };

export async function checkLink(token: string): Promise<LinkCheck> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { ok: false, why: 'unknown' };
  const db = await getDb();
  const l = await db.get<{ id: number; user_id: number; expires_at: string; failures: number; revoked_at: string | null }>('SELECT * FROM links WHERE token_hash = ?', tokenHash(token));
  if (!l) return { ok: false, why: 'unknown' };
  const m = await getMember(l.user_id);
  if (!m) return { ok: false, why: 'unknown' };
  if (!m.active) return { ok: false, why: 'inactive' };
  if (l.failures >= 5) return { ok: false, why: 'locked' };
  if (l.revoked_at) return { ok: false, why: 'revoked' };
  if (l.expires_at < new Date().toISOString()) return { ok: false, why: 'expired' };
  return { ok: true, linkId: l.id, failures: l.failures, member: m };
}

export async function notePhoneFailure(linkId: number, userId: number) {
  await (await getDb()).run('UPDATE links SET failures = failures + 1 WHERE id = ?', linkId);
  await audit('system', `user:${userId}`, 'link.phone_failed', null);
}
