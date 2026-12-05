// npm run backup -- now | list | verify <file> | restore <file> <out.sqlite>
import { writeFileSync } from 'node:fs';
import { createBackup, listBackups, decryptBackup } from '../backup.js';

const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'now') console.log(await createBackup());
else if (cmd === 'list') for (const x of listBackups()) console.log(x.at.toISOString(), x.path);
else if (cmd === 'verify' && a) { const buf = decryptBackup(a); console.log(`OK: ${buf.length} bytes, SQLite header ${buf.subarray(0, 15).toString() === 'SQLite format 3' ? 'present' : 'MISSING'}`); }
else if (cmd === 'restore' && a && b) { writeFileSync(b, decryptBackup(a)); console.log(`Restored to ${b}. Stop the app, replace data/guide.sqlite with it, start again.`); }
else console.log('Usage: npm run backup -- now | list | verify <file> | restore <file> <out.sqlite>');
