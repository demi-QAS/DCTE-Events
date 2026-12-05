/** @jsxImportSource hono/jsx */
// Events and recurring events: the list (Tabulator), the calendar (FullCalendar), the form, the JSON API
// the pages talk to, and CSV exports in the standardized workbook's columns.

import { Hono, type Context } from 'hono';
import { AppPage, Data, type Flash } from './views/layout.js';
import { EventForm } from './views/forms.js';
import { requireUser, actorOf } from './auth.js';
import { getDb, audit } from '../db/store.js';
import { TABLES, createRecord, updateRecord, deleteRecord, getRecord, listRecords, historyOf, RecordError, type Table } from '../domain/records.js';
import { itemsBetween, eventItem, venueMap } from '../domain/items.js';
import { iconString, timeLine, generatedCost, costLine, addDays, dayName, isoDay, type Item, type Venue } from '../domain/format.js';
import { renderSlide, FEED } from '../render/slides.js';
import { DEFAULTS } from '../domain/roundups.js';
import { csv } from '../domain/shares.js';

export const events = new Hono();
const P = (c: Context, k: string): string => (c.req.param as (k: string) => string | undefined)(k) ?? '';
const any = requireUser();
const admin = requireUser('admin');
const today = () => isoDay(new Date(Date.now() - 5 * 3600_000));
const flashOf = (c: Context): Flash => { const f = c.req.query('ok') ?? c.req.query('err'); return f ? { text: f, err: !!c.req.query('err') } : null; };
export const reviewCount = async () => (await (await getDb()).get<{ n: number }>('SELECT COUNT(*) AS n FROM review WHERE resolved = 0'))!.n;

/** Form fields → record fields. Checkboxes that aren't sent are "no". A new venue name becomes a venue. */
async function fromForm(c: Context, table: 'events' | 'recurring'): Promise<Record<string, unknown>> {
  const b = await c.req.parseBody({ all: true });
  const one = (k: string) => { const x = b[k]; return Array.isArray(x) ? String(x[0] ?? '') : x == null ? undefined : String(x); };
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(TABLES[table].fields)) {
    if (k === 'priority') { const x = b.priority; out.priority = (Array.isArray(x) ? x : x ? [x] : []).map(String).join(', '); continue; }
    const kind = TABLES[table].fields[k];
    if (kind === 'bool') { out[k] = one(k) ? 1 : 0; continue; }
    if (k === 'venue_id' || k === 'source') continue;
    const val = one(k);
    if (val !== undefined) out[k] = val;
  }
  const vname = (one('venue_name') ?? '').trim();
  if (!vname) out.venue_id = '';
  else {
    const db = await getDb();
    const hit = await db.get<{ id: string }>('SELECT id FROM venues WHERE lower(name) = lower(?)', vname);
    if (hit) out.venue_id = hit.id;
    else {
      out.venue_id = await createRecord('venues', { name: vname, wheelchair: 'Unknown', source: 'Added from the event form' }, actorOf(c));
      await db.run("INSERT INTO review (area, item, problem, suggestion) VALUES ('Venues', ?, 'New venue added from the event form', 'Fill in the address and wheelchair access.')", vname);
    }
  }
  return out;
}

const cols = (t: Table) => ['id', ...Object.keys(TABLES[t].fields)];

// ---------- pages ----------


