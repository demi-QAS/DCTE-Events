// How an event reads on a slide, in English or Spanish. House style comes from DCTE's
// "Round Up Tips, Tricks and Process": "7:00 PM - 2:00 AM", full price ranges, "Benefits [whoever]",
// titles exactly as organizers wrote them.

export type Lang = 'en' | 'es';

export interface Venue {
  id: string; name: string; address: string; lat: number | null; lng: number | null; wheelchair: string; never_accessible: number; asl: number;
  access_notes: string; access_source: string; access_checked: string; metro: string; website: string; instagram: string; notes: string; source: string;
}

/** One thing that happens on one date: a one-off event or one occurrence of a recurring event. */
export interface Item {
  key: string; kind: 'event' | 'recurring'; source_id: string; date: string; end_date: string; start: string; end: string; time_note: string;
  title: string; subtitle: string; venue_id: string; venue: Venue | null; location_text: string; organizers: string;
  cost_type: string; cost_min: number | null; cost_max: number | null; registration: string; cost_line: string; benefits: string; details: string;
  trans_centered: number; wheelchair: string; asl: number; masked: number; virtual: number; check_org: number; priority: string;
  link: string; status: string; verified: number; always_include: number; category: string; notes: string; access_notes: string;
}

const DAY_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DAY_ES = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const parseDay = (iso: string) => new Date(iso + 'T12:00:00Z');
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => { const d = parseDay(iso); d.setUTCDate(d.getUTCDate() + n); return isoDay(d); };
export const dow = (iso: string) => parseDay(iso).getUTCDay();

/** Weeks run Thursday to Wednesday. */
export function weekStartOf(iso: string): string {
  const back = (dow(iso) - 4 + 7) % 7;
  return addDays(iso, -back);
}
/** The next roundup to make: the Thursday on or after the given day. */
export function upcomingWeek(todayIso: string): string {
  return addDays(todayIso, (4 - dow(todayIso) + 7) % 7);
}
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

