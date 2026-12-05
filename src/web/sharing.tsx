/** @jsxImportSource hono/jsx */
// Share links (made from the events list), the calendar subscribe feed, and the public pages behind them.

import { Hono, type Context } from 'hono';
import { AppPage, ShorePage, Csrf, type Flash } from './views/layout.js';
import { requireUser, actorOf } from './auth.js';
import { createShare, listShares, revokeShare, openShare, feedToken, checkFeedToken, feedItems, ics, googleLink, itemsCsv } from '../domain/shares.js';
import { publicUrl } from '../email/gmail.js';
import { googleMapsLink } from '../domain/geocode.js';
import { reviewCount } from './events.js';
import { longDate, timeLine, locationLine, costLine, detailLine, hostLine, iconString, isoDay } from '../domain/format.js';

export const sharing = new Hono();
const P = (c: Context, k: string): string => (c.req.param as (k: string) => string | undefined)(k) ?? '';
const any = requireUser();
const base = (c: Context) => publicUrl(new URL(c.req.url).origin);
const flashOf = (c: Context): Flash => { const f = c.req.query('ok') ?? c.req.query('err'); return f ? { text: f, err: !!c.req.query('err') } : null; };
const today = () => isoDay(new Date(Date.now() - 5 * 3600_000));

sharing.post('/api/shares', any, async (c) => {
  const b = await c.req.json<{ title?: string; keys?: string[] }>().catch(() => ({} as { title?: string; keys?: string[] }));
  try {
    const t = await createShare(String(b.title ?? ''), Array.isArray(b.keys) ? b.keys.map(String) : [], actorOf(c));
    const url = `${base(c)}/s/${t}`;
    return c.json({ ok: true, url, csv: `${url}.csv`, ics: `${url}.ics` });
  } catch (e) { return c.json({ ok: false, error: (e as Error).message }, 400); }
});

sharing.get('/shares', any, async (c) => {
  const shares = await listShares();
  const feed = `${base(c)}/cal/${await feedToken()}.ics`;
  const webcal = feed.replace(/^https?:/, 'webcal:');
  return c.html(
    <AppPage title="Share & subscribe" user={c.get('user')} csrf={c.get('csrf')} active="/shares" flash={flashOf(c)} reviewCount={await reviewCount()}>
      <h1>Share &amp; subscribe</h1>
      <div class="cols">
        <section class="box">
          <h2>Subscribe to the DCTE calendar</h2>
          <p>Approved and posted events, plus recurring events marked "Always include", in your own calendar app. It updates on its own.</p>
          <div class="linkbox"><input readonly value={feed} aria-label="Subscribe link" /><button class="btn small" data-copy={feed}>Copy</button></div>
          <ol class="steps">
            <li><b>Google Calendar:</b> on a computer, open calendar.google.com → the + next to "Other calendars" → <i>From URL</i> → paste the link → <i>Add calendar</i>. Google refreshes subscribed calendars on its own schedule (often every several hours), so new events can lag.</li>
            <li><b>Apple Calendar (iPhone, Mac):</b> <a href={webcal}>tap here to subscribe</a>, or File → New Calendar Subscription and paste the link.</li>
            <li><b>Outlook:</b> Add calendar → Subscribe from web → paste the link.</li>
          </ol>
          <p class="muted">Anyone with the link can see these events. That's the point, but if it lands somewhere it shouldn't, the admin can replace it in Settings.</p>
        </section>
        <section class="box">
          <h2>Share links</h2>
          <p>To make one, go to the <a href="/events">Events page</a>, check the events you want, and press "Share selected". Each link opens a page anyone can view (but not change), with Add to Google Calendar buttons, a calendar file and a CSV.</p>
          {shares.length ? <div class="tablewrap"><table class="list">
            <thead><tr><th>Title</th><th>Events</th><th>Made by</th><th>Views</th><th><span class="sr">Actions</span></th></tr></thead>
            <tbody>{shares.map((s) => (
              <tr class={s.live ? '' : 'dim'}>
                <td>{s.live ? <a href={`/s/${s.token}`} target="_blank" rel="noopener">{s.title}</a> : s.title}<br /><small class="muted">{s.created_at.slice(0, 10)}{s.revoked_at ? ' · revoked' : !s.live ? ' · expired' : s.expires_at ? ` · until ${s.expires_at.slice(0, 10)}` : ''}</small></td>
                <td>{s.count}</td><td>{s.name ?? s.created_by}</td><td>{s.views}</td>
                <td class="row">{s.live && <><button class="btn small ghost" data-copy={`${base(c)}/s/${s.token}`}>Copy link</button>
                  <form method="post" action={`/shares/${s.id}/revoke`}><Csrf v={c.get('csrf')} /><button class="btn small danger" data-confirm="Revoke this link? It stops working right away.">Revoke</button></form></>}</td>
              </tr>))}</tbody>
          </table></div> : <p class="muted">No share links yet.</p>}
        </section>
      </div>
    </AppPage>,
  );
});