events.get('/events', any, async (c) => {
  const venues = await listRecords<Venue>('venues');
  return c.html(
    <AppPage title="Events" user={c.get('user')} csrf={c.get('csrf')} active="/events" flash={flashOf(c)} wide scripts={['vendor/tabulator.min.js', 'vendor/fullcalendar.min.js', 'events.js']} styles={['vendor/tabulator.min.css']} reviewCount={await reviewCount()}>
      <div class="pagehead">
        <h1>Events</h1>
        <div class="row">
          <a class="btn plum" href="/events/new">+ Add an event</a>
          <a class="btn ghost" href="/events/new?quick=1">Quick add</a>
          <a class="btn ghost" href="/roundup">Make this week's post</a>
        </div>
      </div>
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected="true" data-tab="list">List</button>
        <button role="tab" aria-selected="false" data-tab="calendar">Calendar</button>
      </div>
      <section data-panel="list" class="box">
        <div class="toolbar row">
          <label class="sub">From <input type="date" id="from" /></label>
          <label class="sub">To <input type="date" id="to" /></label>
          <div class="row quick">
            <button class="btn small ghost" data-range="week">Next guide week</button>
            <button class="btn small ghost" data-range="next">Next 90 days</button>
            <button class="btn small ghost" data-range="past">Past 90 days</button>
            <button class="btn small ghost" data-range="all">Everything</button>
          </div>
          <label class="sub grow">Search <input type="search" id="q" placeholder="Title, venue, organizer…" /></label>
          <label class="check slim"><input type="checkbox" id="withrec" /> <span>Include regular events</span></label>
        </div>
        <div class="toolbar row">
          <span class="muted" id="selcount">0 selected</span>
          <button class="btn small" id="share" disabled>Share selected</button>
          <button class="btn small ghost" id="dlcsv">Download this list (CSV)</button>
          <a class="btn small ghost" href="/export/events.csv">Download all events (workbook columns)</a>
          <span class="muted">Click any cell to change it. Changes save automatically.</span>
          <a class="simplelink" href="/simple/events">Using a keyboard or screen reader? Open the simple table</a>
        </div>
        <div id="table"></div>
      </section>
      <section data-panel="calendar" class="box" hidden>
        <p class="muted">Solid: one-time events. Striped: regular events. Purple outline: already posted. Click an event to open it, or click an empty spot on a day to add an event on that day.</p>
        <div id="calendar"></div>
      </section>
      <dialog id="sharedlg" class="dlg">
        <form method="dialog" class="stack" id="shareform">
          <h2>Share these events</h2>
          <label class="sub">Title people will see<input type="text" id="sharetitle" value="Events from DC Trans Expansive" maxlength={120} /></label>
          <div id="shareout" class="stack" hidden>
            <div class="linkbox"><input readonly id="shareurl" aria-label="Share link" /><button class="btn small" type="button" data-copy-from="shareurl">Copy</button></div>
            <p>Anyone with this link can see these events (but not change them), add them to Google Calendar, or download them. The link stops working after 90 days. To turn it off sooner, go to Share &amp; subscribe.</p>
            <p><b>Want it in Google Sheets?</b> Paste this into cell A1 of a blank sheet. The sheet keeps itself up to date.</p>
            <div class="linkbox"><input readonly id="sheetsformula" aria-label="Google Sheets formula" /><button class="btn small" type="button" data-copy-from="sheetsformula">Copy</button></div>
          </div>
          <div class="row"><button class="btn" type="button" id="makeshare">Make the link</button><button class="btn ghost" value="close">Close</button></div>
        </form>
      </dialog>
      <Data id="venues-data" value={venues.map((v) => ({ id: v.id, name: v.name }))} />
    </AppPage>,
  );
});

