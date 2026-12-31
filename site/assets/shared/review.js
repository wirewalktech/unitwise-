// Project review scorecard: turns public records plus user-entered financials, insurance and
// questionnaire answers into a list of checks. Each check is pass | warn | fail | unknown.
import { RULES, reservePctFor } from './review-rules.js';
import { today } from './util.js';

const pct = (a, b) => (a === null || a === undefined || !b ? null : (100 * a) / b);
const fmtPct = (v) => `${v.toFixed(1)}%`;
const usd = (v) => '$' + Math.round(v).toLocaleString('en-US');

export function buildReview({ building: b, financials: f, insurance = [], answers = {}, violations = {}, reported = null, asOf = today() }) {
  const checks = [];
  const add = (area, title, status, detail, basis) => checks.push({ area, title, status, detail, basis });
  const units = b.units_res || b.units_total || null;
  const coop = b.ownership_type === 'coop';

  // --- Financial ---
  const reqPct = reservePctFor(asOf);
  const resPct = f ? pct(f.reserve_contribution, f.assessment_income) : null;
  if (resPct === null) add('Financial', 'Reserve allocation', 'unknown', `Enter the annual budget to test against the ${reqPct}% minimum.`, 'Budgeted reserve allocation / budgeted assessment income');
  else add('Financial', 'Reserve allocation', resPct >= reqPct ? 'pass' : 'fail',
    `${fmtPct(resPct)} of assessment income goes to reserves; minimum is ${reqPct}% for applications dated ${asOf}.`
    + (resPct < reqPct && f.reserve_study_year ? ' A qualifying reserve study may support a different amount.' : ''),
    'Agency full-review reserve standard (10%, rising to 15% on 2027-01-04)');

  if (f?.reserve_study_year) {
    const age = Number(asOf.slice(0, 4)) - f.reserve_study_year;
    add('Financial', 'Reserve study age', age <= RULES.reserve_study_max_age_years ? 'pass' : 'warn',
      `Most recent reserve study: ${f.reserve_study_year} (${age} yr old).`, 'Studies older than 3 years are generally not accepted');
  } else add('Financial', 'Reserve study age', 'unknown', 'No reserve study year entered.', 'Studies older than 3 years are generally not accepted');

  const delPct = f ? pct(f.units_delinquent_60, units) : null;
  if (delPct === null) add('Financial', 'Assessment delinquencies', 'unknown', 'Enter the number of units 60+ days past due.', `Max ${RULES.delinquency_pct_max}% of units`);
  else add('Financial', 'Assessment delinquencies', delPct <= RULES.delinquency_pct_max ? 'pass' : 'fail',
    `${f.units_delinquent_60} of ${units} units (${fmtPct(delPct)}) are 60+ days past due.`, `Max ${RULES.delinquency_pct_max}% of units`);

  if (f?.special_assessment_total > 0) add('Financial', 'Special assessments', 'warn',
    `${usd(f.special_assessment_total)} in current or planned special assessments. Document purpose, term and remaining balance.`, 'Lender must review purpose and affordability');
  else if (f) add('Financial', 'Special assessments', 'pass', 'None reported.', 'Lender must review purpose and affordability');

  if (reported) {
    const rb = reported.reserve_fund_balance; const yr = String(reported.fiscal_year_end || '').slice(0, 4);
    if (rb != null) add('Financial', 'Reserve fund balance (state filing)', rb > 0 ? 'pass' : 'warn',
      `${usd(rb)} in the replacement fund at fiscal year end ${yr}` + (reported.op_revenue ? `, against ${usd(reported.op_revenue)} operating revenue.` : '.')
      + (rb > 0 ? '' : ' A zero balance usually means reserves were waived or not funded.'), 'Association financial report filed with the state regulator');
    if (reported.op_revenue != null && reported.op_expenses != null && reported.op_expenses > reported.op_revenue * 1.05)
      add('Financial', 'Operating result (state filing)', 'warn', `Operating expenses ${usd(reported.op_expenses)} exceeded revenue ${usd(reported.op_revenue)} in ${yr}.`, 'Association financial report filed with the state regulator');
  }

  if (coop) {
    if (f?.underlying_mortgage_balance != null) {
      const perUnit = units ? f.underlying_mortgage_balance / units : null;
      const yrs = f.underlying_mortgage_maturity ? (new Date(f.underlying_mortgage_maturity) - new Date(asOf)) / 31557600000 : null;
      add('Financial', 'Underlying mortgage', yrs !== null && yrs < 2 ? 'warn' : 'pass',
        `${usd(f.underlying_mortgage_balance)} balance` + (perUnit ? ` (${usd(perUnit)} per unit)` : '')
        + (yrs !== null ? `, matures in ${yrs.toFixed(1)} years.` : '.'), 'Co-op blanket mortgage: balance, maturity and refinance risk');
    } else add('Financial', 'Underlying mortgage', 'unknown', 'Enter the co-op blanket mortgage balance and maturity.', 'Co-op blanket mortgage: balance, maturity and refinance risk');
  }

  // --- Ownership ---
  if (f?.largest_owner_units != null && units) {
    const p = pct(f.largest_owner_units, units);
    const ok = units >= 21 ? p <= RULES.single_entity_pct_max : f.largest_owner_units <= RULES.single_entity_small_max_units;
    add('Ownership', 'Single-entity ownership', ok ? 'pass' : 'fail',
      `Largest owner holds ${f.largest_owner_units} of ${units} units (${fmtPct(p)}).`,
      `Max ${RULES.single_entity_pct_max}% (21+ units) or ${RULES.single_entity_small_max_units} units (5-20 units)`);
  } else add('Ownership', 'Single-entity ownership', 'unknown', 'Enter the unit count held by the largest single owner (including sponsor).', `Max ${RULES.single_entity_pct_max}% (21+ units)`);

  if (f?.owner_occupied_units != null && units) {
    const p = pct(f.owner_occupied_units, units);
    add('Ownership', 'Owner occupancy', p >= RULES.fha_owner_occupancy_pct_min ? 'pass' : 'warn',
      `${fmtPct(p)} owner-occupied.`, `FHA project approval generally looks for ${RULES.fha_owner_occupancy_pct_min}%+`);
  }

  // --- Building / public record ---
  const comPct = pct(b.com_area, b.bldg_area);
  if (comPct !== null) add('Building', 'Commercial space', comPct <= RULES.commercial_pct_max ? 'pass' : 'fail',
    `${fmtPct(comPct)} of floor area is commercial (public record).`, `Max ${RULES.commercial_pct_max}% non-residential space`);
  else add('Building', 'Commercial space', 'unknown', 'Floor-area breakdown not available for this building.', `Max ${RULES.commercial_pct_max}% non-residential space`);

  if (b.year_built) {
    const age = Number(asOf.slice(0, 4)) - b.year_built;
    if (age >= RULES.structural_age_years && (b.floors || 0) >= 3)
      add('Building', 'Structural inspection', answers.structural_inspection === 'yes' ? 'pass' : 'warn',
        `Built ${b.year_built} (${age} yrs), ${Math.round(b.floors)} floors. ` + (answers.structural_inspection === 'yes'
          ? 'A recent structural/facade inspection is on file.' : 'Request the latest structural, facade or milestone inspection report.'),
        'Older multi-story buildings: critical-repair review; state inspection laws (e.g. FL milestone, NYC FISP)');
  }
  if (violations.open != null) add('Building', 'Open violations', violations.open === 0 ? 'pass' : violations.open > 25 ? 'fail' : 'warn',
    `${violations.open} open of ${violations.total} violations on record.`, 'Unresolved safety or habitability violations can indicate critical repairs');

  // --- Legal / condition (questionnaire) ---
  const yn = (key, area, title, failDetail, basis, sev = 'fail') => {
    const a = answers[key];
    if (a === 'yes') add(area, title, sev, failDetail, basis);
    else if (a === 'no') add(area, title, 'pass', 'None reported.', basis);
    else add(area, title, 'unknown', 'Not answered in the questionnaire.', basis);
  };
  yn('litigation', 'Legal', 'Pending litigation', 'Association is party to litigation. Obtain the complaint and counsel letter; check insurance coverage of the claim.', 'Litigation on safety, structural soundness or habitability is disqualifying; minor matters may be acceptable');
  yn('critical_repairs', 'Building', 'Critical repairs / deferred maintenance', 'Significant deferred maintenance or unfunded critical repairs reported.', 'Projects needing critical repairs are ineligible until repairs are complete');
  yn('evacuation_order', 'Building', 'Unsafe / evacuation orders', 'A government unsafe-structure or evacuation order is reported.', 'Projects under such orders are ineligible');
  if (coop) yn('land_lease', 'Legal', 'Land lease', 'Building sits on leased land. Check lease term remaining versus loan term and rent reset provisions.', 'Ground lease term and resets', 'warn');

  // --- Insurance ---
  const ins = (t) => insurance.filter((i) => i.coverage === t);
  const expired = insurance.filter((i) => i.expires && i.expires < asOf);
  const prop = ins('property')[0];
  if (!prop) add('Insurance', 'Master property policy', 'unknown', 'No master property policy entered.', '100% replacement cost; deductible within limits');
  else {
    const rc = prop.replacement_cost ? pct(prop.coverage_limit, prop.replacement_cost) : null;
    const ded = pct(prop.deductible, prop.coverage_limit);
    const bad = (rc !== null && rc < 100) || (ded !== null && ded > RULES.property_deductible_pct_max);
    add('Insurance', 'Master property policy', bad ? 'fail' : rc === null ? 'warn' : 'pass',
      `${usd(prop.coverage_limit || 0)} limit` + (rc !== null ? `, ${fmtPct(rc)} of replacement cost` : ', replacement cost not entered')
      + (ded !== null ? `, deductible ${fmtPct(ded)} of limit.` : '.'),
      `Coverage at 100% of replacement cost; deductible up to ${RULES.property_deductible_pct_max}% of coverage`);
  }
  const gl = ins('liability')[0];
  if (!gl) add('Insurance', 'General liability', 'unknown', 'No liability policy entered.', `At least ${usd(RULES.liability_min)} per occurrence`);
  else add('Insurance', 'General liability', (gl.coverage_limit || 0) >= RULES.liability_min ? 'pass' : 'fail',
    `${usd(gl.coverage_limit || 0)} per occurrence.`, `At least ${usd(RULES.liability_min)} per occurrence`);
  if (units && units >= 21) {
    const fid = ins('fidelity')[0];
    const need = f?.assessment_income ? (f.assessment_income / 12) * RULES.fidelity_months_of_assessments : null;
    if (!fid) add('Insurance', 'Fidelity / crime', 'unknown', 'No fidelity or crime policy entered.', `At least ${RULES.fidelity_months_of_assessments} months of assessments (21+ units)`);
    else if (need === null) add('Insurance', 'Fidelity / crime', 'warn', `${usd(fid.coverage_limit || 0)} limit; enter the budget to test adequacy.`, `At least ${RULES.fidelity_months_of_assessments} months of assessments (21+ units)`);
    else add('Insurance', 'Fidelity / crime', (fid.coverage_limit || 0) >= need ? 'pass' : 'fail',
      `${usd(fid.coverage_limit || 0)} limit versus ${usd(need)} needed.`, `At least ${RULES.fidelity_months_of_assessments} months of assessments (21+ units)`);
  }
  if (answers.flood_zone === 'yes') {
    const fl = ins('flood')[0];
    add('Insurance', 'Flood', fl ? 'pass' : 'fail', fl ? `${usd(fl.coverage_limit || 0)} flood coverage on file.` : 'Building is reported in a Special Flood Hazard Area but no flood policy is entered.', 'Required when any part of the building is in an SFHA');
  } else if (answers.flood_zone !== 'no') add('Insurance', 'Flood', 'unknown', 'Flood zone not confirmed. Check the FEMA flood map for this address.', 'Required when any part of the building is in an SFHA');
  if (!ins('do')[0]) add('Insurance', 'Directors & officers', 'warn', 'No D&O policy entered. Not an agency requirement, but boards and insurers expect it.', 'Best practice');
  if (expired.length) add('Insurance', 'Policy dates', 'fail', `${expired.length} polic${expired.length > 1 ? 'ies have' : 'y has'} expired: ${expired.map((e) => e.coverage).join(', ')}.`, 'All policies must be in force');

  const count = (s) => checks.filter((c) => c.status === s).length;
  const summary = { pass: count('pass'), warn: count('warn'), fail: count('fail'), unknown: count('unknown') };
  const verdict = summary.fail ? 'Issues found' : summary.unknown > summary.pass ? 'Incomplete' : summary.warn ? 'Needs attention' : 'No issues found';
  return { as_of: asOf, verdict, summary, checks,
    disclaimer: 'Screening aid only. Not a warrantability, eligibility or insurability determination.' };
}
