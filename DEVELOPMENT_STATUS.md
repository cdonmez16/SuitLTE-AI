# SuitLTE-AI — development status

## Completed
- Inputs extracted once: `work/inputs/` (scripts.zip, version2_16122026.zip), `work/lpkx/` (Layer Package, read-only). Originals untouched.
- Python: QGIS 3.44 bundled Python 3.12 + GDAL 3.13 (`pipeline/run.sh`; override with `SUITLTE_PY`).
- p01 extract/align (31 rasters → 500 m grid), p02 reference MCDA, p03 verification: **bit-identical** to the earlier final run and to all published values.
- p04 expert weight sets + offline sklearn RF (CV R² 0.991 / 0.996).
- p05 resolution assessment → 1 km nearest-neighbour grid chosen.

## Key decisions
- Analytical browser grid: 1 km (nearest sub-cell of the 500 m grid); LTE analysis uses exact 500 m point values.
- Reference membership parameters and class breaks are always the 500 m ones (never re-derived on 1 km).
- No external libraries, basemaps or services; own canvas map renderer, own RF (web worker).
- PCA excluded.

## Cached outputs (work/data, local only, ~GBs)
cache/ (lossless GeoTIFF), grid/ (aligned 500 m), model/ (reference rasters, indices.npz), results/ (CSV).

- p06 web data (48 MB); p07 packages in dist/ (3 ZIPs, not published); p08 data inventory.
- App complete: 5 stages, own map renderer, MCDA, RF worker (flat forest, parallel scenario prediction), agent, exports.
- Browser tests, GeoTIFF validation, screenshots (docs/screenshots), docs (README, docs/*.md) — see docs/REPORT.md.

## Remaining (optional)
- Author: confirm data permissions and code licence (reference/publication_approvals.json) before any publication.
- Not tested: Firefox/Safari, mobile, GitHub Pages hosting.

## Final verification phase (16 Dec 2026)
- Size audit, data inventory (p08), targeted verification, 2 defects fixed (reset debounce, RF transfer NaN).
- Packages: pipeline/p07_build_packages.py -> dist/ (GitHub_Ready, Private_Review, Full_Development ZIPs); report dist/FINAL_DELIVERY_REPORT.md.
- Tested on extracted ZIPs: headless Chrome 159, headless Firefox 134, Safari 26.2.
