// Static files: our stylesheet and scripts, plus the open-source libraries and fonts, all served from
// this server (no CDN calls, so no visitor data goes anywhere else, except map tiles).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f: string) => readFileSync(join(here, 'assets', f));
const NM = join(here, '..', '..', 'node_modules');
const pkg = (p: string, f: string) => readFileSync(join(NM, p, f));
const font = (p: string, f: string) => pkg(p, `files/${f}`);
const JS = 'text/javascript; charset=utf-8', CSS = 'text/css; charset=utf-8';

export const STATIC: Record<string, { body: Buffer; type: string }> = {
  'guide.css': { body: read('guide.css'), type: CSS },
  ...Object.fromEntries(['common.js', 'tide.js', 'eventform.js', 'events.js', 'recurring.js', 'venues.js', 'review.js', 'roundup.js', 'venueform.js', 'sources.js'].map((f) => [f, { body: read(f), type: JS }])),
  'vendor/tabulator.min.js': { body: pkg('tabulator-tables', 'dist/js/tabulator.min.js'), type: JS },
  'vendor/tabulator.min.css': { body: pkg('tabulator-tables', 'dist/css/tabulator_simple.min.css'), type: CSS },
  'vendor/fullcalendar.min.js': { body: pkg('fullcalendar', 'index.global.min.js'), type: JS },
  'vendor/leaflet.js': { body: pkg('leaflet', 'dist/leaflet.js'), type: JS },
  'vendor/leaflet.css': { body: pkg('leaflet', 'dist/leaflet.css'), type: CSS },
  'fonts/fraunces-600.woff2': { body: font('@fontsource/fraunces', 'fraunces-latin-600-normal.woff2'), type: 'font/woff2' },
  'fonts/fraunces-700.woff2': { body: font('@fontsource/fraunces', 'fraunces-latin-700-normal.woff2'), type: 'font/woff2' },
  'fonts/inter-400.woff2': { body: font('@fontsource/inter', 'inter-latin-400-normal.woff2'), type: 'font/woff2' },
  'fonts/inter-500.woff2': { body: font('@fontsource/inter', 'inter-latin-500-normal.woff2'), type: 'font/woff2' },
  'fonts/inter-600.woff2': { body: font('@fontsource/inter', 'inter-latin-600-normal.woff2'), type: 'font/woff2' },
  'fonts/inter-700.woff2': { body: font('@fontsource/inter', 'inter-latin-700-normal.woff2'), type: 'font/woff2' },
  'fonts/dmmono-400.woff2': { body: font('@fontsource/dm-mono', 'dm-mono-latin-400-normal.woff2'), type: 'font/woff2' },
  'fonts/dmmono-500.woff2': { body: font('@fontsource/dm-mono', 'dm-mono-latin-500-normal.woff2'), type: 'font/woff2' },
  'fonts/lilita-400.woff2': { body: font('@fontsource/lilita-one', 'lilita-one-latin-400-normal.woff2'), type: 'font/woff2' },
};

// Every link to a stylesheet or script carries a fingerprint of the file (?v=…), so a new deploy means new
// addresses and no cache (the browser's or Cloudflare's) can serve an old copy.
import { createHash } from 'node:crypto';
const FINGERPRINT = Object.fromEntries(Object.entries(STATIC).map(([k, f]) => [k, createHash('sha256').update(f.body).digest('hex').slice(0, 12)]));
export const asset = (name: string) => `/static/${name}${FINGERPRINT[name] ? `?v=${FINGERPRINT[name]}` : ''}`;
