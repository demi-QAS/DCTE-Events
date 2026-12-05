import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { STATIC } from './assets.js';
import { account } from './account.js';
import { events } from './events.js';
import { places } from './places.js';
import { sharing } from './sharing.js';
import { roundup } from './roundup.js';
import { sources } from './sources.js';
import { home } from './home.js';
import { simple } from './simple.js';

export const app = new Hono();

// Scripts only from this server. FullCalendar and Tabulator set styles from script, so style-src allows
// inline styles (CSS can't run code). Map tiles come from CARTO; slide previews are blob: images.
app.use('*', secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'", 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https://*.basemaps.cartocdn.com'], connectSrc: ["'self'"],
    formAction: ["'self'", 'https://accounts.google.com'], frameAncestors: ["'none'"], baseUri: ["'none'"], objectSrc: ["'none'"],
  },
  referrerPolicy: 'no-referrer',
  xFrameOptions: 'DENY',
}));
app.use('*', async (c, next) => {
  await next();
  if (!c.req.path.startsWith('/static/') && !c.res.headers.get('Cache-Control')) c.header('Cache-Control', 'no-store');
});

app.get('/static/*', (c) => {
  const f = STATIC[c.req.path.slice('/static/'.length)];
  if (!f) return c.text('Not found', 404);
  // Fingerprinted links (?v=…) and fonts never change at that address, so they can be cached for a year.
  const forever = !!c.req.query('v') || f.type.startsWith('font');
  return c.body(f.body as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': f.type, 'Cache-Control': forever ? 'public, max-age=31536000, immutable' : 'public, max-age=60' });
});
app.get('/healthz', (c) => c.text('ok'));
app.get('/robots.txt', (c) => c.text('User-agent: *\nDisallow: /\n'));

app.route('/', home);
app.route('/', account);
app.route('/', events);
app.route('/', places);
app.route('/', sharing);
app.route('/', roundup);
app.route('/', sources);
app.route('/', simple);

app.notFound((c) => c.text('Not found', 404));
app.onError((err, c) => {
  console.error(err);
  return c.text('Something went wrong on our side. Try again in a moment.', 500);
});