async function formPage(c: Context, table: 'events' | 'recurring', row: Record<string, any>, mode: 'new' | 'edit', error?: string, extra: { quick?: boolean; dup?: { id: string; title: string } } = {}) {
  const venues = await listRecords<Venue>('venues');
  const isRec = table === 'recurring';
  const id = row.id as string | undefined;
  const hist = id ? await historyOf(id) : [];
  return c.html(
    <AppPage title={mode === 'new' ? 'Add' : row.title} user={c.get('user')} csrf={c.get('csrf')} active={isRec ? '/recurring' : '/events'} flash={flashOf(c)} wide scripts={['tide.js', 'eventform.js']} reviewCount={await reviewCount()}>
      <div class="pagehead">
        <div><div class="kicker">{isRec ? 'RECURRING EVENT' : 'EVENT'}{id ? ` · ${id}` : ''}</div><h1>{mode === 'new' ? (isRec ? 'Add a recurring event' : 'Add an event') : row.title}</h1></div>
        <div class="row">
          <a class="btn ghost small" href={isRec ? '/recurring' : '/events'}>Back to the list</a>
          {mode === 'edit' && c.get('user').kind === 'admin' && <form method="post" action={`/${table}/${id}/delete`}><input type="hidden" name="_csrf" value={c.get('csrf')} /><button class="btn small danger" data-confirm="Delete this for good? (Setting Status to Skipped keeps the record.)">Delete</button></form>}
        </div>
      </div>
      {mode === 'new' && !extra.quick && <div class="topbar tide-top"><div class="row"><button class="iconbtn" id="back" hidden aria-label="Back">←</button><span class="kicker" id="kicker"></span></div><div class="tidebar" role="progressbar" aria-label="How far through the form" aria-valuemin={0} aria-valuemax={100}><div id="tidebar"></div></div></div>}
      {mode === 'new' && <p class="row small">{extra.quick ? <a href={`/${table}/new${row.date ? `?date=${row.date}` : ''}`}>Walk me through it instead</a> : <a href={`/${table}/new?quick=1${row.date ? `&date=${row.date}` : ''}`}>Quick add: everything on one page</a>}</p>}
      <EventForm row={row} venues={venues} csrf={c.get('csrf')} action={mode === 'new' ? `/${table}/new` : `/${table}/${id}`} mode={mode} error={error} recurring={isRec} quick={extra.quick} dup={extra.dup} />
      {hist.length > 0 && <details class="wave"><summary><span>History</span><span class="muted">{hist.length} changes</span></summary><div class="log">{hist.map((h) => <div><b>{h.name ?? h.actor}</b> · {h.at} · {h.action.split('.').pop()}{h.detail && h.action.endsWith('update') ? `: ${Object.keys(JSON.parse(h.detail)).join(', ')}` : ''}</div>)}</div></details>}
    </AppPage>,
  );
}

for (const table of ['events', 'recurring'] as const) {
  events.get(`/${table}/new`, any, async (c) => {
    const copy = c.req.query('from') ? await getRecord(table, c.req.query('from')!) : null;
    const row: Record<string, any> = copy ? { ...copy, id: undefined, status: 'Found', verified: 0 } : { status: 'Found', repeats: 'Weekly', weeks: 'Every', active: 'Active', date: c.req.query('date') ?? '' };
    return formPage(c, table, row, 'new', undefined, { quick: !!c.req.query('quick') });
  });
  events.post(`/${table}/new`, any, async (c) => {
    const data = await fromForm(c, table);
    const body = await c.req.parseBody();
    const quick = !!body._quick;
    if (table === 'events' && body._dup !== 'ok' && data.date && data.title) {
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const same = (await (await getDb()).all<{ id: string; title: string }>('SELECT id, title FROM events WHERE date = ?', String(data.date))).find((e) => norm(e.title) === norm(String(data.title)));
      if (same) return formPage(c, table, data, 'new', undefined, { quick: true, dup: same });
    }
    try {
      const id = await createRecord(table, { ...data, ...(table === 'events' ? { source: `Added by ${c.get('user').name}` } : {}) }, actorOf(c));
      return c.redirect(`/${table}/${id}?ok=${encodeURIComponent('Added.')}`);
    } catch (e) {
      if (e instanceof RecordError) return formPage(c, table, data, 'new', e.message, { quick });
      throw e;
    }
  });
  events.get(`/${table}/:id`, any, async (c) => {
    const row = await getRecord(table, P(c, 'id'));
    if (!row) return c.text('Not found', 404);
    return formPage(c, table, row, 'edit');
  });
  events.post(`/${table}/:id`, any, async (c) => {
    const id = P(c, 'id');
    const data = await fromForm(c, table);
    const after = String((await c.req.parseBody())._after ?? '');
    try {
      const ch = await updateRecord(table, id, data, actorOf(c));
      if (after === 'duplicate') return c.redirect(`/${table}/new?from=${id}`);
      return c.redirect(`/${table}/${id}?ok=${encodeURIComponent(Object.keys(ch).length ? `Saved (${Object.keys(ch).length} change${Object.keys(ch).length === 1 ? '' : 's'}).` : 'No changes.')}`);
    } catch (e) {
      if (e instanceof RecordError) return formPage(c, table, { ...(await getRecord(table, id)), ...data, id }, 'edit', e.message);
      throw e;
    }
  });
  events.post(`/${table}/:id/delete`, admin, async (c) => {
    await deleteRecord(table, P(c, 'id'), actorOf(c));
    return c.redirect(`/${table}?ok=Deleted.`);
  });
}

