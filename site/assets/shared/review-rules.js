// Screening thresholds used by the project review scorecard.
// These are screening defaults drawn from published agency project standards. They are NOT an
// eligibility determination. Agency guides change; confirm against the current Fannie Mae Selling
// Guide, Freddie Mac Seller/Servicer Guide and HUD Handbook 4000.1 before relying on a result.
export const RULES = {
  // Minimum annual reserve allocation as a share of budgeted assessment income.
  // Rises from 10% to 15% for loan applications dated on/after 2027-01-04 (Fannie Mae LL-2026-03).
  reserve_pct: [{ from: '0000-01-01', pct: 10 }, { from: '2027-01-04', pct: 15 }],
  delinquency_pct_max: 15,          // share of units 60+ days past due
  single_entity_pct_max: 20,        // projects with 21+ units
  single_entity_small_max_units: 2, // projects with 5-20 units
  commercial_pct_max: 35,           // commercial / non-residential share of floor area
  fha_owner_occupancy_pct_min: 50,
  liability_min: 1_000_000,
  fidelity_months_of_assessments: 3, // projects with 21+ units
  property_deductible_pct_max: 5,
  reserve_study_max_age_years: 3,
  structural_age_years: 30,          // age at which structural/milestone inspections commonly apply
};

export function reservePctFor(dateISO) {
  return RULES.reserve_pct.filter((r) => r.from <= dateISO).pop().pct;
}
