# Roadmap

Order follows open-data quality and condo / co-op volume. See [DATA_SOURCES.md](DATA_SOURCES.md).

1. **Florida**: statewide tax-roll files give every condo unit; DBPR registry and the SIRS reporting database give compliance status. Highest value after NYC because of the milestone-inspection and reserve laws.
2. **DC, Massachusetts, New Jersey, Maryland, Connecticut**: open statewide parcel files with condo property classes.
3. **Hawaii, Virginia, Colorado, Nevada, Utah**: state association registries to match against parcels.
4. **Cook County IL, California metros, Texas metros**: county connectors.
5. **Everywhere else**: licensed parcel data (Regrid, ATTOM or similar) where no open file exists. Budget item.

Cross-cutting:

- FEMA flood zone lookup by building location (fills the flood check automatically)
- FHA approval status per project (HUD lookup has no API; needs a scheduled fetch or manual entry)
- Document upload: budget, reserve study, insurance certificate, with fields extracted into the forms
- Team accounts: shared entries inside an organization
- Offering plan lookup (NY Attorney General) for sponsor and conversion history