events.get('/recurring', any, async (c) => c.html(
  <AppPage title="Recurring events" user={c.get('user')} csrf={c.get('csrf')} active="/recurring" flash={flashOf(c)} wide scripts={['vendor/tabulator.min.js', 'recurring.js']} styles={['vendor/tabulator.min.css']} reviewCount={await reviewCount()}>
    <div class="pagehead"><h1>Recurring events</h1><div class="row"><a class="btn plum" href="/recurring/new">+ Add a recurring event</a><a class="btn ghost" href="/export/recurring.csv">Download CSV</a></div></div>
    <p><a class="simplelink" href="/simple/recurring">Using a keyboard or screen reader? Open the simple table</a></p>
    <p class="muted">Events that repeat on a schedule. They appear on the calendar and in Roundup automatically. ★ "Always include" marks the ones DCTE posts every time. Events set to "Varies" or "Hiatus" don't appear automatically.</p>
    <section class="box"><div id="table"></div></section>
  </AppPage>,
));

// ---------- JSON API ----------

const rowJson = (e: any, venues: Map<string, Venue>) => {
  const it = eventItem(e, venues);
  return { ...e, day: e.date ? dayName(e.date, 'en').slice(0, 3) : '', venue_name: venues.get(e.venue_id)?.name ?? '', where: e.location_text || venues.get(e.venue_id)?.name || '', icons: iconString(it), time: timeLine(it, 'en'), cost: costLine(it, 'en').text };
};

events.get('/api/events', any, async (c) => {
  const from = c.req.query('from') || '0000-01-01', to = c.req.query('to') || '9999-12-31';
  const rows = await (await getDb()).all<any>('SELECT * FROM events WHERE date BETWEEN ? AND ? ORDER BY date, start', from, to);
  const venues = await venueMap();
  const out: any[] = rows.map((e) => rowJson(e, venues));
  if (c.req.query('recurring') === '1') {
    const lo = from < '2000' ? today() : from, hi = to > '2900' ? addDays(lo, 90) : to;
    for (const it of (await itemsBetween(lo, hi)).filter((i) => i.kind === 'recurring')) {
      out.push({ id: it.key, kind: 'recurring', date: it.date, day: dayName(it.date, 'en').slice(0, 3), start: it.start, end: it.end, title: it.title, where: it.location_text || it.venue?.name || '', organizers: it.organizers, cost: costLine(it, 'en').text, icons: iconString(it), status: it.always_include ? 'Always include' : 'Recurring', verified: 0, source: 'Recurring', time: timeLine(it, 'en') });
    }
    out.sort((a, b) => (a.date + (a.start || '99')).localeCompare(b.date + (b.start || '99')));
  }
  return c.json({ ok: true, rows: out });
});

events.get('/api/recurring', any, async (c) => {
  const venues = await venueMap();
  const rows = await listRecords<any>('recurring');
  return c.json({ ok: true, rows: rows.map((r) => ({ ...r, where: r.location_text || venues.get(r.venue_id)?.name || '' })) });
});

for (const table of ['events', 'recurring', 'venues'] as const) {
  events.post(`/api/${table}/:id`, any, async (c) => {
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
    try {
      const ch = await updateRecord(table, P(c, 'id'), body, actorOf(c));
      const row = await getRecord(table, P(c, 'id'));
      return c.json({ ok: true, changed: Object.keys(ch), row: table === 'events' ? rowJson(row, await venueMap()) : row });
    } catch (e) {
      if (e instanceof RecordError) return c.json({ ok: false, error: e.message }, 400);
      throw e;
    }
  });
}

