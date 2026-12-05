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
    lead: "Every week, DC Trans Expansive rounds up trans and queer community events around the DMV and posts them on Instagram. This site is where our volunteers keep the calendar and make that weekly post.",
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
  ['1', 'Find this week\'s events', [
    'Go to Sources in the top menu. It lists every Instagram account and website DCTE looks at to find events (the old "Places to Check" sheet).',
    'Sources is set to one week of the guide: Thursday through the next Wednesday. Use "Week before" and "Week after" to change the week.',
    'Open a source, look for events happening that week, and add any you find (step 2). Then check that source\'s box so the team knows it\'s done.',
    'Everyone sees the same boxes, so nobody checks the same place twice. The boxes clear when a new week starts.',
    'Some places post on a set day. "Only ones to check on [today]" shows just the places marked for today.',
  ]],
  ['2', 'Add each event', [
    'On the Events page, press "Add an event". It asks one question at a time and shows a preview of the slide as you type. To see the whole form at once, press "Quick add" instead.',
    'Title: copy the event name exactly as the organizers wrote it. If the name needs explaining, put your description in Subtitle.',
    'Venue: start typing the name and choose it from the list. The address and wheelchair access then fill in on their own. If the venue isn\'t on the list, type its full name; the app adds it as a new venue and lists it under Review so someone can fill in the details.',
    'Cost: choose the price type and enter the amounts. The app writes the price line for the slide ("Tickets $15 - $30", "Free, register in advance"). You can change that wording.',
    'If an event with the same name is already on that date, the app warns you before adding it again.',
  ]],
  ['3', 'Check accessibility', [
    'Each venue\'s wheelchair access is saved once, on that venue\'s page under Venues. It fills in for every event there.',
    'Venues marked "Yes" get the ♿ symbol automatically. As You Are is set so it never gets ♿.',
    'Some venues are only partly accessible (for example, the first floor is accessible but the bathrooms aren\'t). For an event at one of those, find out which floor it\'s on, then mark the event ♿ Yes, No, or 🧡 (check with organizers). The Roundup page reminds you when this is needed.',
    'To find out: call the venue, ask in the Signal chat, look at photos on Google Maps, or message the organizer. Write who told you in Access notes.',
  ]],
  ['4', 'Choose the events for the post', [
    'Go to Roundup. It opens on the next week of the guide and lists everything happening each day, including regular weekly and monthly events (marked ↻). Nothing is chosen until you choose it.',
    'Check the box next to each event you want in the post. "Add all ★ events" adds the regular events DCTE always posts, like Trans Night.',
    'If something is different this week ("Location changed", "Cash only"), type it in the extra line under that event. Use the ↑ and ↓ buttons to change the order within a day.',
    'Before you download, compare each event\'s date, time, host and accessibility with where you found it, then check "Verified". The final download stays locked until every chosen event is verified.',
    'The mix meter on the right counts how many chosen events are trans-centered, BIPOC-centered, fundraisers, masked and community-centered, so you can see the balance.',
  ]],
  ['5', 'Make the slides', [
    'Choose a background: one of the color themes, or upload a photo (PNG or JPG). With a photo, move the "Darkness" slider until the text is easy to read.',
    'Choose English or Español. Spanish translates the days, dates, prices and labels; event names and hosts stay as written.',
    'Press "Download the package". You get a zip file with the Instagram slides, Story versions, a PDF for printing, the post caption, and a written description of every slide for people using screen readers (alt text).',
    'A day with no events chosen gets a slide with just the date, unless you check "Hide days with no events".',
  ]],
  ['6', 'Post it', [
    'On Instagram, upload the slides from the zip\'s "instagram" folder in number order, then paste the text from caption.txt.',
    'Add alt text to each slide while posting (Instagram has an alt text option for each photo). Copy each slide\'s description from alt-text.txt.',
    'Back in this app, press "Mark this roundup posted". Those events are then marked as posted, so they won\'t be chosen again next week.',
  ]],
];

const MORE: [string, string][] = [
  ['Regular events', 'Events that repeat ("1st Tuesday", "last Saturday", "every Wednesday") are on the Recurring page. They appear on the calendar and in Roundup automatically. ★ marks the ones DCTE always posts. Ones marked "Varies" or "Hiatus" don\'t appear automatically.'],
  ['Sharing a list of events', 'On the Events page, check the events you want and press "Share selected". You get a link anyone can open: it shows those events with "Add to Google Calendar" buttons, plus a calendar file and a spreadsheet file. Links stop working after 90 days, and you can turn one off sooner under Share & subscribe.'],
  ['Calendar subscription', 'Share & subscribe has one link that adds every approved and posted event, plus the ★ regular events, to Google Calendar, Apple Calendar or Outlook. It updates on its own.'],
  ['Venue addresses', 'On the Venues page, "Suggest addresses" looks up addresses for the most-used venues that don\'t have one. Check the ones that are right, then save. On a single venue\'s page, "Look up" finds its address and "Check on Google Maps" opens a search so you can confirm it.'],
  ['Review', 'The Review page lists things the app couldn\'t decide on its own, like a new venue added from the event form or two sources that disagree about when an event happens. Fix the record, then check the item off.'],
  ['Downloading the data', 'Every list has a download button that saves a spreadsheet file (CSV) with the same columns as DCTE\'s workbook.'],
  ['Signing in', 'Volunteers sign in with the private link from their invite plus their phone number. If your link stops working, ask for a new one. Only the admin can invite people, turn off accounts, delete things and change settings.'],
];

home.get('/help', (c) => c.html(
  <ShorePage title="How it works" waves={false}>
    <main class="home helpdoc" id="main">
      <nav class="homenav" aria-label="Page"><a href="/">Home</a>{getCookie(c, 'guide_session') ? <a href="/events">Go to the workspace</a> : <a href="/login">Admin sign-in</a>}</nav>
      <header><div class="kicker">DC TRANS GUIDE · HELP</div><h1>How to make the weekly guide</h1>
        <p class="lead">Each week, DCTE posts a set of slides on Instagram listing trans and queer events for the coming Thursday through Wednesday. These six steps take you from finding events to posting the slides.</p></header>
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
