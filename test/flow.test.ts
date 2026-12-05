// End to end on a throwaway database: npm test
process.env.GUIDE_DATA_DIR = ':memory:';
process.env.GUIDE_PUBLIC_URL = 'http://test.local';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDb } from '../src/db/store.js';
import { app } from '../src/web/app.js';
import { hashPassword } from '../src/web/auth.js';
import { createMember, issueLink } from '../src/domain/members.js';
import { createRecord, updateRecord, RecordError } from '../src/domain/records.js';
import { occurrences, itemsBetween } from '../src/domain/items.js';
import { timeLine, generatedCost, weekStartOf, upcomingWeek, dayHeader, weekRange, titleLines, showsWheelchair, iconString } from '../src/domain/format.js';
import { getRoundup, setPicked, pickedItems, checks, mix, paginate, markPosted } from '../src/domain/roundups.js';
import { createShare, openShare, ics, rruleFor, csvCell } from '../src/domain/shares.js';
import { renderSlide, FEED, STORY } from '../src/render/slides.js';
import { buildPackage } from '../src/render/package.js';
import { unzipSync } from 'fflate';

const db = await getDb();
await db.run("INSERT INTO users (kind, email, name, pw_hash) VALUES ('admin', 'admin@example.test', 'Test Admin', ?)", hashPassword('a-long-test-password'));
await db.run("INSERT INTO venues (id, name, wheelchair, never_accessible, access_notes) VALUES ('as-you-are', 'As You Are', 'Partial', 1, '1st floor is, bathrooms are not'), ('trade', 'Trade', 'Yes', 0, ''), ('rhizome', 'Rhizome', 'Partial', 0, '1st floor is, bathrooms are not')");

test('times read the way the doc wants', () => {
  assert.equal(timeLine({ start: '19:00', end: '02:00', time_note: '' }, 'en'), '7:00 PM - 2:00 AM');
  assert.equal(timeLine({ start: '21:00', end: '', time_note: 'close' }, 'en'), '9:00 PM - close');
  assert.equal(timeLine({ start: '21:00', end: '', time_note: 'close' }, 'es'), '9:00 PM - cierre');
  assert.equal(timeLine({ start: '12:00', end: '', time_note: '' }, 'en'), '12:00 PM');
  assert.equal(timeLine({ start: '20:00', end: '', time_note: 'Doors 7:00' }, 'en'), '8:00 PM (Doors 7:00)');
});

test('prices: full ranges, sliding scale, PWYC, both languages', () => {
  const c = (cost_type: string, cost_min: number | null, cost_max: number | null, registration: string) => ({ cost_type, cost_min, cost_max, registration });
  assert.equal(generatedCost(c('Free', null, null, 'Register'), 'en'), 'Free, register in advance');
  assert.equal(generatedCost(c('Free', null, null, 'Register'), 'es'), 'Gratis, regístrate con anticipación');
  assert.equal(generatedCost(c('Range', 15, 30, 'Tickets'), 'en'), 'Tickets $15 - $30');
  assert.equal(generatedCost(c('Sliding', 5, 15, 'Tickets'), 'en'), 'Tickets $5 - $15 sliding scale');
  assert.equal(generatedCost(c('Sliding', 5, 15, 'Tickets'), 'es'), 'Entradas $5 - $15 escala móvil');
  assert.equal(generatedCost(c('PWYC', 10, null, 'Tickets'), 'en'), 'Tickets PWYC, suggested $10');
  assert.equal(generatedCost(c('Fixed', 27.75, null, 'Tickets'), 'en'), 'Tickets $27.75');
  assert.equal(generatedCost(c('Fixed', 10, null, 'At the door'), 'en'), '$10 at door');
  assert.equal(generatedCost(c('', null, null, 'None'), 'en'), 'No RSVP required');
});

test('weeks run Thursday to Wednesday', () => {
  assert.equal(weekStartOf('2026-07-15'), '2026-07-09');
  assert.equal(weekStartOf('2026-07-09'), '2026-07-09');
  assert.equal(upcomingWeek('2026-12-05'), '2026-12-10');
  assert.equal(dayHeader('2026-07-09', 'en'), 'THURSDAY, 7/9');
  assert.equal(dayHeader('2026-07-15', 'es'), 'MIÉRCOLES 15 DE JULIO');
  assert.equal(weekRange('2026-07-09', 'en'), 'July 9 – July 15');
  assert.equal(weekRange('2026-07-30', 'es'), '30 de julio – 5 de agosto');
});

