/** @jsxImportSource hono/jsx */
// The public front door (English and Spanish) and the Help page. Everything here is safe to show anyone:
// no event data, no names, no links that need a sign-in.

import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { ShorePage } from './views/layout.js';

export const home = new Hono();

const C = {
  en: {
    lang: 'en', other: 'es', otherLabel: 'Español',
    kicker: 'DC TRANS EXPANSIVE',
    title: 'DC Trans Guide',
    lead: "Every week, DC Trans Expansive rounds up trans and queer community events around the DMV and posts them on Instagram. This site is where our volunteers keep the calendar and build that roundup.",
    follow: 'See this week\'s guide on Instagram',
    findTitle: 'Looking for something to do?',
    find: [
      'The guide covers Thursday to Wednesday and goes up on Instagram at @dctransexpansive.',
      'Every event lists its time, place, cost and who\'s hosting. Details change, so check with the organizers before you go.',
    ],
    keyTitle: 'The accessibility key',
    keyLead: 'Look for these after the time on each event.',
    key: [['💗', 'Trans-centered event'], ['♿', 'Wheelchair accessible'], ['🤟', 'ASL interpretation'], ['😷', 'Masked'], ['💻', 'Virtual'], ['🧡', 'Check with organizers: access info is missing or unclear']],
    keyNote: '♿ only goes on an event when we know the space is accessible. If a venue is only partly accessible (say, the first floor but not the bathrooms), we check which floor the event is on, or mark it 🧡.',
    listTitle: 'Want your event in the guide?',
    listLead: 'Send us a DM on Instagram at @dctransexpansive with a link to your event. It helps a lot if the page (or your message) has:',
    list: [
      'The exact name of the event, the way you want it written',
      'Date, start time and end time',
      'The venue and its address (or "virtual", or "RSVP for location")',
      'Cost, with the full range if it\'s tiered or sliding scale',
      'How to sign up or RSVP, if people need to',
      'Access: wheelchair access (including which floor and the bathrooms), ASL, masking, virtual options',
      'Who it\'s for, in your own words (QTBIPOC, Black trans folks, SWANA, and so on). We use your language, not ours',
      'If it\'s a fundraiser, who it benefits',
    ],
    whatTitle: 'What we look for',
    what: [
      'Events by or for the trans community come first, then BIPOC-centered events, fundraisers, masked events, and community-centered events over ones built around a single performer.',
      'Events at trans-run or trans-friendly spaces, hosted by trans-inclusive groups, that say "this is queer," not "LGB, and T if you want."',
      'Actions for trans liberation and causes DCTE stands with, including the safety of Black and immigrant communities here and opposing war and genocide abroad.',
    ],
    skipTitle: 'What usually doesn\'t make it',
    skip: ['Book clubs: the turnaround between our post and the event is too short to help', 'Events that need a membership or a prerequisite to attend', 'Regular weekly or monthly events, unless they center trans people'],
    teamTitle: 'DCTE volunteers',
    team: 'Open the private link from your invite and enter your phone number. No password. Lost your link? Ask whoever invited you for a fresh one.',
    teamAdmin: 'Admin sign-in',
    help: 'How the workspace works',
    workspace: 'Go to the workspace',
    accessTitle: 'Accessibility of this site',
    access: 'We built this site to work with a keyboard, a screen reader, zoom and reduced motion, aiming for WCAG 2.2 AA. Every downloaded slide comes with alt text. If something gets in your way, DM @dctransexpansive and we\'ll fix it.',
    privacyTitle: 'Privacy',
    privacy: 'No ads, no tracking, no analytics. The only cookie is the sign-in cookie for volunteers. Volunteers\' phone numbers are stored encrypted and only used to let them in. The venue map loads map tiles from CARTO, which sees your IP address.',
  },
  es: {
    lang: 'es', other: 'en', otherLabel: 'English',
    kicker: 'DC TRANS EXPANSIVE',
    title: 'Guía Trans DC',
    lead: 'Cada semana, DC Trans Expansive reúne eventos de la comunidad trans y queer en el DMV y los publica en Instagram. En este sitio, nuestro equipo de voluntaries mantiene el calendario y arma esa guía.',
    follow: 'Mira la guía de esta semana en Instagram',
    findTitle: '¿Buscas qué hacer?',
    find: [
      'La guía cubre de jueves a miércoles y se publica en Instagram en @dctransexpansive.',
      'Cada evento incluye la hora, el lugar, el costo y quién lo organiza. Los detalles cambian: confirma con quienes organizan antes de ir.',
    ],
    keyTitle: 'La clave de accesibilidad',
    keyLead: 'Busca estos emojis después de la hora de cada evento.',
    key: [['💗', 'Evento centrado en personas trans'], ['♿', 'Accesible en silla de ruedas'], ['🤟', 'Interpretación en ASL'], ['😷', 'Con mascarilla'], ['💻', 'Virtual'], ['🧡', 'Consulta con quienes organizan: falta información de accesibilidad o no está clara']],
    keyNote: 'Solo marcamos ♿ cuando sabemos que el espacio es accesible. Si un lugar es accesible solo en parte (por ejemplo, el primer piso pero no los baños), verificamos en qué piso es el evento o lo marcamos con 🧡.',
    listTitle: '¿Quieres que tu evento salga en la guía?',
    listLead: 'Mándanos un DM en Instagram a @dctransexpansive con el enlace de tu evento. Ayuda mucho si la página (o tu mensaje) incluye:',
    list: [
      'El nombre exacto del evento, tal como quieres que aparezca',
      'Fecha, hora de inicio y hora de cierre',
      'El lugar y su dirección (o "virtual", o "confirma para ver la ubicación")',
      'El costo, con el rango completo si hay precios escalonados o escala móvil',
      'Cómo inscribirse o confirmar asistencia, si hace falta',
      'Accesibilidad: acceso en silla de ruedas (incluido el piso y los baños), ASL, mascarillas, opción virtual',
      'Para quién es, con tus propias palabras (QTBIPOC, personas trans negras, SWANA, etc.). Usamos tu lenguaje, no el nuestro',
      'Si es para recaudar fondos, a beneficio de quién',
    ],
    whatTitle: 'Lo que buscamos',
    what: [
      'Primero, eventos de o para la comunidad trans; luego eventos centrados en personas BIPOC, para recaudar fondos, con mascarilla, y eventos comunitarios antes que los centrados en una sola persona artista.',
      'Eventos en espacios dirigidos por personas trans o amigables con la comunidad trans, organizados por grupos trans-inclusivos, que dicen "esto es queer" y no "LGB, y T si quieres".',
      'Acciones por la liberación trans y causas con las que DCTE se alinea, incluida la seguridad de las comunidades negras e inmigrantes aquí y la oposición a la guerra y al genocidio en el extranjero.',
    ],
    skipTitle: 'Lo que normalmente no incluimos',
    skip: ['Clubes de lectura: el tiempo entre nuestra publicación y el evento es muy corto', 'Eventos que requieren membresía o un requisito previo', 'Eventos semanales o mensuales habituales, a menos que se centren en personas trans'],
    teamTitle: 'Voluntaries de DCTE',
    team: 'Abre el enlace privado de tu invitación e ingresa tu número de teléfono. No hay contraseña. ¿Perdiste el enlace? Pide uno nuevo a quien te invitó.',
    teamAdmin: 'Acceso de administración',
    help: 'Cómo funciona el espacio de trabajo',
    workspace: 'Ir al espacio de trabajo',
    accessTitle: 'Accesibilidad de este sitio',
    access: 'Hicimos este sitio para que funcione con teclado, lector de pantalla, zoom y movimiento reducido, con la meta de cumplir WCAG 2.2 AA. Cada imagen descargada viene con texto alternativo. Si algo te impide usarlo, escríbenos a @dctransexpansive y lo arreglamos.',
    privacyTitle: 'Privacidad',
    privacy: 'Sin anuncios, sin rastreo, sin analítica. La única cookie es la de inicio de sesión para voluntaries. Los números de teléfono se guardan cifrados y solo sirven para entrar. El mapa de lugares carga imágenes de CARTO, que ve tu dirección IP.',
  },
} as const;

