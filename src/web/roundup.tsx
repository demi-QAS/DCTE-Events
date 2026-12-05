/** @jsxImportSource hono/jsx */
// The roundup builder: pick the week, tick events (recurring and one-off), check them, see the mix,
// pick a background, then download the package.

import { Hono, type Context } from 'hono';
import { AppPage, Data, Csrf, type Flash } from './views/layout.js';
import { requireUser, actorOf } from './auth.js';
import { getRoundup, candidates, setPicked, setNote, setOrder, saveSettings, pickedItems, checks, mix, markPosted, THEME_KEYS } from '../domain/roundups.js';
import { weekStartOf, upcomingWeek, weekRange, weekDays, dayName, longDate, timeLine, iconString, locationLine, costLine, isoDay, addDays, showsWheelchair } from '../domain/format.js';
import { slideSpecs, buildPackage, backgroundFor, caption } from '../render/package.js';
import { renderSlide, altText, FEED, STORY, THEMES } from '../render/slides.js';
import { saveUpload, listUploads, getUpload, readUpload } from '../domain/uploads.js';
import { reviewCount } from './events.js';
import { audit } from '../db/store.js';

export const roundup = new Hono();
const P = (c: Context, k: string): string => (c.req.param as (k: string) => string | undefined)(k) ?? '';
const any = requireUser();
const today = () => isoDay(new Date(Date.now() - 5 * 3600_000));
const flashOf = (c: Context): Flash => { const f = c.req.query('ok') ?? c.req.query('err'); return f ? { text: f, err: !!c.req.query('err') } : null; };
const validWeek = (w: string) => /^\d{4}-\d{2}-\d{2}$/.test(w) && !Number.isNaN(Date.parse(w));

roundup.get('/roundup', any, (c) => c.redirect(`/roundup/${upcomingWeek(today())}`));

