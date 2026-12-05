// Address suggestions from OpenStreetMap's free Nominatim service. Suggestions only: a person picks one.
// Nominatim's rules: identify the app, at most one request a second, credit OpenStreetMap.
// https://operations.osmfoundation.org/policies/nominatim/

export interface Candidate { address: string; lat: number; lng: number; label: string }

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
// Roughly the DMV plus Baltimore: west, north, east, south. Searched first; anywhere in the US only if nothing's found here.
const VIEWBOX = '-77.60,39.40,-76.45,38.55';

let last = 0;
async function politeGap() {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

export function formatAddress(a: Record<string, string>, fallback: string): string {
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  const city = a.city || a.town || a.village || a.suburb || a.county || '';
  const state = a.state === 'District of Columbia' ? 'DC' : a.state === 'Maryland' ? 'MD' : a.state === 'Virginia' ? 'VA' : a.state || '';
  const out = [street, city, [state, a.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return out || fallback;
}

async function search(q: string, bounded: boolean, fetcher: typeof fetch): Promise<Candidate[]> {
  await politeGap();
  const url = `${ENDPOINT}?${new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '3', countrycodes: 'us', viewbox: VIEWBOX, bounded: bounded ? '1' : '0' })}`;
  const ua = `DCTransGuide/0.2 (${process.env.GUIDE_PUBLIC_URL || 'community events tool'})`;
  const res = await fetcher(url, { headers: { 'User-Agent': ua, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`OpenStreetMap said ${res.status}. Try again in a minute.`);
  const rows = (await res.json()) as { lat: string; lon: string; display_name: string; address?: Record<string, string> }[];
  return rows.map((r) => ({ address: formatAddress(r.address ?? {}, r.display_name), lat: Number(r.lat), lng: Number(r.lon), label: r.display_name }));
}

export async function lookup(query: string, fetcher: typeof fetch = fetch): Promise<Candidate[]> {
  const q = query.trim();
  if (!q) return [];
  const local = await search(q, true, fetcher);
  return local.length ? local : search(q, false, fetcher);
}

export const googleMapsLink = (name: string, address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, address || 'Washington DC'].join(', '))}`;
