// Database access layer.
//
// The production target is Cloudflare D1 (SQLite), which has an async API.
// Locally we run on Node's built-in SQLite. Everything in the app talks to
// this small async interface, so swapping in a D1 adapter later is one file.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type SqlValue = string | number | null;

export interface Db {
  all<T = Record<string, unknown>>(sql: string, ...params: SqlValue[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, ...params: SqlValue[]): Promise<T | undefined>;
  run(sql: string, ...params: SqlValue[]): Promise<{ changes: number; lastId: number }>;
  exec(sql: string): Promise<void>;
  /** Run fn inside a transaction; rolls back if it throws. */
  tx<T>(fn: () => Promise<T>): Promise<T>;
  close(): void;
}

export class NodeDb implements Db {
  private db: DatabaseSync;
  private depth = 0;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  }

  async all<T>(sql: string, ...params: SqlValue[]): Promise<T[]> {
    return this.db.prepare(sql).all(...params) as T[];
  }
  async get<T>(sql: string, ...params: SqlValue[]): Promise<T | undefined> {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }
  async run(sql: string, ...params: SqlValue[]) {
    const r = this.db.prepare(sql).run(...params);
    return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
  }
  async exec(sql: string) {
    this.db.exec(sql);
  }
  async tx<T>(fn: () => Promise<T>): Promise<T> {
    // Nested calls join the outer transaction.
    if (this.depth > 0) return fn();
    this.depth++;
    this.db.exec('BEGIN');
    try {
      const out = await fn();
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    } finally {
      this.depth--;
    }
  }
  close() {
    this.db.close();
  }
}
