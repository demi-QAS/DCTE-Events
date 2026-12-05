/** @jsxImportSource hono/jsx */
// Venues (list, map, form) and the Review queue from the import.

import { Hono, type Context } from 'hono';
import { AppPage, Data, Csrf, type Flash } from './views/layout.js';
import { VenueForm } from './views/forms.js';
import { requireUser, actorOf } from './auth.js';
import { getDb } from '../db/store.js';
import { createRecord, updateRecord, deleteRecord, getRecord, listRecords, RecordError } from '../domain/records.js';
import { reviewCount } from './events.js';
import type { Venue } from '../domain/format.js';
import { lookup, googleMapsLink } from '../domain/geocode.js';

export const places = new Hono();
const P = (c: Context, k: string): string => (c.req.param as (k: string) => string | undefined)(k) ?? '';
const any = requireUser();
const admin = requireUser('admin');
const flashOf = (c: Context): Flash => { const f = c.req.query('ok') ?? c.req.query('err'); return f ? { text: f, err: !!c.req.query('err') } : null; };

places.get('/venues', any, async (c) => {
  const db = await getDb();
  const venues = await db.all<Venue & { website: string; uses: number; upcoming: number }>(`SELECT v.*,
    (SELECT COUNT(*) FROM events e WHERE e.venue_id = v.id) + (SELECT COUNT(*) FROM recurring r WHERE r.venue_id = v.id) AS uses,
    (SELECT COUNT(*) FROM events e WHERE e.venue_id = v.id AND e.date >= date('now', '-5 hours')) AS upcoming FROM venues v ORDER BY uses DESC, v.name COLLATE NOCASE`);
  const noAddress = venues.filter((v) => !v.address).length;
  const stale = (v: Venue) => !v.access_checked || v.access_checked < new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
  return c.html(
    <AppPage title="Venues" user={c.get('user')} csrf={c.get('csrf')} active="/venues" flash={flashOf(c)} wide scripts={['vendor/tabulator.min.js', 'vendor/leaflet.js', 'venues.js']} styles={['vendor/tabulator.min.css', 'vendor/leaflet.css']} reviewCount={await reviewCount()}>
      <div class="pagehead"><h1>Venues</h1><div class="row"><a class="btn plum" href="/venues/new">+ Add a venue</a><a class="btn ghost" href="/export/venues.csv">Download CSV</a></div></div>
      <p class="muted">Every place events happen. Each venue's address, website and wheelchair access are saved here once and fill in for every event there.</p>
      <div class="tiles">
        <div class="tile"><div class="n">{venues.length}</div><div class="l">venues</div></div>
        <div class="tile"><div class="n">{venues.filter((v) => v.wheelchair === 'Unknown').length}</div><div class="l">wheelchair access unknown</div></div>
        <div class="tile"><div class="n">{noAddress}</div><div class="l">no address yet</div></div>
        <div class="tile"><div class="n">{venues.filter((v) => !v.website && !v.instagram).length}</div><div class="l">no website or Instagram</div></div>
      </div>
      <div class="tabs" role="tablist"><button role="tab" aria-selected="true" data-tab="list">List</button><button role="tab" aria-selected="false" data-tab="map">Map</button></div>
      <section data-panel="list" class="box">
        <div class="toolbar row">
          <label class="sub grow">Search <input type="search" id="vq" placeholder="Name, address, notes…" /></label>
          <label class="check slim"><input type="checkbox" id="noaddr" /> <span>Only venues with no address</span></label>
          <label class="check slim"><input type="checkbox" id="unknownacc" /> <span>Only unknown wheelchair access</span></label>
          <a class="simplelink" href="/simple/venues">Simple table (keyboard, screen reader)</a>
          <button class="btn small" id="suggest" type="button">Find addresses for 15 venues missing one</button>
        </div>
        <div id="table"></div>
      </section>
      <dialog id="suggestdlg" class="dlg wide-dlg" aria-labelledby="sugtitle">
        <h2 id="sugtitle">Address suggestions</h2>
        <p>These addresses come from OpenStreetMap, a free online map. Check the box next to each one that's right, then press "Save the checked ones". Use the Google Maps link to double-check any you're unsure of. Nothing is saved until you press save.</p>
        <p class="muted" data-sugstatus aria-live="polite"></p>
        <div class="tablewrap"><table class="list"><thead><tr><th scope="col">Use</th><th scope="col">Venue</th><th scope="col">Suggested address</th><th scope="col">Check</th></tr></thead><tbody data-sugrows></tbody></table></div>
        <div class="row"><button class="btn plum" type="button" id="sugsave">Save the checked ones</button><button class="btn ghost" type="button" id="sugclose">Close</button></div>
        <p class="muted small">Address data © OpenStreetMap contributors.</p>
      </dialog>
      <section data-panel="map" class="box" hidden>
        <div class="row legend"><span><i class="lg yes"></i> Wheelchair: yes</span><span><i class="lg partial"></i> Partial</span><span><i class="lg no"></i> No</span><span><i class="lg unknown"></i> Unknown</span><span class="muted">Map tiles come from CARTO, which sees the viewer's IP address.</span></div>
        <div id="map" role="region" aria-label="Map of venues"></div>
      </section>
      <Data id="venues-data" value={venues.map((v) => ({ ...v, stale: stale(v) }))} />
    </AppPage>,
  );
});

