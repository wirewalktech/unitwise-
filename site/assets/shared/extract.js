// Pulls budget, reserve and insurance figures out of document text (budget, financial statement,
// reserve study, insurance certificate). Rule-based by default; if ANTHROPIC_API_KEY is set on the
// Worker, a model reads the text instead and the rules are the fallback. Nothing is saved here:
// the caller shows the suggestions and the user confirms them.
import { HttpError, json, readJson } from './util.js';

const NUM = /\(?\$?\s*(\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d{1,2})?\)?/g;
const toNum = (s) => Number(String(s).replace(/[^\d.]/g, ''));

function find(lines, labelRe, { min = 100, pick = 'last' } = {}) {
  for (let i = 0; i < lines.length; i++) {
    if (!labelRe.test(lines[i])) continue;
    const after = lines[i].slice(lines[i].search(labelRe));
    let nums = [...after.matchAll(NUM)].map((m) => toNum(m[0])).filter((n) => n >= min);
    if (!nums.length && lines[i + 1]) nums = [...lines[i + 1].matchAll(NUM)].map((m) => toNum(m[0])).filter((n) => n >= min);
    if (nums.length) return { value: pick === 'first' ? nums[0] : nums[nums.length - 1], snippet: lines[i].trim().slice(0, 140) };
  }
  return null;
}
const date = (s) => { const m = /(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(s || ''); if (!m) return null;
  const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; };

export function extractFields(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+/g, ' ')).filter((l) => l.trim());
  const fin = {}; const found = []; const insurance = [];
  const put = (key, label, hit) => { if (hit) { fin[key] = hit.value; found.push({ target: 'financials', key, label, value: hit.value, snippet: hit.snippet }); } };

  put('assessment_income', 'Annual assessment income', find(lines, /\b(total\s+)?(assessment(s)?(\s+income)?|maintenance\s+(fees?|income|charges?)|common\s+charges?|association\s+dues|carrying\s+charges)\b/i, { min: 1000 }));
  put('operating_expenses', 'Operating expenses', find(lines, /\btotal\s+(operating\s+)?expenses\b/i, { min: 1000 }));
  put('reserve_contribution', 'Annual reserve contribution', find(lines, /\b(reserve\s+(contribution|allocation|funding|transfer)s?|transfers?\s+to\s+reserves?|contributions?\s+to\s+(the\s+)?reserves?|replacement\s+reserve\s+(contribution|funding))\b/i));
  put('reserve_balance', 'Reserve balance', find(lines, /\b((ending\s+)?reserve\s+(fund\s+)?balance|total\s+reserves?(\s+funds?)?|replacement\s+fund\s+balance|reserve\s+cash)\b/i));
  put('special_assessment_total', 'Special assessments', find(lines, /\bspecial\s+assessments?\b/i));
  put('underlying_mortgage_balance', 'Underlying mortgage balance', find(lines, /\b(underlying|blanket)\s+mortgage\b|\bmortgage\s+(payable|balance)\b/i, { min: 10000 }));

  const joined = lines.join('\n');
  let m = /(fiscal\s+year|budget(\s+year)?|year\s+end(ed|ing)?|for\s+the\s+year|FY)\D{0,25}(20\d\d)/i.exec(joined);
  if (m) { fin.fiscal_year = Number(m[4]); found.push({ target: 'financials', key: 'fiscal_year', label: 'Fiscal year', value: fin.fiscal_year, snippet: m[0].replace(/\s+/g, ' ') }); }
  m = /reserve\s+study[^\n]{0,60}?(20\d\d)/i.exec(joined);
  if (m) { fin.reserve_study_year = Number(m[1]); found.push({ target: 'financials', key: 'reserve_study_year', label: 'Year of reserve study', value: fin.reserve_study_year, snippet: m[0] }); }
  m = /(\d{1,4})\s+(units?|owners?|shareholders?)[^\n.]{0,50}?(60|sixty)\+?\s*(or\s+more\s+)?days/i.exec(joined) || /(60|sixty)\+?\s*days[^\n.]{0,40}?:?\s*(\d{1,4})\s+(units?|owners?)/i.exec(joined);
  if (m) { const v = Number(/^\d+$/.test(m[1]) && m[1] !== '60' ? m[1] : m[2]); if (v >= 0) { fin.units_delinquent_60 = v; found.push({ target: 'financials', key: 'units_delinquent_60', label: 'Units 60+ days past due', value: v, snippet: m[0] }); } }

  const exp = date((/(policy\s+exp|expiration|expires?|exp\.?\s+date)[^\n]{0,40}/i.exec(joined) || [])[0]);
  const pol = (coverage, label, re, opts) => { const hit = find(lines, re, { pick: 'first', min: 10000, ...opts });
    if (hit) { const p = { coverage, coverage_limit: hit.value, expires: exp }; insurance.push(p); found.push({ target: 'insurance', key: coverage, label, value: hit.value, snippet: hit.snippet }); return p; } return null; };
  const prop = pol('property', 'Master property limit', /\b(building|blanket\s+building|property)\s+(limit|coverage|amount)\b|\breplacement\s+cost\b/i, { min: 100000 });
  if (prop) { const d = find(lines, /\b(property\s+|aop\s+|all\s+other\s+perils?\s+)?deductible\b/i, { pick: 'first', min: 500 }); if (d) prop.deductible = d.value;
    const rc = find(lines, /\b(replacement\s+cost(\s+value)?|insurable\s+value)\b/i, { pick: 'first', min: 100000 }); if (rc) prop.replacement_cost = rc.value; }
  pol('liability', 'General liability, each occurrence', /\beach\s+occurrence\b|\bgeneral\s+liability\b/i, { min: 100000 });
  pol('fidelity', 'Fidelity / crime limit', /\b(fidelity|crime|employee\s+(dishonesty|theft))\b/i);
  pol('do', 'Directors & officers limit', /\b(directors?\s*(and|&)\s*officers?|D\s*&\s*O)\b/i, { min: 100000 });
  pol('flood', 'Flood limit', /\bflood\b/i, { min: 50000 });
  pol('umbrella', 'Umbrella limit', /\b(umbrella|excess\s+liability)\b/i, { min: 500000 });

  const doc_type = insurance.length >= 2 && Object.keys(fin).length < 2 ? 'insurance' : /reserve\s+study/i.test(joined) && !fin.assessment_income ? 'reserve study' : Object.keys(fin).length ? 'budget / financials' : 'unknown';
  return { doc_type, financials: fin, insurance, found, method: 'rules' };
}

