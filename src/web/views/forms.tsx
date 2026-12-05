/** @jsxImportSource hono/jsx */
// The event form. Adding an event walks through The Tide (one short wave at a time, from Community
// Reports); editing shows every wave at once. Recurring events use the same pieces plus a schedule.

import { COST_TYPES, REGISTRATION, STATUSES, PRIORITIES, DAYS, REPEATS, ACTIVE } from '../../domain/records.js';
import { Csrf, Data, Wash } from './layout.js';
import type { Venue } from '../../domain/format.js';

type Row = Record<string, any>;
const v = (r: Row, k: string) => (r[k] == null ? '' : String(r[k]));

const Chips = (p: { name: string; options: readonly string[]; value: string; blank?: string }) => (
  <div class="chips">
    {p.blank && <label class="chip"><input type="radio" name={p.name} value="" checked={!p.value} /><span>{p.blank}</span></label>}
    {p.options.map((o) => <label class="chip"><input type="radio" name={p.name} value={o} checked={p.value === o} /><span>{o}</span></label>)}
  </div>
);
const Toggle = (p: { name: string; label: string; on: boolean; hint?: string }) => (
  <label class="check"><input type="checkbox" name={p.name} value="1" checked={p.on} /><span><b>{p.label}</b>{p.hint && <><br /><small class="muted">{p.hint}</small></>}</span></label>
);
/** One question. Text inputs get a real <label for>; groups of choices get a fieldset and legend. */
const Q = (p: { label: string; help?: string; children: any; for?: string; group?: boolean }) => (p.group ? (
  <fieldset class="q"><legend class="qlabel">{p.label}</legend>{p.help && <div class="help">{p.help}</div>}{p.children}</fieldset>
) : (
  <div class="q"><label class="qlabel" for={p.for}>{p.label}</label>{p.help && <div class="help" id={p.for ? `${p.for}-h` : undefined}>{p.help}</div>}{p.children}</div>
));

function Screen(p: { id: string; n: number; total: number; title: string; kicker: string; children: any; back?: string; next?: string; last?: boolean }) {
  return (
    <section class="screen" id={p.id} data-kicker={`STEP ${p.n} OF ${p.total} · ${p.kicker}`}>
      <div class="wave-head"><div class="kicker">STEP {p.n} OF {p.total}</div><h2>{p.title}</h2></div>
      {p.children}
      <div class="wave-end noprint tide-only">
        {p.next && <a class="btn" href={`#${p.next}`}>Next</a>}
        {p.back && <a class="btn ghost" href={`#${p.back}`}>Back</a>}
      </div>
    </section>
  );
}

