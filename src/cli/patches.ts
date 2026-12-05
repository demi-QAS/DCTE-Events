// One-time data fixes for a database that's already live (seed/patches/*.json). Each runs once, in name order,
// and only fills blanks or merges duplicates: nothing anyone typed in the app gets overwritten.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { getDb, getMeta, setMeta, audit } from '../db/store.js';

interface Patch {
  name: string;
  merge?: { from: string; into: string; keep_text: string }[];
  to_text?: { id: string; text: string }[];
  fill?: { id: string; field: 'address' | 'website' | 'instagram'; value: string }[];
}

export async function applyPatches(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const db = await getDb();
  const done: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const p = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Patch;
    if (!p.name || (await getMeta(`patch:${p.name}`))) continue;
    const n = { merged: 0, text: 0, filled: 0 };
    await db.tx(async () => {
      for (const m of p.merge ?? []) {
        if (!(await db.get('SELECT 1 FROM venues WHERE id = ?', m.from)) || !(await db.get('SELECT 1 FROM venues WHERE id = ?', m.into))) continue;
        for (const t of ['events', 'recurring']) {
          if (m.keep_text) await db.run(`UPDATE ${t} SET location_text = ? WHERE venue_id = ? AND location_text = ''`, m.keep_text, m.from);
          await db.run(`UPDATE ${t} SET venue_id = ? WHERE venue_id = ?`, m.into, m.from);
        }
        for (const col of ['address', 'website', 'instagram', 'metro']) {
          await db.run(`UPDATE venues SET ${col} = (SELECT ${col} FROM venues WHERE id = ?) WHERE id = ? AND ${col} = ''`, m.from, m.into);
        }
        await db.run('UPDATE venues SET lat = (SELECT lat FROM venues WHERE id = ?), lng = (SELECT lng FROM venues WHERE id = ?) WHERE id = ? AND lat IS NULL', m.from, m.from, m.into);
        await db.run('DELETE FROM venues WHERE id = ?', m.from);
        n.merged++;
      }
      for (const t of p.to_text ?? []) {
        if (!(await db.get('SELECT 1 FROM venues WHERE id = ?', t.id))) continue;
        for (const tbl of ['events', 'recurring']) await db.run(`UPDATE ${tbl} SET location_text = CASE WHEN location_text = '' THEN ? ELSE location_text END, venue_id = '' WHERE venue_id = ?`, t.text, t.id);
        await db.run('DELETE FROM venues WHERE id = ?', t.id);
        n.text++;
      }
      for (const f of p.fill ?? []) {
        if (!['address', 'website', 'instagram'].includes(f.field)) continue;
        const r = await db.run(`UPDATE venues SET ${f.field} = ? WHERE id = ? AND ${f.field} = ''`, f.value, f.id);
        n.filled += r.changes;
      }
    });
    await setMeta(`patch:${p.name}`, new Date().toISOString());
    await audit('system', null, 'patch.applied', { name: p.name, ...n });
    console.log(`Patch ${p.name} applied:`, n);
    done.push(p.name);
  }
  return done;
}
