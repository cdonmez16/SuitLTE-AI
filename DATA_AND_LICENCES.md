# Data sources, credits and licences

**Application authorship.** Scientific concept and development: Cenk Dönmez. The SuitLTE-AI code (HTML, CSS,
JavaScript, Python pipeline) was written for this project; it contains no third-party code or libraries in the
browser. A licence for the code has not been chosen yet.

**Data ownership.** All environmental data remain the property of their providers. The application ships
1 km derivatives (resampled, quantised) of the layers in `data_study16122026_2.lpkx`. Source statements below are
taken from the manuscript (Table 1) and the Layer Package; nothing has been added from outside sources.

| Layers (application id) | Source as stated in the supplied material | Open issue |
|---|---|---|
| Baseline temperature, precipitation, PET (`airt_pre`, `prec_yr_pre`, `etp`) | Gridded product labelled "2020" in the package (temperature from kelvin; precipitation = mean daily rate × 365) | Product and period unconfirmed (manuscript checklist item 1) |
| Future temperature and precipitation (`airt_ssp126/585`, `prec_yr_ssp126/585`) | WorldClim 2.1 CMIP6, 2081–2100, 30 arc-s (Fick and Hijmans, 2017; Eyring et al., 2016) | GCM ensemble of temperature unconfirmed; consistency of baseline and future precipitation unresolved |
| Soil depth, organic matter, bulk density, water contents, biomass (`soildepth`, `organic`, …) | ESDAC soil properties, 1 km (Orgiazzi et al., 2016; Tóth and Hermann, 2015; Ballabio et al., 2019) | Redistribution of derivatives |
| Sand, clay, silt (`sand`, `clay`, `silt`) | BGR (2014), 250 m | Redistribution of derivatives |
| Slope, elevation (`slope`, `elevation`) | DEM, 15 m, USGS data hub | Exact product not named |
| Soil erosion, salinisation, compaction (`erosion`, `salinity`, `compaction`) | ESDAC soil threats, 1 km (Orgiazzi et al., 2016; Prăvălie et al., 2024) | Redistribution of derivatives |
| Growing degree days (`gdd2020`, `gdd45_2080`, `gdd85_2080`) | Copernicus Climate Change Service agroclimatic indicators, 5 km (CCCS, 2020) | Scenario labels of the 2080 layers (shown as descriptive only) |
| Distance to roads (`road_dist`) | Processed in GIS (manuscript) | Underlying road data not documented |
| Historical suitability (`orig_prod_pre`, `orig_deg_pre`) | Original 2024 study outputs in the package | Superseded; comparison only |
| LTE locations (`lte.json`) | BonaRes LTE overview (manuscript); layer TE_final_130125_sui_Indicator | Permission to publish names/coordinates |
| Agricultural domain | Valid area of the original degradation output, agricultural land from CORINE Land Cover 2018 (manuscript) | — |
| Country boundaries | Project layer EUborders5 (origin undocumented) + Natural Earth 1:110m from the package | Terms to be confirmed |
| Expert weights | Expert pairwise comparisons and the recovered expert weight vector (supplied material) | AHP convention unresolved |

Full references are those of the manuscript reference list; they are not repeated or extended here.

## Permissions – status: **not confirmed**

* Public redistribution of any 1 km derivative (GitHub Pages).
* Use in commercial or paid workshops and consultancy.
* Institutional (ZALF) intellectual property for method, code and derived data.
* Publication of the LTE inventory attributes.

The deployment folder is complete but **must not be published** until these are resolved; the checklist is in
`reference/publication_approvals.json` (checklist: PUBLICATION_CHECKLIST.md of the GitHub package).
`pipeline/p07_build_packages.py --cleared` builds a public package with approved datasets only and lists the
capabilities that are unavailable without the withheld data;
the core MCDA layers (temperature, precipitation, soil depth, sand, slope, elevation, erosion, salinisation,
compaction) are required for the application to work.

Exports (PNG, CSV, GeoTIFF, JSON) carry the source, analytical grid and configuration in their credits or metadata
and inherit the permission status of their inputs.
