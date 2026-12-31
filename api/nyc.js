// Live enrichment from NYC Open Data (Socrata). All datasets are public; an app token
// (env.SOCRATA_APP_TOKEN) only raises rate limits.
const HOST = 'https://data.cityofnewyork.us/resource';
export const NYC = {
  pluto: '64uk-42ks',          // Primary Land Use Tax Lot Output
  condoUnits: 'eguu-7ie3',     // Digital Tax Map: Condominium Units
  acrisMaster: 'bnx9-e6tj',    // ACRIS Real Property Master
  acrisLegals: '8h5j-fqxa',    // ACRIS Real Property Legals
  dobViolations: '3h2n-5cm9',  // DOB Violations
  hpdViolations: 'wvxf-dwi5',  // Housing Maintenance Code Violations
};

export async function soda(env, dataset, params) {
  const url = `${HOST}/${dataset}.json?${new URLSearchParams(params)}`;
  const headers = env.SOCRATA_APP_TOKEN ? { 'X-App-Token': env.SOCRATA_APP_TOKEN } : {};
  const res = await (env.fetch || fetch)(url, { headers });
  if (!res.ok) throw new Error(`NYC Open Data ${dataset} returned ${res.status}`);
  return res.json();
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// bbl: 10 digits = borough(1) + block(5) + lot(4)
export const splitBbl = (bbl) => ({ boro: bbl.slice(0, 1), block: String(Number(bbl.slice(1, 6))), lot: String(Number(bbl.slice(6))) });

export async function enrichNycBuilding(env, b) {
  const db = env.DB;
  const { boro, block, lot } = splitBbl(b.source_key);
  const out = { units: 0, records: 0, violations: 0, errors: [] };
  const step = async (name, fn) => { try { await fn(); } catch (e) { out.errors.push(`${name}: ${e.message}`); } };

  // 1. Condo unit lots (lets us attribute recorded documents to this building).
  let unitLots = new Map(); // lot -> unit designation
  if (b.condo_no) await step('units', async () => {
    const key = boro + String(b.condo_no).padStart(5, '0');
    const rows = await soda(env, NYC.condoUnits, { condo_key: key, $select: 'unit_lot,unit_bbl,unit_designation', $limit: '5000' });
    const stmts = rows.map((r) => {
      unitLots.set(String(Number(r.unit_lot)), r.unit_designation || null);
      return db.prepare('INSERT OR IGNORE INTO units (building_id, unit, parcel_id) VALUES (?, ?, ?)').bind(b.id, r.unit_designation || null, r.unit_bbl);
    });
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
    out.units = rows.length;
  });

  // 2. Recorded documents from ACRIS: legals -> document ids -> master.
  await step('records', async () => {
    const lots = unitLots.size ? [...unitLots.keys()] : [lot];
    const nums = lots.map(Number);
    const where = unitLots.size
      ? `borough='${boro}' AND block='${block}' AND lot between '${Math.min(...nums)}' and '${Math.max(...nums)}'`
      : `borough='${boro}' AND block='${block}' AND lot='${lot}'`;
    const legals = (await soda(env, NYC.acrisLegals, { $where: where, $select: 'document_id,lot,unit', $order: 'document_id DESC', $limit: '3000' }))
      .filter((l) => !unitLots.size || unitLots.has(String(Number(l.lot))));
    const byDoc = new Map();
    for (const l of legals) if (/^\d{16}$/.test(l.document_id) && !byDoc.has(l.document_id)) byDoc.set(l.document_id, l);
    const ids = [...byDoc.keys()].sort().reverse().slice(0, 300);
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const docs = await soda(env, NYC.acrisMaster, {
        $where: `document_id in(${chunk.map(q).join(',')}) AND document_amt > 0`,
        $select: 'document_id,doc_type,document_date,document_amt', $limit: '1000' });
      const stmts = docs.map((d) => {
        const l = byDoc.get(d.document_id);
        const lotKey = String(Number(l.lot));
        return db.prepare('INSERT OR IGNORE INTO records (building_id, doc_id, doc_type, doc_date, amount, parcel_id, unit, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(b.id, d.document_id, d.doc_type, (d.document_date || '').slice(0, 10), Number(d.document_amt), `${boro}-${block}-${lotKey}`, l.unit || unitLots.get(lotKey) || null, 'nyc_acris');
      });
      for (let j = 0; j < stmts.length; j += 50) await db.batch(stmts.slice(j, j + 50));
      out.records += docs.length;
    }
  });

  // 3. Violations. DOB keys on the tax lot; for condos that is the base lot, so we match on block and address lot range.
  await step('dob', async () => {
    const rows = await soda(env, NYC.dobViolations, {
      $where: `boro='${boro}' AND block='${block.padStart(5, '0')}' AND lot in('${lot.padStart(5, '0')}','${lot.padStart(4, '0')}')`,
      $select: 'number,issue_date,violation_category,violation_type,description', $order: 'issue_date DESC', $limit: '500' });
    const stmts = rows.map((r) => db.prepare('INSERT OR REPLACE INTO violations (building_id, agency, ref, category, status, issued, description) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(b.id, 'DOB', r.number, (r.violation_type || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        /ACTIVE/i.test(r.violation_category || '') ? 'open' : 'closed',
        /^\d{8}$/.test(r.issue_date || '') ? `${r.issue_date.slice(0, 4)}-${r.issue_date.slice(4, 6)}-${r.issue_date.slice(6)}` : null,
        (r.description || '').slice(0, 300)));
    for (let j = 0; j < stmts.length; j += 50) await db.batch(stmts.slice(j, j + 50));
    out.violations += rows.length;
  });
  await step('hpd', async () => {
    const rows = await soda(env, NYC.hpdViolations, {
      $where: `boroid='${boro}' AND block='${block}' AND lot='${lot}'`,
      $select: 'violationid,class,novissueddate,violationstatus,novdescription', $order: 'novissueddate DESC', $limit: '500' });
    const stmts = rows.map((r) => db.prepare('INSERT OR REPLACE INTO violations (building_id, agency, ref, category, status, issued, description) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(b.id, 'HPD', r.violationid, `Class ${r.class || '?'}`, /open/i.test(r.violationstatus || '') ? 'open' : 'closed',
        (r.novissueddate || '').slice(0, 10) || null, (r.novdescription || '').slice(0, 300)));
    for (let j = 0; j < stmts.length; j += 50) await db.batch(stmts.slice(j, j + 50));
    out.violations += rows.length;
  });

  await db.prepare("UPDATE buildings SET enriched_at = datetime('now') WHERE id = ?").bind(b.id).run();
  return out;
}
