# Publication checklist

Status register: `reference/publication_approvals.json` of the development package.
Nothing may be published while an item below is unconfirmed.

- [ ] **Baseline climate layers (temperature, precipitation, PET)** — unconfirmed
- [ ] **WorldClim 2.1 CMIP6 future temperature and precipitation** — unconfirmed
- [ ] **ESDAC soil properties (soil depth, organic matter, bulk density, water contents, biomass)** — unconfirmed
- [ ] **BGR soil texture (sand, clay, silt)** — unconfirmed
- [ ] **DEM derivatives (slope, elevation, hillshade)** — unconfirmed
- [ ] **ESDAC soil threats (erosion, salinisation, compaction)** — unconfirmed
- [ ] **C3S agroclimatic indicators (growing degree days)** — unconfirmed
- [ ] **Distance to roads** — unconfirmed
- [ ] **Historical 2024 suitability outputs** — unconfirmed
- [ ] **Agricultural analysis domain (CORINE-based mask of the original outputs)** — unconfirmed
- [ ] **Country boundaries (EUborders5, Natural Earth from the Layer Package)** — unconfirmed
- [ ] **LTE inventory (names, coordinates, attributes)** — unconfirmed
- [ ] **Reference results of the (unpublished) study shown in the application** — unconfirmed
- [ ] **Use in commercial / paid workshops** — unconfirmed
- [ ] **Institutional intellectual-property clearance (method, code, derived data)** — unconfirmed
- [ ] **Licence for the SuitLTE-AI source code** — unconfirmed

Layers per data item: clim_base: `airt_pre`, `prec_yr_pre`, `etp`; clim_fut: `airt_ssp126`, `airt_ssp585`, `prec_yr_ssp126`, `prec_yr_ssp585`; soilprop: `soildepth`, `organic`, `Bulk_density`, `sat_wc`, `wc_fc`, `biomas`; texture: `sand`, `clay`, `silt`; dem: `slope`, `elevation`; threat: `erosion`, `salinity`, `compaction`; gdd: `gdd2020`, `gdd45_2080`, `gdd85_2080`; road: `road_dist`; hist: `orig_prod_pre`, `orig_deg_pre`.
Hillshade = dem; domain.bin and country.bin = domain + boundaries; countries.json = boundaries; lte.json = lte.
