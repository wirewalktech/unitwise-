// Connecticut: residential condominium units from the statewide Parcel and CAMA file (data.ct.gov),
// rolled up to one row per street address. Limits: no complex names in the source, and complexes
// where every unit has its own street number are not captured (only addresses with 2+ units).
//   node ingest/ct-cama.js [--sql out/ct.sql]
import { loader, getJson } from './lib.js';
const L = loader();
const URL_ = 'https://data.ct.gov/resource/rny9-6ak2.json?';
const where = "(state_use_description like '%ondo%' OR state_use_description like '%CONDO%') AND address_number IS NOT NULL AND street_name IS NOT NULL";
const skip = /COMM|OFF|IND|GARAGE|DOCK|\bOB\b|PARK|STOR|BOAT|RETAIL|MIXED|LAND|VAC/i;
const agg = new Map();
for (let offset = 0; ; offset += 10000) {
  const rows = await getJson(URL_ + new URLSearchParams({ $select: 'property_city,address_number,street_name,state_use_description,count(*) as n,min(ayb) as yb,sum(assessed_total) as av,sum(living_area) as la,max(stories) as st',
    $where: where, $group: 'property_city,address_number,street_name,state_use_description', $order: 'property_city,street_name,address_number,state_use_description', $limit: '10000', $offset: String(offset) }));
  for (const r of rows) {
    if (skip.test(r.state_use_description || '') || !r.property_city) continue;
    const key = `${r.property_city}|${r.address_number}|${r.street_name}`.toUpperCase();
    const a = agg.get(key) || { n: 0, yb: null, av: 0, la: 0, st: 0, r };
    a.n += Number(r.n); a.av += Number(r.av) || 0; a.la += Number(r.la) || 0; a.st = Math.max(a.st, Number(r.st) || 0);
    const yb = Number(r.yb); if (yb > 1600 && (!a.yb || yb < a.yb)) a.yb = yb;
    agg.set(key, a);
  }
  console.log('fetched', offset + rows.length);
  if (rows.length < 10000) break;
}
const today = new Date().toISOString().slice(0, 10);
const out = [...agg.entries()].filter(([, a]) => a.n >= 2).map(([key, a]) => ({ source: 'ct_cama', source_key: key, state: 'CT', city: a.r.property_city,
  address: `${String(a.r.address_number).replace(/\.0$/, '')} ${a.r.street_name}`.toUpperCase(), ownership_type: 'condo', year_built: a.yb, floors: a.st || null,
  units_res: a.n, units_total: a.n, bldg_area: Math.round(a.la) || null, assessed_total: a.av || null, source_version: `2025 CAMA, loaded ${today}` }));
await L.save(out); L.done('ct_cama');