test('titles split at the colon, exact words', () => {
  assert.deepEqual(titleLines({ title: 'Pathways of Patience: Re-entering Employment & Education', subtitle: '' }), ['PATHWAYS OF PATIENCE:', 'RE-ENTERING EMPLOYMENT & EDUCATION']);
});

test('recurring rules land on the right dates', () => {
  const r = (repeats: string, weeks: string, day: string) => ({ id: 'R-1', repeats, weeks, day, anchor_date: '', active: 'Active' });
  assert.deepEqual(occurrences(r('Monthly', '1st', 'Tuesday'), '2026-07-01', '2026-07-31'), ['2026-07-07']);
  assert.deepEqual(occurrences(r('Monthly', 'Last', 'Saturday'), '2026-08-01', '2026-08-31'), ['2026-08-29']);
  assert.deepEqual(occurrences(r('Monthly', '2nd, 4th', 'Sunday'), '2026-07-01', '2026-07-31'), ['2026-07-12', '2026-07-26']);
  assert.equal(occurrences(r('Weekly', 'Every', 'Tuesday'), '2026-07-09', '2026-07-15').length, 1);
  assert.deepEqual(occurrences({ ...r('Weekly', 'Every', 'Tuesday'), active: 'Hiatus' }, '2026-07-09', '2026-07-15'), []);
  assert.deepEqual(occurrences(r('Varies', 'Varies', 'Saturday'), '2026-07-09', '2026-07-15'), []);
  assert.equal(rruleFor(r('Monthly', '2nd, 4th', 'Sunday')), 'FREQ=MONTHLY;BYDAY=2SU,4SU');
  assert.equal(rruleFor(r('Monthly', 'Last', 'Saturday')), 'FREQ=MONTHLY;BYDAY=-1SA');
});

test('records validate in plain language', async () => {
  await assert.rejects(createRecord('events', { title: '', date: '2026-07-09' }, 'system'), RecordError);
  await assert.rejects(createRecord('events', { title: 'X', date: 'July 9' }, 'system'), /Dates look like/);
  await assert.rejects(createRecord('events', { title: 'X', date: '2026-07-09', venue_id: 'nowhere' }, 'system'), /Pick a venue/);
  const id = await createRecord('events', { title: 'X', date: '2026-07-09', start: '7:00 PM' }, 'system');
  assert.equal((await db.get<{ start: string }>('SELECT start FROM events WHERE id = ?', id))!.start, '19:00');
  const ch = await updateRecord('events', id, { status: 'approved' }, 'system');
  assert.deepEqual(ch.status, ['Found', 'Approved']);
});

test('access rules: As You Are never gets ♿; partial venues ask', async () => {
  const a = await createRecord('events', { title: 'Trans Night', date: '2026-07-14', start: '20:00', venue_id: 'as-you-are', organizers: 'As You Are', trans_centered: 1, wheelchair: 'Yes', verified: 1 }, 'system');
  const b = await createRecord('events', { title: 'T4T 2000: Trans Game Hour', date: '2026-07-14', start: '21:30', venue_id: 'trade', organizers: 'Silver Ware', trans_centered: 1, verified: 1 }, 'system');
  const c = await createRecord('events', { title: 'Intro to Vocal Feminization', date: '2026-07-11', start: '15:00', venue_id: 'rhizome', organizers: 'Jessica Austin', verified: 0 }, 'system');
  await createRecord('recurring', { title: 'Queer Comics Book Club', repeats: 'Monthly', weeks: '2nd', day: 'Tuesday', start: '19:00', venue_id: 'trade', organizers: 'Little District Books' }, 'system');
  const items = await itemsBetween('2026-07-09', '2026-07-15');
  const by = (id: string) => items.find((i) => i.key === id)!;
  assert.equal(showsWheelchair(by(a)), false);
  assert.equal(iconString(by(b)), '💗♿');
  const r = await getRoundup('2026-07-09');
  for (const k of [a, b, c, items.find((i) => i.kind === 'recurring')!.key]) await setPicked(r.id, k, true, 'system');
  const picked = await pickedItems(r);
  const ch = checks(r, picked);
  assert.ok(ch.some((x) => x.level === 'stop' && x.text.includes('never mark accessible')));
  assert.ok(ch.some((x) => x.level === 'warn' && x.text.includes('Which floor')));
  assert.ok(ch.some((x) => x.text.includes('book club')));
  assert.ok(ch.some((x) => x.level === 'stop' && x.text.includes('verified')));
  const m = mix(r, picked);
  assert.equal(m.rows[0].n, 2);
  // Empty days still make a blank slide unless hidden.
  assert.equal(paginate(r, picked).length, 7);
  assert.ok(paginate(r, picked).every((d) => d.pages.length >= 1));
  assert.equal(await markPosted(r, 'system'), 3);
  assert.equal((await db.get<{ status: string }>('SELECT status FROM events WHERE id = ?', b))!.status, 'Posted');
});

