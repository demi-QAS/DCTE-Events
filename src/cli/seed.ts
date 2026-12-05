// Creates the one admin on your computer: npm run seed -- "Your Name" you@example.com
import { createInterface } from 'node:readline/promises';
import { getDb } from '../db/store.js';
import { hashPassword, passwordProblem } from '../web/auth.js';

const [name, email] = process.argv.slice(2);
if (!name || !email) { console.error('Usage: npm run seed -- "Your Name" you@example.com'); process.exit(1); }
const rl = createInterface({ input: process.stdin, output: process.stdout });
const pw = process.env.GUIDE_SEED_PASSWORD ?? (await rl.question('Choose a password (12+ characters): '));
rl.close();
const problem = passwordProblem(pw);
if (problem) { console.error(problem); process.exit(1); }
const db = await getDb();
const existing = await db.get<{ email: string }>("SELECT email FROM users WHERE kind = 'admin'");
if (existing && existing.email !== email.toLowerCase()) { console.error(`There is already an admin (${existing.email}). This app has one admin by design.`); process.exit(1); }
await db.run("INSERT INTO users (kind, email, name, pw_hash) VALUES ('admin', ?, ?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name, pw_hash = excluded.pw_hash", email.toLowerCase(), name, hashPassword(pw));
console.log(`Admin ready: ${email}. Run npm start and sign in at /login.`);
