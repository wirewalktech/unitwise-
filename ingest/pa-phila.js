// Pennsylvania, Philadelphia: residential condominium units from the Office of Property Assessment
// (OPA) public property file, rolled up to one row per street address.
//   node ingest/pa-phila.js [--sql out/pa.sql]
import { loader, getJson } from './lib.js';
const L = loader();
const sql = `SELECT house_number, street_direction, street_name, street_designation, min(zip_code) AS zip, count(*) AS n,
  min(NULLIF(year_built, '0000')) AS yb, sum(total_livable_area) AS la, sum(market_value) AS mv, max(number_stories) AS st
  FROM opa_properties_public WHERE building_code_description ILIKE 'RES CONDO%' AND house_number IS NOT NULL
  GROUP BY 1, 2, 3, 4 HAVING count(*) >= 2`;
const { rows } = await getJson('https://phl.carto.com/api/v2/sql?q=' + encodeURIComponent(sql));
const today = new Date().toISOString().slice(0, 10);
const out = rows.map((r) => { const address = [r.house_number, r.street_direction, r.street_name, r.street_designation].filter(Boolean).join(' ').replace(/\s+/g, ' ').toUpperCase();
  return { source: 'pa_phila_opa', source_key: address, state: 'PA', county: 'Philadelphia', city: 'Philadelphia', address, zip: String(r.zip || '').slice(0, 5) || null, ownership_type: 'condo',
    year_built: Number(r.yb) > 1600 ? Number(r.yb) : null, floors: Number(r.st) || null, units_res: Number(r.n), units_total: Number(r.n), bldg_area: Math.round(Number(r.la)) || null,
    assessed_total: Number(r.mv) || null, source_version: `OPA, loaded ${today}` }; });
await L.save(out); L.done('pa_phila_opa');
