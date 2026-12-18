// SuitLTE-AI — bootstrap and application shell
import { D, loadCore } from './data.js';
import * as A from './app.js';
import { S } from './app.js';
import * as St from './stages.js';
import { initAgent, ask } from './agent.js';
import { esc } from './charts.js';
import { catalogueHTML } from './info.js';

const $ = (id) => document.getElementById(id);
const busyTxt = (t) => { $('busy').hidden = false; $('busyTxt').textContent = t; };

async function start() {
  busyTxt('Loading original environmental data');
  try { await loadCore(busyTxt); } catch (e) {
    if (e.publication) { $('busy').hidden = true; return withheldNotice(e.publication); }
    busyTxt('Could not load data: ' + e.message + ' — serve the folder over http(s).'); return;
  }
  $('busy').hidden = true;
  const pub = D.man.publication;
  if (pub && pub.label) { const c = document.createElement('span'); c.className = 'chip warn'; c.textContent = pub.label; c.title = pub.note || ''; $('cfgChip').after(c); }
  await A.init();
  initAgent();
  wire();
  A.onChange((what) => { if (['config', 'results', 'rf', 'stage', 'objective', 'country', 'mode', 'scenario', 'computing', 'hotspot'].includes(what)) St.render(); if (what === 'objective') syncObj(); });
  St.render(true);
  applyHash();
  window.SuitLTE = { S, A, D, ask };          // for scripted testing and screenshots
}

function withheldNotice(p) {      // publication-cleared build in which required datasets are withheld
  modal(`<h2>SuitLTE-AI — public build</h2><p>${esc(p.note)}</p>
  <h3>Unavailable capabilities</h3><ul>${p.unavailable.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <h3>Withheld datasets (permission pending)</h3><ul>${p.withheld.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <p class="muted">Scientific concept and development: Cenk Dönmez. ${A.COPYRIGHT}. Subject to applicable institutional ownership and intellectual property requirements.</p>`);
}
function syncObj() { document.querySelectorAll('#objSeg button').forEach(b => b.classList.toggle('on', b.dataset.obj === S.objective)); }
function wire() {
  $('ribbon').addEventListener('click', (e) => { const b = e.target.closest('[data-stage]'); if (b) A.setStage(+b.dataset.stage); });
  $('objSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-obj]'); if (b) A.setObjective(b.dataset.obj); });
  $('zIn').onclick = () => A.map.zoom(1.6); $('zOut').onclick = () => A.map.zoom(1 / 1.6); $('zHome').onclick = () => A.setCountry('');
  $('tglLTE').onclick = (e) => { A.map.showLTE = !A.map.showLTE; e.currentTarget.classList.toggle('on', A.map.showLTE); A.map.render(); };
  $('tglBdy').onclick = (e) => { A.map.showBorders = !A.map.showBorders; e.currentTarget.classList.toggle('on', A.map.showBorders); A.map.render(); };
  $('panelToggle').onclick = () => { $('panel').classList.toggle('collapsed'); $('panelToggle').textContent = $('panel').classList.contains('collapsed') ? '⟨' : '⟩'; setTimeout(() => { A.map.resize(); A.map.render(); }, 180); };
  $('btnGuide').onclick = (e) => { const on = document.body.classList.toggle('guide-on'); e.currentTarget.setAttribute('aria-pressed', on); };
  $('btnSave').onclick = () => St.exportItem('cfg');
  $('btnLoad').onclick = () => $('fileLoad').click();
  $('fileLoad').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { A.loadConfig(JSON.parse(await f.text())); A.status(`Configuration “${f.name}” loaded; the MCDA is recalculated.`); } catch (err) { alert('Could not load: ' + err.message); } e.target.value = ''; };
  $('btnExport').onclick = exportModal;
  $('btnCredits').onclick = creditsModal;
  $('btnAbout').onclick = aboutModal;
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-open]'); if (!a) return; e.preventDefault(); ({ credits: creditsModal, about: aboutModal })[a.dataset.open]?.(); });
  $('modalX').onclick = () => { $('modal').hidden = true; };
  $('modal').addEventListener('click', (e) => { if (e.target === $('modal')) $('modal').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('modal').hidden = true; $('pop').hidden = true; } });
}
function modal(html) { $('modalBody').innerHTML = html; $('modal').hidden = false; }

