// Copies the source registry into site/data and writes docs/DATA_SOURCES.md.
// With a local unitwise.sqlite present it also writes site/data/preview.json: a small public-record
// sample that lets the GitHub Pages site work before the API is deployed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(import.meta.url), '../..');
const nat = JSON.parse(readFileSync(join(root, 'data/sources/national.json')));
const st = JSON.parse(readFileSync(join(root, 'data/sources/states.json')));
writeFileSync(join(root, 'site/data/sources.json'), JSON.stringify({ as_of: st.as_of, national: nat.sources, states: st.states, legend: st.legend }));

const L = { statewide_open: 'Statewide, open', statewide_partial: 'Statewide, partial', county: 'County by county' };
let md = `# Data sources\n\nAs of ${st.as_of}. Generated from \`data/sources/*.json\` by \`npm run build:data\`; edit the JSON, not this file.\n\n`
  + `**Status** tells you how far to trust a row. *confirmed* rows were checked against the publisher or a trade source on the date above. *reference* rows come from working knowledge and need a check before a connector is built on them.\n\n`
  + `## National and cross-state\n\n| Source | Publisher | Use | Access | Status |\n|---|---|---|---|---|\n`
  + nat.sources.map((s) => `| ${s.url ? `[${s.name}](${s.url})` : s.name} | ${s.publisher} | ${s.use} | ${s.access.replace(/_/g, ' ')} | ${s.status} |`).join('\n')
  + `\n\n## State by state\n\nRecorded documents (declarations, master deeds, unit deeds, liens) sit with county recorders everywhere except where noted.\n\n`
  + `| State | Co-ops | Parcels | Parcel source | Registry / regulator | Reserve and inspection law | Recording | Status |\n|---|---|---|---|---|---|---|---|\n`
  + st.states.map((s) => `| ${s.name}${s.live ? ' **(live: NYC)**' : ''} | ${s.coop_presence} | ${L[s.parcel_level]} | ${s.parcel_note} | ${s.registry} | ${s.reserve_inspection_law} | ${s.recorder} | ${s.status} |`).join('\n') + '\n';
writeFileSync(join(root, 'docs/DATA_SOURCES.md'), md);

const dbPath = join(root, 'unitwise.sqlite');
if (existsSync(dbPath)) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(dbPath);
  const cols = 'id, state, city, county, address, zip, ownership_type, bldg_class, year_built, floors, units_res, units_total, bldg_area, com_area, source, source_key';
  const rows = [...db.prepare(`SELECT ${cols} FROM buildings WHERE ownership_type = 'condo' ORDER BY units_res DESC LIMIT 150`).all(),
    ...db.prepare(`SELECT ${cols} FROM buildings WHERE ownership_type != 'condo' ORDER BY units_res DESC LIMIT 150`).all()];
  const coverage = db.prepare('SELECT state, ownership_type, COUNT(*) AS n, SUM(units_res) AS units FROM buildings GROUP BY 1, 2').all();
  writeFileSync(join(root, 'site/data/preview.json'), JSON.stringify({ note: 'Public-record sample from NYC PLUTO. Owner names omitted.', coverage, buildings: rows }));
  console.log(`preview.json: ${rows.length} buildings`);
}
console.log('site/data/sources.json and docs/DATA_SOURCES.md written');

// The scorecard and questionnaire also run in the browser (preview mode): copy the shared modules.
import { mkdirSync, copyFileSync } from 'node:fs';
mkdirSync(join(root, 'site/assets/shared'), { recursive: true });
for (const f of ['review.js', 'review-rules.js', 'questionnaire.js', 'util.js']) copyFileSync(join(root, 'api', f), join(root, 'site/assets/shared', f));
