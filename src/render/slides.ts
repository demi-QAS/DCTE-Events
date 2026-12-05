// Slides, drawn without a browser: Satori lays out text as SVG, resvg turns it into a PNG.
// Feed slides are 1080 × 1350 (Instagram 4:5), Stories are 1080 × 1920 (9:16).
// Fonts are open-licensed (OFL) and emoji are Twemoji (graphics CC-BY 4.0; credited in the app footer).

import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import {
  COPY, dayHeader, weekRange, timeLine, costLine, locationLine, hostLine, detailLine, titleLines, iconString, type Lang,
} from '../domain/format.js';
import type { Picked, Settings } from '../domain/roundups.js';

const require = createRequire(import.meta.url);
const pkg = (p: string) => dirname(require.resolve(`${p}/package.json`));
const font = (p: string, f: string) => readFileSync(join(pkg(p), 'files', f));

let FONTS: any[] | null = null;
function fonts() {
  if (FONTS) return FONTS;
  FONTS = [
    { name: 'Inter', data: font('@fontsource/inter', 'inter-latin-400-normal.woff'), weight: 400, style: 'normal' },
    { name: 'Inter', data: font('@fontsource/inter', 'inter-latin-700-normal.woff'), weight: 700, style: 'normal' },
    { name: 'Inter', data: font('@fontsource/inter', 'inter-latin-800-normal.woff'), weight: 800, style: 'normal' },
    { name: 'Lilita', data: font('@fontsource/lilita-one', 'lilita-one-latin-400-normal.woff'), weight: 400, style: 'normal' },
    { name: 'Fraunces', data: font('@fontsource/fraunces', 'fraunces-latin-700-normal.woff'), weight: 700, style: 'normal' },
  ];
  return FONTS;
}

const EMOJI_DIR = () => join(pkg('@twemoji/svg'));
const emojiCache = new Map<string, string>();
function emoji(segment: string): string {
  const cp = [...segment].map((c) => c.codePointAt(0)!.toString(16)).filter((c) => c !== 'fe0f' && c !== '200d');
  const tries = [cp.join('-'), [...segment].map((c) => c.codePointAt(0)!.toString(16)).join('-')];
  for (const t of tries) {
    if (emojiCache.has(t)) return emojiCache.get(t)!;
    const f = join(EMOJI_DIR(), `${t}.svg`);
    if (existsSync(f)) {
      const uri = `data:image/svg+xml;base64,${readFileSync(f).toString('base64')}`;
      emojiCache.set(t, uri);
      return uri;
    }
  }
  return '';
}

// ---------- themes: The People's 990 palette ----------

export interface Theme { label: string; bg: string; pattern: string; head: string; body: string; sticker: string; pill: string; pillText: string }
export const THEMES: Record<string, Theme> = {
  tide: { label: 'Tide (blue + waves)', bg: '#5bcefa', pattern: '#8ddcfb', head: '#662351', body: '#171323', sticker: '#ffffff', pill: '#171323', pillText: '#ffffff' },
  plum: { label: 'Plum', bg: '#662351', pattern: '#74305f', head: '#5bcefa', body: '#ffffff', sticker: '#171323', pill: '#ffffff', pillText: '#662351' },
  sand: { label: 'Pink sand', bg: '#fdeef1', pattern: '#f6d9e1', head: '#662351', body: '#171323', sticker: '#5bcefa', pill: '#662351', pillText: '#ffffff' },
  ink: { label: 'Ink (night)', bg: '#171323', pattern: '#221c33', head: '#5bcefa', body: '#ffffff', sticker: '#662351', pill: '#5bcefa', pillText: '#171323' },
  photo: { label: 'Your photo', bg: '#171323', pattern: '', head: '#5bcefa', body: '#ffffff', sticker: '#171323', pill: '#ffffff', pillText: '#171323' },
};