test('slides render, feed and story, English and Spanish, and the package zips', async () => {
  const r = await getRoundup('2026-07-09');
  const picked = await pickedItems(r);
  const day = { kind: 'day' as const, date: '2026-07-14', picked: picked.filter((p) => p.item.date === '2026-07-14'), page: 1, pages: 1 };
  const png = await renderSlide(day, r.settings, null, FEED);
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1350);
  const story = await renderSlide(day, { ...r.settings, lang: 'es', theme: 'plum' }, null, STORY);
  assert.equal(story.readUInt32BE(20), 1920);
  const { zip } = await buildPackage(r, { draft: true });
  const files = Object.keys(unzipSync(zip));
  assert.ok(files.includes('print/roundup.pdf') && files.includes('caption.txt') && files.includes('alt-text.txt'));
  assert.ok(files.filter((f) => f.startsWith('instagram/')).length >= 10);
});

test('share links: public, read-only, revocable; .ics and CSV are safe', async () => {
  const t = await createShare('Test list', ['E-00002', 'R-001@2026-07-14', 'nonsense'], 'system');
  const s = await openShare(t);
  assert.equal(s!.items.length, 2);
  const cal = await ics('x', s!.items);
  assert.ok(cal.includes('BEGIN:VEVENT') && cal.includes('TZID=America/New_York'));
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  const res = await app.request(`/s/${t}`);
  assert.equal(res.status, 200);
  assert.equal((await app.request('/s/not-a-real-token-at-all-xxxxx')).status, 404);
});

test('sign-in: admin password, member link + phone, CSRF, admin-only pages', async () => {
  const bad = await app.request('/login', { method: 'POST', body: new URLSearchParams({ email: 'admin@example.test', password: 'wrong-password-here' }) });
  assert.equal(bad.status, 401);
  const ok = await app.request('/login', { method: 'POST', body: new URLSearchParams({ email: 'admin@example.test', password: 'a-long-test-password' }) });
  assert.equal(ok.status, 302);
  const cookie = ok.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await app.request('/events', { headers: { cookie } })).status, 200);
  const noCsrf = await app.request('/api/events/E-00001', { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'content-length': '2' }, body: '{}' });
  assert.equal(noCsrf.status, 403);

  const m = await createMember({ name: 'Volunteer Test', email: null, phone: '(202) 555-0100' }, 'system');
  const token = await issueLink(m.id, 'system');
  assert.equal((await app.request(`/join/${token}`)).status, 200);
  const wrong = await app.request(`/join/${token}`, { method: 'POST', body: new URLSearchParams({ phone: '2025550199' }) });
  assert.equal(wrong.status, 401);
  const right = await app.request(`/join/${token}`, { method: 'POST', body: new URLSearchParams({ phone: '202-555-0100' }) });
  assert.equal(right.status, 302);
  const mc = right.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await app.request('/roundup/2026-07-09', { headers: { cookie: mc } })).status, 200);
  assert.equal((await app.request('/team', { headers: { cookie: mc } })).status, 403);
  assert.equal((await app.request('/events')).status, 302);
});

// ---------- Dec 5 additions ----------
import { applyPatches } from '../src/cli/patches.js';
import { formatAddress, lookup } from '../src/domain/geocode.js';
import { mkdtempSync, writeFileSync as wf } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pjoin } from 'node:path';

