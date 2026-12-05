/** @jsxImportSource hono/jsx */
// Sources: DCTE's "Places to Check" list as a weekly checklist. Tick each one once you've looked at it for
// the roundup week; the ticks reset with each new week, so nobody double-checks and nothing gets skipped.

import { Hono, type Context } from 'hono';
import { AppPage, Csrf, type Flash } from './views/layout.js';
import { requireUser, actorOf } from './auth.js';
import { getDb } from '../db/store.js';
import { createRecord, updateRecord, getRecord, RecordError } from '../domain/records.js';
import { upcomingWeek, weekRange, weekStartOf, isoDay, addDays } from '../domain/format.js';
import { reviewCount } from './events.js';

export const sources = new Hono();
const P = (c: Context, k: string): string => (c.req.param as (k: string) => string | undefined)(k) ?? '';
const any = requireUser();
const today = () => isoDay(new Date(Date.now() - 5 * 3600_000));
const flashOf = (c: Context): Flash => { const f = c.req.query('ok') ?? c.req.query('err'); return f ? { text: f, err: !!c.req.query('err') } : null; };
const validWeek = (w: string | undefined) => !!w && /^\d{4}-\d{2}-\d{2}$/.test(w);

async function rows(week: string) {
  return (await getDb()).all<any>(`SELECT o.*, s.checked_at, u.name AS checked_by_name FROM organizers o
    LEFT JOIN source_checks s ON s.organizer_id = o.id AND s.week_start = ?
    LEFT JOIN users u ON s.checked_by = 'user:' || u.id ORDER BY o.name COLLATE NOCASE`, week);
}