roundup.get('/roundup/:week', any, async (c) => {
  const w = P(c, 'week');
  if (!validWeek(w)) return c.redirect('/roundup');
  if (weekStartOf(w) !== w) return c.redirect(`/roundup/${weekStartOf(w)}`);
  const r = await getRoundup(w);
  const { all, picked } = await candidates(r);
  const chosen = await pickedItems(r);
  const ch = checks(r, chosen);
  const m = mix(r, chosen);
  const uploads = await listUploads();
  const days = weekDays(w);
  const s = r.settings;
  return c.html(
    <AppPage title={`Roundup ${weekRange(w, 'en')}`} user={c.get('user')} csrf={c.get('csrf')} active="/roundup" flash={flashOf(c)} wide scripts={['roundup.js']} reviewCount={await reviewCount()}>
      <div class="pagehead">
        <div><div class="kicker">WEEKLY ROUNDUP · THURSDAY TO WEDNESDAY</div><h1>{weekRange(w, 'en')}</h1></div>
        <div class="row weeknav">
          <a class="btn small ghost" href={`/roundup/${addDays(w, -7)}`}>← Week before</a>
          <a class="btn small ghost" href={`/roundup/${upcomingWeek(today())}`}>Upcoming week</a>
          <a class="btn small ghost" href={`/roundup/${addDays(w, 7)}`}>Week after →</a>
          <label class="sub">Jump to <input type="date" id="jump" value={w} /></label>
        </div>
      </div>
      {r.posted_at && <div class="banner">Marked posted on {r.posted_at.slice(0, 10)}. You can still change it and download again.</div>}

      <div class="steps3">
        <a href="#pick" class="on">1 · Choose events</a><a href="#look">2 · Pick the look</a><a href="#get">3 · Check &amp; download</a>
      </div>

      <div class="rgrid">
        <section class="box" id="pick">
          <h2>1 · Choose events <span class="muted" data-pickcount>{chosen.length} chosen</span></h2>
          <p class="muted">Everything happening this week, day by day. Check the box next to each event you want in the post. Regular events are marked ↻; ★ means DCTE always posts it. Nothing is chosen until you choose it. <a href={`/events/new?date=${w}`}>Add an event</a> if something's missing.</p>
          <div class="row filters"><button type="button" class="btn small" id="tickstars">Add all ★ events</button><label class="check slim"><input type="checkbox" id="onlypicked" /> <span>Show only chosen events</span></label><label class="check slim"><input type="checkbox" id="hidefound" /> <span>Hide regular events without a ★</span></label></div>
          {days.map((d) => {
            const its = all.filter((i) => i.date === d);
            return (
              <div class="dayblock" data-day={d}>
                <h3>{longDate(d, 'en')} <span class="muted" data-daycount={d}></span></h3>
                {!its.length && <p class="muted">Nothing on the calendar this day. Its slide will show only the date{s.hideEmpty ? ' (or be left out, because "Hide days with no events" is on)' : ''}.</p>}
                <ul class="picklist">{its.map((it) => {
                  const p = picked.get(it.key);
                  const flags = ch.filter((x) => x.key === it.key);
                  return (
                    <li class={`pick${p ? ' on' : ''}${it.kind === 'recurring' ? ' rec' : ''}${it.kind === 'recurring' && !it.always_include ? ' meh' : ''}`} data-key={it.key}>
                      <label class="pickrow">
                        <input type="checkbox" data-pick={it.key} checked={!!p} />
                        <span class="pt">
                          <b>{it.kind === 'recurring' ? (it.always_include ? '★ ↻ ' : '↻ ') : ''}{it.title}</b>
                          <span class="pm">@ {timeLine(it, 'en') || 'time?'} {iconString(it)} · {locationLine(it, 'en') || 'where?'} · {costLine(it, 'en').text || 'cost?'}{it.organizers ? ` · ${it.organizers}` : ''}</span>
                          {it.kind === 'event' && <span class={`tag ${it.verified ? 'ok' : 'todo'}`}>{it.verified ? 'Verified' : 'Not verified'}</span>}
                          {it.kind === 'event' && it.status === 'Posted' && <span class="tag">Posted before</span>}
                        </span>
                      </label>
                      <div class="pickmore" hidden={!p}>
                        <div class="row">
                          {it.kind === 'event' && <label class="check slim"><input type="checkbox" data-verify={it.source_id} checked={!!it.verified} /> <span>Verified: I checked the date, time, host and accessibility</span></label>}
                          {it.kind === 'event' && it.venue?.wheelchair === 'Partial' && !it.wheelchair && <span class="row access-q">♿ at {it.venue.name}? <button class="btn small ghost" data-wheel={it.source_id} data-v="Yes">Yes, accessible floor</button><button class="btn small ghost" data-wheel={it.source_id} data-v="No">No</button><button class="btn small ghost" data-check={it.source_id}>🧡 Check with organizers</button></span>}
                          <a class="small" href={it.kind === 'event' ? `/events/${it.source_id}` : `/recurring/${it.source_id}`} target="_blank" rel="noopener">Edit ↗</a>
                        </div>
                        <label class="sub">Extra line for this week only (disclosure, change, reminder)<input type="text" data-note={it.key} value={p?.note ?? ''} maxlength={160} placeholder='e.g. "Location changed this week", "Cash only"' /></label>
                        <div class="row order"><button class="btn small ghost" data-move={it.key} data-dir="-1" aria-label="Move up">↑</button><button class="btn small ghost" data-move={it.key} data-dir="1" aria-label="Move down">↓</button><span class="muted">Order within the day (start time by default)</span></div>
                      </div>
                      {flags.length > 0 && <ul class="flags">{flags.map((f) => <li class={f.level}>{f.text}</li>)}</ul>}
                    </li>
                  );
                })}</ul>
              </div>
            );
          })}
        </section>

        <aside class="rside">
          <section class="box sticky" id="mix" aria-live="polite">
            <h2>Mix meter</h2>
            <p class="muted">How the chosen events line up with DCTE's priorities.</p>
            <div class="meter">
              {m.rows.map((row) => <div class={`mrow${row.priority ? ' pri' : ''}`}><span>{row.priority ? `${row.priority}. ` : ''}{row.label}</span><b>{row.n}</b><i style={`width:${m.total ? Math.round((row.n / m.total) * 100) : 0}%`}></i></div>)}
            </div>
            <div class="tiles mini3">
              <div class="tile"><div class="n">{m.total}</div><div class="l">events</div></div>
              <div class="tile"><div class="n">{m.organizers}</div><div class="l">organizers</div></div>
              <div class="tile"><div class="n">{m.totalSlides}</div><div class="l">slides (of 20)</div></div>
            </div>
            <p class="small">Day slides average <b>{m.avgPerDay}</b> a day (the doc aims for about 1.5).{m.busiestVenue ? ` Most-used venue: ${m.busiestVenue}.` : ''}</p>
            <div class="perday">{m.perDay.map((d) => <span title={longDate(d.date, 'en')}><b>{dayName(d.date, 'en').slice(0, 3)}</b> {d.events}/{d.slides}▭</span>)}</div>
            <p class="muted small">Each day: events chosen / slides it will take</p>
          </section>
        </aside>
      </div>

      <section class="box" id="look">
        <h2>2 · Pick the look</h2>
        <form class="lookform" data-settings={r.id}>
          <div class="themes">
            {THEME_KEYS.map((k) => <label class="themecard"><input type="radio" name="theme" value={k} checked={s.theme === k} /><span><i class={`swatch t-${k}`}></i>{THEMES[k].label}</span></label>)}
          </div>
          <div class="bgpick" hidden={s.theme !== 'photo'}>
            <p><b>Background photo.</b> PNG or JPG, up to 8 MB. The app darkens the photo so the text stays readable; move the "Darkness" slider until it looks right.</p>
            <div class="thumbs">{uploads.map((u) => <label class="thumb pickable"><input type="radio" name="background" value={u.id} checked={s.background === u.id} /><img src={`/uploads/${u.id}`} alt={u.label || 'Background photo'} loading="lazy" /></label>)}</div>
            <label class="filepick">Upload a photo<input type="file" accept="image/png,image/jpeg" id="bgfile" /></label>
            <label class="sub">Darkness <input type="range" name="overlay" min="0.2" max="0.85" step="0.05" value={String(s.overlay)} /></label>
          </div>
          <div class="row">
            <fieldset class="seg"><legend>Language</legend>
              <label><input type="radio" name="lang" value="en" checked={s.lang === 'en'} /> English</label>
              <label><input type="radio" name="lang" value="es" checked={s.lang === 'es'} /> Español</label>
            </fieldset>
            <fieldset class="seg"><legend>Headline font</legend>
              <label><input type="radio" name="font" value="bubbly" checked={s.font === 'bubbly'} /> Bubbly (Lilita One)</label>
              <label><input type="radio" name="font" value="serif" checked={s.font === 'serif'} /> P990 serif (Fraunces)</label>
            </fieldset>
          </div>
          <div class="row">
            <label class="check slim"><input type="checkbox" name="cover" checked={s.cover} /> <span>Cover slide</span></label>
            <label class="check slim"><input type="checkbox" name="key" checked={s.key} /> <span>Accessibility key</span></label>
            <label class="check slim"><input type="checkbox" name="cta" checked={s.cta} /> <span>Closing "follow us" slide</span></label>
            <label class="check slim"><input type="checkbox" name="hideEmpty" checked={s.hideEmpty} /> <span>Hide days with no events</span></label>
            <label class="check slim"><input type="checkbox" name="stories" checked={s.stories} /> <span>Also make Instagram Story versions</span></label>
          </div>
          <div class="row">
            <label class="sub">Handle in the corner<input type="text" name="handle" value={s.handle} maxlength={40} /></label>
            <label class="sub grow">Note on the cover (optional)<input type="text" name="coverNote" value={s.coverNote} maxlength={120} placeholder='e.g. "Pride week edition"' /></label>
          </div>
          {s.lang === 'es' && <p class="notice">Spanish slides translate the fixed words, days, dates and prices. Event titles and organizer names stay as written. Have a Spanish speaker on the team read the first one.</p>}
        </form>
        <h3>Preview</h3>
        <div class="slidestrip" data-week={w} data-count={(await slideSpecs(r)).length} data-stamp={r.updated_at}></div>
      </section>

      <section class="box" id="get">
        <h2>3 · Check &amp; download</h2>
        {ch.filter((x) => x.level === 'stop').length > 0 ? (
          <div class="alert"><b>To fix before the final download:</b>
            <ul>{ch.filter((x) => x.level === 'stop' && !x.text.includes('marked verified')).map((x) => <li>{x.text}</li>)}
              {ch.some((x) => x.text.includes('marked verified')) && <li>{ch.filter((x) => x.text.includes('marked verified')).length} chosen events aren't verified yet. In step 1, check "Verified" on each one after you've confirmed its details.</li>}</ul>
            You can still download a draft to look at.</div>
        ) : chosen.length ? <div class="flash">Every chosen event is verified and complete. 🎉</div> : <p class="muted">Choose some events in step 1 first.</p>}
        {ch.filter((x) => x.level === 'warn' && !x.key).map((x) => <p class="notice">{x.text}</p>)}
        <div class="row">
          <a class={`btn plum${ch.some((x) => x.level === 'stop') ? ' disabled' : ''}`} href={ch.some((x) => x.level === 'stop') ? '#get' : `/roundup/${w}/package.zip`} aria-disabled={ch.some((x) => x.level === 'stop') ? 'true' : undefined}>Download the package (.zip)</a>
          <a class="btn ghost" href={`/roundup/${w}/package.zip?draft=1`}>Download a draft</a>
          <a class="btn ghost" href={`/roundup/${w}/roundup.pdf`}>Just the PDF</a>
        </div>
        <p class="muted">The zip file has: the slides for your Instagram post, Story versions, a PDF for printing, the post caption, and a written description of each slide for screen readers (alt text).</p>
        <div class="cols">
          <div><h3><label for="caption">Caption</label></h3><textarea class="captionbox" readonly id="caption">{caption(r, await slideSpecs(r))}</textarea><button class="btn small ghost" data-copy-from="caption">Copy caption</button></div>
          <div><h3>After you post</h3><p>Once it's on Instagram, press this. It marks these events as posted so they aren't chosen again next week.</p>
            <form method="post" action={`/roundup/${w}/posted`}><Csrf v={c.get('csrf')} /><button class="btn" data-confirm="Mark the events in this post as posted?">Mark this roundup posted</button></form></div>
        </div>
      </section>
    </AppPage>,
  );
});

