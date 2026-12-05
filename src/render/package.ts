// The package: every slide as a PNG, a print-ready PDF, Stories versions, the caption and alt text, in one zip.

import { PDFDocument } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { readFileSync, existsSync } from 'node:fs';
import { getDb } from '../db/store.js';
import { paginate, pickedItems, type Roundup, type Settings } from '../domain/roundups.js';
import { weekRange, longDate, timeLine, locationLine, COPY } from '../domain/format.js';
import { renderSlide, altText, FEED, STORY, type SlideSpec } from './slides.js';

export async function backgroundFor(s: Settings): Promise<{ id: string; dataUri: string } | null> {
  if (s.theme !== 'photo' || !s.background) return null;
  const u = await (await getDb()).get<{ id: string; path: string; mime: string }>('SELECT id, path, mime FROM uploads WHERE id = ?', s.background);
  if (!u || !existsSync(u.path)) return null;
  return { id: u.id, dataUri: `data:${u.mime};base64,${readFileSync(u.path).toString('base64')}` };
}

export async function slideSpecs(r: Roundup): Promise<SlideSpec[]> {
  const picked = await pickedItems(r);
  const specs: SlideSpec[] = [];
  if (r.settings.cover) specs.push({ kind: 'cover', week: r.week_start });
  if (r.settings.key) specs.push({ kind: 'key' });
  for (const d of paginate(r, picked)) d.pages.forEach((p, i) => specs.push({ kind: 'day', date: d.date, picked: p, page: i + 1, pages: d.pages.length }));
  if (r.settings.cta) specs.push({ kind: 'cta' });
  return specs;
}

export function slideName(spec: SlideSpec, i: number): string {
  const n = String(i + 1).padStart(2, '0');
  if (spec.kind === 'day') return `${n}-${spec.date}${spec.pages > 1 ? `-${spec.page}` : ''}`;
  return `${n}-${spec.kind}`;
}

/** The Instagram caption: short, plain, ready to paste. */
export function caption(r: Roundup, specs: SlideSpec[]): string {
  const es = r.settings.lang === 'es';
  const lines: string[] = [];
  lines.push(es ? `🗓️ Guía Trans DC · ${weekRange(r.week_start, 'es')}` : `🗓️ DC Trans Guide · ${weekRange(r.week_start, 'en')}`);
  lines.push('');
  lines.push(es ? 'Desliza para ver los eventos de la comunidad trans en el DMV esta semana. La clave de accesibilidad está en la segunda imagen.' : "Swipe for this week's trans community events around the DMV. The accessibility key is on slide 2.");
  lines.push('');
  for (const s of specs) {
    if (s.kind !== 'day' || !s.picked.length || s.page > 1) continue;
    const all = specs.filter((x): x is Extract<SlideSpec, { kind: 'day' }> => x.kind === 'day' && x.date === s.date).flatMap((x) => x.picked);
    lines.push(`${longDate(s.date, r.settings.lang)}: ${all.map((p) => p.item.title).join(' · ')}`);
  }
  lines.push('');
  lines.push(es ? 'Los detalles cambian: confirma con quienes organizan antes de ir. ¿Tienes un evento? Mándanos un DM.' : 'Details change, so check with organizers before you go. Got an event? DM us.');
  return lines.join('\n').slice(0, 2200);
}

export async function buildPackage(r: Roundup, opts: { draft: boolean }) {
  const specs = await slideSpecs(r);
  const bg = await backgroundFor(r.settings);
  const files: Record<string, Uint8Array> = {};
  const pdf = await PDFDocument.create();
  pdf.setTitle(`DC Trans Guide ${weekRange(r.week_start, 'en')}`);
  pdf.setProducer('DC Trans Guide');
  const alts: string[] = [];
  for (let i = 0; i < specs.length; i++) {
    const png = await renderSlide(specs[i], r.settings, bg, FEED);
    const name = slideName(specs[i], i);
    files[`instagram/${name}.png`] = png;
    const img = await pdf.embedPng(png);
    const page = pdf.addPage([810, 1012.5]);
    page.drawImage(img, { x: 0, y: 0, width: 810, height: 1012.5 });
    alts.push(`${name}.png\n${altText(specs[i], r.settings)}\n`);
    if (r.settings.stories && specs[i].kind !== 'key') files[`stories/${name}-story.png`] = await renderSlide(specs[i], r.settings, bg, STORY);
  }
  files['print/roundup.pdf'] = await pdf.save();
  files['caption.txt'] = strToU8(caption(r, specs));
  files['alt-text.txt'] = strToU8(alts.join('\n'));
  if (opts.draft) files['DRAFT-not-verified.txt'] = strToU8('This package was exported before every event was verified. Check dates, times, organizers and access before posting.');
  const zip = zipSync(files, { level: 0 });
  return { zip, specs, count: specs.length };
}

export { weekRange, COPY, timeLine, locationLine };
