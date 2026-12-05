// Loads the standardized workbook's data (seed.json from the Phase 1 build) into the database.
//   npm run import -- seed.json            adds rows whose IDs aren't there yet
//   npm run import -- seed.json --replace  wipes events, recurring, venues, organizers and review first
import { readFileSync } from 'node:fs';
import { getDb, audit } from '../db/store.js';

const [file, flag] = process.argv.slice(2);
if (!file) { console.error('Usage: npm run import -- seed.json [--replace]'); process.exit(1); }
const seed = JSON.parse(readFileSync(file, 'utf8'));
const db = await getDb();
const yes = (v: unknown) => (/^(yes|1|true|x)$/i.test(String(v ?? '').trim()) ? 1 : 0);
const num = (v: unknown) => (v === '' || v == null ? null : Number(v));
const s = (v: unknown) => (v == null ? '' : String(v));

await db.tx(async () => {
  if (flag === '--replace') for (const t of ['roundup_items', 'events', 'recurring', 'venues', 'organizers', 'review']) await db.run(`DELETE FROM ${t}`);
  let n = { venues: 0, events: 0, recurring: 0, organizers: 0, review: 0 };
  for (const v of seed.venues) {
    const r = await db.run(`INSERT OR IGNORE INTO venues (id, name, address, lat, lng, wheelchair, never_accessible, asl, access_notes, access_source, access_checked, metro, instagram, source, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, v.id, v.name, s(v.address), num(v.lat), num(v.lng), v.wheelchair || 'Unknown', yes(v.never_accessible), yes(v.asl),
      s(v.access_notes), s(v.access_source), s(v.access_checked), s(v.metro), s(v.instagram), s(v.source), s(v.notes));
    n.venues += r.changes;
  }
  for (const e of seed.events) {
    const r = await db.run(`INSERT OR IGNORE INTO events (id, date, end_date, start, end, time_note, title, subtitle, venue_id, location_text, organizers, cost_type, cost_min, cost_max,
      registration, cost_line, benefits, details, trans_centered, wheelchair, asl, masked, virtual, check_org, priority, link, status, verified, source, access_notes, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      e.id, s(e.date), s(e.end_date), s(e.start), s(e.end), s(e.time_note), e.title, s(e.subtitle), s(e.venue_id), s(e.location_text), s(e.organizers), s(e.cost_type),
      num(e.cost_min), num(e.cost_max), s(e.registration), s(e.cost_line), s(e.benefits), s(e.details), yes(e.trans_centered),
      ['Yes', 'Partial', 'No'].includes(e.wheelchair) ? e.wheelchair : '', yes(e.asl), yes(e.masked), yes(e.virtual), yes(e.check_organizers), s(e.priority), s(e.link),
      e.status || 'Found', yes(e.verified), s(e.source), s(e.access_notes), s(e.notes));
    n.events += r.changes;
  }
  for (const x of seed.recurring) {
    const repeats = ['Weekly', 'Biweekly', 'Monthly', 'Varies'].includes(x.repeats) ? x.repeats : 'Varies';
    const r = await db.run(`INSERT OR IGNORE INTO recurring (id, title, category, repeats, weeks, day, start, end, time_note, venue_id, location_text, organizers, cost_line, cost_type, cost_min, cost_max,
      registration, trans_centered, wheelchair, asl, masked, virtual, check_org, always_include, active, link, access_notes, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      x.id, x.title, s(x.category), repeats, s(x.weeks), s(x.day), s(x.start), s(x.end), s(x.time_note), s(x.venue_id), s(x.location_text), s(x.organizers), s(x.cost_line),
      s(x.cost_type), num(x.cost_min), num(x.cost_max), s(x.registration), yes(x.trans_centered), ['Yes', 'Partial', 'No'].includes(x.wheelchair) ? x.wheelchair : '',
      yes(x.asl), yes(x.masked), yes(x.virtual), yes(x.check_organizers), yes(x.always_include), x.active || 'Active', s(x.link), s(x.access_notes), s(x.notes));
    n.recurring += r.changes;
  }
  for (const o of seed.organizers) {
    const r = await db.run('INSERT OR IGNORE INTO organizers (id, name, link, instagram, kind, vetted, check_day, notes) VALUES (?,?,?,?,?,?,?,?)',
      o.id, o.name, s(o.link), s(o.instagram), s(o.kind), yes(o.vetted), s(o.check_day), s(o.notes));
    n.organizers += r.changes;
  }
  if (flag === '--replace' || !(await db.get('SELECT 1 FROM review LIMIT 1'))) {
    for (const [area, item, problem, suggestion] of seed.review) { await db.run('INSERT INTO review (area, item, problem, suggestion) VALUES (?,?,?,?)', area, item, problem, suggestion); n.review++; }
  }
  await audit('system', null, 'import', n);
  console.log('Imported:', n);
});
