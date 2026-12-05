// Share links (a read-only page for a hand-picked list of events), the calendar subscribe feed,
// .ics files, Google Calendar links and CSV. Everything here is public information by design:
// it's what DCTE posts on Instagram anyway. Tokens are long and random, and can be revoked.

import { getDb, audit, getMeta, setMeta, type Actor } from '../db/store.js';
import { encrypt, decrypt, newToken, tokenHash } from '../security/crypto.js';
import { addDays, clock, iconString, costLine, locationLine, detailLine, type Item } from './format.js';
import { itemsBetween, itemsByKey, venueMap } from './items.js';

export interface Share { id: number; token_hash: string; token_enc: string; title: string; items: string; created_by: string; created_at: string; expires_at: string | null; revoked_at: string | null; views: number }

export async function createShare(title: string, keys: string[], by: Actor, days: number | null = 90): Promise<string> {
  const clean = [...new Set(keys.filter((k) => /^(E-\d+|R-\d+@\d{4}-\d{2}-\d{2})$/.test(k)))].slice(0, 300);
  if (!clean.length) throw new Error('Pick at least one event to share.');
  const token = newToken();
  await (await getDb()).run('INSERT INTO shares (token_hash, token_enc, title, items, created_by, expires_at) VALUES (?,?,?,?,?,?)',
    tokenHash(token), encrypt(token), title.trim().slice(0, 120) || 'Events from DC Trans Expansive', JSON.stringify(clean), by,
    days ? new Date(Date.now() + days * 86400_000).toISOString() : null);
  await audit(by, null, 'share.create', { title, count: clean.length });
  return token;
}

export async function listShares() {
  const rows = await (await getDb()).all<Share & { name: string | null }>("SELECT s.*, u.name FROM shares s LEFT JOIN users u ON s.created_by = 'user:' || u.id ORDER BY s.id DESC LIMIT 200");
  return rows.map((r) => ({ ...r, token: decrypt(r.token_enc), count: JSON.parse(r.items).length, live: !r.revoked_at && (!r.expires_at || r.expires_at > new Date().toISOString()) }));
}

export async function revokeShare(id: number, by: Actor) {
  await (await getDb()).run("UPDATE shares SET revoked_at = datetime('now') WHERE id = ?", id);
  await audit(by, null, 'share.revoke', { id });
}

export async function openShare(token: string): Promise<{ share: Share; items: Item[] } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const db = await getDb();
  const s = await db.get<Share>('SELECT * FROM shares WHERE token_hash = ?', tokenHash(token));
  if (!s || s.revoked_at || (s.expires_at && s.expires_at < new Date().toISOString())) return null;
  await db.run('UPDATE shares SET views = views + 1 WHERE id = ?', s.id);
  const items = (await itemsByKey(JSON.parse(s.items))).sort((a, b) => (a.date + (a.start || '99')).localeCompare(b.date + (b.start || '99')));
  return { share: s, items };
}

// ---------- the subscribe feed ----------

export async function feedToken(): Promise<string> {
  let t = await getMeta('feed_token_enc');
  if (!t) { t = encrypt(newToken()); await setMeta('feed_token_enc', t); }
  return decrypt(t);
}
export async function rotateFeedToken(by: Actor) {
  await setMeta('feed_token_enc', encrypt(newToken()));
  await audit(by, null, 'feed.rotate', null);
}
export async function checkFeedToken(t: string): Promise<boolean> {
  return /^[A-Za-z0-9_-]{20,64}$/.test(t) && t === (await feedToken());
}

/** Approved and posted one-offs from a month back to six months out, plus recurring events marked "Always include". */
export async function feedItems(today: string): Promise<{ items: Item[]; recurring: any[] }> {
  const items = (await itemsBetween(addDays(today, -30), addDays(today, 180))).filter((i) => i.kind === 'event' && (i.status === 'Approved' || i.status === 'Posted'));
  const recurring = await (await getDb()).all<any>("SELECT * FROM recurring WHERE active = 'Active' AND always_include = 1 AND repeats IN ('Weekly', 'Biweekly', 'Monthly')");
  return { items, recurring };
}

// ---------- iCalendar ----------

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (line: string) => { const out: string[] = []; let s = line; while (Buffer.byteLength(s) > 74) { let n = 74; while (Buffer.byteLength(s.slice(0, n)) > 74) n--; out.push(s.slice(0, n)); s = ' ' + s.slice(n); } out.push(s); return out.join('\r\n'); };
const stamp = (date: string, hm: string) => `${date.replace(/-/g, '')}T${(hm || '00:00').replace(':', '')}00`;
const nowStamp = () => new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

const VTIMEZONE = [
  'BEGIN:VTIMEZONE', 'TZID:America/New_York',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'TZNAME:EDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'TZNAME:EST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
  'END:VTIMEZONE',
];

