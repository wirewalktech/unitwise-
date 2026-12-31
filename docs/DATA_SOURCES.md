# Data sources

As of 2026-12-30. Generated from `data/sources/*.json` by `npm run build:data`; edit the JSON, not this file.

**Status** tells you how far to trust a row. *confirmed* rows were checked against the publisher or a trade source on the date above. *reference* rows come from working knowledge and need a check before a connector is built on them.

## National and cross-state

| Source | Publisher | Use | Access | Status |
|---|---|---|---|---|
| [FHA-approved condominium projects](https://entp.hud.gov/idapp/html/condlook.cfm) | HUD | FHA project approval status, Condo ID, approval method and expiry | web lookup | confirmed |
| [Form HUD-9992 / HUD-9991 project and single-unit questionnaires](https://www.hud.gov/sites/default/files/OCHCO/documents/9992.pdf) | HUD | FHA project approval questions | document | confirmed |
| [Condo Project Manager (CPM)](https://singlefamily.fanniemae.com/applications-technology/condo-project-manager) | Fannie Mae | Approved / Unavailable project status. Lender-only; associations get status through a lender | restricted | confirmed |
| [Form 1076 / Freddie Mac Form 476 condo project questionnaire](https://selling-guide.fanniemae.com/sel/b4-2.1-01/general-information-project-standards) | Fannie Mae / Freddie Mac | Standard full-review question set | document | confirmed |
| [Selling Guide B4-2 project standards](https://selling-guide.fanniemae.com/sel/b4-2.1-03/ineligible-projects) | Fannie Mae | Ineligible project characteristics; reserve minimum rises to 15% for applications from 2027-01-04; Limited Review retired 2026-08-03 | document | confirmed |
| [Condo Project Advisor](https://sf.freddiemac.com/tools-learning/technology-tools/our-solutions/condo-project-advisor) | Freddie Mac | Project assessment requests. Seller-only | restricted | confirmed |
| VA-approved condominium list | Dept. of Veterans Affairs | VA condo approval status | web lookup | reference |
| National Flood Hazard Layer | FEMA | Flood zone / SFHA by location (ArcGIS REST service) | open api | reference |
| OpenFEMA NFIP claims and policies | FEMA | Flood claim and policy history by tract / ZIP | open api | reference |
| National Risk Index | FEMA | Tract-level hazard risk: wind, flood, quake, wildfire | bulk | reference |
| Census Geocoder and ACS | US Census Bureau | Address to tract/county; neighborhood housing stats | open api | reference |
| HMDA loan-level data | CFPB / FFIEC | Mortgage activity and denials by tract | bulk | reference |
| IRS exempt-organization filings (Form 990) | IRS | Financials for the minority of associations that file a 990 (most file 1120-H, which is not public) | bulk | reference |
| Secretary of State business entity search (each state) | State governments | Association / co-op corporation status, registered agent, good standing | web lookup | reference |
| Federal and state court dockets | PACER, state courts | Pending litigation involving the association | web lookup | reference |
| County recorder / register of deeds | ~3,100 counties | Declarations, master deeds, bylaws, unit deeds, liens. Access varies county by county | mixed | reference |
| County assessor / CAMA rolls | Counties | Unit-level parcels, assessed values, property class (condo flag) | mixed | reference |
| [Nationwide parcel data (licensed)](https://regrid.com) | Regrid, ATTOM, Cotality, First American DataTree | Fills counties with no open data. Paid; license terms limit redistribution | licensed | confirmed |
| [PLUTO tax-lot file](https://data.cityofnewyork.us/resource/64uk-42ks.json) | NYC Dept. of City Planning | Every NYC condo and co-op building. LIVE in Unitwise | open api | confirmed |
| [ACRIS recorded documents](https://data.cityofnewyork.us/resource/bnx9-e6tj.json) | NYC Dept. of Finance | Deeds, mortgages, co-op transfers. LIVE in Unitwise | open api | confirmed |
| [Digital Tax Map: condominium units](https://data.cityofnewyork.us/resource/eguu-7ie3.json) | NYC Dept. of Finance | Unit lots for each condo. LIVE in Unitwise | open api | confirmed |
| [DOB violations](https://data.cityofnewyork.us/resource/3h2n-5cm9.json) | NYC Dept. of Buildings | Building violations. LIVE in Unitwise | open api | confirmed |
| [Housing maintenance code violations](https://data.cityofnewyork.us/resource/wvxf-dwi5.json) | NYC HPD | Housing violations. LIVE in Unitwise | open api | confirmed |
| [Citywide rolling calendar sales](https://data.cityofnewyork.us/resource/usep-8jbt.json) | NYC Dept. of Finance | Last 12 months of sales incl. co-op and condo apartments | open api | confirmed |
| [Florida condo / co-op registry and SIRS reporting database](https://www2.myfloridalicense.com/condominiums-and-cooperatives-sirs-reporting/) | Florida DBPR | Which associations have reported a completed Structural Integrity Reserve Study | web lookup | confirmed |
| [Florida condominium and cooperative registry extracts](https://www2.myfloridalicense.com/condos-timeshares-mobile-homes/public-records/) | Florida DBPR | Every registered condo and co-op: name, address, units, recorded date, status, association, manager. LIVE in Unitwise | bulk | confirmed |
| [Florida association key financial indicators](https://www2.myfloridalicense.com/sto/file_download/extracts/keyfinancialindicators.csv) | Florida DBPR | Operating and replacement fund figures reported by associations. The file is mostly timeshare associations, so only a few condos match. Loaded in Unitwise | bulk | confirmed |
| [Cook County residential condominium unit characteristics](https://datacatalog.cookcountyil.gov/resource/3r7i-mrz4.json) | Cook County Assessor | Condo units by building PIN: unit counts, year built, building size. LIVE in Unitwise | open api | confirmed |
| [Connecticut parcel and CAMA data](https://data.ct.gov/resource/rny9-6ak2.json) | State of Connecticut | Statewide assessor records incl. condo units. LIVE in Unitwise | open api | confirmed |
| [Maryland real property assessments](https://opendata.maryland.gov/resource/ed4q-f8tm.json) | Maryland SDAT | Statewide property records incl. residential condominium land use. LIVE in Unitwise | open api | confirmed |
| [Philadelphia property assessments](https://phl.carto.com/api/v2/sql) | Philadelphia OPA | Condo units by address. LIVE in Unitwise | open api | confirmed |

## State by state

Recorded documents (declarations, master deeds, unit deeds, liens) sit with county recorders everywhere except where noted.

| State | Co-ops | Parcels | Parcel source | Registry / regulator | Reserve and inspection law | Recording | Status |
|---|---|---|---|---|---|---|---|
| Alabama | low | County by county | County revenue offices; no statewide file | None | None | County-level recording | reference |
| Alaska | low | County by county | Borough assessors (Anchorage, Mat-Su, Fairbanks) | None | None | State Recorder's Office (statewide) | reference |
| Arizona | low | County by county | Maricopa and Pima publish open parcels | Corporation Commission annual report with management contact (A.R.S. 10-11622) | None | County-level recording | confirmed |
| Arkansas | low | Statewide, open | Arkansas GIS Office statewide parcels | None | None | County-level recording | reference |
| California | low | County by county | County assessors; no open statewide file | DRE subdivision public reports; associations file with Secretary of State | Reserve study every 3 years; balcony inspections; added funding duties begin 2032 | County-level recording | reference |
| Colorado | low | Statewide, partial | State public parcel file covers opted-in counties | Division of Real Estate HOA Center: annual registration (C.R.S. 38-33.3-401) | Reserve policy required | County-level recording | confirmed |
| Connecticut **(live: Statewide: condo addresses with 2+ units)** | low | Statewide, open | State GIS Office parcel and CAMA files | Conversions filed with Housing Commissioner; DCP registers managers only | Budget and reserve disclosure | Town clerks record land documents | confirmed |
| Delaware | low | Statewide, open | FirstMap statewide parcels | Common Interest Community Ombudsperson (no registry) | Reserve study required (DUCIOA) | County-level recording | reference |
| District of Columbia | moderate | Statewide, open | DC Open Data: tax lots, condo units, recorder index | DHCD condominium registration | None | County-level recording | reference |
| Florida **(live: Statewide: every registered condo and co-op, plus association financial filings)** | moderate | Statewide, open | DOR tax-roll files; UF GeoPlan statewide parcels | DBPR Division of Condominiums: registry plus SIRS reporting database | SIRS and milestone inspections for 3+ story buildings | County-level recording | confirmed |
| Georgia | low | County by county | County assessors (most via qPublic) | None | None | County-level recording | reference |
| Hawaii | moderate | Statewide, open | State GIS TMK parcels | Real Estate Commission: biennial association registration (HRS 514B-103); developer public reports | Reserve study and funding required | Bureau of Conveyances (statewide) | confirmed |
| Idaho | low | County by county | County assessors | None | None | County-level recording | reference |
| Illinois **(live: Cook County (Chicago area): every condo building)** | moderate | County by county | Cook County open data is strong; others vary | IDFPR Condo and Common Interest Community Ombudsperson | Reserve consideration in budget | County-level recording | confirmed |
| Indiana | low | Statewide, open | IndianaMap statewide parcel harvest | None | None | County-level recording | reference |
| Iowa | low | County by county | County assessors (Beacon / Vanguard portals) | None | None | County-level recording | reference |
| Kansas | low | County by county | County appraisers; statewide file restricted | None | None | County-level recording | reference |
| Kentucky | low | County by county | County PVA offices | None | None | County-level recording | reference |
| Louisiana | low | County by county | Parish assessors | None | None | County-level recording | reference |
| Maine | low | Statewide, partial | State parcels for participating towns | None | None | County-level recording | reference |
| Maryland **(live: Statewide: condo addresses with 2+ units)** | moderate | Statewide, open | SDAT property data and MD iMAP parcels | Secretary of State registers condo public offering statements; Montgomery and Prince George's counties register associations | Statewide reserve study law | County-level recording | confirmed |
| Massachusetts | low | Statewide, open | MassGIS standardized assessor parcels; MassLandRecords for deeds | None (master deeds at registries of deeds) | None | County registries; statewide MassLandRecords portal | reference |
| Michigan | low | County by county | County equalization / register of deeds | None (master deeds recorded by county) | Reserve fund minimum by rule | County-level recording | reference |
| Minnesota | moderate | Statewide, partial | Open parcels for opted-in counties (Twin Cities metro is open) | None | Reserve planning required (MCIOA) | County-level recording | confirmed |
| Mississippi | low | County by county | County tax assessors | None | None | County-level recording | reference |
| Missouri | low | County by county | County assessors | None | None | County-level recording | reference |
| Montana | low | Statewide, open | Montana Cadastral | None | None | County-level recording | reference |
| Nebraska | low | County by county | County assessors | None | None | County-level recording | reference |
| Nevada | low | County by county | Clark and Washoe publish open parcels | Real Estate Division Ombudsman: association registration (NRS 116.31158) | Reserve study every 5 years | County-level recording | confirmed |
| New Hampshire | low | Statewide, partial | NH GRANIT parcel mosaic | Attorney General: declarant condo registration (RSA 356-B:51) | None | County-level recording | confirmed |
| New Jersey | moderate | Statewide, open | NJGIN parcels with MOD-IV tax list | DCA Planned Real Estate Development registration | Structural inspections and reserve studies (2024 law) | County-level recording | reference |
| New Mexico | low | County by county | County assessors | None | None | County-level recording | reference |
| New York **(live: New York City: every condo and co-op building)** | high | Statewide, partial | State parcel program is open for participating counties; NYC fully open | Attorney General Real Estate Finance Bureau: condo and co-op offering plans | NYC facade (FISP) and parking structure inspections | County-level recording | confirmed |
| North Carolina | low | Statewide, open | NC OneMap statewide parcels | None | None | County-level recording | reference |
| North Dakota | low | Statewide, open | ND GIS Hub statewide parcels | None | None | County-level recording | confirmed |
| Ohio | low | County by county | County auditors (strong open sites) | None | Reserve funding required unless waived | County-level recording | reference |
| Oklahoma | low | County by county | County assessors | None | None | County-level recording | reference |
| Oregon | low | County by county | ORMAP viewer; data by county | Associations file annual reports with Secretary of State | Reserve study required | County-level recording | reference |
| Pennsylvania **(live: Philadelphia: condo addresses with 2+ units)** | low | County by county | County assessment offices; Philadelphia and Allegheny open | None | None | County-level recording | confirmed |
| Rhode Island | low | Statewide, partial | RIGIS parcel compilation | None | None | City and town clerks record land documents | reference |
| South Carolina | low | County by county | County assessors | Dept. of Consumer Affairs collects HOA complaints | None | County-level recording | reference |
| South Dakota | low | County by county | County equalization offices | None | None | County-level recording | reference |
| Tennessee | low | Statewide, partial | Comptroller statewide parcel viewer; some counties separate | None | Reserve study law for condos | County-level recording | reference |
| Texas | low | Statewide, open | TxGIO StratMap land parcels | TREC HOA management certificate database | None | County-level recording | reference |
| Utah | low | Statewide, open | UGRC statewide parcels | Dept. of Commerce HOA registry (Utah Code 57-8a-105) | Reserve analysis every 6 years | County-level recording | confirmed |
| Vermont | low | Statewide, open | VCGI statewide parcels | None | None | Town clerks record land documents | reference |
| Virginia | low | Statewide, open | VGIN statewide parcels (limited attributes) | Common Interest Community Board: condo registration and annual reports | Reserve study every 5 years | County-level recording | confirmed |
| Washington | low | Statewide, open | State geospatial portal parcels | None | Annual reserve study (WUCIOA) | County-level recording | reference |
| West Virginia | low | Statewide, open | WV GIS Technical Center parcels | None | None | County-level recording | reference |
| Wisconsin | low | Statewide, open | Statewide Parcel Map Initiative (V11) | None | Statutory reserve account unless opted out | County-level recording | confirmed |
| Wyoming | low | Statewide, open | Statewide parcel viewer | None | None | County-level recording | reference |
