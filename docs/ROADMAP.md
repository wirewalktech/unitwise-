# Roadmap

Order follows open-data quality and condo / co-op volume. See [DATA_SOURCES.md](DATA_SOURCES.md).

Loaded: NYC, Florida, Cook County IL, Connecticut, Maryland, Philadelphia.

1. **Florida, next layer**: SIRS and milestone-inspection status from DBPR; unit-level tax-roll data.
2. **DC, Massachusetts, New Jersey**: open statewide parcel files with condo property classes (ArcGIS services, need connectors).
3. **Hawaii, Virginia, Colorado, Nevada, Utah**: state association registries to match against parcels.
4. **Cook County IL, California metros, Texas metros**: county connectors.
5. **Everywhere else**: licensed parcel data (Regrid, ATTOM or similar) where no open file exists. Budget item.

Not done yet:

- Florida reserve-study (SIRS) and milestone-inspection status: the state publishes it only through an interactive viewer with no download; needs a records request or a scraper
- Alert emails (needs a mail provider)
- Scanned PDFs (needs OCR)
- Storing uploaded files (today only the extracted figures are kept)

Cross-cutting:

- FEMA flood zone lookup by building location (fills the flood check automatically)
- FHA approval status per project (HUD lookup has no API; needs a scheduled fetch or manual entry)
- Team accounts: shared entries inside an organization
- Offering plan lookup (NY Attorney General) for sponsor and conversion history
