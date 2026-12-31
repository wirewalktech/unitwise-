// Illinois, Cook County (Chicago and suburbs): residential condominium buildings from the Cook County
// Assessor's condo unit characteristics, one row per building (10-digit PIN), with addresses from
// the Assessor's parcel address file.
//   node ingest/il-cook.js [--sql out/il.sql]
import { loader, getJson } from './lib.js';
const L = loader();
const H = 'https://datacatalog.cookcountyil.gov/resource/';
const yr = (await getJson(`${H}3r7i-mrz4.json?$select=max(year) as y`))[0].y;
const b = [];
for (let offset = 0; ; offset += 20000) {
  const rows = await getJson(`${H}3r7i-mrz4.json?` + new URLSearchParams({ $select: 'pin10,count(*) as n,max(char_yrblt) as yb,max(char_building_sf) as sf,max(char_land_sf) as land',
    $where: `year='${yr}' AND is_parking_space=false AND is_common_area=false`, $group: 'pin10', $order: 'pin10', $limit: '20000', $offset: String(offset) }));
  b.push(...rows); console.log('buildings', b.length);
  if (rows.length < 20000) break;
}
const addr = new Map();
const chunks = []; for (let i = 0; i < b.length; i += 250) chunks.push(b.slice(i, i + 250).map((r) => r.pin10));
let done = 0;
await Promise.all([0, 1, 2, 3].map(async (w) => {
  for (let i = w; i < chunks.length; i += 4) {
    const rows = await getJson(`${H}3723-97qp.json?` + new URLSearchParams({ $select: 'pin10,min(prop_address_full) as a,min(prop_address_city_name) as c,min(prop_address_zipcode_1) as z',
      $where: `year='${yr}' AND pin10 in(${chunks[i].map((p) => `'${p}'`).join(',')})`, $group: 'pin10', $limit: '5000' }));
    for (const r of rows) addr.set(r.pin10, r);
    if (++done % 20 === 0) console.log('addresses', done * 250);
  }
}));
const out = b.map((r) => { const a = addr.get(r.pin10) || {}; return { source: 'il_cook', source_key: r.pin10, state: 'IL', county: 'Cook', city: a.c || null, address: a.a || null, zip: a.z || null,
  ownership_type: 'condo', year_built: Number(r.yb) || null, units_res: Number(r.n), units_total: Number(r.n), bldg_area: Number(r.sf) || null, lot_area: Number(r.land) || null, source_version: `Assessor ${yr}` }; });
await L.save(out); L.done('il_cook');