function exportModal() {
  modal(`<h2>Export</h2><p>All exports are generated from the current analytical state in this browser (configuration: ${esc(S.objective)}, ${esc(A.presetName(S.cfg[S.objective].preset))}).</p>
  <div class="btns" style="margin:12px 0"><button class="btn" data-x="png">Current map (PNG, with legend, scale and credits)</button><button class="btn" data-x="tif">Current map raster (GeoTIFF, 1 km, EPSG:3035)</button>
  <button class="btn" data-x="stats">Statistics (CSV: classes, transitions, types, countries, LTE)</button>${S.mode.kind === 'hotspot' ? '<button class="btn" data-x="hs">Research prioritisation statistics (CSV)</button>' : ''}<button class="btn" data-x="profiles">Stakeholder profiles (JSON)</button><button class="btn" data-x="lte">LTE locations (CSV)</button><button class="btn pri" data-x="cfg">Analytical configuration (JSON, reloadable)</button></div>
  <p class="muted">Exported results inherit the data-licence status of their inputs (see Data &amp; credits).</p>`);
  $('modalBody').querySelectorAll('[data-x]').forEach(b => b.onclick = () => St.exportItem(b.dataset.x));
}

function creditsModal() {
  const by = {}; for (const L of D.man.layers) (by[L.source] ||= []).push(L.label);
  modal(`<h2>Data sources and credits</h2>
  <h3>Authorship and rights</h3><table class="t"><tr><td>Application</td><td>SuitLTE-AI — scientific concept and development: <b>Cenk Dönmez</b>. ${A.COPYRIGHT} (application). Subject to applicable institutional ownership and intellectual property requirements. No software licence has been assigned.</td></tr>
   <tr><td>Scientific methodology</td><td>Harmonised fuzzy MCDA of the supplied manuscript and its methodology report (see docs/METHODOLOGY.md).</td></tr>
   <tr><td>Environmental data</td><td>Third-party datasets, property of the providers listed below; not owned by the application author.</td></tr>
   <tr><td>Derivatives in this app</td><td>1 km resampled, quantised copies of those datasets (docs/DATA_INVENTORY.md); they remain subject to the providers' terms.</td></tr></table>
  <h3>Environmental data</h3><p>All layers are derived from <code>data_study16122026_2.lpkx</code> (the project Layer Package). Sources as documented in the manuscript (Table 1 and Section 2.4):</p>
  <table class="t"><tr><th>Source</th><th>Layers</th></tr>${Object.entries(by).map(([s, ls]) => `<tr><td style="max-width:330px">${esc(s)}</td><td>${ls.map(esc).join('<br>')}</td></tr>`).join('')}</table>
  <h3>Dataset reference catalogue</h3>${catalogueHTML()}
  <h3>Other inputs</h3><table class="t">
   <tr><td>Long-term field experiments</td><td>BonaRes LTE overview map (as stated in the manuscript); layer TE_final_130125_sui_Indicator of the Layer Package.</td></tr>
   <tr><td>Agricultural domain</td><td>Valid area of the original degradation outputs, restricted to agricultural land from CORINE Land Cover 2018 (manuscript).</td></tr>
   <tr><td>Country boundaries</td><td>Project boundary layer EUborders5 (origin not documented in the package) and Natural Earth 1:110m (Austria, Croatia and context countries). Simplified at 1 km for display.</td></tr>
   <tr><td>Expert weights</td><td>Reciprocity-corrected expert pairwise comparisons and the recovered expert weight vector of the original study (supplied material).</td></tr></table>
  <h3>Licences and permissions</h3><div class="warnbox">Public redistribution, commercial workshop use and institutional intellectual-property permissions for these datasets and their derivatives have <b>not been confirmed</b>. Licence texts are not contained in the supplied package and are not reproduced here. Confirm them with the data providers and the institution before public deployment (see <code>docs/DATA_AND_LICENCES.md</code>).</div>
  <h3>Analytical status</h3><ul>
   <li><b>Reference model</b>: harmonised fuzzy MCDA (equal weights), reproduced bit-identically at 500 m from the Layer Package; shown here on a 1 km grid (${esc(D.man.grid.method)}).</li>
   <li><b>Historical outputs</b> (2024) are superseded and shown only for comparison.</li>
   <li><b>RF surrogate</b> results are trained in your browser on the current MCDA; agreement with the MCDA is not independent validation.</li>
   <li>Unresolved provenance: baseline climate source and period; consistency of baseline and future precipitation; GCM ensemble of future temperature.</li>
   <li>Croatia and Switzerland are not modelled; no predictions are made outside the 25 modelled countries.</li></ul>
  <h3>Software</h3><p>Browser application: original code only (HTML, CSS, JavaScript) — no third-party libraries, basemaps, web services or AI services. Licence of the SuitLTE-AI code: to be chosen by the author.</p>
  <p class="muted">Local processing pipeline only (not part of the web application), licences as declared in the installed packages: GDAL (MIT), NumPy and SciPy (BSD-style), scikit-learn, rasterio, GeoPandas, Shapely (BSD-3-Clause), pyogrio and pyproj (MIT), Pillow (MIT-CMU), pandas (see its distribution).</p>`);
}

