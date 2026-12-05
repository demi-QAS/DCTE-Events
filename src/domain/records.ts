// Events, recurring events, venues and organizers: one validated, audited way to read and write each.
// Field lists mirror the standardized workbook, so CSV in = CSV out.

import { getDb, audit, type Actor } from '../db/store.js';

export class RecordError extends Error {}

type Kind = 'text' | 'long' | 'title' | 'date' | 'time' | 'num' | 'bool' | 'url' | 'venue' | 'tags' | { enum: string[] };

export const COST_TYPES = ['Free', 'Fixed', 'Range', 'PWYC', 'Sliding', 'Donation'];
export const REGISTRATION = ['None', 'Register', 'RSVP', 'RSVP for location', 'Tickets', 'At the door'];
export const STATUSES = ['Found', 'Approved', 'Posted', 'Skipped'];
export const WHEEL_EVENT = ['Yes', 'Partial', 'No'];
export const WHEEL_VENUE = ['Yes', 'Partial', 'No', 'Unknown'];
export const PRIORITIES = ['Trans-led', 'BIPOC-centered', 'Fundraiser', 'Masked', 'Community-centered'];
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const REPEATS = ['Weekly', 'Biweekly', 'Monthly', 'Varies'];
export const ACTIVE = ['Active', 'Hiatus', 'Ended'];

const SHARED: Record<string, Kind> = {
  start: 'time', end: 'time', time_note: 'text', title: 'title', venue_id: 'venue', location_text: 'text', organizers: 'text',
  cost_type: { enum: COST_TYPES }, cost_min: 'num', cost_max: 'num', registration: { enum: REGISTRATION }, cost_line: 'text',
  benefits: 'text', details: 'text', trans_centered: 'bool', wheelchair: { enum: WHEEL_EVENT }, asl: 'bool', masked: 'bool',
  virtual: 'bool', check_org: 'bool', priority: 'tags', link: 'url', access_notes: 'long', notes: 'long',
};

export const TABLES = {
  events: {
    prefix: 'E-', pad: 5,
    fields: { date: 'date', end_date: 'date', subtitle: 'text', status: { enum: STATUSES }, verified: 'bool', source: 'text', ...SHARED } as Record<string, Kind>,
  },
  recurring: {
    prefix: 'R-', pad: 3,
    fields: { ...SHARED, category: 'text', repeats: { enum: REPEATS }, weeks: 'text', day: { enum: DAYS }, anchor_date: 'date', always_include: 'bool', active: { enum: ACTIVE } } as Record<string, Kind>,
  },
  venues: {
    prefix: '', pad: 0,
    fields: { name: 'title', address: 'text', lat: 'num', lng: 'num', wheelchair: { enum: WHEEL_VENUE }, never_accessible: 'bool', asl: 'bool', access_notes: 'long', access_source: 'text', access_checked: 'date', metro: 'text', instagram: 'url', notes: 'long', source: 'text' } as Record<string, Kind>,
  },
  organizers: {
    prefix: 'O-', pad: 3,
    fields: { name: 'title', link: 'url', instagram: 'url', kind: 'text', vetted: 'bool', check_day: 'text', notes: 'long' } as Record<string, Kind>,
  },
} as const;
export type Table = keyof typeof TABLES;

const yes = (v: unknown) => v === true || v === 1 || /^(1|yes|y|true|x|✓)$/i.test(String(v ?? '').trim());

/** Normalizes one value for a field, or throws a plain-language error. */
export async function clean(table: Table, field: string, raw: unknown): Promise<string | number | null> {
  const kind = TABLES[table].fields[field];
  if (!kind) throw new RecordError(`Unknown field: ${field}`);
  const s = raw == null ? '' : String(raw).trim();
  if (typeof kind === 'object') {
    if (!s) return '';
    const hit = kind.enum.find((o) => o.toLowerCase() === s.toLowerCase());
    if (!hit) throw new RecordError(`${field.replace('_', ' ')} must be one of: ${kind.enum.join(', ')}.`);
    return hit;
  }
  switch (kind) {
    case 'title':
      if (!s) throw new RecordError('The title (or name) can\'t be blank.');
      return s.slice(0, 300);
    case 'text': return s.slice(0, 400);
    case 'long': return s.slice(0, 4000);
    case 'tags': return s.split(',').map((x) => x.trim()).filter(Boolean).join(', ').slice(0, 200);
    case 'bool': return yes(raw) ? 1 : 0;
    case 'num': {
      if (!s) return null;
      const n = Number(s.replace(/[$,]/g, ''));
      if (!Number.isFinite(n)) throw new RecordError(`${field.replace('_', ' ')} must be a number.`);
      return n;
    }
    case 'date': {
      if (!s) return '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z'))) throw new RecordError('Dates look like 2026-07-14.');
      return s;
    }
    case 'time': {
      if (!s) return '';
      const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
      if (!m) throw new RecordError('Times look like 19:00 or 7:00 PM.');
      let h = Number(m[1]);
      const mi = Number(m[2]);
      if (m[3]?.toLowerCase() === 'pm' && h < 12) h += 12;
      if (m[3]?.toLowerCase() === 'am' && h === 12) h = 0;
      if (h > 23 || mi > 59) throw new RecordError('That time doesn\'t exist.');
      return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    }
    case 'url': {
      if (!s) return '';
      if (!/^https?:\/\/[^\s<>"]+$/i.test(s)) throw new RecordError('Links start with https://');
      return s.slice(0, 600);
    }
    case 'venue': {
      if (!s) return '';
      if (!(await (await getDb()).get('SELECT 1 FROM venues WHERE id = ?', s))) throw new RecordError('Pick a venue from the list (or add it first).');
      return s;
    }
  }
}