sharing.post('/shares/:id/revoke', any, async (c) => { await revokeShare(Number(P(c, 'id')), actorOf(c)); return c.redirect('/shares?ok=Revoked.'); });

// ---------- public ----------

const Gone = () => (
  <ShorePage title="Link not available"><main class="gate rise" id="main"><div class="kicker">DC TRANS GUIDE</div><h1>This link isn't available</h1><p style="font-size:18px">It may have expired or been switched off. Follow @dctransexpansive for this week's events.</p></main></ShorePage>
);

sharing.get('/s/:token', async (c) => {
  const raw = P(c, 'token');
  const ext = raw.match(/\.(csv|ics)$/)?.[1];
  const token = raw.replace(/\.(csv|ics)$/, '');
  const s = await openShare(token);
  if (!s) return ext ? c.text('Not available', 404) : c.html(<Gone />, 404);
  if (ext === 'csv') return c.body(itemsCsv(s.items), 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'inline; filename="dc-trans-guide-events.csv"', 'Access-Control-Allow-Origin': '*' });
  if (ext === 'ics') return c.body(await ics(s.share.title, s.items), 200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="dc-trans-guide.ics"' });
  const days = [...new Set(s.items.map((i) => i.date))];
  return c.html(
    <ShorePage title={s.share.title} waves={false}>
      <main class="sharepage" id="main">
        <div class="kicker">DC TRANS EXPANSIVE · DC TRANS GUIDE</div>
        <h1>{s.share.title}</h1>
        <div class="row">
          <a class="btn small" href={`/s/${token}.ics`}>Add all to my calendar (.ics)</a>
          <a class="btn small ghost" href={`/s/${token}.csv`}>Download CSV</a>
        </div>
        <p class="muted">Details change. Check with organizers before you go. Accessibility: 💗 trans-centered · ♿ wheelchair accessible · 🤟 ASL · 😷 masked · 💻 virtual · 🧡 check with organizers.</p>
        {days.map((d) => (
          <section>
            <h2>{longDate(d, 'en')}</h2>
            {s.items.filter((i) => i.date === d).map((it) => (
              <article class="sharecard">
                <h3>{it.title}{it.subtitle && <><br /><small>{it.subtitle}</small></>}</h3>
                <p><b>@ {timeLine(it, 'en')}</b> {iconString(it)}</p>
                <p>📍 {it.venue?.website || it.venue?.instagram ? <a href={it.venue.website || it.venue.instagram} target="_blank" rel="noopener">{locationLine(it, 'en')}</a> : locationLine(it, 'en')}
                  {it.venue?.address ? <> · {it.venue.address} · <a href={googleMapsLink(it.venue.name, it.venue.address)} target="_blank" rel="noopener">Directions ↗</a></> : ''}</p>
                {costLine(it, 'en').text && <p>{costLine(it, 'en').text}</p>}
                {detailLine(it, 'en') && <p>{detailLine(it, 'en')}</p>}
                {hostLine(it, 'en') && <p>{hostLine(it, 'en')}</p>}
                <div class="row"><a class="btn small ghost" href={googleLink(it)} target="_blank" rel="noopener">Add to Google Calendar</a>{it.link && <a class="btn small ghost" href={it.link} target="_blank" rel="noopener nofollow">Details / RSVP</a>}</div>
              </article>
            ))}
          </section>
        ))}
      </main>
    </ShorePage>,
  );
});

sharing.get('/cal/:file', async (c) => {
  const token = P(c, 'file').replace(/\.ics$/, '');
  if (!(await checkFeedToken(token))) return c.text('Not found', 404);
  const { items, recurring } = await feedItems(today());
  return c.body(await ics('DC Trans Guide (DC Trans Expansive)', items, recurring, { today: today() }), 200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'public, max-age=1800' });
});