function describe(it: Item): string {
  return [costLine(it, 'en').text, detailLine(it, 'en'), it.organizers ? `Hosted by ${it.organizers}` : '', iconString(it) ? `Access: ${iconString(it)} (check with organizers)` : '', it.link]
    .filter(Boolean).join('\n');
}

function endOf(it: { date: string; start: string; end: string }) {
  if (!it.start) return null;
  if (it.end) return { date: it.end < it.start ? addDays(it.date, 1) : it.date, hm: it.end };
  const [h, m] = it.start.split(':').map(Number);
  const t = h * 60 + m + 120;
  return { date: t >= 1440 ? addDays(it.date, 1) : it.date, hm: `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` };
}

function vevent(uid: string, it: Item, rrule?: string): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${nowStamp()}`];
  const e = endOf(it);
  if (it.start && e) lines.push(`DTSTART;TZID=America/New_York:${stamp(it.date, it.start)}`, `DTEND;TZID=America/New_York:${stamp(e.date, e.hm)}`);
  else lines.push(`DTSTART;VALUE=DATE:${it.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(it.date, 1).replace(/-/g, '')}`);
  if (rrule) lines.push(`RRULE:${rrule}`);
  lines.push(`SUMMARY:${esc(it.title)}`, `LOCATION:${esc([locationLine(it, 'en'), it.venue?.address].filter(Boolean).join(', '))}`, `DESCRIPTION:${esc(describe(it))}`);
  if (it.link) lines.push(`URL:${esc(it.link)}`);
  lines.push('END:VEVENT');
  return lines;
}

const BYDAY: Record<string, string> = { Monday: 'MO', Tuesday: 'TU', Wednesday: 'WE', Thursday: 'TH', Friday: 'FR', Saturday: 'SA', Sunday: 'SU' };
export function rruleFor(r: any): string | null {
  const d = BYDAY[r.day];
  if (!d) return null;
  if (r.repeats === 'Weekly') return `FREQ=WEEKLY;BYDAY=${d}`;
  if (r.repeats === 'Biweekly') return r.anchor_date ? `FREQ=WEEKLY;INTERVAL=2;BYDAY=${d}` : null;
  if (r.repeats === 'Monthly') {
    const w = String(r.weeks).toLowerCase();
    const parts = [...(w.match(/[1-5](?=st|nd|rd|th)/g) ?? []).map((n) => `${n}${d}`), ...(/last/.test(w) ? [`-1${d}`] : [])];
    return parts.length ? `FREQ=MONTHLY;BYDAY=${parts.join(',')}` : null;
  }
  return null;
}

export async function ics(name: string, items: Item[], recurring: any[] = [], firstDates: Record<string, string> = {}): Promise<string> {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DC Trans Expansive//DC Trans Guide//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name)}`, 'X-WR-TIMEZONE:America/New_York', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', ...VTIMEZONE];
  for (const it of items) lines.push(...vevent(`${it.key}@dctransguide`, it));
  if (recurring.length) {
    const venues = await venueMap();
    const { recurringItem, occurrences } = await import('./items.js');
    for (const r of recurring) {
      const rule = rruleFor(r);
      if (!rule) continue;
      const today = firstDates.today ?? new Date().toISOString().slice(0, 10);
      const first = r.anchor_date && r.repeats === 'Biweekly' ? r.anchor_date : occurrences(r, today, addDays(today, 62))[0];
      if (!first) continue;
      lines.push(...vevent(`${r.id}@dctransguide`, recurringItem(r, first, venues), rule));
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** "Add to Google Calendar" link for one item. */
export function googleLink(it: Item): string {
  const e = endOf(it);
  const dates = it.start && e ? `${stamp(it.date, it.start)}/${stamp(e.date, e.hm)}` : `${it.date.replace(/-/g, '')}/${addDays(it.date, 1).replace(/-/g, '')}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: it.title, dates, ctz: 'America/New_York', details: describe(it), location: [locationLine(it, 'en'), it.venue?.address].filter(Boolean).join(', ') });
  return `https://calendar.google.com/calendar/render?${q}`;
}

// ---------- CSV ----------

/** Cells that start with = + - @ get a leading apostrophe so spreadsheets don't run them as formulas. */
export const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const csv = (header: string[], rows: unknown[][]) => '\ufeff' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export function itemsCsv(items: Item[]): string {
  return csv(['Date', 'Start', 'End', 'Title', 'Location', 'Address', 'Cost', 'Details', 'Hosted by', 'Access', 'Link'],
    items.map((i) => [i.date, clock(i.start), clock(i.end), i.title, locationLine(i, 'en'), i.venue?.address ?? '', costLine(i, 'en').text, detailLine(i, 'en'), i.organizers, iconString(i), i.link]));
}
