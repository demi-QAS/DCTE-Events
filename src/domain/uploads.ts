// Background photos for slides. Typed by their bytes, never by their names. PNG or JPG, 8 MB each.
// (WebP isn't accepted: the slide renderer can't draw it.)

import { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { getDb, DATA, audit, type Actor } from '../db/store.js';
import { sha256Hex } from '../security/crypto.js';

export const MAX_UPLOAD = 8 * 1024 * 1024;

export function sniffImage(b: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}

export interface Upload { id: string; path: string; mime: string; bytes: number; sha256: string; label: string; created_by: string; created_at: string }

export async function saveUpload(bytes: Uint8Array, label: string, by: Actor): Promise<Upload> {
  if (bytes.length > MAX_UPLOAD) throw new Error('That photo is over 8 MB. Try a smaller one.');
  const mime = sniffImage(bytes);
  if (!mime) throw new Error("That file isn't a PNG or JPG photo.");
  const id = randomBytes(12).toString('base64url');
  const dir = join(DATA(), 'uploads');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${id}.${mime === 'image/png' ? 'png' : 'jpg'}`);
  writeFileSync(path, bytes);
  const db = await getDb();
  await db.run('INSERT INTO uploads (id, path, mime, bytes, sha256, label, created_by) VALUES (?,?,?,?,?,?,?)', id, path, mime, bytes.length, sha256Hex(bytes), label.slice(0, 80), by);
  await audit(by, null, 'upload.save', { bytes: bytes.length });
  return (await db.get<Upload>('SELECT * FROM uploads WHERE id = ?', id))!;
}

export async function listUploads(): Promise<Upload[]> {
  return (await getDb()).all<Upload>('SELECT * FROM uploads ORDER BY created_at DESC LIMIT 60');
}

export async function getUpload(id: string): Promise<Upload | undefined> {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) return undefined;
  return (await getDb()).get<Upload>('SELECT * FROM uploads WHERE id = ?', id);
}

export const readUpload = (u: Upload): Uint8Array | null => (existsSync(u.path) ? readFileSync(u.path) : null);

export async function deleteUpload(u: Upload, by: Actor) {
  if (existsSync(u.path)) unlinkSync(u.path);
  await (await getDb()).run('DELETE FROM uploads WHERE id = ?', u.id);
  await audit(by, null, 'upload.delete', null);
}
