import { store, api, isPreview, getToken, getUser, setSession, clearSession } from './api.js';

const view = document.getElementById('view');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = (v) => (v == null || v === '' ? '-' : Number(v).toLocaleString('en-US'));
const usd = (v) => (v == null || v === '' ? '-' : '$' + Math.round(v).toLocaleString('en-US'));
const TYPE = { condo: 'Condo', coop: 'Co-op', condop: 'Condop' };
const badge = (t) => `<span class="badge ${esc(t)}">${TYPE[t] || esc(t)}</span>`;
const banner = isPreview ? '<div class="note noprint"><b>Preview mode.</b> You are looking at a sample of the largest buildings in each loaded state, from public records. Anything you enter stays in this browser. Accounts, live record lookups and the full database switch on when the API is connected.</div>' : '';

// Reads a PDF (text layer) or text file in the browser. Nothing is uploaded except the extracted text.
async function fileText(file) {
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) return file.text();
  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/';
  const pdfjs = await import(CDN + 'pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = CDN + 'pdf.worker.min.mjs';
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise; let out = '';
  for (let i = 1; i <= Math.min(pdf.numPages, 80); i++) {
    const c = await (await pdf.getPage(i)).getTextContent(); let y = null, line = '';
    for (const it of c.items) { const iy = Math.round(it.transform[5]); if (y !== null && Math.abs(iy - y) > 2) { out += line + '\n'; line = ''; } line += (line ? ' ' : '') + it.str; y = iy; }
    out += line + '\n';
  }
  if (out.trim().length < 40) throw new Error('This PDF has no text layer (it is probably a scan). Paste the text instead.');
  return out;
}

if (!isPreview && !getToken()) location.replace('login.html');
document.getElementById('who').textContent = isPreview ? 'Preview' : (getUser()?.email || '');

