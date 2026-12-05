// The weekly roundup: pick a week (Thursday to Wednesday), tick events, check them against DCTE's
// Round-Up Tips & Tricks, see the mix, then build the slide package.

import { getDb, audit, type Actor } from '../db/store.js';
import { addDays, weekDays, weekStartOf, showsWheelchair, isVirtual, type Item, type Lang } from './format.js';
import { itemsBetween, itemsByKey } from './items.js';

export const PER_SLIDE = 4;
export const TARGET_SLIDES_PER_DAY = 1.5;
export const IG_MAX = 20;

export interface Settings {
  theme: string; background: string | null; overlay: number; lang: Lang; hideEmpty: boolean; handle: string;
  font: 'bubbly' | 'serif'; cover: boolean; key: boolean; cta: boolean; stories: boolean; coverNote: string;
}
export const DEFAULTS: Settings = {
  theme: 'tide', background: null, overlay: 0.55, lang: 'en', hideEmpty: false, handle: '@dctransexpansive',
  font: 'bubbly', cover: true, key: true, cta: true, stories: true, coverNote: '',
};

export interface Roundup { id: number; week_start: string; settings: Settings; posted_at: string | null; updated_at: string }
export interface Picked { item: Item; note: string; sort: number }

export async function getRoundup(weekStart: string): Promise<Roundup> {
  const ws = weekStartOf(weekStart);
  const db = await getDb();
  let r = await db.get<any>('SELECT * FROM roundups WHERE week_start = ?', ws);
  if (!r) {
    await db.run('INSERT INTO roundups (week_start, settings) VALUES (?, ?)', ws, JSON.stringify(DEFAULTS));
    r = await db.get<any>('SELECT * FROM roundups WHERE week_start = ?', ws);
  }
  return { ...r, settings: { ...DEFAULTS, ...JSON.parse(r.settings || '{}') } };
}

export async function saveSettings(id: number, patch: Partial<Settings>, by: Actor) {
  const db = await getDb();
  const r = await db.get<any>('SELECT * FROM roundups WHERE id = ?', id);
  if (!r) throw new Error('Roundup not found.');
  const cur = { ...DEFAULTS, ...JSON.parse(r.settings || '{}') };
  const next: Settings = { ...cur };
  if (patch.theme && THEME_KEYS.includes(patch.theme)) next.theme = patch.theme;
  if (patch.background !== undefined) next.background = patch.background && /^[A-Za-z0-9_-]{10,40}$/.test(patch.background) ? patch.background : null;
  if (patch.overlay != null) next.overlay = Math.min(0.85, Math.max(0.2, Number(patch.overlay) || DEFAULTS.overlay));
  if (patch.lang === 'en' || patch.lang === 'es') next.lang = patch.lang;
  if (patch.font === 'bubbly' || patch.font === 'serif') next.font = patch.font;
  for (const k of ['hideEmpty', 'cover', 'key', 'cta', 'stories'] as const) if (patch[k] != null) next[k] = !!patch[k];
  if (patch.handle != null) next.handle = String(patch.handle).trim().slice(0, 40);
  if (patch.coverNote != null) next.coverNote = String(patch.coverNote).trim().slice(0, 120);
  await db.run("UPDATE roundups SET settings = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?", JSON.stringify(next), by, id);
  return next;
}

export const THEME_KEYS = ['tide', 'plum', 'sand', 'ink', 'photo'];

/** Everything in the week, with what's already ticked. */
export async function candidates(r: Roundup) {
  const to = addDays(r.week_start, 6);
  const all = await itemsBetween(r.week_start, to);
  const rows = await (await getDb()).all<{ item_key: string; note: string; sort: number }>('SELECT item_key, note, sort FROM roundup_items WHERE roundup_id = ?', r.id);
  const picked = new Map(rows.map((x) => [x.item_key, x]));
  return { all, picked };
}

export async function setPicked(roundupId: number, key: string, on: boolean, by: Actor) {
  const db = await getDb();
  if (!/^(E-\d+|R-\d+@\d{4}-\d{2}-\d{2})$/.test(key)) throw new Error('Unknown item.');
  if (on) await db.run('INSERT INTO roundup_items (roundup_id, item_key, sort) VALUES (?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM roundup_items WHERE roundup_id = ?)) ON CONFLICT DO NOTHING', roundupId, key, roundupId);
  else await db.run('DELETE FROM roundup_items WHERE roundup_id = ? AND item_key = ?', roundupId, key);
  await db.run("UPDATE roundups SET updated_by = ?, updated_at = datetime('now') WHERE id = ?", by, roundupId);
}

