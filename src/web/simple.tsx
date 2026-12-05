/** @jsxImportSource hono/jsx */
// Plain HTML tables of events, recurring events and venues: the same data as the spreadsheet-style lists,
// built for keyboards and screen readers. Every row links to its own (fully labeled) edit form.

import { Hono, type Context } from 'hono';
import { AppPage } from './views/layout.js';
import { requireUser } from './auth.js';
import { getDb } from '../db/store.js';
import { itemsBetween, venueMap, eventItem } from '../domain/items.js';
import { iconString, timeLine, costLine, longDate, isoDay, addDays, type Venue } from '../domain/format.js';
import { reviewCount } from './events.js';

export const simple = new Hono();
const any = requireUser();
const today = () => isoDay(new Date(Date.now() - 5 * 3600_000));
const okDate = (s: string | undefined, d: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : d);

const ACCESS_WORDS: Record<string, string> = { '💗': 'trans-centered', '♿': 'wheelchair accessible', '🤟': 'ASL', '😷': 'masked', '💻': 'virtual', '🧡': 'check with organizers' };
const accessText = (icons: string) => [...icons].map((ch) => ACCESS_WORDS[ch]).filter(Boolean).join(', ') || '—';

simple.get('/simple/events', any, async (c: Context) => {
  const from = okDate(c.req.query('from'), today()), to = okDate(c.req.query('to'), addDays(today(), 30));
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const withRec = c.req.query('recurring') === '1';
  const items = (await itemsBetween(from, to, { includeSkipped: true })).filter((i) => (withRec || i.kind === 'event') && (!q || `${i.title} ${i.organizers} ${i.venue?.name ?? ''} ${i.location_text}`.toLowerCase().includes(q)));
  return c.html(
    <AppPage title="Events (simple table)" user={c.get('user')} csrf={c.get('csrf')} active="/events" reviewCount={await reviewCount()}>
      <div class="pagehead"><h1>Events: simple table</h1><div class="row"><a class="btn plum" href="/events/new?quick=1">Add an event</a><a class="btn ghost" href="/events">Spreadsheet view</a></div></div>
      <form method="get" class="row toolbar box" aria-label="Filter events">
        <label class="sub">From <input type="date" name="from" value={from} /></label>
        <label class="sub">To <input type="date" name="to" value={to} /></label>
        <label class="sub grow">Search <input type="search" name="q" value={q} /></label>
        <label class="check slim"><input type="checkbox" name="recurring" value="1" checked={withRec} /> <span>Include recurring</span></label>
        <button class="btn small">Show</button>
      </form>
      <div class="tablewrap"><table class="simple-a11y">
        <caption>{items.length} events from {longDate(from, 'en')} to {longDate(to, 'en')}</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Time</th><th scope="col">Event</th><th scope="col">Where</th><th scope="col">Hosted by</th><th scope="col">Cost</th><th scope="col">Access</th><th scope="col">Status</th></tr></thead>
        <tbody>{items.map((i) => (
          <tr>
            <td>{longDate(i.date, 'en')}</td><td>{timeLine(i, 'en')}</td>
            <th scope="row"><a href={i.kind === 'event' ? `/events/${i.source_id}` : `/recurring/${i.source_id}`}>{i.title}</a>{i.kind === 'recurring' ? ' (recurring)' : ''}</th>
            <td>{i.location_text || i.venue?.name || '—'}</td><td>{i.organizers || '—'}</td><td>{costLine(i, 'en').text || '—'}</td>
            <td>{accessText(iconString(i))}</td><td>{i.kind === 'event' ? `${i.status}${i.verified ? ', verified' : ', not verified'}` : i.always_include ? 'Always include' : 'Recurring'}</td>
          </tr>))}</tbody>
      </table></div>
    </AppPage>,
  );
});