// ---------- API ----------

const roundupFor = async (c: Context) => { const w = P(c, 'week'); return validWeek(w) ? getRoundup(w) : null; };

roundup.post('/api/roundup/:week/pick', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.json({ ok: false, error: 'Bad week.' }, 400);
  const b = await c.req.json<{ key: string; on: boolean }>();
  await setPicked(r.id, String(b.key), !!b.on, actorOf(c));
  return c.json({ ok: true });
});
roundup.post('/api/roundup/:week/note', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.json({ ok: false }, 400);
  const b = await c.req.json<{ key: string; note: string }>();
  await setNote(r.id, String(b.key), String(b.note ?? ''));
  return c.json({ ok: true });
});
roundup.post('/api/roundup/:week/move', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.json({ ok: false }, 400);
  const b = await c.req.json<{ key: string; dir: number }>();
  const picked = await pickedItems(r);
  const it = picked.find((p) => p.item.key === b.key);
  if (!it) return c.json({ ok: false, error: 'Pick it first.' }, 400);
  const sameDay = picked.filter((p) => p.item.date === it.item.date);
  const i = sameDay.indexOf(it), j = i + (b.dir < 0 ? -1 : 1);
  if (j < 0 || j >= sameDay.length) return c.json({ ok: true });
  [sameDay[i], sameDay[j]] = [sameDay[j], sameDay[i]];
  // Keep everyone else's order, rewrite this day's in its new order.
  const keys = picked.map((p) => p.item.key);
  const dayKeys = sameDay.map((p) => p.item.key);
  let k = 0;
  await setOrder(r.id, keys.map((key) => (dayKeys.includes(key) ? dayKeys[k++] : key)));
  return c.json({ ok: true });
});
roundup.post('/api/roundup/:week/settings', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.json({ ok: false }, 400);
  const s = await saveSettings(r.id, await c.req.json(), actorOf(c));
  return c.json({ ok: true, settings: s, count: (await slideSpecs({ ...r, settings: s })).length });
});
roundup.get('/api/roundup/:week/state', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.json({ ok: false }, 400);
  const chosen = await pickedItems(r);
  const specs = await slideSpecs(r);
  return c.json({ ok: true, count: specs.length, checks: checks(r, chosen), mix: mix(r, chosen), alts: specs.map((s) => altText(s, r.settings)), caption: caption(r, specs) });
});