export function dayHeader(iso: string, lang: Lang): string {
  const d = parseDay(iso);
  if (lang === 'es') return `${DAY_ES[d.getUTCDay()]} ${d.getUTCDate()} DE ${MON_ES[d.getUTCMonth()].toUpperCase()}`;
  return `${DAY_EN[d.getUTCDay()]}, ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
export function dayName(iso: string, lang: Lang) {
  const n = (lang === 'es' ? DAY_ES : DAY_EN)[dow(iso)];
  return n.charAt(0) + n.slice(1).toLowerCase();
}
export function longDate(iso: string, lang: Lang): string {
  const d = parseDay(iso);
  return lang === 'es' ? `${dayName(iso, 'es').toLowerCase()} ${d.getUTCDate()} de ${MON_ES[d.getUTCMonth()]}` : `${dayName(iso, 'en')}, ${MON_EN[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
export function weekRange(start: string, lang: Lang): string {
  const a = parseDay(start), b = parseDay(addDays(start, 6));
  if (lang === 'es') {
    return a.getUTCMonth() === b.getUTCMonth()
      ? `${a.getUTCDate()} – ${b.getUTCDate()} de ${MON_ES[b.getUTCMonth()]}`
      : `${a.getUTCDate()} de ${MON_ES[a.getUTCMonth()]} – ${b.getUTCDate()} de ${MON_ES[b.getUTCMonth()]}`;
  }
  return `${MON_EN[a.getUTCMonth()]} ${a.getUTCDate()} – ${MON_EN[b.getUTCMonth()]} ${b.getUTCDate()}`;
}

export function clock(hm: string): string {
  if (!hm) return '';
  const [h, m] = hm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${ap}`;
}

export function timeLine(it: Pick<Item, 'start' | 'end' | 'time_note'>, lang: Lang): string {
  const note = it.time_note.trim();
  const closeWord = (n: string) => (lang === 'es' ? (n === 'close' ? 'cierre' : 'tarde') : n);
  if (!it.start) return note;
  let s = clock(it.start);
  if (it.end) s += ` - ${clock(it.end)}`;
  else if (/^(close|late)$/i.test(note)) s += ` - ${closeWord(note.toLowerCase())}`;
  if (note && !/^(close|late)$/i.test(note)) s += ` (${note})`;
  return s;
}

const money = (n: number | null) => (n == null ? '' : `$${Number.isInteger(n) ? n : n.toFixed(2)}`);
const span = (a: number | null, b: number | null) => (b != null && b !== a ? `${money(a)} - ${money(b)}` : money(a));

/** Built from the structured fields. Returns '' when there's nothing to build from. */
export function generatedCost(it: Pick<Item, 'cost_type' | 'cost_min' | 'cost_max' | 'registration'>, lang: Lang): string {
  const es = lang === 'es';
  const reg: Record<string, [string, string]> = {
    None: ['no RSVP required', 'no se requiere RSVP'], Register: ['register in advance', 'regístrate con anticipación'],
    RSVP: ['RSVP required', 'confirma tu asistencia (RSVP)'], 'RSVP for location': ['RSVP for location', 'confirma tu asistencia para ver la ubicación'],
    Tickets: ['tickets required', 'se requieren entradas'], 'At the door': ['pay at the door', 'paga en la puerta'],
  };
  const r = it.registration ? reg[it.registration]?.[es ? 1 : 0] ?? '' : '';
  const T = es ? 'Entradas' : 'Tickets';
  let base = '';
  switch (it.cost_type) {
    case 'Free': base = es ? 'Gratis' : 'Free'; break;
    case 'Fixed': base = it.registration === 'At the door' ? `${money(it.cost_min)} ${es ? 'en la puerta' : 'at door'}` : `${T} ${money(it.cost_min)}`; break;
    case 'Range': base = `${T} ${span(it.cost_min, it.cost_max)}`; break;
    case 'Sliding': base = `${it.cost_min != null ? `${T} ${span(it.cost_min, it.cost_max)} ` : ''}${es ? 'escala móvil' : 'sliding scale'}`.trim(); break;
    case 'PWYC': base = es ? `Paga lo que puedas${it.cost_min != null ? `, sugerido ${span(it.cost_min, it.cost_max)}` : ''}` : `Tickets PWYC${it.cost_min != null ? `, suggested ${span(it.cost_min, it.cost_max)}` : ''}`; break;
    case 'Donation': base = es ? 'Gratis, se aceptan donaciones' : 'Free, donations welcome'; break;
  }
  if (!base) return r ? r.charAt(0).toUpperCase() + r.slice(1) : '';
  if (!r || (it.registration === 'Tickets' && it.cost_type !== 'Free') || (it.registration === 'At the door' && it.cost_type === 'Fixed')) return base;
  return `${base}, ${r}`;
}

/** English uses the line as DCTE wrote it when there is one. Spanish is always built, unless we can't. */
export function costLine(it: Item, lang: Lang): { text: string; translated: boolean } {
  if (lang === 'en') return { text: it.cost_line || generatedCost(it, 'en'), translated: true };
  const g = generatedCost(it, 'es');
  return g ? { text: g, translated: true } : { text: it.cost_line, translated: !it.cost_line };
}

export function locationLine(it: Item, lang: Lang): string {
  const t = it.location_text || it.venue?.name || '';
  if (lang !== 'es') return t;
  return t.replace(/^RSVP for location/i, 'Confirma para ver la ubicación').replace(/^RSVP for address/i, 'Confirma para ver la dirección').replace(/^Virtual$/i, 'Virtual');
}

export function hostLine(it: Item, lang: Lang): string {
  if (!it.organizers) return '';
  return lang === 'es' ? `Organiza: ${it.organizers}` : `Hosted by ${it.organizers}`;
}

/** The free-text line under the price: details as written, or "Benefits ___". */
export function detailLine(it: Item, lang: Lang): string {
  const d = it.details.trim();
  const b = it.benefits.trim();
  const text = d || (b ? `Benefits ${b}` : '');
  if (lang === 'es') return text.replace(/^Benefits\s+/i, 'A beneficio de ');
  return text;
}

/** Title on the slide: exact words, upper-cased, split at the first colon onto a second line. */
export function titleLines(it: Pick<Item, 'title' | 'subtitle'>): string[] {
  const t = it.title.trim().toUpperCase();
  const out: string[] = [];
  const i = t.indexOf(': ');
  if (i > 0 && i < t.length - 2) out.push(t.slice(0, i + 1), t.slice(i + 2));
  else out.push(t);
  if (it.subtitle.trim()) out.push(it.subtitle.trim().toUpperCase());
  return out;
}

export const ICONS = { trans: '💗', wheel: '♿', asl: '🤟', masked: '😷', virtual: '💻', check: '🧡' } as const;

/** Wheelchair shows only on a clear yes. "Never mark accessible" venues never get it. */
export function showsWheelchair(it: Item): boolean {
  if (it.venue?.never_accessible) return false;
  if (it.wheelchair) return it.wheelchair === 'Yes';
  return it.venue?.wheelchair === 'Yes';
}
export const isVirtual = (it: Item) => !!it.virtual || /^virtual$/i.test(it.location_text) || /^virtual$/i.test(it.venue?.name ?? '');

export function iconString(it: Item): string {
  const out: string[] = [];
  if (it.trans_centered) out.push(ICONS.trans);
  if (showsWheelchair(it)) out.push(ICONS.wheel);
  if (it.asl) out.push(ICONS.asl);
  if (it.masked) out.push(ICONS.masked);
  if (isVirtual(it)) out.push(ICONS.virtual);
  if (it.check_org) out.push(ICONS.check);
  return out.join('');
}

/** Every fixed word on the slides, both languages. Spanish copy: have a native speaker on the team read it once. */
export const COPY = {
  en: {
    brand: ['DC', 'TRANS', 'GUIDE'], swipe: "Swipe to see what's on the calendar!", accessTitle: ['ACCESSIBILITY', 'MATTERS!'],
    accessLead: 'Look for these emojis after the time for accessibility information.',
    key: [['💗', 'Trans-Centered Event'], ['♿', 'Wheelchair Accessible'], ['🤟', 'ASL Interpretation'], ['😷', 'Masked'], ['💻', 'Virtual'], ['🧡', 'Check with Organizers']],
    ctaLead: 'Enjoy this post and want to see more events and DC trans community content?',
    cta: ['Like this post!', 'Follow us!', 'DM us with events!', 'Volunteer with us!'], continued: '(cont.)', nothing: 'Nothing on the calendar yet.',
  },
  es: {
    brand: ['GUÍA', 'TRANS', 'DC'], swipe: '¡Desliza para ver lo que hay en el calendario!', accessTitle: ['¡LA ACCESIBILIDAD', 'IMPORTA!'],
    accessLead: 'Busca estos emojis después de la hora para ver la información de accesibilidad.',
    key: [['💗', 'Evento centrado en personas trans'], ['♿', 'Accesible en silla de ruedas'], ['🤟', 'Interpretación en ASL'], ['😷', 'Con mascarilla'], ['💻', 'Virtual'], ['🧡', 'Consulta con quienes organizan']],
    ctaLead: '¿Te gustó esta publicación y quieres ver más eventos y contenido de la comunidad trans de DC?',
    cta: ['¡Dale like!', '¡Síguenos!', '¡Mándanos tus eventos por DM!', '¡Súmate como voluntarie!'], continued: '(cont.)', nothing: 'Todavía no hay nada en el calendario.',
  },
} as const;