home.get('/', (c: Context) => {
  const t = c.req.query('lang') === 'es' ? C.es : C.en;
  const signedIn = !!getCookie(c, 'guide_session');
  return c.html(
    <ShorePage title={t.title} lang={t.lang}>
      <main class="home" id="main">
        <nav class="homenav" aria-label="Page"><a href={`/?lang=${t.other}`} lang={t.other} hreflang={t.other}>{t.otherLabel}</a><a href="/help">{t.help}</a>{signedIn ? <a href="/events">{t.workspace}</a> : <a href="/login">{t.teamAdmin}</a>}</nav>
        <header class="homehero rise">
          <div class="kicker">{t.kicker}</div>
          <h1>{t.title}</h1>
          <p class="lead">{t.lead}</p>
          <div class="row"><a class="btn plum" href="https://www.instagram.com/dctransexpansive/" rel="noopener">{t.follow}</a>{signedIn && <a class="btn ghost" href="/events">{t.workspace}</a>}</div>
        </header>
        <section class="homegrid">
          <article class="box"><h2>{t.findTitle}</h2>{t.find.map((p) => <p>{p}</p>)}</article>
          <article class="box"><h2>{t.keyTitle}</h2><p>{t.keyLead}</p>
            <dl class="keylist">{t.key.map(([e, l]) => <div><dt><span aria-hidden="true">{e}</span><span class="sr">{e}</span></dt><dd>{l}</dd></div>)}</dl>
            <p class="small">{t.keyNote}</p></article>
        </section>
        <section class="box">
          <h2>{t.listTitle}</h2>
          <p>{t.listLead}</p>
          <ul class="checks">{t.list.map((i) => <li>{i}</li>)}</ul>
          <div class="homegrid inner">
            <div><h3>{t.whatTitle}</h3><ul>{t.what.map((i) => <li>{i}</li>)}</ul></div>
            <div><h3>{t.skipTitle}</h3><ul>{t.skip.map((i) => <li>{i}</li>)}</ul></div>
          </div>
        </section>
        <section class="homegrid">
          <article class="box"><h2>{t.teamTitle}</h2><p>{t.team}</p><p><a href="/help">{t.help}</a> · <a href="/login">{t.teamAdmin}</a></p></article>
          <article class="box"><h2>{t.accessTitle}</h2><p>{t.access}</p><h3>{t.privacyTitle}</h3><p>{t.privacy}</p></article>
        </section>
      </main>
    </ShorePage>,
  );
});

