// API client. With no API_BASE configured (and not on localhost) the site runs in preview mode:
// sample public-record data, the scorecard computed in the browser, entries kept in this browser only.
import { buildReview } from './shared/review.js';
import { QUESTIONNAIRE, prefill } from './shared/questionnaire.js';
import { extractFields } from './shared/extract.js';

const cfg = window.UNITWISE || {};
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const isPreview = !cfg.API_BASE && !local;
const BASE = cfg.API_BASE || '';

export const getToken = () => localStorage.getItem('uw_token');
export const getUser = () => JSON.parse(localStorage.getItem('uw_user') || 'null');
export function setSession(s) { localStorage.setItem('uw_token', s.token); localStorage.setItem('uw_user', JSON.stringify(s.user)); }
export function clearSession() { localStorage.removeItem('uw_token'); localStorage.removeItem('uw_user'); }

export async function api(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; e.upgrade = data.upgrade; e.report = data.report; throw e; }
  return data;
}

// ---- preview store ----
let previewData;
const loadPreview = async () => (previewData ||= await (await fetch('data/preview.json')).json());
const lsGet = (id) => JSON.parse(localStorage.getItem(`uw_b_${id}`) || '{"financials":[],"insurance":[],"answers":{}}');
const lsSet = (id, v) => localStorage.setItem(`uw_b_${id}`, JSON.stringify(v));

const preview = {
  async search(p) {
    const d = await loadPreview(); const q = (p.q || '').toUpperCase();
    let r = d.buildings.filter((b) => (!q || (b.address || '').includes(q) || (b.name || '').toUpperCase().includes(q) || b.zip === q) && (!p.type || b.ownership_type === p.type)
      && (!p.state || b.state === p.state) && (!p.min_units || b.units_res >= Number(p.min_units)));
    r.sort((a, b) => b.units_res - a.units_res);
    const off = Number(p.offset || 0);
    return { total: r.length, limit: 25, offset: off, results: r.slice(off, off + 25) };
  },
  async detail(id) {
    const d = await loadPreview(); const b = d.buildings.find((x) => x.id === Number(id));
    if (!b) throw new Error('This building is not in the preview sample');
    const u = lsGet(id); const fin = [...u.financials].sort((a, c) => c.fiscal_year - a.fiscal_year);
    const answers = { ...prefill(b, fin[0]), ...u.answers };
    const rep = (d.reported || {})[b.association] || [];
    return { building: b, reported_financials: rep, community: {}, unit_lots: 0, records: [], violations: [], financials: fin, insurance: u.insurance, answers, questionnaire: QUESTIONNAIRE,
      questionnaire_status: Object.keys(u.answers).length ? 'draft' : 'not started', watched: false,
      review: buildReview({ building: b, financials: fin[0], insurance: u.insurance, answers, reported: rep[0] }) };
  },
  async saveFinancials(id, f) { const u = lsGet(id); u.financials = u.financials.filter((x) => x.fiscal_year !== f.fiscal_year).concat([f]); lsSet(id, u); },
  async saveInsurance(id, i) { const u = lsGet(id); u.insurance = u.insurance.filter((x) => x.coverage !== i.coverage).concat([i]); lsSet(id, u); },
  async deleteInsurance(id, c) { const u = lsGet(id); u.insurance = u.insurance.filter((x) => x.coverage !== c); lsSet(id, u); },
  async saveQuestionnaire(id, answers) { const u = lsGet(id); u.answers = answers; lsSet(id, u); },
  async enrich() { throw new Error('Live record lookups need the API. They are off in preview mode.'); },
  async watch() { throw new Error('Watchlists need an account.'); },
  async watchlist() { return { results: [] }; },
  async stats() { return { coverage: (await loadPreview()).coverage }; },
  async extract(text) { return extractFields(text); },
  async report() { return { ok: true }; },
  async alerts() { return { alerts: [], unread: 0 }; },
  async alertsRead() {},
  async publicSearch(q) { const d = await loadPreview(); const u = q.toUpperCase(); return { results: d.buildings.filter((b) => (b.address || '').startsWith(u) || (b.name || '').toUpperCase().startsWith(u)).slice(0, 8) }; },
};

const remote = {
  search: (p) => api('GET', '/api/buildings?' + new URLSearchParams(Object.entries(p).filter(([, v]) => v !== '' && v != null))),
  detail: (id) => api('GET', `/api/buildings/${id}`),
  saveFinancials: (id, f) => api('PUT', `/api/buildings/${id}/financials`, f),
  saveInsurance: (id, i) => api('PUT', `/api/buildings/${id}/insurance`, i),
  deleteInsurance: (id, c) => api('DELETE', `/api/buildings/${id}/insurance/${c}`),
  saveQuestionnaire: (id, answers) => api('PUT', `/api/buildings/${id}/questionnaire`, { answers }),
  enrich: (id) => api('POST', `/api/buildings/${id}/enrich`),
  watch: (id, on) => api(on ? 'POST' : 'DELETE', `/api/watchlist/${id}`),
  watchlist: () => api('GET', '/api/watchlist'),
  stats: () => api('GET', '/api/stats'),
  extract: (text) => api('POST', '/api/extract', { text }),
  report: (id) => api('POST', `/api/buildings/${id}/report`),
  alerts: () => api('GET', '/api/alerts'),
  alertsRead: () => api('POST', '/api/alerts/read'),
  publicSearch: (q) => api('GET', '/api/public/buildings?q=' + encodeURIComponent(q)),
};

export const store = isPreview ? preview : remote;
