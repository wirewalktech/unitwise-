// Shared loader helpers: local SQLite upsert plus optional SQL output for Cloudflare D1.
import { mkdirSync, createWriteStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../dev/d1-shim.js';

export const root = resolve(fileURLToPath(import.meta.url), '../..');
export const COLS = ['source', 'source_key', 'state', 'county', 'city', 'address', 'zip', 'name', 'ownership_type', 'bldg_class', 'year_built', 'floors',
  'units_res', 'units_total', 'bldg_area', 'com_area', 'lot_area', 'owner_name', 'assessed_total', 'condo_no', 'lat', 'lon', 'source_version',
  'association', 'manager', 'reg_status', 'recorded_date'];
const lit = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

export function loader() {
  const args = process.argv.slice(2);
  const sqlPath = args.includes('--sql') ? args[args.indexOf('--sql') + 1] : null;
  const db = openDb(process.env.DB_PATH || join(root, 'unitwise.sqlite'), join(root, 'db/schema.sql'));
  let out = null;
  if (sqlPath) { mkdirSync(dirname(sqlPath), { recursive: true }); out = createWriteStream(sqlPath); }
  const upsert = `INSERT INTO buildings (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})
    ON CONFLICT (source, source_key) DO UPDATE SET ${COLS.slice(2).map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = datetime('now')`;
  return {
    db,
    async save(rows) { // rows: objects keyed by column name
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500);
        await db.batch(chunk.map((r) => db.prepare(upsert).bind(...COLS.map((c) => r[c] ?? null))));
        if (out) for (const r of chunk) out.write(`INSERT OR REPLACE INTO buildings (${COLS.join(', ')}) VALUES (${COLS.map((c) => lit(r[c] ?? null)).join(', ')});\n`);
      }
    },
    sql(line) { if (out) out.write(line + '\n'); },
    lit,
    done(source) { if (out) out.end(); console.table(db.raw.prepare('SELECT state, ownership_type, COUNT(*) AS n, SUM(units_res) AS units FROM buildings WHERE source = ? GROUP BY 1, 2').all(source)); },
  };
}

export async function getJson(url, tries = 5) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { headers: process.env.SOCRATA_APP_TOKEN ? { 'X-App-Token': process.env.SOCRATA_APP_TOKEN } : {} });
      if (res.ok) return await res.json();
      throw new Error(`${res.status} for ${url.slice(0, 120)}`);
    } catch (e) {
      if (i >= tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
}

// Minimal RFC 4180 CSV parser (quoted fields, embedded newlines).
export function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift();
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i].trim()])));
}
