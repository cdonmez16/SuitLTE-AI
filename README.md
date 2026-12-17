# SuitLTE-AI

**Expert-informed geospatial research prioritisation · Long-term field experiments in Europe**

Scientific concept and development: **Cenk Dönmez**. The environmental datasets belong to their providers
(see [docs/DATA_AND_LICENCES.md](docs/DATA_AND_LICENCES.md)).

SuitLTE-AI is a static, browser-based GIS application. In one continuous workflow it takes participants through
the real environmental data of the study, the expert configuration of a fuzzy MCDA, the recalculation of the
production and degradation relevance indices, a Random Forest surrogate trained in the browser, and a climate-scenario
analysis of research environment types and LTE sites.

| Stage | What happens (all on the actual data, 1 km analytical grid) |
|---|---|
| 1 Environmental Data | 25 environmental layers (+2 historical outputs), value inspection, metadata, histograms, country filter, LTE sites |
| 2 Expert Knowledge | criteria, weights (equal / expert vector / AHP / custom), interactive membership curves |
| 3 Spatial Modelling | full MCDA recalculation (1.62 M cells × 3 scenarios), classes, change, reference check, ±25 % sensitivity |
| 4 Machine Learning | RF surrogate trained on the current MCDA index (spatial-block CV, importance, transferability) |
| 5 Research Intelligence | types I–IV, transitions, persistence, emerging restoration environments, countries, LTEs, exports |

A deterministic **GIS Research Agent** (no LLM, no external service) maps plain-English requests to the same
application functions and asks for confirmation before any change to the model.

![Spatial modelling](docs/screenshots/03_spatial_modelling_ssp585_classes.png)

## Folders

```
app/        application source (HTML, CSS, ES modules, data/ = optimised 1 km derivatives, 48 MB)
dist/       the three delivery ZIPs (created by pipeline/p07_build_packages.py; nothing is published)
pipeline/   data, reference-model and packaging scripts (p01-p08), run.sh launcher, requirements.txt
reference/  reference configuration, weight sets, offline RF reference, publication approvals register
docs/       methodology, data inventory, data & licences, guides, reports, screenshots, website material
work/       local only: extracted inputs, aligned 500 m rasters, caches (3.6 GB, never deployed; location: SUITLTE_WORK)
```

## Run the application

```bash
cd app && python3 -m http.server 8000
```

Open http://localhost:8000 (tested: Chrome 159, Firefox 134, Safari 26.2 on macOS). No installation beyond a static web
server; opening `index.html` directly from disk does not work (browsers block module and data loading from `file://`).

## Reproduce the data and reference model (local research)

Requires a Python ≥3.11 with GDAL/rasterio, numpy, pandas, geopandas, scikit-learn. `pipeline/run.sh` finds
the Python bundled with QGIS (≥3.40) or uses `$SUITLTE_PY`. The original inputs (`data_study16122026_2.lpkx`,
`scripts.zip`, `version2_16122026.zip`) are read only and never modified.

```bash
pipeline/run.sh p01_extract_align.py        # Layer Package -> aligned 500 m grid (~4 min)
pipeline/run.sh p02_reference_mcda.py       # harmonised reference MCDA, types, LTEs, statistics
pipeline/run.sh p03_verify_reference.py     # checks against the published values
pipeline/run.sh p04_rf_reference_weights.py # weight sets + offline scikit-learn RF reference
pipeline/run.sh p05_resolution_assessment.py
pipeline/run.sh p06_build_web_data.py       # app/data
pipeline/run.sh p08_data_inventory.py       # docs/DATA_INVENTORY.md
python3 pipeline/p07_build_packages.py      # dist/*.zip (add --cleared for a publication-cleared build)
```

Before any public release, record confirmations in `reference/publication_approvals.json` (checklist in the GitHub package): no data redistribution permission has
been confirmed yet, and no code licence has been chosen.

Documentation: [Methodology](docs/METHODOLOGY.md) · [Data & licences](docs/DATA_AND_LICENCES.md) ·
[User guide](docs/USER_GUIDE.md) · [Trainer guide](docs/TRAINER_GUIDE.md) · [Report](docs/REPORT.md)
