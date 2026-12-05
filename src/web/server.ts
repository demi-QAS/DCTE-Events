import { serve } from '@hono/node-server';
import { app } from './app.js';
import { getDb, DATA, getMeta, setMeta } from '../db/store.js';
import { hashPassword, passwordProblem } from './auth.js';
import { createBackup, listBackups, backupKeyProblem } from '../backup.js';

const port = Number(process.env.PORT ?? 8791);
const host = process.env.HOST ?? (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const prod = process.env.NODE_ENV === 'production';

if (prod && (process.env.GUIDE_SECRET ?? '').length < 32) {
  console.error('GUIDE_SECRET must be 32+ random characters in production. Refusing to start.');
  process.exit(1);
}
if (prod && !process.env.GUIDE_PUBLIC_URL) console.warn('GUIDE_PUBLIC_URL is not set: links will refuse to build until it is.');

const db = await getDb();
// The one admin, created on first boot from the environment. Remove the password variable afterwards.
const n = (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE kind = 'admin'"))!.n;
if (n === 0 && process.env.GUIDE_ADMIN_EMAIL && process.env.GUIDE_ADMIN_PASSWORD) {
  const problem = passwordProblem(process.env.GUIDE_ADMIN_PASSWORD);
  if (problem) console.error(`GUIDE_ADMIN_PASSWORD: ${problem}`);
  else {
    await db.run("INSERT INTO users (kind, email, name, pw_hash) VALUES ('admin', ?, ?, ?)", process.env.GUIDE_ADMIN_EMAIL.toLowerCase(), process.env.GUIDE_ADMIN_NAME ?? 'Admin', hashPassword(process.env.GUIDE_ADMIN_PASSWORD));
    console.log('First admin created. Remove GUIDE_ADMIN_PASSWORD from the environment now.');
  }
}

// First boot with an empty database: load the standardized workbook's data if it's in the image.
// It runs once: after that, deleting a seeded venue or event keeps it deleted.
if (process.env.GUIDE_SEED_FILE && !(await getMeta('seeded_at'))) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/import.ts', process.env.GUIDE_SEED_FILE], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) console.error('Seed import failed; the app starts empty.');
  else await setMeta('seeded_at', new Date().toISOString());
}
// One-time fixes for data that's already live (seed/patches). Each runs once.
{
  const { applyPatches } = await import('../cli/patches.js');
  await applyPatches(process.env.GUIDE_PATCH_DIR ?? 'seed/patches').catch((e) => console.error('Patch failed:', e.message));
}

const sweep = () => db.run('DELETE FROM sessions WHERE expires_at < ?', new Date().toISOString());
await sweep();
setInterval(() => sweep().catch(() => {}), 6 * 3600_000).unref();

const hours = Number(process.env.GUIDE_BACKUP_HOURS ?? 24);
if (hours > 0 && !backupKeyProblem()) {
  const due = () => { const newest = listBackups()[0]; return !newest || Date.now() - newest.at.getTime() > hours * 3600_000 * 0.95; };
  const run = () => (due() ? createBackup().then((f) => console.log(`Backup written: ${f}`)) : Promise.resolve()).catch((e) => console.error('Backup failed:', e.message));
  setTimeout(run, 60_000).unref();
  setInterval(run, Math.min(hours, 6) * 3600_000).unref();
} else if (prod) console.warn(`Backups are off: ${backupKeyProblem() ?? 'GUIDE_BACKUP_HOURS is 0'}`);

serve({ fetch: app.fetch, port, hostname: host }, (info) => {
  console.log(`DC Trans Guide on http://${host}:${info.port} (data: ${DATA()})`);
});
