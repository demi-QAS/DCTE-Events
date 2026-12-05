import { join } from 'node:path';
import { NodeDb, type Db } from './db.js';
import { SCHEMA } from './schema.js';

export const DATA = () => process.env.GUIDE_DATA_DIR ?? join(process.cwd(), 'data');

let db: Db | null = null;

/** The app's one database. Tests set GUIDE_DATA_DIR=:memory: for a throwaway one. */
export async function getDb(): Promise<Db> {
  if (db) return db;
  const path = DATA() === ':memory:' ? ':memory:' : join(DATA(), 'guide.sqlite');
  let d: NodeDb;
  try {
    d = new NodeDb(path);
  } catch (e) {
    console.error(`Can't open the database at ${path}. Check that a volume is mounted at ${DATA()} and that the app can write to it.`);
    throw e;
  }
  await d.exec(SCHEMA);
  await migrate(d);
  db = d;
  return d;
}

/** Columns added after the first deploy. Adding a column never touches existing rows. */
const ADDED: [table: string, column: string, ddl: string][] = [
  ['venues', 'website', "website TEXT NOT NULL DEFAULT ''"],
];
async function migrate(d: Db) {
  for (const [table, column, ddl] of ADDED) {
    const cols = await d.all<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) await d.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

/** Tests only: start from an empty database. */
export function resetDbForTests() {
  db?.close();
  db = null;
}

export type Actor = 'system' | `user:${number}` | `public`;

export async function audit(actor: Actor, entity: string | null, action: string, detail: unknown) {
  await (await getDb()).run('INSERT INTO audit_log (actor, entity, action, detail) VALUES (?, ?, ?, ?)', actor, entity, action, detail == null ? null : JSON.stringify(detail));
}

export async function getMeta(key: string): Promise<string | null> {
  return (await (await getDb()).get<{ value: string }>('SELECT value FROM meta WHERE key = ?', key))?.value ?? null;
}
export async function setMeta(key: string, value: string) {
  await (await getDb()).run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}
