// Minimal Cloudflare D1 look-alike over node:sqlite, so the same API code runs locally.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args.map((a) => (a === undefined ? null : a))); }
  async first() { return this.db.prepare(this.sql).get(...this.args) ?? null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args) }; }
  async run() { const r = this.db.prepare(this.sql).run(...this.args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; }
}

export function openDb(path = ':memory:', schemaPath) {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  if (schemaPath) raw.exec(readFileSync(schemaPath, 'utf8'));
  return {
    raw,
    prepare: (sql) => new Stmt(raw, sql),
    async batch(stmts) { raw.exec('BEGIN'); try { const out = []; for (const s of stmts) out.push(await s.run()); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; } },
    async exec(sql) { raw.exec(sql); },
  };
}