export async function getRecord<T = Record<string, any>>(table: Table, id: string): Promise<T | undefined> {
  return (await getDb()).get<T>(`SELECT * FROM ${table} WHERE id = ?`, id);
}

export async function listRecords<T = Record<string, any>>(table: Table, where = '', ...params: (string | number)[]): Promise<T[]> {
  const order = table === 'events' ? 'date, start, title' : table === 'recurring' ? 'title COLLATE NOCASE' : 'name COLLATE NOCASE';
  return (await getDb()).all<T>(`SELECT * FROM ${table} ${where ? `WHERE ${where}` : ''} ORDER BY ${order}`, ...params);
}

const slug = (s: string) => s.toLowerCase().replace(/&/g, 'and').normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'venue';

async function nextId(table: Table, name?: string): Promise<string> {
  const db = await getDb();
  const t = TABLES[table];
  if (table === 'venues') {
    let id = slug(name ?? 'venue'), n = 2;
    while (await db.get('SELECT 1 FROM venues WHERE id = ?', id)) id = `${slug(name ?? 'venue')}-${n++}`;
    return id;
  }
  const r = await db.get<{ n: number | null }>(`SELECT MAX(CAST(SUBSTR(id, ${t.prefix.length + 1}) AS INTEGER)) AS n FROM ${table}`);
  return `${t.prefix}${String((r?.n ?? 0) + 1).padStart(t.pad, '0')}`;
}

export async function createRecord(table: Table, data: Record<string, unknown>, by: Actor): Promise<string> {
  const fields = TABLES[table].fields;
  const cols: string[] = [], vals: (string | number | null)[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (!(k in fields) || v === undefined) continue;
    cols.push(k);
    vals.push(await clean(table, k, v));
  }
  const titleField = table === 'venues' || table === 'organizers' ? 'name' : 'title';
  if (!cols.includes(titleField)) throw new RecordError(`Give it a ${titleField}.`);
  const id = await nextId(table, String(data.name ?? ''));
  const extra = table === 'events' ? ['created_by', 'updated_by'] : table === 'recurring' ? ['updated_by'] : [];
  await (await getDb()).run(`INSERT INTO ${table} (id, ${[...cols, ...extra].join(', ')}) VALUES (?, ${[...cols, ...extra].map(() => '?').join(', ')})`, id, ...vals, ...extra.map(() => by));
  await audit(by, id, `${table}.create`, null);
  return id;
}

/** Updates some fields; returns the changes made (field → [before, after]). */
export async function updateRecord(table: Table, id: string, patch: Record<string, unknown>, by: Actor): Promise<Record<string, [unknown, unknown]>> {
  const before = await getRecord(table, id);
  if (!before) throw new RecordError('Not found. It may have been deleted.');
  const changes: Record<string, [unknown, unknown]> = {};
  const sets: string[] = [], vals: (string | number | null)[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in TABLES[table].fields)) continue;
    const nv = await clean(table, k, v);
    if ((before[k] ?? '') === (nv ?? '')) continue;
    changes[k] = [before[k], nv];
    sets.push(`${k} = ?`);
    vals.push(nv);
  }
  if (!sets.length) return changes;
  const stamp = table === 'events' || table === 'recurring' ? ", updated_by = ?, updated_at = datetime('now')" : table === 'venues' ? ", updated_at = datetime('now')" : '';
  await (await getDb()).run(`UPDATE ${table} SET ${sets.join(', ')}${stamp} WHERE id = ?`, ...vals, ...(stamp.includes('updated_by') ? [by] : []), id);
  await audit(by, id, `${table}.update`, changes);
  return changes;
}

export async function deleteRecord(table: Table, id: string, by: Actor) {
  const db = await getDb();
  const before = await getRecord(table, id);
  if (!before) return;
  if (table === 'venues') {
    const used = await db.get<{ n: number }>("SELECT (SELECT COUNT(*) FROM events WHERE venue_id = ?) + (SELECT COUNT(*) FROM recurring WHERE venue_id = ?) AS n", id, id);
    if (used && used.n > 0) throw new RecordError(`${used.n} events use this venue. Move them first.`);
  }
  await db.run(`DELETE FROM ${table} WHERE id = ?`, id);
  await audit(by, id, `${table}.delete`, before);
}

export async function historyOf(id: string) {
  return (await getDb()).all<{ at: string; actor: string; action: string; detail: string | null; name: string | null }>(
    "SELECT a.at, a.actor, a.action, a.detail, u.name FROM audit_log a LEFT JOIN users u ON a.actor = 'user:' || u.id WHERE a.entity = ? ORDER BY a.id DESC LIMIT 50", id);
}