const routes = [
  [/^#\/search/, searchPage], [/^#\/b\/(\d+)\/report/, reportPage], [/^#\/b\/(\d+)/, buildingPage], [/^#\/coverage/, coveragePage],
  [/^#\/watchlist/, watchlistPage], [/^#\/account/, accountPage],
];
async function route() {
  const hash = location.hash || '#/search';
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', hash.startsWith(a.getAttribute('href'))));
  const r = routes.find(([re]) => re.test(hash)) || routes[0];
  view.innerHTML = '<p class="mute">Loading...</p>';
  try { await r[1](...(r[0].exec(hash) || []).slice(1)); }
  catch (e) {
    if (e.status === 401) { clearSession(); location.replace('login.html'); return; }
    view.innerHTML = `${banner}<div class="card"><h2>${e.upgrade ? 'Daily limit reached' : 'Something went wrong'}</h2><p>${esc(e.message)}</p>${e.upgrade ? '<a class="btn" href="#/account">See plans</a>' : ''}</div>`;
  }
}

// ---------- search ----------
let lastSearch = { q: '', state: '', type: '', min_units: '', offset: 0 };
async function searchPage() {
  const s = lastSearch;
  const states = [...new Set((await store.stats().catch(() => ({ coverage: [] }))).coverage.map((c) => c.state))].sort();
  view.innerHTML = `${banner}<h2>Find a building</h2>
  <form class="filters card" id="sf">
    <div class="wide"><label>Address, building name or ZIP</label><input name="q" value="${esc(s.q)}" placeholder="e.g. 875 N MICHIGAN, OCEAN TOWERS or 33139"></div>
    <div><label>State</label><select name="state"><option value="">All</option>${states.map((c) => `<option ${s.state === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div><label>Type</label><select name="type"><option value="">All</option>${Object.entries(TYPE).map(([k, v]) => `<option value="${k}" ${s.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div><label>Min units</label><input name="min_units" type="number" min="0" value="${esc(s.min_units)}"></div>
    <div><button class="btn">Search</button></div>
  </form><div id="res" style="margin-top:16px"></div>`;
  document.getElementById('sf').onsubmit = (e) => { e.preventDefault(); lastSearch = { ...Object.fromEntries(new FormData(e.target)), offset: 0 }; run(); };
  async function run() {
    const res = document.getElementById('res'); res.innerHTML = '<p class="mute">Searching...</p>';
    const d = await store.search(lastSearch);
    res.innerHTML = `<p class="mute small">${n(d.total)} buildings${d.total > d.results.length ? `, showing ${d.offset + 1}-${d.offset + d.results.length}` : ''}</p>
    <div class="card scroll" style="padding:0"><table><thead><tr><th>Address</th><th>Area</th><th>Type</th><th>Units</th><th>Built</th><th>Floors</th></tr></thead><tbody>
    ${d.results.map((b) => `<tr class="click" data-id="${b.id}"><td><b>${esc(b.name || b.address || '(no address)')}</b>${b.name && b.address ? `<br><span class="small mute">${esc(b.address)}</span>` : ''}</td><td>${esc(b.city || '')}, ${esc(b.state)} ${esc(b.zip || '')}</td><td>${badge(b.ownership_type)}</td><td>${n(b.units_res)}</td><td>${b.year_built || '-'}</td><td>${b.floors ? Math.round(b.floors) : '-'}</td></tr>`).join('') || '<tr><td colspan="6" class="mute">No buildings match.</td></tr>'}
    </tbody></table></div>
    <div style="display:flex;gap:8px;margin-top:12px">${d.offset > 0 ? '<button class="btn ghost sm" id="prev">Previous</button>' : ''}${d.offset + d.results.length < d.total ? '<button class="btn ghost sm" id="next">Next</button>' : ''}</div>`;
    res.querySelectorAll('tr.click').forEach((tr) => (tr.onclick = () => (location.hash = `#/b/${tr.dataset.id}`)));
    const step = (dlt) => () => { lastSearch.offset = Math.max(0, (lastSearch.offset || 0) + dlt); run(); };
    if (document.getElementById('prev')) document.getElementById('prev').onclick = step(-25);
    if (document.getElementById('next')) document.getElementById('next').onclick = step(25);
  }
  await run();
}

// ---------- building ----------
let tab = 'review';
async function buildingPage(id) {
  const d = await store.detail(id); const b = d.building; const r = d.review; const nyc = b.source === 'nyc_pluto';
  const SRC = { nyc_pluto: 'NYC Dept. of City Planning (PLUTO)', fl_dbpr: 'Florida DBPR condominium and cooperative registry', il_cook: 'Cook County Assessor', ct_cama: 'Connecticut statewide parcel and CAMA file', md_sdat: 'Maryland SDAT real property file', pa_phila_opa: 'Philadelphia Office of Property Assessment' };
  const vclass = r.summary.fail ? 'fail' : r.verdict === 'Incomplete' ? 'unknown' : r.summary.warn ? 'warn' : '';
  const comPct = b.bldg_area ? (100 * (b.com_area || 0) / b.bldg_area).toFixed(1) + '%' : '-';
  view.innerHTML = `${banner}
  <p class="small noprint"><a href="#/search">&larr; Back to search</a></p>
  <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
    <div><h2 style="margin-bottom:4px">${esc(b.name || b.address || '(no address)')}</h2><div class="mute">${b.name && b.address ? esc(b.address) + ', ' : ''}${esc(b.city || '')}, ${esc(b.state)} ${esc(b.zip || '')} &nbsp; ${badge(b.ownership_type)}</div></div>
    <div class="noprint" style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn sm lime" href="#/b/${b.id}/report">Lender packet</a><button class="btn ghost sm" id="watch">${d.watched ? 'Watching' : 'Watch'}</button>${nyc ? `<button class="btn sm" id="enrich">${b.enriched_at ? 'Refresh records' : 'Pull live records'}</button>` : ''}</div>
  </div>
  <div class="facts">
    <div><span>Residential units</span><b>${n(b.units_res)}</b></div><div><span>Total units</span><b>${n(b.units_total)}</b></div>
    <div><span>Year built</span><b>${b.year_built || '-'}</b></div><div><span>Floors</span><b>${b.floors ? Math.round(b.floors) : '-'}</b></div>
    <div><span>Floor area</span><b>${n(b.bldg_area)} sf</b></div><div><span>Commercial</span><b>${comPct}</b></div>
    ${nyc ? `<div><span>Parcel (BBL)</span><b>${esc(b.source_key)}</b></div><div><span>Unit lots</span><b>${d.unit_lots ? n(d.unit_lots) : '-'}</b></div>` : ''}
    ${b.county ? `<div><span>County</span><b>${esc(b.county)}</b></div>` : ''}${b.recorded_date ? `<div><span>Recorded</span><b>${esc(b.recorded_date)}</b></div>` : ''}${b.reg_status ? `<div><span>Registry status</span><b>${esc(b.reg_status)}</b></div>` : ''}
  </div>
  ${b.association || b.manager ? `<p class="small">${b.association ? `<b>Association:</b> ${esc(b.association)}` : ''}${b.manager ? ` &nbsp; <b>Managed by:</b> ${esc(b.manager)}` : ''}</p>` : ''}
  <p class="small mute">Source: ${esc(SRC[b.source] || b.source)}${b.source_version ? ' (' + esc(b.source_version) + ')' : ''}</p>
  ${d.community && (d.community.financials || d.community.insurance) ? `<div class="note green">The scorecard is using figures another Unitwise user shared for this building${d.community.financials ? ` (fiscal year ${esc(d.community.financials.fiscal_year)})` : ''}. Enter your own to replace them.</div>` : ''}
  <div class="card verdict ${vclass}"><div><div class="small mute">Project review as of ${esc(r.as_of)}</div><h3 style="margin:0">${esc(r.verdict)}</h3></div>
    <div class="counts"><span class="pill fail">${r.summary.fail} fail</span><span class="pill warn">${r.summary.warn} warn</span><span class="pill pass">${r.summary.pass} pass</span><span class="pill unknown">${r.summary.unknown} open</span></div></div>
  <div class="msg" id="bmsg"></div>
  <div class="tabs noprint">${[['review', 'Review'], ['fin', 'Financials'], ['ins', 'Insurance'], ['q', 'Questionnaire'], ['rec', `Records (${d.records.length})`], ['vio', `Violations (${d.violations.length})`]].map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div id="tab"></div>`;
  const msg = (t, ok) => { const m = document.getElementById('bmsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'err'); };
  const reload = () => buildingPage(id);
  document.querySelectorAll('.tabs button').forEach((x) => (x.onclick = () => { tab = x.dataset.t; reload(); }));
  if (nyc) document.getElementById('enrich').onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'Pulling...';
    try { const o = await store.enrich(id); await reload(); msg(o.cached ? 'Records are already up to date.' : `Pulled ${o.records} recorded documents and ${o.violations} violations.`, true); } catch (err) { msg(err.message); e.target.disabled = false; e.target.textContent = 'Pull live records'; } };
  document.getElementById('watch').onclick = async () => { try { await store.watch(id, !d.watched); reload(); } catch (err) { msg(err.message); } };

  const T = document.getElementById('tab');
  const form = (fields, vals = {}) => `<div class="form">${fields.map(([k, l, t = 'number']) => `<div><label>${l}</label><input name="${k}" type="${t}" ${t === 'number' ? 'min="0" step="any"' : ''} value="${esc(vals[k] ?? '')}"></div>`).join('')}</div>`;

  if (tab === 'review') {
    const areas = [...new Set(r.checks.map((c) => c.area))];
    T.innerHTML = areas.map((a) => `<div class="card" style="margin-bottom:14px"><h3>${a}</h3><div class="scroll"><table><tbody>${r.checks.filter((c) => c.area === a).map((c) =>
      `<tr><td style="width:90px"><span class="pill ${c.status}">${c.status === 'unknown' ? 'open' : c.status}</span></td><td><b>${esc(c.title)}</b><br>${esc(c.detail)}<div class="small mute">Basis: ${esc(c.basis)}</div></td></tr>`).join('')}</tbody></table></div></div>`).join('')
      + `<p class="small mute">${esc(r.disclaimer)} Thresholds follow published agency project standards and can change; confirm against the current guides.</p>`;
  }
  if (tab === 'fin') {
    const f = d.financials[0] || { fiscal_year: new Date().getFullYear() };
    const fields = [['fiscal_year', 'Fiscal year'], ['assessment_income', b.ownership_type === 'coop' ? 'Annual maintenance income ($)' : 'Annual assessment income ($)'], ['operating_expenses', 'Operating expenses ($)'],
      ['reserve_contribution', 'Annual reserve contribution ($)'], ['reserve_balance', 'Reserve balance ($)'], ['reserve_study_year', 'Year of last reserve study'], ['units_delinquent_60', 'Units 60+ days past due'],
      ['special_assessment_total', 'Special assessments ($)'], ['largest_owner_units', 'Units held by largest owner'], ['owner_occupied_units', 'Owner-occupied units'],
      ...(b.ownership_type === 'coop' ? [['underlying_mortgage_balance', 'Underlying mortgage balance ($)'], ['underlying_mortgage_maturity', 'Underlying mortgage maturity', 'date']] : [])];
    T.innerHTML = `<div class="card" style="margin-bottom:14px"><h3>Read a document</h3><p class="small mute">Upload the budget, financial statement, reserve study or insurance certificate (PDF or text) and Unitwise pulls out the figures. The file is read in your browser and is not stored; you confirm every number before it is saved.</p>
      <input type="file" id="doc" accept=".pdf,.txt,.csv,application/pdf,text/plain"><details style="margin-top:8px"><summary class="small">Or paste text</summary><textarea id="doctext" rows="5" placeholder="Paste the budget or certificate text here"></textarea><button class="btn ghost sm" id="docgo" style="margin-top:6px">Read pasted text</button></details>
      <div id="docout"></div></div>
      <div class="card"><h3>Budget and financials</h3><p class="small mute">From the association budget, financial statements or reserve study. Your entries are private to your account.</p>
      <form id="ff">${form(fields, f)}<label>Notes</label><textarea name="notes" rows="2">${esc(f.notes || '')}</textarea>
      <label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-weight:500"><input type="checkbox" name="shared" style="width:auto" ${f.shared ? 'checked' : ''}> Share these figures (not my name or notes) with other Unitwise users looking at this building</label>
      <button class="btn" style="margin-top:12px">Save and re-score</button></form></div>
      ${(d.reported_financials || []).length ? `<div class="card scroll" style="margin-top:14px"><h3>Reported to the state</h3><p class="small mute">Filed by ${esc(b.association)} with the state regulator. Public record.</p><table><thead><tr><th>Fiscal year end</th><th>Operating revenue</th><th>Operating expenses</th><th>Reserve fund revenue</th><th>Operating fund balance</th><th>Reserve fund balance</th></tr></thead><tbody>${d.reported_financials.map((x) => `<tr><td>${esc(x.fiscal_year_end)}</td><td>${usd(x.op_revenue)}</td><td>${usd(x.op_expenses)}</td><td>${usd(x.reserve_revenue)}</td><td>${usd(x.op_fund_balance)}</td><td>${usd(x.reserve_fund_balance)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${d.financials.length > 1 ? `<p class="small mute">Earlier years on file: ${d.financials.slice(1).map((x) => x.fiscal_year).join(', ')}</p>` : ''}`;
    const out = document.getElementById('docout');
    const readDoc = async (getText) => { out.innerHTML = '<p class="mute">Reading...</p>';
      try { const text = await getText(); const x = await store.extract(text);
        if (!x.found.length) { out.innerHTML = '<div class="note">No figures recognized. Scanned PDFs without a text layer cannot be read yet; try pasting the text.</div>'; return; }
        const C = { property: 'Master property', liability: 'General liability', fidelity: 'Fidelity / crime', flood: 'Flood', do: 'Directors & officers', umbrella: 'Umbrella', boiler: 'Equipment breakdown', wind: 'Wind' };
        out.innerHTML = `<div class="note green" style="margin-top:10px">Looks like: <b>${esc(x.doc_type)}</b>. Check each figure against the document before saving.</div><div class="scroll"><table><thead><tr><th>Found</th><th>Value</th><th>Where</th></tr></thead><tbody>${x.found.map((r) => `<tr><td><b>${esc(r.target === 'insurance' ? (C[r.key] || r.key) : r.label)}</b></td><td>${r.key.includes('year') || r.key.includes('units') ? esc(r.value) : usd(r.value)}</td><td class="small mute">${esc(r.snippet || '')}</td></tr>`).join('')}</tbody></table></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${Object.keys(x.financials).length ? '<button class="btn sm" id="applyfin">Fill the form below</button>' : ''}${x.insurance.length ? `<button class="btn sm ghost" id="applyins">Save ${x.insurance.length} polic${x.insurance.length > 1 ? 'ies' : 'y'}</button>` : ''}</div>`;
        const af = document.getElementById('applyfin'); if (af) af.onclick = () => { for (const [k, v] of Object.entries(x.financials)) { const el = document.querySelector(`#ff [name=${k}]`); if (el) el.value = v; } document.getElementById('ff').scrollIntoView({ behavior: 'smooth' }); msg('Form filled from the document. Review, then save.', true); };
        const ai = document.getElementById('applyins'); if (ai) ai.onclick = async () => { for (const pol of x.insurance) await store.saveInsurance(id, pol); tab = 'ins'; await reload(); msg('Policies saved from the document.', true); };
      } catch (err) { out.innerHTML = `<div class="msg err">${esc(err.message)}</div>`; } };
    document.getElementById('doc').onchange = (e) => e.target.files[0] && readDoc(() => fileText(e.target.files[0]));
    document.getElementById('docgo').onclick = () => readDoc(async () => document.getElementById('doctext').value);
    document.getElementById('ff').onsubmit = async (e) => { e.preventDefault(); const o = Object.fromEntries(new FormData(e.target));
      o.shared = Boolean(o.shared);
      for (const k in o) if (!['notes', 'underlying_mortgage_maturity', 'shared'].includes(k)) o[k] = o[k] === '' ? null : Number(o[k]);
      try { await store.saveFinancials(id, o); tab = 'review'; await reload(); msg('Saved. Scorecard updated.', true); } catch (err) { msg(err.message); } };
  }
  if (tab === 'ins') {
    const C = { property: 'Master property', liability: 'General liability', fidelity: 'Fidelity / crime', flood: 'Flood', do: 'Directors & officers', umbrella: 'Umbrella', boiler: 'Equipment breakdown', wind: 'Wind / named storm' };
    T.innerHTML = `<div class="card scroll"><h3>Policies on file</h3><table><thead><tr><th>Coverage</th><th>Carrier</th><th>Limit</th><th>Deductible</th><th>Replacement cost</th><th>Expires</th><th></th></tr></thead><tbody>
      ${d.insurance.map((i) => `<tr><td><b>${C[i.coverage]}</b></td><td>${esc(i.carrier || '-')}</td><td>${usd(i.coverage_limit)}</td><td>${usd(i.deductible)}</td><td>${usd(i.replacement_cost)}</td><td>${esc(i.expires || '-')}</td><td><button class="btn ghost sm" data-del="${i.coverage}">Remove</button></td></tr>`).join('') || '<tr><td colspan="7" class="mute">No policies entered yet.</td></tr>'}</tbody></table></div>
      <div class="card" style="margin-top:14px"><h3>Add or replace a policy</h3><form id="inf"><div class="form"><div><label>Coverage</label><select name="coverage">${Object.entries(C).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label>Carrier</label><input name="carrier"></div></div>${form([['coverage_limit', 'Limit ($)'], ['deductible', 'Deductible ($)'], ['replacement_cost', 'Building replacement cost ($)'], ['expires', 'Expires', 'date']])}
      <label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-weight:500"><input type="checkbox" name="shared" style="width:auto"> Share this policy's figures with other Unitwise users looking at this building</label>
      <button class="btn" style="margin-top:12px">Save policy</button></form></div>`;
    T.querySelectorAll('[data-del]').forEach((x) => (x.onclick = async () => { await store.deleteInsurance(id, x.dataset.del); reload(); }));
    document.getElementById('inf').onsubmit = async (e) => { e.preventDefault(); const o = Object.fromEntries(new FormData(e.target));
      o.shared = Boolean(o.shared); for (const k of ['coverage_limit', 'deductible', 'replacement_cost']) o[k] = o[k] === '' ? null : Number(o[k]);
      try { await store.saveInsurance(id, o); await reload(); msg('Policy saved.', true); } catch (err) { msg(err.message); } };
  }
  if (tab === 'q') {
    const a = { ...d.answers };
    T.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h3>Project questionnaire</h3><span class="noprint"><button class="btn ghost sm" id="print">Print / save PDF</button></span></div>
      <p class="small mute">Status: ${esc(d.questionnaire_status)}. Answers feed the scorecard. Some fields are pre-filled from the financials.</p>
      ${d.questionnaire.map((s) => `<h3 style="margin-top:18px">${esc(s.section)}</h3>${s.items.map((q) => `<div class="q"><label>${esc(q.label)}</label>${q.type === 'yn'
        ? `<div class="yn" data-k="${q.key}">${['yes', 'no'].map((v) => `<button type="button" data-v="${v}" class="${a[q.key] === v ? 'on' : ''}">${v === 'yes' ? 'Yes' : 'No'}</button>`).join('')}</div>`
        : `<input data-k="${q.key}" type="${q.type === 'number' ? 'number' : 'text'}" value="${esc(a[q.key] ?? '')}">`}</div>`).join('')}`).join('')}
      <button class="btn noprint" id="qs" style="margin-top:14px">Save questionnaire</button></div>`;
    T.querySelectorAll('.yn button').forEach((x) => (x.onclick = () => { const k = x.parentElement.dataset.k; a[k] = a[k] === x.dataset.v ? '' : x.dataset.v; x.parentElement.querySelectorAll('button').forEach((y) => y.classList.toggle('on', y.dataset.v === a[k])); }));
    T.querySelectorAll('input[data-k]').forEach((x) => (x.oninput = () => (a[x.dataset.k] = x.value)));
    document.getElementById('print').onclick = () => print();
    document.getElementById('qs').onclick = async () => { try { await store.saveQuestionnaire(id, a); await reload(); msg('Questionnaire saved.', true); } catch (err) { msg(err.message); } };
  }
  if (tab === 'rec') {
    const DT = { DEED: 'Deed', MTGE: 'Mortgage', 'RPTT&RET': 'Transfer (co-op / tax return)', AGMT: 'Agreement', 'AL&R': 'Assignment of leases and rents', SAT: 'Satisfaction', RPTT: 'Transfer tax' };
    T.innerHTML = `<div class="card scroll"><h3>Recorded documents</h3>${d.records.length ? `<table><thead><tr><th>Date</th><th>Type</th><th>Unit</th><th>Amount</th><th>Document ID</th></tr></thead><tbody>
      ${d.records.map((x) => `<tr><td>${esc(x.doc_date || '-')}</td><td>${esc(DT[x.doc_type] || x.doc_type)}</td><td>${esc(x.unit || '-')}</td><td>${usd(x.amount)}</td><td class="small">${esc(x.doc_id)}</td></tr>`).join('')}</tbody></table>`
      : nyc ? '<p class="mute">Nothing loaded yet. Use "Pull live records" to fetch deeds, mortgages and co-op transfers from the city register (ACRIS).</p>' : '<p class="mute">Recorded documents are not connected for this jurisdiction yet. They sit with the county recorder.</p>'}
      ${nyc ? '<p class="small mute">Source: NYC Department of Finance, ACRIS. Most recent 300 documents with a stated amount.</p>' : ''}</div>`;
  }
  if (tab === 'vio') {
    T.innerHTML = `<div class="card scroll"><h3>Violations</h3>${d.violations.length ? `<table><thead><tr><th>Issued</th><th>Agency</th><th>Status</th><th>Category</th><th>Description</th></tr></thead><tbody>
      ${d.violations.map((x) => `<tr><td>${esc(x.issued || '-')}</td><td>${esc(x.agency)}</td><td><span class="pill ${x.status === 'open' ? 'warn' : 'pass'}">${esc(x.status)}</span></td><td>${esc(x.category || '')}</td><td class="small">${esc(x.description || '')}</td></tr>`).join('')}</tbody></table>`
      : nyc ? '<p class="mute">Nothing loaded yet. Use "Pull live records" to fetch Department of Buildings and HPD violations.</p>' : '<p class="mute">Violation data is not connected for this jurisdiction yet.</p>'}
      ${nyc ? '<p class="small mute">Sources: NYC Department of Buildings; NYC Housing Preservation and Development.</p>' : ''}</div>`;
  }
}

// ---------- coverage ----------
async function coveragePage() {
  const src = await (await fetch('data/sources.json')).json();
  const st = await store.stats().catch(() => ({ coverage: [] }));
  const loaded = {}; st.coverage.forEach((c) => (loaded[c.state] = (loaded[c.state] || 0) + c.n));
  const L = { statewide_open: ['Statewide, open', 'pass'], statewide_partial: ['Statewide, partial', 'warn'], county: ['County by county', 'unknown'] };
  const cnt = (k) => src.states.filter((s) => s.parcel_level === k).length;
  view.innerHTML = `${banner}<h2>Coverage and data sources</h2>
  <div class="grid g3"><div class="card stat"><b>${cnt('statewide_open')}</b>states with one open statewide parcel file</div><div class="card stat"><b>${cnt('statewide_partial')}</b>with a partial statewide program</div><div class="card stat"><b>${cnt('county')}</b>that need county-by-county work</div></div>
  <div class="note green" style="margin-top:14px">Rows marked <b>confirmed</b> were checked on ${esc(src.as_of)}. Rows marked <b>reference</b> come from working knowledge and need a check before a connector is built.</div>
  <input id="sfilter" placeholder="Filter states..." style="max-width:320px;margin:8px 0">
  <div class="card scroll" style="padding:0"><table><thead><tr><th>State</th><th>Loaded</th><th>Parcels</th><th>Parcel source</th><th>Registry / regulator</th><th>Reserve and inspection law</th><th>Co-ops</th><th>Status</th></tr></thead><tbody id="srows"></tbody></table></div>
  <h2 style="margin-top:28px">National and cross-state sources</h2>
  <div class="card scroll" style="padding:0"><table><thead><tr><th>Source</th><th>Publisher</th><th>Used for</th><th>Access</th><th>Status</th></tr></thead><tbody>
  ${src.national.map((s) => `<tr><td><b>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>` : esc(s.name)}</b></td><td>${esc(s.publisher)}</td><td>${esc(s.use)}</td><td>${esc(s.access.replace(/_/g, ' '))}</td><td>${esc(s.status)}</td></tr>`).join('')}</tbody></table></div>`;
  const draw = (f = '') => (document.getElementById('srows').innerHTML = src.states.filter((s) => (s.name + s.code).toLowerCase().includes(f.toLowerCase())).map((s) =>
    `<tr><td><b>${esc(s.name)}</b>${s.live_scope ? `<div class="small mute">${esc(s.live_scope)}</div>` : ''}</td><td>${loaded[s.code] ? n(loaded[s.code]) : '-'}</td><td><span class="pill ${L[s.parcel_level][1]}" style="min-width:128px">${L[s.parcel_level][0]}</span></td><td class="small">${esc(s.parcel_note)}</td><td class="small">${esc(s.registry)}</td><td class="small">${esc(s.reserve_inspection_law)}</td><td>${esc(s.coop_presence)}</td><td class="small">${esc(s.status)}</td></tr>`).join(''));
  draw(); document.getElementById('sfilter').oninput = (e) => draw(e.target.value);
}

// ---------- watchlist + alerts ----------
async function watchlistPage() {
  const [d, al] = await Promise.all([store.watchlist(), store.alerts()]);
  view.innerHTML = `${banner}<h2>Alerts</h2><div class="card scroll" style="padding:0;margin-bottom:22px"><table><tbody>${al.alerts.map((a) => `<tr class="click" data-id="${a.building_id}"><td style="width:96px"><span class="pill ${a.read_at ? 'unknown' : 'warn'}">${esc(a.kind)}</span></td><td><b>${esc(a.building)}</b><br>${esc(a.message)}<div class="small mute">${esc(a.created_at)}</div></td></tr>`).join('') || '<tr><td class="mute">No alerts. Watched buildings are checked daily for new violations, new recorded documents and registry status changes.</td></tr>'}</tbody></table></div>
  <h2>Watchlist</h2><div class="card scroll" style="padding:0"><table><tbody>${d.results.map((b) => `<tr class="click" data-id="${b.id}"><td><b>${esc(b.name || b.address)}</b></td><td>${esc(b.city || '')}, ${esc(b.state)}</td><td>${badge(b.ownership_type)}</td><td>${n(b.units_res)} units</td></tr>`).join('') || '<tr><td class="mute">No buildings yet. Open a building and choose Watch.</td></tr>'}</tbody></table></div>`;
  view.querySelectorAll('tr.click').forEach((tr) => (tr.onclick = () => (location.hash = `#/b/${tr.dataset.id}`)));
  if (al.unread) store.alertsRead().catch(() => {});
}

// ---------- lender packet (print-ready report) ----------
async function reportPage(id) {
  try { await store.report(id); }
  catch (e) {
    if (!e.report) throw e;
    view.innerHTML = `<p class="small"><a href="#/b/${id}">&larr; Back to building</a></p><div class="card"><h2>Lender packet</h2><p>A print-ready project file for this building: scorecard, financials, insurance, completed questionnaire and sources.</p>
      <p><b>${esc(window.UNITWISE.PRICES.report)}</b> per building, yours to keep and re-print as you update it. Included free in Pro and Team.</p>
      <button class="btn" id="buy">Buy this packet</button> <a class="btn ghost" href="#/account">See plans</a><div class="msg err" id="rmsg"></div></div>`;
    document.getElementById('buy').onclick = async () => { try { location.href = (await api('POST', '/api/billing/checkout', { plan: 'report' })).url; } catch (err) { document.getElementById('rmsg').textContent = err.message; } };
    return;
  }
  const d = await store.detail(id); const b = d.building; const r = d.review;
  const f = d.financials[0] || (d.community || {}).financials; const ins = d.insurance.length ? d.insurance : (d.community || {}).insurance || [];
  const C = { property: 'Master property', liability: 'General liability', fidelity: 'Fidelity / crime', flood: 'Flood', do: 'Directors & officers', umbrella: 'Umbrella', boiler: 'Equipment breakdown', wind: 'Wind / named storm' };
  const FL = { fiscal_year: 'Fiscal year', assessment_income: 'Annual assessment income', operating_expenses: 'Operating expenses', reserve_contribution: 'Annual reserve contribution', reserve_balance: 'Reserve balance', reserve_study_year: 'Last reserve study', units_delinquent_60: 'Units 60+ days past due', special_assessment_total: 'Special assessments', largest_owner_units: 'Units held by largest owner', owner_occupied_units: 'Owner-occupied units', underlying_mortgage_balance: 'Underlying mortgage balance', underlying_mortgage_maturity: 'Underlying mortgage maturity' };
  const plain = new Set(['fiscal_year', 'reserve_study_year', 'units_delinquent_60', 'largest_owner_units', 'owner_occupied_units', 'underlying_mortgage_maturity']);
  view.innerHTML = `<p class="small noprint"><a href="#/b/${id}">&larr; Back to building</a> &nbsp; <button class="btn sm" id="pr">Print / save as PDF</button></p>
  ${isPreview ? '<div class="note noprint">Preview: packets are a paid feature once accounts are live.</div>' : ''}
  <div class="card"><div class="small mute">Unitwise project file &middot; prepared ${esc(r.as_of)}</div>
  <h2 style="margin:4px 0">${esc(b.name || b.address || '')}</h2><div>${b.name && b.address ? esc(b.address) + ', ' : ''}${esc(b.city || '')}, ${esc(b.state)} ${esc(b.zip || '')} &middot; ${TYPE[b.ownership_type] || ''}</div>
  <div class="facts"><div><span>Units</span><b>${n(b.units_res)}</b></div><div><span>Year built</span><b>${b.year_built || '-'}</b></div><div><span>Floors</span><b>${b.floors ? Math.round(b.floors) : '-'}</b></div>${b.reg_status ? `<div><span>Registry status</span><b>${esc(b.reg_status)}</b></div>` : ''}${b.recorded_date ? `<div><span>Recorded</span><b>${esc(b.recorded_date)}</b></div>` : ''}</div>
  ${b.association ? `<p class="small"><b>Association:</b> ${esc(b.association)}${b.manager ? ` &nbsp; <b>Managed by:</b> ${esc(b.manager)}` : ''}</p>` : ''}
  <h3 style="margin-top:16px">Project review: ${esc(r.verdict)}</h3><p class="small">${r.summary.fail} fail &middot; ${r.summary.warn} warn &middot; ${r.summary.pass} pass &middot; ${r.summary.unknown} open</p>
  <table><thead><tr><th>Result</th><th>Area</th><th>Check</th><th>Detail</th></tr></thead><tbody>${r.checks.map((c) => `<tr><td><span class="pill ${c.status}">${c.status === 'unknown' ? 'open' : c.status}</span></td><td>${esc(c.area)}</td><td><b>${esc(c.title)}</b></td><td class="small">${esc(c.detail)}</td></tr>`).join('')}</tbody></table>
  <h3 style="margin-top:18px">Financials</h3>${f ? `<table><tbody>${Object.entries(FL).filter(([k]) => f[k] != null && f[k] !== '').map(([k, l]) => `<tr><td>${l}</td><td><b>${plain.has(k) ? esc(f[k]) : usd(f[k])}</b></td></tr>`).join('')}</tbody></table>` : '<p class="mute">None entered.</p>'}
  ${(d.reported_financials || []).length ? `<p class="small mute">State filing, fiscal year end ${esc(d.reported_financials[0].fiscal_year_end)}: operating revenue ${usd(d.reported_financials[0].op_revenue)}, reserve fund balance ${usd(d.reported_financials[0].reserve_fund_balance)}.</p>` : ''}
  <h3 style="margin-top:18px">Insurance</h3>${ins.length ? `<table><thead><tr><th>Coverage</th><th>Carrier</th><th>Limit</th><th>Deductible</th><th>Expires</th></tr></thead><tbody>${ins.map((i) => `<tr><td>${C[i.coverage]}</td><td>${esc(i.carrier || '-')}</td><td>${usd(i.coverage_limit)}</td><td>${usd(i.deductible)}</td><td>${esc(i.expires || '-')}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">None entered.</p>'}
  <h3 style="margin-top:18px">Questionnaire</h3>${d.questionnaire.map((s) => `<p style="margin:10px 0 2px"><b>${esc(s.section)}</b></p><table><tbody>${s.items.map((q) => `<tr><td>${esc(q.label)}</td><td style="width:34%"><b>${d.answers[q.key] != null && d.answers[q.key] !== '' ? esc(d.answers[q.key]) : '<span class="mute">not answered</span>'}</b></td></tr>`).join('')}</tbody></table>`).join('')}
  <p class="small mute" style="margin-top:16px">${esc(r.disclaimer)} Public-record data from the sources listed in Unitwise; financial, insurance and questionnaire entries were supplied by the user and are not verified by Unitwise.</p></div>`;
  document.getElementById('pr').onclick = () => print();
}

// ---------- account / billing ----------
async function accountPage() {
  if (isPreview) { view.innerHTML = `${banner}<div class="card"><h2>Account</h2><p>Accounts and billing switch on when the API is connected.</p></div>`; return; }
  const { user } = await api('GET', '/api/me'); setSession({ token: getToken(), user });
  const bill = await api('GET', '/api/billing/plans');
  const P = window.UNITWISE.PRICES; const q = location.hash.split('?')[1] || '';
  view.innerHTML = `<h2>Account</h2>
  ${q.includes('checkout=success') ? '<div class="note green">Payment received. Your plan updates within a few seconds; reload if it still shows Free.</div>' : ''}
  ${q.includes('checkout=cancelled') ? '<div class="note">Checkout was cancelled. Nothing was charged.</div>' : ''}
  <div class="grid g2"><div class="card"><h3>${esc(user.name || user.email)}</h3><p class="mute">${esc(user.email)}<br>${esc(user.org || '')}</p>
    <p>Plan: <span class="badge">${esc(user.plan)}</span> ${user.subscription_status ? `<span class="small mute">(${esc(user.subscription_status)})</span>` : ''}</p>
    <p class="small">Lender packet credits: <b>${n(user.report_credits || 0)}</b> ${bill.reports ? `<button class="btn ghost sm" data-plan="report">Buy one (${esc(P.report)})</button>` : ''}</p>
    <button class="btn ghost sm" id="out">Sign out</button> ${user.plan !== 'free' ? '<button class="btn sm" id="portal">Manage billing</button>' : ''}</div>
  <div class="card"><h3>Upgrade</h3>${bill.configured ? '' : '<div class="note">Billing is not switched on yet.</div>'}
    <p><b>Pro</b> ${esc(P.pro)}/month: unlimited building profiles, live record lookups, lender packets included.<br><b>Team</b> ${esc(P.team)}/month: for lending, insurance and legal teams.</p>
    <button class="btn" data-plan="pro" ${bill.configured ? '' : 'disabled'}>Choose Pro</button> <button class="btn ghost" data-plan="team" ${bill.configured ? '' : 'disabled'}>Choose Team</button>
    <p class="small mute">You pay on a page hosted by Stripe. Card details never touch Unitwise.</p><div class="msg err" id="amsg"></div></div></div>`;
  document.getElementById('out').onclick = async () => { await api('POST', '/api/auth/logout').catch(() => {}); clearSession(); location.href = './'; };
  const go = async (path, body) => { try { location.href = (await api('POST', path, body)).url; } catch (e) { document.getElementById('amsg').textContent = e.message; } };
  view.querySelectorAll('[data-plan]').forEach((x) => (x.onclick = () => go('/api/billing/checkout', { plan: x.dataset.plan })));
  if (document.getElementById('portal')) document.getElementById('portal').onclick = () => go('/api/billing/portal');
}

addEventListener('hashchange', route); route();
