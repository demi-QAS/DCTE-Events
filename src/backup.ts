// Encrypted database backups on the volume: a consistent copy (VACUUM INTO), encrypted with AES-256-GCM
// using GUIDE_BACKUP_KEY (a separate passphrase from GUIDE_SECRET). Photos and receipts are files on the
// same volume: turn on the host's volume backups for those.

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, getDb } from './db/store.js';

const dir = () => join(DATA(), 'backups');

export function backupKeyProblem(): string | null {
  const k = process.env.GUIDE_BACKUP_KEY ?? '';
  if (!k) return 'GUIDE_BACKUP_KEY is not set';
  if (k.length < 20) return 'GUIDE_BACKUP_KEY must be at least 20 characters';
  if (k === process.env.GUIDE_SECRET) return 'GUIDE_BACKUP_KEY must be different from GUIDE_SECRET';
  return null;
}

export async function createBackup(): Promise<string> {
  const problem = backupKeyProblem();
  if (problem) throw new Error(problem);
  mkdirSync(dir(), { recursive: true });
  const tmp = join(dir(), `.tmp-${Date.now()}.sqlite`);
  await (await getDb()).exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  const plain = readFileSync(tmp);
  unlinkSync(tmp);
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = scryptSync(process.env.GUIDE_BACKUP_KEY!, salt, 32);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain), c.final()]);
  const out = join(dir(), `guide-${new Date().toISOString().replace(/[:.]/g, '-')}.backup`);
  writeFileSync(out, Buffer.concat([Buffer.from('DCTGB1'), salt, iv, c.getAuthTag(), enc]));
  const keep = Number(process.env.GUIDE_BACKUP_KEEP ?? 14);
  listBackups().slice(keep).forEach((b) => unlinkSync(b.path));
  return out;
}

export function listBackups(): { path: string; at: Date }[] {
  try {
    return readdirSync(dir()).filter((f) => f.endsWith('.backup')).map((f) => ({ path: join(dir(), f), at: statSync(join(dir(), f)).mtime })).sort((a, b) => b.at.getTime() - a.at.getTime());
  } catch { return []; }
}

export function decryptBackup(path: string): Buffer {
  const b = readFileSync(path);
  if (b.subarray(0, 6).toString() !== 'DCTGB1') throw new Error('Not a DC Trans Guide backup.');
  const salt = b.subarray(6, 22), iv = b.subarray(22, 34), tag = b.subarray(34, 50), data = b.subarray(50);
  const d = createDecipheriv('aes-256-gcm', scryptSync(process.env.GUIDE_BACKUP_KEY ?? '', salt, 32), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}