export async function setNote(roundupId: number, key: string, note: string) {
  await (await getDb()).run('UPDATE roundup_items SET note = ? WHERE roundup_id = ? AND item_key = ?', note.trim().slice(0, 160), roundupId, key);
}

/** Within a day, events go by start time unless someone moved them (sort). */
export async function setOrder(roundupId: number, keys: string[]) {
  const db = await getDb();
  await db.tx(async () => { for (let i = 0; i < keys.length; i++) await db.run('UPDATE roundup_items SET sort = ? WHERE roundup_id = ? AND item_key = ?', i + 1, roundupId, keys[i]); });
}

export async function pickedItems(r: Roundup): Promise<Picked[]> {
  const rows = await (await getDb()).all<{ item_key: string; note: string; sort: number }>('SELECT * FROM roundup_items WHERE roundup_id = ? ORDER BY sort', r.id);
  const items = await itemsByKey(rows.map((x) => x.item_key));
  const byKey = new Map(items.map((i) => [i.key, i]));
  const to = addDays(r.week_start, 6);
  return rows.filter((x) => byKey.has(x.item_key)).map((x) => ({ item: byKey.get(x.item_key)!, note: x.note, sort: x.sort }))
    .filter((p) => p.item.date >= r.week_start && p.item.date <= to)
    .sort((a, b) => a.item.date.localeCompare(b.item.date) || (a.item.start || '99').localeCompare(b.item.start || '99') || a.sort - b.sort);
}

/** Picked items by day, split four to a slide. A day with nothing picked comes out as an empty slide (unless hidden). */
export function paginate(r: Roundup, picked: Picked[]) {
  const days = weekDays(r.week_start).map((date) => {
    const its = picked.filter((p) => p.item.date === date);
    const pages: Picked[][] = [];
    for (let i = 0; i < its.length; i += PER_SLIDE) pages.push(its.slice(i, i + PER_SLIDE));
    if (!pages.length && !r.settings.hideEmpty) pages.push([]);
    return { date, pages };
  });
  return days;
}

export interface Check { level: 'stop' | 'warn' | 'tip'; key?: string; text: string }

/** DCTE's own rules, checked. "stop" items block the final export (drafts still work). */
export function checks(r: Roundup, picked: Picked[]): Check[] {
  const out: Check[] = [];
  for (const { item: it } of picked) {
    const name = `"${it.title}"`;
    if (it.kind === 'recurring' && !it.always_include && !it.trans_centered) out.push({ level: 'warn', key: it.key, text: `${name} is a regular event without a ★. DCTE's guidelines say to leave regular events out unless they're trans-centered.` });
    if (/book club/i.test(it.title)) out.push({ level: 'warn', key: it.key, text: `${name} looks like a book club. DCTE's guidelines say to leave those out: there isn't enough time between the post and the meeting.` });
    if (/orientation required|members only|membership required|must have attended/i.test(`${it.details} ${it.notes} ${it.cost_line}`)) out.push({ level: 'warn', key: it.key, text: `${name} may require a membership or an earlier session. DCTE's guidelines say to leave those out.` });
    if (!it.start && !it.time_note) out.push({ level: 'stop', key: it.key, text: `${name} has no start time.` });
    if (!it.venue && !it.location_text) out.push({ level: 'stop', key: it.key, text: `${name} has no location.` });
    if (!it.organizers) out.push({ level: 'warn', key: it.key, text: `${name} has no organizer. Every event on a slide says who's hosting.` });
    if (it.venue?.never_accessible && it.wheelchair === 'Yes') out.push({ level: 'stop', key: it.key, text: `${name} is marked ♿ but ${it.venue.name} is locked to "never mark accessible".` });
    if (!isVirtual(it) && !it.wheelchair && it.venue && !it.venue.never_accessible) {
      if (it.venue.wheelchair === 'Partial') out.push({ level: 'warn', key: it.key, text: `${it.venue.name} is only partly accessible (${it.venue.access_notes || 'see venue notes'}). Which floor is ${name} on? Mark ♿ Yes, No, or 🧡.` });
      if (it.venue.wheelchair === 'Unknown') out.push({ level: 'warn', key: it.key, text: `Nobody has checked wheelchair access at ${it.venue.name}. Call them, ask the Signal chat, or mark 🧡.` });
    }
    if (!it.venue && !isVirtual(it) && !it.wheelchair && !it.check_org) out.push({ level: 'tip', key: it.key, text: `${name}: the location isn't a saved venue, so accessibility won't fill in. Add the venue, or set ♿ or 🧡 on the event.` });
    if (/proceeds|donated|% of|percent of/i.test(it.details)) out.push({ level: 'tip', key: it.key, text: `${name}: keep fundraiser wording simple: "Benefits [who it's for]".` });
    if (it.kind === 'event' && !it.verified) out.push({ level: 'stop', key: it.key, text: `${name} isn't verified yet (date, time, host and accessibility confirmed).` });
  }
  const pages = paginate(r, picked);
  const daySlides = pages.reduce((n, d) => n + d.pages.length, 0);
  const total = daySlides + (r.settings.cover ? 1 : 0) + (r.settings.key ? 1 : 0) + (r.settings.cta ? 1 : 0);
  if (total > IG_MAX) out.push({ level: 'stop', text: `${total} slides. Instagram carousels hold ${IG_MAX}. Trim events or turn off a fixed slide.` });
  for (const d of pages) if (d.pages.length >= 3) out.push({ level: 'tip', text: `${d.date}: ${d.pages.length} slides for one day. DCTE aims for about ${TARGET_SLIDES_PER_DAY} slides a day on average.` });
  return out;
}