async function venuePage(c: Context, row: Record<string, any>, mode: 'new' | 'edit', error?: string) {
  const db = await getDb();
  const upcoming = row.id ? await db.all<{ id: string; date: string; title: string }>("SELECT id, date, title FROM events WHERE venue_id = ? AND date >= date('now', '-5 hours') ORDER BY date LIMIT 20", row.id) : [];
  return c.html(
    <AppPage title={row.name || 'Add a venue'} user={c.get('user')} csrf={c.get('csrf')} active="/venues" flash={flashOf(c)} reviewCount={await reviewCount()} scripts={['venueform.js']}>
      <div class="pagehead"><div><div class="kicker">VENUE{row.id ? ` · ${row.id}` : ''}</div><h1>{row.name || 'Add a venue'}</h1></div>
        <div class="row"><a class="btn ghost small" href="/venues">Back to venues</a>
          {mode === 'edit' && c.get('user').kind === 'admin' && <form method="post" action={`/venues/${row.id}/delete`}><Csrf v={c.get('csrf')} /><button class="btn small danger" data-confirm="Delete this venue?">Delete</button></form>}</div></div>
      <div class="cols">
        <VenueForm row={row} csrf={c.get('csrf')} action={mode === 'new' ? '/venues/new' : `/venues/${row.id}`} error={error} />
        <div class="stack">
          {mode === 'edit' && <section class="box" id="finder" data-venue={row.id}>
            <h2>Find the address</h2>
            <p>Search a free online map (OpenStreetMap) for this venue. If one of the results is right, press "Use this", then "Save venue".</p>
            <div class="row"><button class="btn small" type="button" id="findaddr">Look up "{row.name}"</button>
              <a class="btn small ghost" href={googleMapsLink(row.name, row.address ?? '')} target="_blank" rel="noopener">Check on Google Maps ↗</a></div>
            <ul class="plain" data-candidates aria-live="polite"></ul>
            <p class="muted small">Address data © OpenStreetMap contributors.</p>
          </section>}
          {mode === 'edit' && (row.website || row.instagram) && <section class="box"><h2>Links</h2><ul class="plain">
            {row.website && <li><a href={row.website} target="_blank" rel="noopener">Website ↗</a></li>}
            {row.instagram && <li><a href={row.instagram} target="_blank" rel="noopener">Instagram ↗</a></li>}</ul></section>}
          {mode === 'edit' && <section class="box"><h2>Coming up here</h2>{upcoming.length ? <ul class="plain">{upcoming.map((e) => <li><a href={`/events/${e.id}`}>{e.date} · {e.title}</a></li>)}</ul> : <p class="muted">Nothing on the calendar.</p>}</section>}
        </div>
      </div>
    </AppPage>,
  );
}

const venueData = async (c: Context) => {
  const b = await c.req.parseBody();
  const out: Record<string, unknown> = {};
  for (const k of ['name', 'address', 'lat', 'lng', 'wheelchair', 'access_notes', 'access_source', 'access_checked', 'metro', 'website', 'instagram', 'notes']) if (b[k] !== undefined) out[k] = b[k];
  out.never_accessible = b.never_accessible ? 1 : 0;
  out.asl = b.asl ? 1 : 0;
  return out;
};