function wavesSvg(w: number, h: number, color: string, accent: string): string {
  const rows: string[] = [];
  for (let i = 0; i < Math.ceil(h / 120) + 1; i++) {
    const y = i * 120 + (i % 2) * 30;
    const amp = 18 + (i % 3) * 6;
    let d = `M -40 ${y}`;
    for (let x = -40; x < w + 80; x += 160) d += ` q 40 ${-amp} 80 0 t 80 0`;
    rows.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${i % 3 === 0 ? 10 : 6}" stroke-linecap="round" opacity="0.9"/>`);
  }
  const shore = `<path d="M0 ${h - 70} C ${w * 0.2} ${h - 120} ${w * 0.4} ${h - 20} ${w * 0.6} ${h - 70} S ${w * 0.9} ${h - 110} ${w} ${h - 60} V ${h} H 0 Z" fill="${accent}" opacity="0.55"/>`;
  return `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${rows.join('')}${shore}</svg>`).toString('base64')}`;
}

// ---------- tiny element helpers (Satori takes React-shaped objects) ----------

type El = { type: string; props: Record<string, any> };
const h = (type: string, style: Record<string, any>, ...children: any[]): El => ({ type, props: { style: { display: 'flex', ...style }, children: children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== '') } });
const text = (style: Record<string, any>, s: string) => ({ type: 'div', props: { style: { display: 'block', ...style }, children: s } });

export type SlideSpec =
  | { kind: 'cover'; week: string }
  | { kind: 'key' }
  | { kind: 'day'; date: string; picked: Picked[]; page: number; pages: number }
  | { kind: 'cta' };

export interface Canvas { w: number; h: number; story: boolean }
export const FEED: Canvas = { w: 1080, h: 1350, story: false };
export const STORY: Canvas = { w: 1080, h: 1920, story: true };

interface Ctx { s: Settings; t: Theme; lang: Lang; bg: string | null }

function frame(c: Canvas, x: Ctx, children: El[]): El {
  const layers: any[] = [];
  if (x.bg) {
    layers.push({ type: 'img', props: { src: x.bg, width: c.w, height: c.h, style: { position: 'absolute', left: 0, top: 0, width: c.w, height: c.h, objectFit: 'cover' } } });
    layers.push(h('div', { position: 'absolute', left: 0, top: 0, width: c.w, height: c.h, backgroundColor: `rgba(23,19,35,${x.s.overlay})` }));
  } else if (x.t.pattern) {
    layers.push({ type: 'img', props: { src: wavesSvg(c.w, c.h, x.t.pattern, x.s.theme === 'tide' ? '#ffffff' : x.t.head), width: c.w, height: c.h, style: { position: 'absolute', left: 0, top: 0 } } });
  }
  const pill = x.s.handle ? h('div', { position: 'absolute', top: c.story ? 150 : 34, right: 40, backgroundColor: x.t.pill, color: x.t.pillText, borderRadius: 40, padding: '10px 26px', fontFamily: 'Inter', fontWeight: 800, fontSize: 34 }, x.s.handle) : null;
  return h('div', { width: c.w, height: c.h, backgroundColor: x.t.bg, position: 'relative', flexDirection: 'column' }, ...layers, pill, ...children);
}

const headFont = (x: Ctx) => (x.s.font === 'serif' ? 'Fraunces' : 'Lilita');
const sticker = (x: Ctx, px: number) => ({ color: x.t.head, fontFamily: headFont(x), fontWeight: x.s.font === 'serif' ? 700 : 400, textShadow: `${Math.round(px / 14)}px ${Math.round(px / 14)}px 0 ${x.t.sticker}` });

function cover(c: Canvas, x: Ctx, week: string): El {
  const C = COPY[x.lang];
  const big = x.lang === 'es' ? 200 : 220;
  return frame(c, x, [h('div', { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: c.w, height: c.h, padding: '0 60px' },
    ...C.brand.map((w) => text({ ...sticker(x, big), fontSize: big, lineHeight: 0.98, letterSpacing: 4 }, w)),
    text({ marginTop: 40, fontFamily: 'Inter', fontWeight: 800, fontSize: 70, color: x.t.body }, weekRange(week, x.lang)),
    text({ marginTop: 36, ...sticker(x, 58), fontSize: 58, textAlign: 'center', maxWidth: 760, lineHeight: 1.1 }, C.swipe),
    x.s.coverNote ? text({ marginTop: 30, fontFamily: 'Inter', fontWeight: 700, fontSize: 36, color: x.t.body, textAlign: 'center', maxWidth: 860 }, x.s.coverNote) : null,
  )]);
}

function keySlide(c: Canvas, x: Ctx): El {
  const C = COPY[x.lang];
  return frame(c, x, [h('div', { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: c.w, height: c.h, padding: '0 90px' },
    ...C.accessTitle.map((w) => text({ ...sticker(x, 100), fontSize: x.lang === 'es' ? 84 : 100, lineHeight: 1.05, textAlign: 'center' }, w)),
    text({ marginTop: 40, marginBottom: 40, fontFamily: 'Inter', fontWeight: 800, fontSize: 42, color: x.t.body, textAlign: 'center', lineHeight: 1.3, maxWidth: 820 }, C.accessLead),
    h('div', { flexDirection: 'column', gap: 18 }, ...C.key.map(([e, label]) => h('div', { alignItems: 'center', gap: 22 },
      text({ fontSize: 58, width: 70 }, e), text({ fontFamily: 'Inter', fontWeight: 800, fontSize: x.lang === 'es' ? 42 : 48, color: x.t.body }, `= ${label}`)))),
  )]);
}

function cta(c: Canvas, x: Ctx): El {
  const C = COPY[x.lang];
  return frame(c, x, [h('div', { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: c.w, height: c.h, padding: '0 100px' },
    text({ fontFamily: 'Inter', fontWeight: 800, fontSize: 62, color: x.t.body, textAlign: 'center', lineHeight: 1.15 }, C.ctaLead),
    text({ fontSize: 150, margin: '50px 0' }, '👇'),
    h('div', { flexDirection: 'column', gap: 30, alignSelf: 'flex-start', paddingLeft: 40 }, ...C.cta.map((l) => text({ ...sticker(x, 56), fontSize: 56 }, l))),
  )]);
}

/** Rough line counts so four events fit: shrink type rather than overflow. */
function estimateLines(p: Picked, lang: Lang, scale: number, width: number) {
  const it = p.item;
  const titleCpl = width / (0.66 * 37 * scale);
  const bodyCpl = width / (0.54 * 34 * scale);
  const wrap = (s: string, cpl: number) => (s ? Math.max(1, Math.ceil(s.length / cpl)) : 0);
  const title = titleLines(it).reduce((n, l) => n + wrap(l, titleCpl), 0);
  return title + 1 + wrap(`📍 ${locationLine(it, lang)}`, titleCpl) + wrap(costLine(it, lang).text, bodyCpl) + wrap(detailLine(it, lang), bodyCpl) + wrap(p.note, bodyCpl) + wrap(hostLine(it, lang), bodyCpl);
}

function eventBlock(p: Picked, x: Ctx, sc: number): El {
  const it = p.item;
  const bold = { fontFamily: 'Inter', fontWeight: 800, fontSize: 37 * sc, color: x.t.body, lineHeight: 1.22 };
  const reg = { fontFamily: 'Inter', fontWeight: 400, fontSize: 34 * sc, color: x.t.body, lineHeight: 1.28 };
  const icons = iconString(it);
  const cost = costLine(it, x.lang).text;
  const host = hostLine(it, x.lang);
  const hostPrefix = x.lang === 'es' ? 'Organiza: ' : 'Hosted by ';
  return h('div', { flexDirection: 'column' },
    ...titleLines(it).map((l) => text(bold, l)),
    text(bold, `@ ${timeLine(it, x.lang)}${icons ? ` ${icons}` : ''}`),
    text(bold, `📍 ${locationLine(it, x.lang)}`),
    cost ? text(reg, cost) : null,
    detailLine(it, x.lang) ? text(reg, detailLine(it, x.lang)) : null,
    p.note ? text({ ...reg, fontWeight: 700 }, p.note) : null,
    host ? h('div', { flexWrap: 'wrap', ...reg }, text({ ...reg }, hostPrefix.trimEnd() + ' '), text({ ...reg, fontWeight: 800 }, it.organizers)) : null,
  );
}

function day(c: Canvas, x: Ctx, date: string, picked: Picked[]): El {
  const top = c.story ? 250 : 120, bottom = c.story ? 300 : 105, side = 100;
  const width = c.w - side * 2 + 40;
  const headSize = x.lang === 'es' ? 84 : 96;
  const avail = c.h - top - headSize * 1.2 - bottom;
  let sc = c.story ? 1.15 : 1;
  for (let i = 0; i < 12; i++) {
    const lines = picked.reduce((n, p) => n + estimateLines(p, x.lang, sc, width), 0);
    const need = lines * 45 * sc + Math.max(0, picked.length - 1) * 40 * sc;
    if (need <= avail || sc <= 0.66) break;
    sc -= 0.04;
  }
  return frame(c, x, [h('div', { flexDirection: 'column', paddingTop: top, paddingLeft: side, paddingRight: side - 40, width: c.w },
    text({ ...sticker(x, headSize), fontSize: headSize, lineHeight: 1.1, marginBottom: 16 }, dayHeader(date, x.lang)),
    h('div', { flexDirection: 'column', gap: 40 * sc }, ...picked.map((p) => eventBlock(p, x, sc))),
  )]);
}

// ---------- rendering ----------

const cache = new Map<string, Buffer>();
const CACHE_MAX = 80;

export async function renderSlide(spec: SlideSpec, s: Settings, bg: { id: string; dataUri: string } | null, c: Canvas): Promise<Buffer> {
  const t = THEMES[s.theme === 'photo' && !bg ? 'ink' : s.theme] ?? THEMES.tide;
  const key = createHash('sha256').update(JSON.stringify({ spec, s, bg: bg?.id ?? null, c })).digest('hex');
  const hit = cache.get(key);
  if (hit) return hit;
  const x: Ctx = { s, t, lang: s.lang, bg: s.theme === 'photo' && bg ? bg.dataUri : null };
  const el = spec.kind === 'cover' ? cover(c, x, spec.week) : spec.kind === 'key' ? keySlide(c, x) : spec.kind === 'cta' ? cta(c, x) : day(c, x, spec.date, spec.picked);
  const svg = await satori(el as any, {
    width: c.w, height: c.h, fonts: fonts(),
    loadAdditionalAsset: async (code: string, seg: string) => (code === 'emoji' ? emoji(seg) : []) as any,
  });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: c.w }, font: { loadSystemFonts: false } }).render().asPng();
  cache.set(key, png);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return png;
}

/** Plain-language description of a slide for screen readers (Instagram's alt text field). */
export function altText(spec: SlideSpec, s: Settings): string {
  const C = COPY[s.lang];
  if (spec.kind === 'cover') return `${C.brand.join(' ')}, ${weekRange(spec.week, s.lang)}. ${C.swipe}`;
  if (spec.kind === 'key') return `${C.accessTitle.join(' ')} ${C.accessLead} ${C.key.map(([, l]) => l).join('; ')}.`;
  if (spec.kind === 'cta') return `${C.ctaLead} ${C.cta.join(' ')}`;
  const head = dayHeader(spec.date, s.lang);
  if (!spec.picked.length) return `${head}.`;
  const words: Record<string, string> = s.lang === 'es'
    ? { '💗': 'centrado en personas trans', '♿': 'accesible en silla de ruedas', '🤟': 'interpretación en ASL', '😷': 'con mascarilla', '💻': 'virtual', '🧡': 'consulta con quienes organizan' }
    : { '💗': 'trans-centered', '♿': 'wheelchair accessible', '🤟': 'ASL interpretation', '😷': 'masked', '💻': 'virtual', '🧡': 'check with organizers' };
  const list = spec.picked.map((p, i) => {
    const it = p.item;
    const acc = [...iconString(it)].filter((ch) => words[ch]).map((ch) => words[ch]).join(', ');
    return `${i + 1}. ${it.title}, ${timeLine(it, s.lang)}, ${locationLine(it, s.lang)}. ${[costLine(it, s.lang).text, detailLine(it, s.lang), p.note, hostLine(it, s.lang)].filter(Boolean).join('. ')}.${acc ? ` (${acc})` : ''}`;
  });
  return `${head}${spec.pages > 1 ? ` (${spec.page} of ${spec.pages})` : ''}. ${list.join(' ')}`;
}