roundup.get('/roundup/:week/slide/:n{[0-9]+\\.png}', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.text('Bad week', 400);
  const specs = await slideSpecs(r);
  const spec = specs[parseInt(P(c, 'n'), 10) - 1];
  if (!spec) return c.text('No such slide', 404);
  const png = await renderSlide(spec, r.settings, await backgroundFor(r.settings), c.req.query('story') ? STORY : FEED);
  return c.body(png as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=60' });
});

roundup.get('/roundup/:week/package.zip', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.text('Bad week', 400);
  const draft = !!c.req.query('draft');
  if (!draft && checks(r, await pickedItems(r)).some((x) => x.level === 'stop')) return c.redirect(`/roundup/${r.week_start}?err=${encodeURIComponent('Fix the items under "Check & download" first, or download a draft.')}#get`);
  const { zip } = await buildPackage(r, { draft });
  await audit(actorOf(c), `roundup:${r.week_start}`, 'roundup.download', { draft });
  return c.body(zip as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="dc-trans-guide-${r.week_start}${draft ? '-DRAFT' : ''}.zip"` });
});
roundup.get('/roundup/:week/roundup.pdf', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.text('Bad week', 400);
  const { unzipSync } = await import('fflate');
  const { zip } = await buildPackage({ ...r, settings: { ...r.settings, stories: false } }, { draft: true });
  const pdf = unzipSync(zip)['print/roundup.pdf'];
  return c.body(pdf as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="dc-trans-guide-${r.week_start}.pdf"` });
});
roundup.post('/roundup/:week/posted', any, async (c) => {
  const r = await roundupFor(c); if (!r) return c.text('Bad week', 400);
  const n = await markPosted(r, actorOf(c));
  return c.redirect(`/roundup/${r.week_start}?ok=${encodeURIComponent(`${n} events marked Posted.`)}`);
});

// ---------- background photos ----------

roundup.post('/api/uploads', any, async (c) => {
  const b = await c.req.parseBody();
  const f = b.file;
  if (!(f instanceof File)) return c.json({ ok: false, error: 'Pick a photo.' }, 400);
  try {
    const u = await saveUpload(new Uint8Array(await f.arrayBuffer()), String(f.name ?? '').slice(0, 80), actorOf(c));
    return c.json({ ok: true, id: u.id });
  } catch (e) { return c.json({ ok: false, error: (e as Error).message }, 400); }
});
roundup.get('/uploads/:id', any, async (c) => {
  const u = await getUpload(P(c, 'id'));
  const bytes = u && readUpload(u);
  if (!u || !bytes) return c.text('Not found', 404);
  return c.body(bytes as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': u.mime, 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': 'inline' });
});

// Quick toggles from the picklist reuse the events API (verified, wheelchair, check_org).
export { showsWheelchair };