export function EventForm(p: { row: Row; venues: Venue[]; csrf: string; action: string; mode: 'new' | 'edit'; error?: string; recurring?: boolean; canDelete?: boolean; quick?: boolean; dup?: { id: string; title: string } }) {
  const r = p.row;
  const venueName = p.venues.find((x) => x.id === r.venue_id)?.name ?? '';
  const pri = String(r.priority ?? '').split(',').map((s) => s.trim());
  const total = 6;
  return (
    <form method="post" action={p.action} id="eventform" class={`eventform ${p.mode === 'new' && !p.quick ? 'tide' : 'stacked'}`} data-mode={p.mode} data-recurring={p.recurring ? '1' : ''}>
      {p.quick && <input type="hidden" name="_quick" value="1" />}
      <Csrf v={p.csrf} />
      <Data id="venues-data" value={p.venues.map((x) => ({ id: x.id, name: x.name, wheelchair: x.wheelchair, never: x.never_accessible, notes: x.access_notes, address: x.address }))} />
      {p.mode === 'new' && !p.quick && <Wash />}
      {p.error && <div class="alert" role="alert">{p.error}</div>}
      {p.dup && <div class="alert" role="alert"><p><b>This looks like a duplicate</b> of <a href={`/events/${p.dup.id}`} target="_blank" rel="noopener">{p.dup.title} ({p.dup.id}) ↗</a> on the same date.</p>
        <label class="check"><input type="checkbox" name="_dup" value="ok" /><span>It's a different event. Add it anyway.</span></label></div>}
      <div class="formcols">
        <div class="formmain">
          <Screen id="w1" n={1} total={total} kicker="WHAT" title={p.recurring ? 'What is the recurring event?' : 'What is it?'} next="w2">
            <Q label="Title, exactly as the organizers wrote it" help="The slide upper-cases it and splits at the first colon onto a second line." for="f-title">
              <input id="f-title" aria-describedby="f-title-h" type="text" name="title" value={v(r, 'title')} required maxlength={300} autocomplete="off" />
            </Q>
            {!p.recurring && <Q label="Subtitle (optional)" help='A clearer description in your words, e.g. "Drag King Show". Goes on its own line.' for="f-subtitle"><input id="f-subtitle" aria-describedby="f-subtitle-h" type="text" name="subtitle" value={v(r, 'subtitle')} maxlength={160} /></Q>}
            <Q label="Hosted by" help="Use the organizers' own names. Separate several with &." for="f-organizers"><input id="f-organizers" aria-describedby="f-organizers-h" type="text" name="organizers" value={v(r, 'organizers')} maxlength={300} /></Q>
            <Q label="Link" help="Where people RSVP or read more." for="f-link"><input id="f-link" aria-describedby="f-link-h" type="url" name="link" value={v(r, 'link')} placeholder="https://" maxlength={600} /></Q>
            <Q label="What does it center?" help="DCTE's priority list. Feeds the mix meter." group>
              <div class="chips">{PRIORITIES.map((o) => <label class="chip"><input type="checkbox" name="priority" value={o} checked={pri.includes(o)} /><span>{o}</span></label>)}</div>
            </Q>
            {p.recurring && <Q label="Category" for="f-category"><input id="f-category" type="text" name="category" value={v(r, 'category')} list="cats" maxlength={60} /><datalist id="cats">{['Arts', 'Book clubs', 'Games sports & hobbies', 'Mutual aid', 'Nightlife', 'Social', 'Support & discussion groups', 'Trans liberation', 'Wellness'].map((x) => <option value={x} />)}</datalist></Q>}
          </Screen>

          <Screen id="w2" n={2} total={total} kicker="WHEN" title={p.recurring ? 'When does it repeat?' : 'When is it?'} back="w1" next="w3">
            {p.recurring ? <>
              <Q label="Repeats" group><Chips name="repeats" options={REPEATS} value={v(r, 'repeats') || 'Weekly'} /></Q>
              <Q label="Which week(s) of the month?" help='For monthly: "1st", "2nd, 4th", "Last". For weekly, leave "Every".' for="f-weeks"><input id="f-weeks" aria-describedby="f-weeks-h" type="text" name="weeks" value={v(r, 'weeks') || 'Every'} maxlength={40} /></Q>
              <Q label="Day" group><Chips name="day" options={DAYS} value={v(r, 'day')} /></Q>
              <Q label="For every-other-week: one date it happened" help="Only needed for biweekly." for="f-anchor_date"><input id="f-anchor_date" aria-describedby="f-anchor_date-h" type="date" name="anchor_date" value={v(r, 'anchor_date')} /></Q>
            </> : <>
              <Q label="Date" for="f-date"><input id="f-date" type="date" name="date" value={v(r, 'date')} required /></Q>
              <Q label="Runs more than one day? Last day (optional)" for="f-end_date"><input id="f-end_date" type="date" name="end_date" value={v(r, 'end_date')} /></Q>
            </>}
            <div class="q"><div class="grid2">
              <label class="sub">Starts<input type="time" name="start" value={v(r, 'start')} /></label>
              <label class="sub">Ends (optional)<input type="time" name="end" value={v(r, 'end')} /></label>
            </div>
              <label class="sub">Time note (optional)<span class="help">"close", "late", or a short note like "Doors 7:00".</span><input type="text" name="time_note" value={v(r, 'time_note')} maxlength={80} list="timenotes" /></label>
              <datalist id="timenotes"><option value="close" /><option value="late" /></datalist>
              <div class="preview-line mono" data-preview="time" aria-live="polite"></div>
            </div>
          </Screen>

          <Screen id="w3" n={3} total={total} kicker="WHERE" title="Where is it?" back="w2" next="w4">
            <Q label="Venue" help="Pick a saved venue so its address and access info fill in. Type a new name to add it." for="f-venue_name">
              <input id="f-venue_name" aria-describedby="f-venue_name-h" type="text" name="venue_name" value={venueName} list="venue-list" autocomplete="off" maxlength={160} />
              <datalist id="venue-list">{p.venues.map((x) => <option value={x.name} />)}</datalist>
              <div class="venue-info" data-venue-info aria-live="polite"></div>
            </Q>
            <Q label="Location text (optional)" help='Use when the slide should say something else, e.g. "Virtual", "RSVP for location (Southern MD)".' for="f-location_text">
              <input id="f-location_text" aria-describedby="f-location_text-h" type="text" name="location_text" value={v(r, 'location_text')} maxlength={160} />
            </Q>
          </Screen>

          <Screen id="w4" n={4} total={total} kicker="COST" title="What does it cost?" back="w3" next="w5">
            <Q label="Price" group><Chips name="cost_type" options={COST_TYPES} value={v(r, 'cost_type')} blank="Not sure" /></Q>
            <div class="q"><div class="grid2">
              <label class="sub">Lowest price ($)<input type="text" inputmode="decimal" name="cost_min" value={v(r, 'cost_min')} /></label>
              <label class="sub">Highest price ($, for ranges)<input type="text" inputmode="decimal" name="cost_max" value={v(r, 'cost_max')} /></label>
            </div></div>
            <Q label="Sign-up" group><Chips name="registration" options={REGISTRATION} value={v(r, 'registration')} blank="Not sure" /></Q>
            <Q label="Cost line on the slide" help="Built for you from the choices above. Type over it to use your own words (English slides use yours; Spanish slides are built from the choices)." for="f-cost_line">
              <input id="f-cost_line" aria-describedby="f-cost_line-h" type="text" name="cost_line" value={v(r, 'cost_line')} maxlength={200} data-cost-line />
              <div class="preview-line mono" data-preview="cost" aria-live="polite"></div>
            </Q>
            <Q label="Fundraiser? Who it benefits" help='Keep it simple. The slide says "Benefits ___".' for="f-benefits"><input id="f-benefits" aria-describedby="f-benefits-h" type="text" name="benefits" value={v(r, 'benefits')} maxlength={160} /></Q>
            <Q label="One more line (optional)" help='E.g. "Ft. wrestling presentation by Chaz Monroe", "18+".' for="f-details"><input id="f-details" aria-describedby="f-details-h" type="text" name="details" value={v(r, 'details')} maxlength={200} /></Q>
          </Screen>

          <Screen id="w5" n={5} total={total} kicker="ACCESS" title="Who can get in?" back="w4" next="w6">
            <div class="q venue-access" data-venue-access></div>
            <Q label="♿ Wheelchair access for this event" help="Leave on 'Use the venue' unless you know better. Partial venues need a call: which floor is it on?" group>
              <Chips name="wheelchair" options={['Yes', 'Partial', 'No']} value={v(r, 'wheelchair')} blank="Use the venue" />
            </Q>
            <div class="stack">
              <Toggle name="trans_centered" label="💗 Trans-centered event" on={!!Number(r.trans_centered)} />
              <Toggle name="asl" label="🤟 ASL interpretation" on={!!Number(r.asl)} />
              <Toggle name="masked" label="😷 Masked" on={!!Number(r.masked)} />
              <Toggle name="virtual" label="💻 Virtual" on={!!Number(r.virtual)} />
              <Toggle name="check_org" label="🧡 Check with organizers" on={!!Number(r.check_org)} hint="Use when access info is missing or unclear." />
            </div>
            <Q label="Access notes (not on the slide)" help="Who told you, and when. Future you will thank you." for="f-access_notes"><textarea id="f-access_notes" aria-describedby="f-access_notes-h" name="access_notes" maxlength={4000}>{v(r, 'access_notes')}</textarea></Q>
          </Screen>

          <Screen id="w6" n={6} total={total} kicker="CHECK" title="Check it before it goes in" back="w5">
            {p.recurring ? <>
              <Q label="Status" group><Chips name="active" options={ACTIVE} value={v(r, 'active') || 'Active'} /></Q>
              <Toggle name="always_include" label="★ Always include in the weekly post" on={!!Number(r.always_include)} hint='The old "Include X" column. Otherwise recurring events stay unticked unless someone picks them.' />
            </> : <>
              <Q label="Status" group><Chips name="status" options={STATUSES} value={v(r, 'status') || 'Found'} /></Q>
              <Toggle name="verified" label="Verified" on={!!Number(r.verified)} hint="Date, time, organizer and access double-checked against the source." />
            </>}
            <Q label="Notes (not on the slide)" for="f-notes"><textarea id="f-notes" name="notes" maxlength={4000}>{v(r, 'notes')}</textarea></Q>
            <div class="row savebar">
              <button class="btn plum">{p.mode === 'new' ? 'Add it' : 'Save changes'}</button>
              {p.mode === 'edit' && !p.recurring && <button class="btn ghost" name="_after" value="duplicate">Save and duplicate</button>}
            </div>
          </Screen>
        </div>
        <aside class="formside noprint">
          <div class="box sticky">
            <div class="kicker">HOW IT'LL LOOK</div>
            <img class="slidepreview" data-slide-preview alt="Preview of this event on a slide" />
            <p class="muted" style="font-size:13px">Updates as you type. Real slides fit up to four events.</p>
          </div>
        </aside>
      </div>
    </form>
  );
}

export function VenueForm(p: { row: Row; csrf: string; action: string; error?: string }) {
  const r = p.row;
  return (
    <form method="post" action={p.action} class="form wideform">
      <Csrf v={p.csrf} />
      {p.error && <div class="alert" role="alert">{p.error}</div>}
      <label>Name<input name="name" value={v(r, 'name')} required maxlength={160} /></label>
      <label>Address<span class="hint">Street, city, state ZIP. Shows on share pages and calendar invites.</span><input name="address" id="v-address" value={v(r, 'address')} maxlength={300} /></label>
      <div class="grid2">
        <label>Latitude<span class="hint">For the map. Right-click the spot in Google Maps to copy it.</span><input name="lat" id="v-lat" value={v(r, 'lat')} inputmode="decimal" /></label>
        <label>Longitude<input name="lng" id="v-lng" value={v(r, 'lng')} inputmode="decimal" /></label>
      </div>
      <fieldset class="box"><legend>♿ Wheelchair access</legend><Chips name="wheelchair" options={['Yes', 'Partial', 'No', 'Unknown']} value={v(r, 'wheelchair') || 'Unknown'} /></fieldset>
      <label class="check"><input type="checkbox" name="never_accessible" value="1" checked={!!Number(r.never_accessible)} /><span><b>Never mark accessible</b><br /><small>Locks ♿ off for every event here (like As You Are).</small></span></label>
      <label class="check"><input type="checkbox" name="asl" value="1" checked={!!Number(r.asl)} /><span><b>🤟 Hosts ASL events</b></span></label>
      <label>Access notes<textarea name="access_notes" maxlength={4000}>{v(r, 'access_notes')}</textarea></label>
      <div class="grid2">
        <label>Who told us<input name="access_source" value={v(r, 'access_source')} maxlength={120} placeholder="Venue staff, Google Maps…" /></label>
        <label>Last checked<input type="date" name="access_checked" value={v(r, 'access_checked')} /></label>
      </div>
      <label>Closest Metro<input name="metro" value={v(r, 'metro')} maxlength={120} /></label>
      <div class="grid2">
        <label>Website<span class="hint">Their events page if they have one.</span><input type="url" name="website" value={v(r, 'website')} maxlength={300} placeholder="https://" /></label>
        <label>Instagram<span class="hint">Full link, e.g. https://www.instagram.com/asyouaredc/</span><input type="url" name="instagram" value={v(r, 'instagram')} maxlength={300} placeholder="https://www.instagram.com/" /></label>
      </div>
      <label>Notes<textarea name="notes" maxlength={4000}>{v(r, 'notes')}</textarea></label>
      <div class="row"><button class="btn plum">Save venue</button></div>
    </form>
  );
}
