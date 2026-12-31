// Maryland (statewide): residential condominium units from the State Department of Assessments and
// Taxation real property file (opendata.maryland.gov), rolled up to one row per street address.
//   node ingest/md-sdat.js [--sql out/md.sql]
import { loader, getJson } from './lib.js';
const L = loader();
const F = { county: 'county_name_mdp_field_cntyname', num: 'premise_address_number_mdp_field_premsnum_sdat_field_20', name: 'premise_address_name_mdp_field_premsnam_sdat_field_23',
  type: 'premise_address_type_mdp_field_premstyp_sdat_field_24', city: 'premise_address_city_mdp_field_premcity_sdat_field_25', zip: 'premise_address_zip_code_mdp_field_premzip_sdat_field_26',
  lu: 'land_use_code_mdp_field_lu_desclu_sdat_field_50', yb: 'c_a_m_a_system_data_year_built_yyyy_mdp_field_yearblt_sdat_field_235', sf: 'c_a_m_a_system_data_structure_area_sq_ft_mdp_field_sqftstrc_sdat_field_241' };
const group = [F.county, F.num, F.name, F.type, F.city, F.zip].join(',');
const all = [];
for (let offset = 0; ; offset += 10000) {
  const rows = await getJson('https://opendata.maryland.gov/resource/ed4q-f8tm.json?' + new URLSearchParams({
    $select: `${F.county} as county,${F.num} as num,${F.name} as name,${F.type} as type,${F.city} as city,${F.zip} as zip,count(*) as n,min(${F.yb}) as yb,sum(${F.sf}) as sf`,
    $where: `${F.lu}='Residential Condominium (U)'`, $group: group, $having: 'count(*) >= 2', $order: group, $limit: '10000', $offset: String(offset) }));
  all.push(...rows); console.log('fetched', all.length);
  if (rows.length < 10000) break;
}
const today = new Date().toISOString().slice(0, 10);
const out = all.filter((r) => Number(r.num) > 0 && r.name).map((r) => { const address = `${Number(r.num)} ${r.name} ${r.type || ''}`.trim().toUpperCase();
  return { source: 'md_sdat', source_key: `${r.county}|${address}|${r.zip}`, state: 'MD', county: r.county, city: r.city || null, address, zip: r.zip && r.zip !== '00000' ? r.zip : null, ownership_type: 'condo',
    year_built: Number(r.yb) > 1600 ? Number(r.yb) : null, units_res: Number(r.n), units_total: Number(r.n), bldg_area: Number(r.sf) || null, source_version: `SDAT, loaded ${today}` }; });
await L.save(out); L.done('md_sdat');