test('one-time patch: merges duplicates, keeps wording, fills blanks only, runs once', async () => {
  await db.run("INSERT INTO venues (id, name) VALUES ('showtime', 'Showtime'), ('showtime-lounge', 'Showtime Lounge'), ('route-x', 'A to B')");
  await db.run("UPDATE venues SET address = 'Already typed' WHERE id = 'trade'");
  const e1 = await createRecord('events', { title: 'Dyke Night', date: '2026-12-16', venue_id: 'showtime' }, 'system');
  const e2 = await createRecord('events', { title: 'March', date: '2026-12-17', venue_id: 'route-x' }, 'system');
  const dir = mkdtempSync(pjoin(tmpdir(), 'patch-'));
  wf(pjoin(dir, 'p.json'), JSON.stringify({ name: 'test-patch', merge: [{ from: 'showtime', into: 'showtime-lounge', keep_text: '' }], to_text: [{ id: 'route-x', text: 'A to B' }],
    fill: [{ id: 'showtime-lounge', field: 'website', value: 'https://example.org' }, { id: 'trade', field: 'address', value: 'Overwrite attempt' }] }));
  assert.deepEqual(await applyPatches(dir), ['test-patch']);
  const ev1 = await db.get<any>('SELECT venue_id, location_text FROM events WHERE id = ?', e1);
  const ev2 = await db.get<any>('SELECT venue_id, location_text FROM events WHERE id = ?', e2);
  assert.equal(ev1.venue_id, 'showtime-lounge');
  assert.deepEqual([ev2.venue_id, ev2.location_text], ['', 'A to B']);
  assert.equal((await db.get<any>("SELECT address FROM venues WHERE id = 'trade'")).address, 'Already typed');
  assert.equal((await db.get<any>("SELECT website FROM venues WHERE id = 'showtime-lounge'")).website, 'https://example.org');
  assert.equal(await db.get("SELECT 1 FROM venues WHERE id = 'showtime'"), undefined);
  assert.deepEqual(await applyPatches(dir), []);
});

test('address lookup: DC first, formatted plainly, nothing saved', async () => {
  assert.equal(formatAddress({ house_number: '901', road: 'G Street Northwest', city: 'Washington', state: 'District of Columbia', postcode: '20001' }, 'x'), '901 G Street Northwest, Washington, DC 20001');
  const seen: string[] = [];
  const fake = (async (url: string, init: any) => {
    seen.push(url);
    assert.match(init.headers['User-Agent'], /DCTransGuide/);
    const body = url.includes('bounded=1') ? [] : [{ lat: '38.89', lon: '-77.02', display_name: 'MLK Library, DC', address: { road: 'G St NW', city: 'Washington', state: 'District of Columbia' } }];
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await lookup('MLK Library', fake);
  assert.equal(seen.length, 2);
  assert.equal(r[0].address, 'G St NW, Washington, DC');
});

test('sources checklist, duplicate guard, public pages, simple tables', async () => {
  const login = await app.request('/login', { method: 'POST', body: new URLSearchParams({ email: 'admin@example.test', password: 'a-long-test-password' }) });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const page = await (await app.request('/events', { headers: { cookie } })).text();
  const csrf = page.match(/name="csrf" content="([^"]+)"/)![1];
  await db.run("INSERT INTO organizers (id, name, link) VALUES ('O-001', 'As You Are', 'https://example.org')");
  const body = JSON.stringify({ week: '2026-12-10', on: true });
  const r = await app.request('/api/sources/O-001/check', { method: 'POST', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json', 'content-length': String(body.length) }, body });
  assert.equal((await r.json()).done, 1);
  assert.match(await (await app.request('/sources?week=2026-12-10', { headers: { cookie } })).text(), /1 of 1 checked/);
  // Same title, same date → asks first.
  await createRecord('events', { title: 'Trans Night', date: '2026-12-15' }, 'system');
  const form = new URLSearchParams({ _csrf: csrf, title: 'TRANS NIGHT', date: '2026-12-15', _quick: '1' });
  const dup = await app.request('/events/new', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(form.toString().length) }, body: form.toString() });
  assert.match(await dup.text(), /looks like a duplicate/);
  for (const path of ['/', '/?lang=es', '/help']) assert.equal((await app.request(path)).status, 200);
  for (const path of ['/simple/events', '/simple/recurring', '/simple/venues', '/sources']) assert.equal((await app.request(path, { headers: { cookie } })).status, 200);
});