const STEPS: [string, string, string[]][] = [
  ['1', 'Check your sources', [
    'Open Sources. It\'s DCTE\'s Places to Check list as a checklist for the coming roundup week (Thursday to Wednesday).',
    'Open each one, add anything new, then tick it. Ticks reset every week and everyone sees them, so two people don\'t check the same place.',
    '"Only ones to check on [today]" narrows the list to places with a set day, like As You Are on Wednesdays.',
  ]],
  ['2', 'Add events', [
    '"Add an event" walks you through six short waves with a live picture of the slide. "Quick add" puts everything on one page.',
    'Write the title exactly as the organizers did. Put your clearer description in Subtitle.',
    'Pick the venue from the list so its address and access fill in. A new name adds the venue for you (and puts it on Review).',
    'Cost: pick the type and prices and the cost line writes itself ("Tickets $15 - $30", "Free, register in advance"). Type over it if you need different words.',
    'If an event with the same name is already on that date, the app stops and asks before adding a duplicate.',
  ]],
  ['3', 'Check access', [
    'Venues hold wheelchair access once. "Yes" puts ♿ on every event there. "Never mark accessible" (As You Are) locks it off.',
    'Partly accessible venues need a call per event: which floor is it on? Mark ♿ Yes, No, or 🧡 Check with organizers. The roundup asks you right in the list.',
    'Not sure? Call the venue, ask the Signal chat, check Google Maps photos, or use the organizer\'s contact form, then note who told you in Access notes.',
  ]],
  ['4', 'Build the roundup', [
    'Roundup opens on the coming week. Every event and recurring event for those seven days is listed; nothing is ticked for you. ★ marks recurring events that always go in.',
    'Tick what goes in. Add a line for this week only if something changed ("Location changed", "Cash only"). Use ↑ ↓ to reorder within a day.',
    'Tick "Verified" once you\'ve double-checked date, time, organizer and access against the source. The final download waits until everything picked is verified.',
    'Watch the mix meter: it counts DCTE\'s priorities (trans-centered, BIPOC-centered, fundraisers, masked, community-centered) and slides per day.',
  ]],
  ['5', 'Pick the look and download', [
    'Choose a theme or upload a photo (PNG or JPG). Drag "Darkness" until the text is easy to read.',
    'English or Español: Spanish translates the fixed words, dates and prices. Event titles and organizer names stay as written.',
    'Download the zip: Instagram slides, Stories versions, a print PDF, the caption and alt text for every slide. Days with nothing picked come out blank unless you hide them.',
  ]],
  ['6', 'Post, then mark it posted', [
    'Upload the slides from the instagram folder in order. Paste caption.txt.',
    'Add alt text to each image when you post (Instagram has an alt text option for each photo). The matching text for every slide is in alt-text.txt.',
    'Back in the app, press "Mark this roundup posted" so those events don\'t sneak into next week.',
  ]],
];

