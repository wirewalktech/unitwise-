// Loads every NYC condominium and co-op building from PLUTO (NYC Dept. of City Planning).
//   node ingest/nyc-pluto.js                 -> writes into ./unitwise.sqlite (local dev)
//   node ingest/nyc-pluto.js --sql out/nyc.sql  -> also emits SQL for: wrangler d1 execute unitwise --remote --file out/nyc.sql
import { mkdirSync, createWriteStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../dev/d1-shim.js';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const args = process.argv.slice(2);
const sqlPath = args.includes('--sql') ? args[args.indexOf('--sql') + 1] : null;
const COOP = new Set(['C6', 'C8', 'D0', 'D4']);          // co-op building classes
const BORO = { 1: 'New York', 2: 'Bronx', 3: 'Kings', 4: 'Queens', 5: 'Richmond' };
const CITY = { 1: 'Manhattan', 2: 'Bronx', 3: 'Brooklyn', 4: 'Queens', 5: 'Staten Island' };
const COLS = ['source', 'source_key', 'state', 'county', 'city', 'address', 'zip', 'ownership_type', 'bldg_class', 'year_built', 'floors',
  'units_res', 'units_total', 'bldg_area', 'com_area', 'lot_area', 'owner_name', 'assessed_total', 'condo_no', 'lat', 'lon', 'source_version'];

const db = openDb(process.env.DB_PATH || join(root, 'unitwise.sqlite'), join(root, 'db/schema.sql'));
let out = null;
if (sqlPath) { mkdirSync(dirname(sqlPath), { recursive: true }); out = createWriteStream(sqlPath); }
const lit = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const upsert = `INSERT INTO buildings (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})
  ON CONFLICT (source, source_key) DO UPDATE SET ${COLS.slice(2).map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = datetime('now')`;

const where = "(bldgclass like 'R%' OR bldgclass in ('C6','C8','D0','D4')) AND unitsres > 0";
const select = 'bbl,borocode,address,zipcode,bldgclass,yearbuilt,numfloors,unitsres,unitstotal,bldgarea,comarea,lotarea,ownername,assesstot,condono,latitude,longitude,version';
let offset = 0, total = 0;
for (;;) {
  const url = 'https://data.cityofnewyork.us/resource/64uk-42ks.json?' + new URLSearchParams({ $where: where, $select: select, $order: 'bbl', $limit: '20000', $offset: String(offset) });
  const res = await fetch(url, { headers: process.env.SOCRATA_APP_TOKEN ? { 'X-App-Token': process.env.SOCRATA_APP_TOKEN } : {} });
  if (!res.ok) throw new Error(`PLUTO request failed: ${res.status}`);
  const rows = await res.json();
  if (!rows.length) break;
  const stmts = [];
  for (const r of rows) {
    const n = (v) => (v === undefined || v === '' ? null : Number(v));
    const type = COOP.has(r.bldgclass) ? 'coop' : r.bldgclass === 'R9' ? 'condop' : 'condo';
    const vals = ['nyc_pluto', String(Math.round(Number(r.bbl))), 'NY', BORO[r.borocode], CITY[r.borocode], r.address || null, r.zipcode || null, type, r.bldgclass,
      n(r.yearbuilt) || null, n(r.numfloors), n(r.unitsres), n(r.unitstotal), n(r.bldgarea), n(r.comarea), n(r.lotarea), r.ownername || null,
      n(r.assesstot), r.condono && r.condono !== '0' ? r.condono : null, n(r.latitude), n(r.longitude), r.version || null];
    stmts.push(db.prepare(upsert).bind(...vals));
    if (out) out.write(`INSERT OR REPLACE INTO buildings (${COLS.join(', ')}) VALUES (${vals.map(lit).join(', ')});\n`);
  }
  await db.batch(stmts);
  total += rows.length; offset += rows.length;
  console.log(`loaded ${total}`);
  if (rows.length < 20000) break;
}
if (out) out.end();
const c = db.raw.prepare('SELECT ownership_type, COUNT(*) AS n, SUM(units_res) AS units FROM buildings GROUP BY 1').all();
console.table(c);
