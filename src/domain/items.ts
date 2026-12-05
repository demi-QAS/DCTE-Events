// Turns events and recurring rules into dated items for a range: the calendar, the roundup and share links
// all read from here, so a recurring event shows up the same way everywhere.

import { getDb } from '../db/store.js';
import { addDays, dow, parseDay, type Item, type Venue } from './format.js';

const DAY_INDEX: Record<string, number> = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };

export interface RecurringRow { id: string; repeats: string; weeks: string; day: string; anchor_date: string; active: string; [k: string]: any }

/** Which of the given weeks-of-month a date falls in: 1–5, and whether it's the last one. */
function weekOfMonth(iso: string) {
  const d = parseDay(iso);
  const n = Math.ceil(d.getUTCDate() / 7);
  const nextSame = parseDay(addDays(iso, 7));
  return { n, last: nextSame.getUTCMonth() !== d.getUTCMonth() };
}

/** Dates in [from, to] when this rule happens. "Varies" and inactive rules never place themselves. */
export function occurrences(r: RecurringRow, from: string, to: string): string[] {
  if (r.active !== 'Active') return [];
  const target = DAY_INDEX[r.day];
  if (target == null) return [];
  const out: string[] = [];
  let d = addDays(from, (target - dow(from) + 7) % 7);
  const weeks = String(r.weeks || '').toLowerCase();
  const wanted = new Set((weeks.match(/[1-5](?=st|nd|rd|th)/g) ?? []).map(Number));
  const wantLast = /last/.test(weeks);
  for (; d <= to; d = addDays(d, 7)) {
    if (r.repeats === 'Weekly') out.push(d);
    else if (r.repeats === 'Biweekly') {
      if (!r.anchor_date) continue;
      const diff = Math.round((parseDay(d).getTime() - parseDay(r.anchor_date).getTime()) / 86400_000);
      if (diff % 14 === 0) out.push(d);
    } else if (r.repeats === 'Monthly') {
      const w = weekOfMonth(d);
      if (wanted.has(w.n) || (wantLast && w.last)) out.push(d);
    }
  }
  return out;
}

export async function venueMap(): Promise<Map<string, Venue>> {
  const rows = await (await getDb()).all<Venue>('SELECT * FROM venues');
  return new Map(rows.map((v) => [v.id, v]));
}

const base = (row: any, venues: Map<string, Venue>) => ({
  end_date: '', start: row.start ?? '', end: row.end ?? '', time_note: row.time_note ?? '', title: row.title, subtitle: row.subtitle ?? '',
  venue_id: row.venue_id ?? '', venue: venues.get(row.venue_id) ?? null, location_text: row.location_text ?? '', organizers: row.organizers ?? '',
  cost_type: row.cost_type ?? '', cost_min: row.cost_min ?? null, cost_max: row.cost_max ?? null, registration: row.registration ?? '',
  cost_line: row.cost_line ?? '', benefits: row.benefits ?? '', details: row.details ?? '', trans_centered: row.trans_centered ?? 0,
  wheelchair: row.wheelchair ?? '', asl: row.asl ?? 0, masked: row.masked ?? 0, virtual: row.virtual ?? 0, check_org: row.check_org ?? 0,
  priority: row.priority ?? '', link: row.link ?? '', notes: row.notes ?? '', access_notes: row.access_notes ?? '',
});

export const eventItem = (e: any, venues: Map<string, Venue>): Item => ({
  ...base(e, venues), key: e.id, kind: 'event', source_id: e.id, date: e.date, end_date: e.end_date ?? '', status: e.status, verified: e.verified,
  always_include: 0, category: '',
});

export const recurringItem = (r: any, date: string, venues: Map<string, Venue>): Item => ({
  ...base(r, venues), key: `${r.id}@${date}`, kind: 'recurring', source_id: r.id, date, status: r.always_include ? 'Approved' : 'Found',
  verified: 0, always_include: r.always_include, category: r.category ?? '',
});

/** Everything happening between two dates, one-offs and recurring, sorted by date and time. */
export async function itemsBetween(from: string, to: string, opts: { includeSkipped?: boolean } = {}): Promise<Item[]> {
  const db = await getDb();
  const venues = await venueMap();
  const evs = await db.all<any>(`SELECT * FROM events WHERE ((date BETWEEN ? AND ?) OR (end_date != '' AND date < ? AND end_date >= ?))${opts.includeSkipped ? '' : " AND status != 'Skipped'"}`, from, to, from, from);
  const recs = await db.all<RecurringRow>("SELECT * FROM recurring WHERE active = 'Active'");
  const items = evs.map((e) => eventItem(e, venues));
  for (const r of recs) for (const d of occurrences(r, from, to)) items.push(recurringItem(r, d, venues));
  return items.sort((a, b) => (a.date + (a.start || '99')).localeCompare(b.date + (b.start || '99')) || a.title.localeCompare(b.title));
}

/** Resolves item keys (E-00012, R-004@2026-07-14) back to items. Unknown keys are skipped. */
export async function itemsByKey(keys: string[]): Promise<Item[]> {
  const db = await getDb();
  const venues = await venueMap();
  const out: Item[] = [];
  for (const k of keys) {
    const m = k.match(/^(R-\d+)@(\d{4}-\d{2}-\d{2})$/);
    if (m) {
      const r = await db.get<any>('SELECT * FROM recurring WHERE id = ?', m[1]);
      if (r) out.push(recurringItem(r, m[2], venues));
    } else {
      const e = await db.get<any>('SELECT * FROM events WHERE id = ?', k);
      if (e) out.push(eventItem(e, venues));
    }
  }
  return out;
}
