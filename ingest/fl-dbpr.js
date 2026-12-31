// Florida: every registered condominium and cooperative, from the DBPR Division of Condominiums,
// Timeshares and Mobile Homes public-records extracts, plus association financials reported to the state.
//   node ingest/fl-dbpr.js [--sql out/fl.sql]
import { loader, parseCsv } from './lib.js';
import { notify } from '../api/alerts.js';
const BASE = 'https://www2.myfloridalicense.com/sto/file_download/extracts/';
const FILES = [['Condo_CW.csv', 'condo'], ['Condo_MD.csv', 'condo'], ['Condo_NF.csv', 'condo'], ['condo_CE.csv', 'condo'], ['condo_PB.csv', 'condo'], ['coopmailing.csv', 'coop']];
const L = loader();
const get = async (f) => { const r = await fetch(BASE + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return parseCsv(new TextDecoder('latin1').decode(await r.arrayBuffer())); };
const iso = (d) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d || ''); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };
const today = new Date().toISOString().slice(0, 10);

for (const [file, type] of FILES) {
  const rows = (await get(file)).map((r) => {
    const parts = (r['Street City State Zip'] || '').split(',').map((s) => s.trim());
    const tail = parts.pop() || ''; const city = parts.pop() || null;
    const mobile = /MOBILE|\bRV\b|TRAILER|MANUFACTURED/i.test(r['COOP Name'] || '');
    return { source: 'fl_dbpr', source_key: r['Project Number'], state: 'FL', county: r.County === 'Dade' ? 'Miami-Dade' : r.County || null, city,
      address: parts.join(', ').toUpperCase() || null, zip: (/\b(\d{5})/.exec(tail) || [])[1] || null, name: r['Condo Name'] || r['COOP Name'] || null,
      ownership_type: type, bldg_class: type === 'coop' && mobile ? 'Mobile home co-op' : null, units_res: Number(r.Units) || null, units_total: Number(r.Units) || null,
      association: (r['Managing Entity Name'] || '').toUpperCase() || null, manager: (r['Managing Entity Route'] || '').replace(/^C\/O\s+/i, '') || null,
      reg_status: [r['Primary Status'], r['Secondary Status']].filter(Boolean).join(' / '), recorded_date: iso(r['Recorded Date'] || r['Incorporated Date']), source_version: today };
  }).filter((r) => r.source_key);
  // Alert anyone watching a building whose registry status changed since the last load.
  const prev = new Map(L.db.raw.prepare("SELECT source_key, id, reg_status FROM buildings WHERE source = 'fl_dbpr'").all().map((r) => [r.source_key, r]));
  for (const r of rows) { const p = prev.get(r.source_key);
    if (p && p.reg_status && p.reg_status !== r.reg_status) await notify(L.db, p.id, 'registry', `State registry status changed from "${p.reg_status}" to "${r.reg_status}".`); }
  await L.save(rows); console.log(file, rows.length);
}

// The financial file spells association names differently from the registry; match on a normalized form.
const norm = (v) => String(v || '').toUpperCase().replace(/[.,'"]/g, '').replace(/&/g, ' AND ').replace(/\bCONDOMINIUMS?\b/g, 'CONDO').replace(/\bASSOCIATION\b/g, 'ASSN')
  .replace(/\bINCORPORATED\b/g, 'INC').replace(/\bAPARTMENTS?\b/g, 'APTS').replace(/^THE\s+/, '').replace(/\s+(INC|A CONDO)$/g, '').replace(/\s+/g, ' ').trim();
const byNorm = new Map(L.db.raw.prepare("SELECT DISTINCT association FROM buildings WHERE source = 'fl_dbpr' AND association IS NOT NULL").all().map((r) => [norm(r.association), r.association]));
const money = (v) => (v === '' || v == null ? null : Number(String(v).replace(/[$,]/g, '')));
const fin = await get('keyfinancialindicators.csv');
const ins = `INSERT OR REPLACE INTO assoc_financials (state, association, fiscal_year_end, op_revenue, op_expenses, reserve_revenue, reserve_expenses, op_fund_balance, reserve_fund_balance, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
L.db.raw.exec("DELETE FROM assoc_financials WHERE source = 'fl_dbpr'");
const vals = fin.map((r) => ['FL', byNorm.get(norm(r['Managing Entity'])) || r['Managing Entity'].toUpperCase(), iso(r['Fiscal Year End']), money(r['Total Revenue, Operating Fund']), money(r['Total Expenses, Operating Fund']),
  money(r['Total Revenue, Replacement Fund']), money(r['Total Expenses, Replacement Fund']), money(r['Fund Balance, Operating Fund']), money(r['Fund Balance, Replacement Fund']), 'fl_dbpr']).filter((v) => v[1] && v[2]);
for (let i = 0; i < vals.length; i += 500) await L.db.batch(vals.slice(i, i + 500).map((v) => L.db.prepare(ins).bind(...v)));
for (const v of vals) L.sql(ins.replace(/\?/g, () => '@').split('@').map((s, i) => s + (i < v.length ? L.lit(v[i]) : '')).join(''));
console.log('association financial filings', vals.length, 'matched to registry:', vals.filter((v) => byNorm.has(norm(v[1]))).length);
L.done('fl_dbpr');
