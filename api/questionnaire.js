// Unitwise project questionnaire. Original wording; covers the topics lenders, insurers and
// attorneys ask associations about. Answers feed the review scorecard.
export const QUESTIONNAIRE = [
  { section: 'Project', items: [
    { key: 'legal_name', label: 'Legal name of the association or cooperative corporation', type: 'text' },
    { key: 'management', label: 'Managing agent and contact', type: 'text' },
    { key: 'self_managed', label: 'Is the project self-managed?', type: 'yn' },
    { key: 'phases_complete', label: 'Are all phases, units and common areas complete?', type: 'yn' },
    { key: 'control_transferred', label: 'Has control passed from the developer or sponsor to unit owners?', type: 'yn' },
    { key: 'short_term_rentals', label: 'Are short-term or hotel-style rentals allowed or operating?', type: 'yn' },
  ]},
  { section: 'Ownership and occupancy', items: [
    { key: 'units_owner_occupied', label: 'Units occupied by their owners', type: 'number' },
    { key: 'units_investor', label: 'Units rented out by investors', type: 'number' },
    { key: 'units_sponsor', label: 'Units still held by the sponsor or developer', type: 'number' },
    { key: 'largest_owner_units', label: 'Units held by the largest single owner', type: 'number' },
  ]},
  { section: 'Financial', items: [
    { key: 'budget_year', label: 'Fiscal year of the current budget', type: 'number' },
    { key: 'reserve_study', label: 'Has a reserve study been completed in the last 3 years?', type: 'yn' },
    { key: 'special_assessment', label: 'Is any special assessment current or planned?', type: 'yn' },
    { key: 'special_assessment_detail', label: 'If yes: purpose, total, term and balance', type: 'text' },
    { key: 'borrowing', label: 'Does the association have loans or lines of credit outstanding?', type: 'yn' },
    { key: 'units_delinquent_60', label: 'Units 60+ days past due on assessments', type: 'number' },
  ]},
  { section: 'Legal', items: [
    { key: 'litigation', label: 'Is the association a party to any pending litigation?', type: 'yn' },
    { key: 'litigation_detail', label: 'If yes: nature of the claim, amount and insurance position', type: 'text' },
    { key: 'land_lease', label: 'Is the building on leased land?', type: 'yn' },
    { key: 'right_of_first_refusal', label: 'Does the association hold a right of first refusal on sales?', type: 'yn' },
  ]},
  { section: 'Building condition', items: [
    { key: 'structural_inspection', label: 'Has a structural, facade or milestone inspection been done in the last 5 years?', type: 'yn' },
    { key: 'critical_repairs', label: 'Are there unfunded critical repairs or significant deferred maintenance?', type: 'yn' },
    { key: 'evacuation_order', label: 'Is any unsafe-structure, repair or evacuation order outstanding?', type: 'yn' },
    { key: 'repairs_detail', label: 'Describe planned capital projects and how they are funded', type: 'text' },
  ]},
  { section: 'Insurance', items: [
    { key: 'flood_zone', label: 'Is any part of the building in a FEMA Special Flood Hazard Area?', type: 'yn' },
    { key: 'insurance_agent', label: 'Insurance agent and contact', type: 'text' },
    { key: 'claims_3yr', label: 'Property or liability claims in the last 3 years', type: 'text' },
  ]},
];

export function prefill(b, f) {
  const a = {};
  if (b.name) a.legal_name = b.name;
  if (f?.fiscal_year) a.budget_year = f.fiscal_year;
  if (f?.units_delinquent_60 != null) a.units_delinquent_60 = f.units_delinquent_60;
  if (f?.largest_owner_units != null) a.largest_owner_units = f.largest_owner_units;
  if (f?.owner_occupied_units != null) a.units_owner_occupied = f.owner_occupied_units;
  if (f?.reserve_study_year) a.reserve_study = new Date().getFullYear() - f.reserve_study_year <= 3 ? 'yes' : 'no';
  if (f?.special_assessment_total != null) a.special_assessment = f.special_assessment_total > 0 ? 'yes' : 'no';
  return a;
}