places.get('/venues/new', any, (c) => venuePage(c, { wheelchair: 'Unknown' }, 'new'));
places.post('/venues/new', any, async (c) => {
  const data = await venueData(c);
  try { const id = await createRecord('venues', { ...data, source: `Added by ${c.get('user').name}` }, actorOf(c)); return c.redirect(`/venues/${id}?ok=Added.`); }
  catch (e) { if (e instanceof RecordError) return venuePage(c, data, 'new', e.message); throw e; }
});
places.get('/venues/:id', any, async (c) => { const v = await getRecord('venues', P(c, 'id')); return v ? venuePage(c, v, 'edit') : c.text('Not found', 404); });
places.post('/venues/:id', any, async (c) => {
  const data = await venueData(c);
  try { await updateRecord('venues', P(c, 'id'), data, actorOf(c)); return c.redirect(`/venues/${P(c, 'id')}?ok=Saved.`); }
  catch (e) { if (e instanceof RecordError) return venuePage(c, { ...data, id: P(c, 'id') }, 'edit', e.message); throw e; }
});
places.post('/venues/:id/delete', admin, async (c) => {
  try { await deleteRecord('venues', P(c, 'id'), actorOf(c)); return c.redirect('/venues?ok=Deleted.'); }
  catch (e) { if (e instanceof RecordError) return c.redirect(`/venues/${P(c, 'id')}?err=${encodeURIComponent(e.message)}`); throw e; }
});

// ---------- address suggestions (OpenStreetMap) ----------

places.post('/api/venues/:id/lookup', any, async (c) => {
  const v = await getRecord<Venue>('venues', P(c, 'id'));
  if (!v) return c.json({ ok: false, error: 'Not found.' }, 404);
  try { return c.json({ ok: true, candidates: await lookup(v.name) }); }
  catch (e) { return c.json({ ok: false, error: (e as Error).message }, 502); }
});

/** The most-used venues that have no address: one suggestion each, about a second apiece. */
places.post('/api/venues/suggest', any, async (c) => {
  const db = await getDb();
  const rows = await db.all<{ id: string; name: string; uses: number }>(`SELECT v.id, v.name,
    (SELECT COUNT(*) FROM events e WHERE e.venue_id = v.id) + (SELECT COUNT(*) FROM recurring r WHERE r.venue_id = v.id) AS uses
    FROM venues v WHERE v.address = '' ORDER BY uses DESC, v.name LIMIT 15`);
  const out: { id: string; name: string; uses: number; candidate: Awaited<ReturnType<typeof lookup>>[number] | null; maps: string }[] = [];
  for (const r of rows) {
    let cand = null;
    try { cand = (await lookup(r.name))[0] ?? null; } catch { cand = null; }
    out.push({ ...r, candidate: cand, maps: googleMapsLink(r.name, '') });
  }
  return c.json({ ok: true, rows: out });
});

// ---------- review ----------

places.get('/review', any, async (c) => {
  const show = c.req.query('show') === 'all' ? 'all' : 'open';
  const rows = await (await getDb()).all<{ id: number; area: string; item: string; problem: string; suggestion: string; resolved: number; resolved_by: string | null; resolved_at: string | null }>(
    `SELECT * FROM review ${show === 'open' ? 'WHERE resolved = 0' : ''} ORDER BY resolved, area, id`);
  const areas = [...new Set(rows.map((r) => r.area))];
  return c.html(
    <AppPage title="Review" user={c.get('user')} csrf={c.get('csrf')} active="/review" flash={flashOf(c)} scripts={['review.js']} reviewCount={await reviewCount()}>
      <div class="pagehead"><h1>Review</h1><div class="row"><a class={`btn small ${show === 'open' ? '' : 'ghost'}`} href="/review">Still open</a><a class={`btn small ${show === 'all' ? '' : 'ghost'}`} href="/review?show=all">Everything</a></div></div>
      <p class="muted">Things that need a person to decide: new venues added from the event form, and events where two sources disagree about when they happen. Fix the record, then check the item off.</p>
      {areas.map((a) => (
        <section class="box">
          <h2>{a} <span class="muted">({rows.filter((r) => r.area === a).length})</span></h2>
          <ul class="reviewlist">{rows.filter((r) => r.area === a).map((r) => (
            <li class={r.resolved ? 'done' : ''}>
              <label class="check slim"><input type="checkbox" data-review={r.id} checked={!!r.resolved} /><span><b>{r.item}</b><br />{r.problem}{r.suggestion && <><br /><small class="muted">{r.suggestion}</small></>}</span></label>
            </li>))}</ul>
        </section>
      ))}
      {!rows.length && <div class="box"><p>All clear. 🎉</p></div>}
    </AppPage>,
  );
});

places.post('/api/review/:id', any, async (c) => {
  const { resolved } = await c.req.json<{ resolved: boolean }>().catch(() => ({ resolved: false }));
  await (await getDb()).run("UPDATE review SET resolved = ?, resolved_by = ?, resolved_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ?", resolved ? 1 : 0, actorOf(c), resolved ? 1 : 0, Number(P(c, 'id')));
  return c.json({ ok: true, open: await reviewCount() });
});