sources.get('/sources', any, async (c) => {
  const q = c.req.query('week');
  const week = validWeek(q) ? weekStartOf(q!) : upcomingWeek(today());
  const list = await rows(week);
  const done = list.filter((r) => r.checked_at).length;
  const dayName = new Date(today() + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  return c.html(
    <AppPage title="Sources" user={c.get('user')} csrf={c.get('csrf')} active="/sources" flash={flashOf(c)} wide scripts={['sources.js']} reviewCount={await reviewCount()}>
      <div class="pagehead">
        <div><div class="kicker">SOURCES · FOR THE GUIDE COVERING</div><h1>{weekRange(week, 'en')}</h1></div>
        <div class="row weeknav">
          <a class="btn small ghost" href={`/sources?week=${addDays(week, -7)}`}>← Week before</a>
          <a class="btn small ghost" href={`/sources?week=${addDays(week, 7)}`}>Week after →</a>
          <a class="btn small" href={`/roundup/${week}`}>Go to this roundup</a>
        </div>
      </div>
      <p>These are the Instagram accounts and websites DCTE checks for events. Open one, look for events happening this week, and <a href="/events/new">add any you find</a>. Then check its box so the team knows it's done. The boxes clear when a new week starts.</p>
      <div class="meterbar" role="progressbar" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={done} aria-label="Sources checked this week"><i style={`width:${list.length ? Math.round((done / list.length) * 100) : 0}%`}></i><span>{done} of {list.length} checked</span></div>
      <section class="box">
        <div class="toolbar row">
          <label class="sub grow">Search <input type="search" id="sq" placeholder="Name, kind, notes…" /></label>
          <label class="check slim"><input type="checkbox" id="unchecked" /> <span>Hide sources already checked</span></label>
          <label class="check slim"><input type="checkbox" id="due" data-today={dayName} /> <span>Only sources marked for {dayName}</span></label>
        </div>
        <div class="tablewrap">
          <table class="simple-a11y" id="sourcetable" data-week={week}>
            <caption class="sr">Places to check for the roundup of {weekRange(week, 'en')}. Check a box once you've looked at that source.</caption>
            <thead><tr><th scope="col">Checked</th><th scope="col">Name</th><th scope="col">What it is</th><th scope="col">Check on</th><th scope="col">Notes</th><th scope="col">Checked by</th><th scope="col"><span class="sr">Edit</span></th></tr></thead>
            <tbody>{list.map((r) => (
              <tr data-row data-search={`${r.name} ${r.kind} ${r.notes}`.toLowerCase()} data-day={(r.check_day || '').toLowerCase().slice(0, 3)} data-checked={r.checked_at ? '1' : ''}>
                <td><input type="checkbox" data-source={r.id} checked={!!r.checked_at} aria-label={`Checked ${r.name}`} /></td>
                <th scope="row">{r.link ? <a href={r.link} target="_blank" rel="noopener">{r.name} <span class="sr">(opens in a new tab)</span>↗</a> : r.name}</th>
                <td>{r.kind}</td><td>{r.check_day}</td><td>{r.notes}</td><td data-by>{r.checked_by_name ?? ''}</td>
                <td><a href={`/sources/${r.id}`} aria-label={`Edit ${r.name}`}>Edit</a></td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
      <details class="box"><summary><b>Add a source</b></summary>
        <SourceForm r={{}} csrf={c.get('csrf')} action="/sources/new" button="Add source" />
      </details>
    </AppPage>,
  );
});

sources.post('/sources/new', any, async (c) => {
  const b = await c.req.parseBody();
  try {
    await createRecord('organizers', { name: b.name, link: b.link, kind: b.kind, check_day: b.check_day, notes: b.notes, vetted: 1 }, actorOf(c));
    return c.redirect('/sources?ok=Added.');
  } catch (e) { if (e instanceof RecordError) return c.redirect(`/sources?err=${encodeURIComponent(e.message)}`); throw e; }
});

const SourceForm = (p: { r: Record<string, any>; csrf: string; action: string; button: string }) => (
  <form method="post" action={p.action} class="form">
    <Csrf v={p.csrf} />
    <label>Name<input name="name" required maxlength={160} value={p.r.name ?? ''} /></label>
    <label>Link<span class="hint">Their events page or Instagram.</span><input type="url" name="link" maxlength={600} placeholder="https://" value={p.r.link ?? ''} /></label>
    <label>What it is<input name="kind" maxlength={80} placeholder="Bar/club, organizing group, library…" value={p.r.kind ?? ''} /></label>
    <label>Check on (optional)<span class="hint">A day like Wed, if this place posts on a schedule.</span><input name="check_day" maxlength={20} placeholder="Wed" value={p.r.check_day ?? ''} /></label>
    <label>Notes<textarea name="notes" maxlength={4000}>{p.r.notes ?? ''}</textarea></label>
    <button class="btn small">{p.button}</button>
  </form>
);

sources.get('/sources/:id', any, async (c) => {
  const r = await getRecord('organizers', P(c, 'id'));
  if (!r) return c.text('Not found', 404);
  return c.html(
    <AppPage title={r.name} user={c.get('user')} csrf={c.get('csrf')} active="/sources" flash={flashOf(c)} reviewCount={await reviewCount()}>
      <div class="pagehead"><div><div class="kicker">SOURCE · {r.id}</div><h1>{r.name}</h1></div><a class="btn ghost small" href="/sources">Back to sources</a></div>
      <section class="box"><SourceForm r={r} csrf={c.get('csrf')} action={`/sources/${r.id}`} button="Save" /></section>
    </AppPage>,
  );
});
sources.post('/sources/:id', any, async (c) => {
  const b = await c.req.parseBody();
  try { await updateRecord('organizers', P(c, 'id'), { name: b.name, link: b.link, kind: b.kind, check_day: b.check_day, notes: b.notes }, actorOf(c)); return c.redirect('/sources?ok=Saved.'); }
  catch (e) { if (e instanceof RecordError) return c.redirect(`/sources/${P(c, 'id')}?err=${encodeURIComponent(e.message)}`); throw e; }
});

sources.post('/api/sources/:id', any, async (c) => {
  try { await updateRecord('organizers', P(c, 'id'), await c.req.json(), actorOf(c)); return c.json({ ok: true }); }
  catch (e) { if (e instanceof RecordError) return c.json({ ok: false, error: e.message }, 400); throw e; }
});

sources.post('/api/sources/:id/check', any, async (c) => {
  const b = await c.req.json<{ week: string; on: boolean }>().catch(() => ({ week: '', on: false }));
  if (!validWeek(b.week)) return c.json({ ok: false, error: 'Bad week.' }, 400);
  const db = await getDb();
  if (b.on) await db.run('INSERT INTO source_checks (week_start, organizer_id, checked_by) VALUES (?,?,?) ON CONFLICT DO UPDATE SET checked_by = excluded.checked_by, checked_at = datetime(\'now\')', weekStartOf(b.week), P(c, 'id'), actorOf(c));
  else await db.run('DELETE FROM source_checks WHERE week_start = ? AND organizer_id = ?', weekStartOf(b.week), P(c, 'id'));
  const n = await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM source_checks WHERE week_start = ?', weekStartOf(b.week));
  return c.json({ ok: true, done: n!.n, by: c.get('user').name });
});