simple.get('/simple/recurring', any, async (c) => {
  const venues = await venueMap();
  const rows = await (await getDb()).all<any>('SELECT * FROM recurring ORDER BY category, title COLLATE NOCASE');
  return c.html(
    <AppPage title="Recurring (simple table)" user={c.get('user')} csrf={c.get('csrf')} active="/recurring" reviewCount={await reviewCount()}>
      <div class="pagehead"><h1>Recurring events: simple table</h1><div class="row"><a class="btn plum" href="/recurring/new?quick=1">Add a recurring event</a><a class="btn ghost" href="/recurring">Spreadsheet view</a></div></div>
      <div class="tablewrap"><table class="simple-a11y">
        <caption>{rows.length} recurring events</caption>
        <thead><tr><th scope="col">Event</th><th scope="col">When</th><th scope="col">Where</th><th scope="col">Hosted by</th><th scope="col">Trans-centered</th><th scope="col">Always include</th><th scope="col">Status</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr><th scope="row"><a href={`/recurring/${r.id}`}>{r.title}</a></th>
            <td>{r.repeats === 'Weekly' ? 'Every' : r.weeks} {r.day}{r.start ? `, ${timeLine({ start: r.start, end: r.end, time_note: r.time_note }, 'en')}` : ''}</td>
            <td>{r.location_text || venues.get(r.venue_id)?.name || '—'}</td><td>{r.organizers || '—'}</td>
            <td>{r.trans_centered ? 'Yes' : 'No'}</td><td>{r.always_include ? 'Yes' : 'No'}</td><td>{r.active}</td></tr>))}</tbody>
      </table></div>
    </AppPage>,
  );
});

simple.get('/simple/venues', any, async (c) => {
  const noAddr = c.req.query('noaddress') === '1';
  const rows = await (await getDb()).all<Venue & { uses: number }>(`SELECT v.*, (SELECT COUNT(*) FROM events e WHERE e.venue_id = v.id) + (SELECT COUNT(*) FROM recurring r WHERE r.venue_id = v.id) AS uses
    FROM venues v ${noAddr ? "WHERE v.address = ''" : ''} ORDER BY uses DESC, v.name COLLATE NOCASE`);
  return c.html(
    <AppPage title="Venues (simple table)" user={c.get('user')} csrf={c.get('csrf')} active="/venues" reviewCount={await reviewCount()}>
      <div class="pagehead"><h1>Venues: simple table</h1><div class="row"><a class="btn plum" href="/venues/new">Add a venue</a><a class="btn ghost" href="/venues">Spreadsheet view</a></div></div>
      <p><a href={noAddr ? '/simple/venues' : '/simple/venues?noaddress=1'}>{noAddr ? 'Show all venues' : 'Show only venues with no address'}</a></p>
      <div class="tablewrap"><table class="simple-a11y">
        <caption>{rows.length} venues, most-used first</caption>
        <thead><tr><th scope="col">Venue</th><th scope="col">Address</th><th scope="col">Wheelchair</th><th scope="col">Access notes</th><th scope="col">Links</th><th scope="col">Events</th></tr></thead>
        <tbody>{rows.map((v) => (
          <tr><th scope="row"><a href={`/venues/${v.id}`}>{v.name}</a></th><td>{v.address || 'Missing'}</td>
            <td>{v.wheelchair}{v.never_accessible ? ' (never marked accessible)' : ''}</td><td>{v.access_notes || '—'}</td>
            <td>{v.website && <a href={v.website} target="_blank" rel="noopener">Website<span class="sr"> for {v.name} (opens in a new tab)</span></a>}{v.website && v.instagram ? ' · ' : ''}{v.instagram && <a href={v.instagram} target="_blank" rel="noopener">Instagram<span class="sr"> for {v.name} (opens in a new tab)</span></a>}{!v.website && !v.instagram ? '—' : ''}</td>
            <td>{v.uses}</td></tr>))}</tbody>
      </table></div>
    </AppPage>,
  );
});

export { eventItem };