const MORE: [string, string][] = [
  ['Recurring events', 'They live on the Recurring page and place themselves on the calendar ("1st Tuesday", "Last Saturday", "every Wednesday"). "Varies" and "Hiatus" ones don\'t. ★ Always include is the old Include X column.'],
  ['Sharing', 'On Events, tick events and press "Share selected" for a public link with Add to Google Calendar buttons, a calendar file and a CSV. Google Sheets can pull that CSV live with =IMPORTDATA(). Links expire in 90 days and can be revoked under Share & subscribe.'],
  ['Subscribe', 'Share & subscribe has one calendar link with every approved and posted event plus the ★ recurring ones. It works in Google Calendar, Apple Calendar and Outlook.'],
  ['Venue addresses', 'Venues → "Suggest addresses" looks up the most-used venues with no address on OpenStreetMap; you tick the right ones. On a venue\'s own page, "Look up" does one at a time, and "Check on Google Maps" opens a search.'],
  ['Review', 'Things the app couldn\'t decide on its own: schedule mismatches, new venues added from the event form. Fix the record, then tick it off.'],
  ['Exports', 'Every list has a CSV download in the same columns as the standardized workbook, so the data is never stuck in here.'],
  ['Signing in', 'Volunteers: your private link plus your phone number. If the link stops working, ask for a fresh one. Five wrong numbers lock a link. Only the admin can invite people, switch accounts off, delete things and change settings.'],
];

home.get('/help', (c) => c.html(
  <ShorePage title="How it works" waves={false}>
    <main class="home helpdoc" id="main">
      <nav class="homenav" aria-label="Page"><a href="/">Home</a>{getCookie(c, 'guide_session') ? <a href="/events">Go to the workspace</a> : <a href="/login">Admin sign-in</a>}</nav>
      <header><div class="kicker">DC TRANS GUIDE · HELP</div><h1>How the weekly roundup works</h1>
        <p class="lead">Six steps, about the same order DCTE has always done it, minus the copying and pasting.</p></header>
      <nav class="box toc" aria-label="On this page"><ol>{STEPS.map(([n, t]) => <li><a href={`#step-${n}`}>{t}</a></li>)}<li><a href="#more">Everything else</a></li></ol></nav>
      {STEPS.map(([n, t, items]) => (
        <section class="box" id={`step-${n}`} aria-labelledby={`h-${n}`}>
          <h2 id={`h-${n}`}><span class="stepnum" aria-hidden="true">{n}</span> {t}</h2>
          <ul>{items.map((i) => <li>{i}</li>)}</ul>
        </section>
      ))}
      <section class="box" id="more" aria-labelledby="h-more">
        <h2 id="h-more">Everything else</h2>
        <dl class="faq">{MORE.map(([q, a]) => <div><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
      </section>
    </main>
  </ShorePage>,
));
