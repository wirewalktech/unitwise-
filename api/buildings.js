import { HttpError, json, readJson, num, str, today } from './util.js';
import { PLANS } from './billing.js';
import { enrichNycBuilding } from './nyc.js';
import { buildReview } from './review.js';
import { QUESTIONNAIRE, prefill } from './questionnaire.js';

const LIST_COLS = 'id, state, city, county, address, zip, name, ownership_type, year_built, floors, units_res, units_total';

async function reported(env, b) {
  if (!b.association) return [];
  const r = await env.DB.prepare('SELECT fiscal_year_end, op_revenue, op_expenses, reserve_revenue, reserve_expenses, op_fund_balance, reserve_fund_balance FROM assoc_financials WHERE state = ? AND association = ? ORDER BY fiscal_year_end DESC LIMIT 8').bind(b.state, b.association).all();
  return r.results;
}

export async function search(request, env) {
  const p = new URL(request.url).searchParams;
  const where = []; const args = [];
  const qtext = (p.get('q') || '').trim().toUpperCase();
  if (qtext) {
    if (/^\d{5}$/.test(qtext)) { where.push('zip = ?'); args.push(qtext); }
    else { where.push("(address LIKE ? OR name LIKE ? OR source_key = ?)"); args.push(`%${qtext.replace(/[%_]/g, '')}%`, `%${qtext.replace(/[%_]/g, '')}%`, qtext); }
  }
  if (p.get('state')) { where.push('state = ?'); args.push(p.get('state').toUpperCase().slice(0, 2)); }
  if (p.get('county')) { where.push('county = ?'); args.push(p.get('county')); }
  if (['condo', 'coop', 'condop'].includes(p.get('type'))) { where.push('ownership_type = ?'); args.push(p.get('type')); }
  if (num(p.get('min_units')) !== null) { where.push('units_res >= ?'); args.push(num(p.get('min_units'))); }
  if (num(p.get('built_before')) !== null) { where.push('year_built > 0 AND year_built <= ?'); args.push(num(p.get('built_before'))); }
  const limit = Math.min(Math.max(num(p.get('limit')) || 25, 1), 100);
  const offset = Math.max(num(p.get('offset')) || 0, 0);
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM buildings ${w}`).bind(...args).first();
  const rows = await env.DB.prepare(`SELECT ${LIST_COLS} FROM buildings ${w} ORDER BY units_res DESC, id LIMIT ? OFFSET ?`).bind(...args, limit, offset).all();
  return json({ total: total.n, limit, offset, results: rows.results });
}

export async function stats(_req, env) {
  const rows = await env.DB.prepare('SELECT state, ownership_type, COUNT(*) AS n, SUM(units_res) AS units FROM buildings GROUP BY state, ownership_type').all();
  return json({ coverage: rows.results });
}

async function getBuilding(env, id) {
  const b = await env.DB.prepare('SELECT * FROM buildings WHERE id = ?').bind(Number(id)).first();
  if (!b) throw new HttpError(404, 'Building not found');
  return b;
}

// Free plan: a fixed number of distinct building profiles per day.
async function meter(env, user, buildingId) {
  const cap = PLANS[user.plan]?.daily_profiles;
  if (cap == null) return;
  const day = today();
  const seen = await env.DB.prepare('SELECT 1 FROM usage WHERE user_id = ? AND day = ? AND building_id = ?').bind(user.id, day, buildingId).first();
  if (seen) return;
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM usage WHERE user_id = ? AND day = ?').bind(user.id, day).first();
  if (used.n >= cap) throw new HttpError(402, `Free plan limit reached (${cap} building profiles per day). Upgrade for unlimited access.`, { upgrade: true });
  await env.DB.prepare('INSERT OR IGNORE INTO usage (user_id, day, building_id) VALUES (?, ?, ?)').bind(user.id, day, buildingId).run();
}

async function userData(env, b, user) {
  const fin = await env.DB.prepare('SELECT * FROM financials WHERE building_id = ? AND user_id = ? ORDER BY fiscal_year DESC').bind(b.id, user.id).all();
  const ins = await env.DB.prepare('SELECT * FROM insurance WHERE building_id = ? AND user_id = ? ORDER BY coverage').bind(b.id, user.id).all();
  const qn = await env.DB.prepare('SELECT answers, status, updated_at FROM questionnaires WHERE building_id = ? AND user_id = ?').bind(b.id, user.id).first();
  const v = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open FROM violations WHERE building_id = ?").bind(b.id).first();
  const answers = { ...prefill(b, fin.results[0]), ...(qn ? JSON.parse(qn.answers) : {}) };
  return { financials: fin.results, insurance: ins.results, answers, questionnaire_status: qn?.status || 'not started',
    violations: b.enriched_at ? { total: v.total, open: v.open || 0 } : {} };
}

export async function detail(_req, env, ctx) {
  const b = await getBuilding(env, ctx.params.id);
  await meter(env, ctx.user, b.id);
  const d = await userData(env, b, ctx.user);
  const rep = await reported(env, b);
  const records = await env.DB.prepare('SELECT doc_id, doc_type, doc_date, amount, unit FROM records WHERE building_id = ? ORDER BY doc_date DESC LIMIT 200').bind(b.id).all();
  const viol = await env.DB.prepare('SELECT agency, ref, category, status, issued, description FROM violations WHERE building_id = ? ORDER BY issued DESC LIMIT 200').bind(b.id).all();
  const units = await env.DB.prepare('SELECT COUNT(*) AS n FROM units WHERE building_id = ?').bind(b.id).first();
  const watched = await env.DB.prepare('SELECT 1 FROM watchlist WHERE user_id = ? AND building_id = ?').bind(ctx.user.id, b.id).first();
  return json({ building: b, unit_lots: units.n, records: records.results, violations: viol.results,
    financials: d.financials, insurance: d.insurance, answers: d.answers, questionnaire_status: d.questionnaire_status,
    questionnaire: QUESTIONNAIRE, watched: Boolean(watched), reported_financials: rep,
    review: buildReview({ building: b, financials: d.financials[0], insurance: d.insurance, answers: d.answers, violations: d.violations, reported: rep[0] }) });
}

export async function enrich(_req, env, ctx) {
  const b = await getBuilding(env, ctx.params.id);
  await meter(env, ctx.user, b.id);
  if (b.source !== 'nyc_pluto') throw new HttpError(400, 'Live record lookup is not available for this jurisdiction yet');
  if (b.enriched_at && Date.now() - Date.parse(b.enriched_at + 'Z') < 24 * 3600e3) return json({ cached: true });
  return json(await enrichNycBuilding(env, b));
}

export async function review(request, env, ctx) {
  const b = await getBuilding(env, ctx.params.id);
  const d = await userData(env, b, ctx.user);
  const rep = await reported(env, b);
  const asOf = new URL(request.url).searchParams.get('as_of');
  return json(buildReview({ building: b, financials: d.financials[0], insurance: d.insurance, answers: d.answers, violations: d.violations, reported: rep[0],
    asOf: /^\d{4}-\d{2}-\d{2}$/.test(asOf || '') ? asOf : today() }));
}

const FIN = ['assessment_income', 'operating_expenses', 'reserve_contribution', 'reserve_balance', 'reserve_study_year',
  'units_delinquent_60', 'special_assessment_total', 'underlying_mortgage_balance', 'largest_owner_units', 'owner_occupied_units'];

export async function saveFinancials(request, env, ctx) {
  const b = await getBuilding(env, ctx.params.id);
  const body = await readJson(request);
  const year = num(body.fiscal_year);
  if (!year || year < 1990 || year > 2100) throw new HttpError(400, 'fiscal_year is required');
  const vals = FIN.map((k) => num(body[k]));
  if (vals.some((v) => v !== null && v < 0)) throw new HttpError(400, 'Values cannot be negative');
  const maturity = /^\d{4}-\d{2}-\d{2}$/.test(body.underlying_mortgage_maturity || '') ? body.underlying_mortgage_maturity : null;
  await env.DB.prepare(`INSERT INTO financials (building_id, user_id, fiscal_year, ${FIN.join(', ')}, underlying_mortgage_maturity, notes)
    VALUES (?, ?, ?, ${FIN.map(() => '?').join(', ')}, ?, ?)
    ON CONFLICT (building_id, user_id, fiscal_year) DO UPDATE SET ${FIN.map((k) => `${k} = excluded.${k}`).join(', ')},
      underlying_mortgage_maturity = excluded.underlying_mortgage_maturity, notes = excluded.notes, updated_at = datetime('now')`)
    .bind(b.id, ctx.user.id, year, ...vals, maturity, str(body.notes, 2000)).run();
  return json({ ok: true });
}

const COVERAGES = ['property', 'liability', 'fidelity', 'flood', 'do', 'umbrella', 'boiler', 'wind'];

export async function saveInsurance(request, env, ctx) {
  const b = await getBuilding(env, ctx.params.id);
  const body = await readJson(request);
  if (!COVERAGES.includes(body.coverage)) throw new HttpError(400, 'Unknown coverage type');
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(body.expires || '') ? body.expires : null;
  await env.DB.prepare('DELETE FROM insurance WHERE building_id = ? AND user_id = ? AND coverage = ?').bind(b.id, ctx.user.id, body.coverage).run();
  await env.DB.prepare('INSERT INTO insurance (building_id, user_id, coverage, carrier, coverage_limit, deductible, replacement_cost, expires, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(b.id, ctx.user.id, body.coverage, str(body.carrier, 160), num(body.coverage_limit), num(body.deductible), num(body.replacement_cost), expires, str(body.notes, 1000)).run();
  return json({ ok: true });
}

export async function deleteInsurance(_req, env, ctx) {
  await env.DB.prepare('DELETE FROM insurance WHERE building_id = ? AND user_id = ? AND coverage = ?').bind(Number(ctx.params.id), ctx.user.id, ctx.params.coverage).run();
  return json({ ok: true });
}

export async function saveQuestionnaire(request, env, ctx) {
  const b = await getBuilding(env, ctx.params.id);
  const body = await readJson(request);
  const allowed = new Set(QUESTIONNAIRE.flatMap((s) => s.items.map((i) => i.key)));
  const answers = {};
  for (const [k, v] of Object.entries(body.answers || {})) if (allowed.has(k) && v !== '' && v !== null) answers[k] = String(v).slice(0, 2000);
  const status = body.status === 'complete' ? 'complete' : 'draft';
  await env.DB.prepare(`INSERT INTO questionnaires (building_id, user_id, answers, status) VALUES (?, ?, ?, ?)
    ON CONFLICT (building_id, user_id) DO UPDATE SET answers = excluded.answers, status = excluded.status, updated_at = datetime('now')`)
    .bind(b.id, ctx.user.id, JSON.stringify(answers), status).run();
  return json({ ok: true });
}

export async function watch(request, env, ctx) {
  const id = Number(ctx.params.id);
  if (request.method === 'DELETE') await env.DB.prepare('DELETE FROM watchlist WHERE user_id = ? AND building_id = ?').bind(ctx.user.id, id).run();
  else { await getBuilding(env, id); await env.DB.prepare('INSERT OR IGNORE INTO watchlist (user_id, building_id) VALUES (?, ?)').bind(ctx.user.id, id).run(); }
  return json({ ok: true });
}

export async function watchlist(_req, env, ctx) {
  const rows = await env.DB.prepare(`SELECT ${LIST_COLS.split(', ').map((c) => 'b.' + c).join(', ')} FROM watchlist w JOIN buildings b ON b.id = w.building_id WHERE w.user_id = ? ORDER BY w.added_at DESC`).bind(ctx.user.id).all();
  return json({ results: rows.results });
}
