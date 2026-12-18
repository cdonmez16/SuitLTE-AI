# SuitLTE-AI

> **NOT CLEARED FOR PUBLICATION.** This build contains 1 km derivatives of third-party environmental datasets whose
> redistribution has not been confirmed (see PUBLICATION_CHECKLIST.md). Keep the repository private until every
> item is confirmed. The application shows the label "Not cleared for publication" in its header.

Expert-informed geospatial research prioritisation for long-term field experiments in Europe.
Scientific concept and development: Cenk Dönmez. © 2026 Cenk Dönmez (application). Subject to applicable institutional ownership and intellectual property requirements. No software licence has been assigned. Environmental data remain the property of their providers.

## GitHub Pages
1. Create a repository (private while not cleared) and copy the **contents** of this folder to its root
   (`index.html` must be at the root, together with `.nojekyll`).
2. Settings → Pages → Source: *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. The site works at `https://<user>.github.io/<repository>/` — all paths are relative; no build step, backend,
   API key, external service or basemap is needed.

Local test: `python3 -m http.server 8000` in this folder, then open http://localhost:8000/.
Size: see FILES.sha256.txt. Data sources and credits: DATA_AND_LICENCES.md and the *Data & credits* panel.

## Analytical stages
1 Environmental Data · 2 Expert Knowledge (incl. participatory expert review with *illustrative* stakeholder profiles) ·
3 Spatial Modelling · 4 Machine Learning · 5 Research Intelligence · 6 Research Prioritisation (hotspot heatmaps, LTE buffers).

Editable configuration: `config/references.json` (dataset reference catalogue) and `config/stakeholder_profiles.json`
(illustrative workshop profiles, not empirically elicited expert weights). Changes: CHANGES.md.