function aboutModal() {
  modal(`<div class="about"><div class="about-h"><img src="assets/icon.svg" alt="" width="44" height="44"><div><h2>SuitLTE-AI</h2><div class="muted">Expert-informed geospatial research prioritisation · Long-term field experiments in Europe</div></div></div>
  <p>SuitLTE-AI is an expert-informed geospatial research platform supporting objective-specific research prioritisation of long-term field experiments in Europe. It integrates original environmental datasets, participatory expert knowledge, GIS-based multi-criteria decision analysis, Random Forest surrogate modelling and climate scenario analysis.</p>
  <p>Users can explore environmental conditions, develop modelling assumptions and identify potential research priority areas for agricultural production, soil degradation and restoration. An integrated GIS Research Agent assists users throughout the analytical workflow.</p>
  <p>The platform is designed for scientific exploration, participatory research planning and professional GeoAI training.</p>
  <div class="about-note"><b>Methodological note.</b> The Random Forest reproduces the MCDA-derived index (a surrogate); its agreement with the MCDA does not independently validate agricultural outcomes.</div>
  <div class="about-note"><b>GIS Research Agent.</b> A deterministic command interpreter: fixed rules map plain-English requests to named application functions, shown with every answer. It uses no LLM and no external service, and configuration changes wait for your confirmation.</div>
  <p class="about-by"><b>Scientific concept and development: Cenk Dönmez.</b><br>${A.COPYRIGHT} · application. Subject to applicable institutional ownership and intellectual property requirements; no software licence has been assigned. Environmental datasets remain the property of their providers.</p>
  <p><a href="#" data-open="credits">Data &amp; credits →</a></p></div>`);
}

// URL hash for reproducible views, e.g. #stage=5&obj=Degradation&mode=types&scen=SSP5-8.5&cmd=help
async function applyHash() {
  const h = new URLSearchParams(location.hash.slice(1)); if (![...h.keys()].length) return;
  if (h.get('obj')) A.setObjective(h.get('obj'));
  if (h.get('country')) A.setCountry(h.get('country'));
  if (h.get('stage')) A.setStage(+h.get('stage'));
  if (h.get('scen')) A.setScenario(h.get('scen'));
  if (h.get('mode')) { const m = h.get('mode'); await A.showMode(m === 'layer' ? { kind: 'layer', id: h.get('layer') || 'erosion' } : m === 'persist' ? { kind: m, obj: S.objective } : { kind: m, obj: S.objective, scen: S.scenario }); }
  if (h.get('guide')) document.body.classList.add('guide-on');
  for (const c of h.getAll('cmd')) await ask(c);
  if (h.get('agent') === 'open') { document.getElementById('agent').classList.add('open'); A.map.resize(); A.map.render(); }
}
start();