/** For FullCalendar. */
events.get('/api/calendar', any, async (c) => {
  const from = (c.req.query('start') ?? today()).slice(0, 10), to = (c.req.query('end') ?? addDays(today(), 42)).slice(0, 10);
  const its = await itemsBetween(from, to, { includeSkipped: false });
  return c.json(its.map((it) => ({
    id: it.key, title: `${iconString(it)} ${it.title}`.trim(), start: it.start ? `${it.date}T${it.start}` : it.date, allDay: !it.start,
    end: it.end && it.start && it.end > it.start ? `${it.date}T${it.end}` : undefined,
    url: it.kind === 'event' ? `/events/${it.source_id}` : `/recurring/${it.source_id}`,
    classNames: [`k-${it.kind}`, `s-${it.status.toLowerCase().replace(/\s+/g, '-')}`],
  })));
});

/** The live slide preview on the event form. */
events.post('/api/preview.png', any, async (c) => {
  const f = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const venues = await venueMap();
  const venue = [...venues.values()].find((v) => v.name.toLowerCase() === String(f.venue_name ?? '').trim().toLowerCase()) ?? null;
  const num = (x: unknown) => (x === '' || x == null || Number.isNaN(Number(x)) ? null : Number(x));
  const row = {
    id: 'E-preview', date: /^\d{4}-\d{2}-\d{2}$/.test(f.date ?? '') ? f.date : today(), start: String(f.start ?? ''), end: String(f.end ?? ''), time_note: String(f.time_note ?? ''),
    title: String(f.title || 'Your event title'), subtitle: String(f.subtitle ?? ''), venue_id: venue?.id ?? '', location_text: String(f.location_text || (venue ? '' : f.venue_name || '')),
    organizers: String(f.organizers ?? ''), cost_type: String(f.cost_type ?? ''), cost_min: num(f.cost_min), cost_max: num(f.cost_max), registration: String(f.registration ?? ''),
    cost_line: String(f.cost_line ?? ''), benefits: String(f.benefits ?? ''), details: String(f.details ?? ''), trans_centered: f.trans_centered ? 1 : 0, wheelchair: String(f.wheelchair ?? ''),
    asl: f.asl ? 1 : 0, masked: f.masked ? 1 : 0, virtual: f.virtual ? 1 : 0, check_org: f.check_org ? 1 : 0, priority: '', link: '', status: 'Found', verified: 0,
  };
  const it: Item = eventItem(row, venues);
  if (venue) it.venue = venue;
  const lang = f.lang === 'es' ? 'es' : 'en';
  const png = await renderSlide({ kind: 'day', date: it.date, picked: [{ item: it, note: '', sort: 0 }], page: 1, pages: 1 }, { ...DEFAULTS, lang }, null, FEED);
  return c.body(png as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
});

/** Cost line suggestion from the structured fields, for the form. */
events.post('/api/costline', any, async (c) => {
  const f = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const n = (x: unknown) => (x === '' || x == null || Number.isNaN(Number(x)) ? null : Number(x));
  const it = { cost_type: String(f.cost_type ?? ''), cost_min: n(f.cost_min), cost_max: n(f.cost_max), registration: String(f.registration ?? '') };
  return c.json({ ok: true, en: generatedCost(it, 'en'), es: generatedCost(it, 'es') });
});

// ---------- CSV exports (the workbook's columns) ----------

for (const table of ['events', 'recurring', 'venues', 'organizers'] as const) {
  events.get(`/export/${table}.csv`, any, async (c) => {
    const rows = await listRecords<any>(table);
    const head = cols(table);
    await audit(actorOf(c), null, 'export', { table, rows: rows.length });
    return c.body(csv(head, rows.map((r) => head.map((h) => r[h]))), 200, {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="dc-trans-guide-${table}-${today()}.csv"`,
    });
  });
}