/** The mix meter: DCTE's priority list, counted. */
export function mix(r: Roundup, picked: Picked[]) {
  const its = picked.map((p) => p.item);
  const has = (t: string) => (it: Item) => it.priority.toLowerCase().includes(t.toLowerCase());
  const pages = paginate(r, picked);
  const daySlides = pages.reduce((n, d) => n + d.pages.length, 0);
  const daysWith = pages.filter((d) => d.pages.some((p) => p.length)).length;
  const orgs = new Set(its.flatMap((i) => i.organizers.split(/,|&| and /).map((s) => s.trim().toLowerCase()).filter(Boolean)));
  const venues = new Set(its.map((i) => i.venue_id || i.location_text.toLowerCase()).filter(Boolean));
  const busiestVenue = [...its.reduce((m, i) => { const v = i.venue?.name || i.location_text; if (v) m.set(v, (m.get(v) ?? 0) + 1); return m; }, new Map<string, number>())].sort((a, b) => b[1] - a[1])[0];
  return {
    total: its.length,
    rows: [
      { label: 'Trans-centered 💗', n: its.filter((i) => i.trans_centered || has('trans-led')(i)).length, priority: 1 },
      { label: 'BIPOC-centered', n: its.filter(has('bipoc')).length, priority: 2 },
      { label: 'Fundraisers', n: its.filter((i) => has('fundraiser')(i) || !!i.benefits).length, priority: 3 },
      { label: 'Masked 😷', n: its.filter((i) => i.masked || has('masked')(i)).length, priority: 4 },
      { label: 'Community-centered', n: its.filter(has('community')).length, priority: 5 },
      { label: 'Wheelchair accessible ♿', n: its.filter(showsWheelchair).length, priority: 0 },
      { label: 'Free', n: its.filter((i) => i.cost_type === 'Free' || /^free/i.test(i.cost_line)).length, priority: 0 },
      { label: 'Virtual 💻', n: its.filter(isVirtual).length, priority: 0 },
    ],
    organizers: orgs.size, venues: venues.size, busiestVenue: busiestVenue ? `${busiestVenue[0]} (${busiestVenue[1]})` : '',
    daySlides, avgPerDay: daysWith ? Math.round((daySlides / 7) * 10) / 10 : 0,
    totalSlides: daySlides + (r.settings.cover ? 1 : 0) + (r.settings.key ? 1 : 0) + (r.settings.cta ? 1 : 0),
    perDay: pages.map((d) => ({ date: d.date, events: d.pages.reduce((n, p) => n + p.length, 0), slides: d.pages.length })),
  };
}

/** After posting: every one-off event in the roundup becomes Posted, so nothing gets posted twice. */
export async function markPosted(r: Roundup, by: Actor): Promise<number> {
  const db = await getDb();
  const picked = await pickedItems(r);
  const ids = picked.filter((p) => p.item.kind === 'event').map((p) => p.item.source_id);
  for (const id of ids) await db.run("UPDATE events SET status = 'Posted', updated_by = ?, updated_at = datetime('now') WHERE id = ?", by, id);
  await db.run("UPDATE roundups SET posted_at = datetime('now') WHERE id = ?", r.id);
  await audit(by, `roundup:${r.week_start}`, 'roundup.posted', { events: ids.length });
  return ids.length;
}
