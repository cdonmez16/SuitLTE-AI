# SuitLTE-AI — final targeted improvements (2026-12-18)

Existing design, data, MCDA engine, weighting configurations, RF, scenarios, types I–IV, agent and exports are unchanged
(regression: indices, classes, breaks, types, LTE values, presets and statistics CSV identical to the previous build).

1. **Research Prioritisation (stage 6)** — `js/hotspots.js`, `js/stages.js`, `js/app.js`, `js/map.js`, `js/colors.js`.
   Production, degradation/restoration, integrated, persistent and emerging hotspots; scenarios; thresholds classes 4–5,
   top 5/10/20 %; fixed baseline thresholds vs scenario-specific percentiles (temporal comparisons always fixed).
   Integrated = both objectives above their own thresholds; heat value = joint percentile (lower of both percentile ranks).
   Continuous heatmaps of actual 1 km MCDA values (green / yellow–red / teal–indigo), no smoothing; below-threshold cells grey.
   LTE buffers Off/10/25/50 km in EPSG:3035 (planar distance to hotspot cell centres); all or associated LTEs only.
   Statistics: area, %, median value, country summary, LTE records vs unique locations. Exports: PNG, GeoTIFF, CSV, JSON.
   Agent commands; results are recomputed when the MCDA changes and flagged as updating meanwhile.
2. **Participatory expert review** (stage 2) — four stakeholder buttons with 1–10 sliders, illustrative profiles from
   `config/stakeholder_profiles.json`; normalised automatically; customise, save (browser + configuration JSON), export,
   import, reset. Added criteria need an explicit user weight (held out until set). RF marked outdated on change.
3. **Dataset reference catalogue** — `config/references.json`, `js/info.js`; scrollable catalogue in Data & credits,
   information buttons per layer; open points flagged ⚑ verify.
4. **About popup** — info icon beside the title.
5. **Header/logo/copyright** — title +17 % (18→21 px), subtitle 10.5→11.5 px, new original SVG symbol (field strips
   resolving into raster pixels), © 2026 Cenk Dönmez in footer, About, exports (PNG, CSV, GeoTIFF metadata).