const PROMPT = `You extract figures from condominium or co-op association documents. Reply with JSON only, shaped as
{"doc_type": string, "financials": {"fiscal_year"?: number, "assessment_income"?: number, "operating_expenses"?: number, "reserve_contribution"?: number,
"reserve_balance"?: number, "reserve_study_year"?: number, "units_delinquent_60"?: number, "special_assessment_total"?: number, "underlying_mortgage_balance"?: number,
"largest_owner_units"?: number, "owner_occupied_units"?: number},
"insurance": [{"coverage": "property"|"liability"|"fidelity"|"flood"|"do"|"umbrella"|"boiler"|"wind", "carrier"?: string, "coverage_limit"?: number, "deductible"?: number, "replacement_cost"?: number, "expires"?: "YYYY-MM-DD"}]}
Use annual dollar amounts. Include a field only when the document states it. Never guess.`;

async function viaModel(env, text) {
  const res = await (env.fetch || fetch)('https://api.anthropic.com/v1/messages', { method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-6', max_tokens: 1500, system: PROMPT, messages: [{ role: 'user', content: text.slice(0, 120000) }] }) });
  if (!res.ok) throw new Error(`model ${res.status}`);
  const out = JSON.parse(((await res.json()).content?.[0]?.text || '').replace(/^```(json)?|```$/g, '').trim());
  const fin = out.financials || {}; const insurance = Array.isArray(out.insurance) ? out.insurance : [];
  const found = [...Object.entries(fin).map(([key, value]) => ({ target: 'financials', key, label: key.replace(/_/g, ' '), value })),
    ...insurance.map((p) => ({ target: 'insurance', key: p.coverage, label: `${p.coverage} limit`, value: p.coverage_limit }))];
  return { doc_type: out.doc_type || 'unknown', financials: fin, insurance, found, method: 'model' };
}

export async function extract(request, env) {
  const { text } = await readJson(request, 600_000);
  if (!text || String(text).trim().length < 40) throw new HttpError(400, 'No readable text found in that document');
  if (env.ANTHROPIC_API_KEY) { try { return json(await viaModel(env, String(text))); } catch (e) { console.error('model extraction failed', e.message); } }
  return json(extractFields(text));
}
