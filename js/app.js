// SuitLTE-AI — analytical project state, computation, map modes, Random Forest orchestration and exports.
import { D, layer, cellAt, toLonLat, countryInfo, countryByIso } from './data.js';
import * as M from './mcda.js';
import { RAMPS, CLASS_COLORS, TYPE_COLORS, PERSIST_COLORS, TRANSITION_COLORS, rampLUT, rampCSS, rampFor, packHex, NODATA } from './colors.js';
import { MapView, NODATA_PX } from './map.js';
import { fmt, esc } from './charts.js';
import * as HS from './hotspots.js';

export const S = {
  stage: 1, objective: 'Production', scenario: 'Baseline', country: 0, mode: { kind: 'layer', id: 'airt_pre' },
  cfg: {}, ver: { Production: 0, Degradation: 0 }, res: {}, ref: {}, rf: {}, lte: null, types: {}, lteFilter: null,
  selFactor: { Production: 'T', Degradation: 'T' }, sens: {}, visited: new Set([1]), busy: 0, computing: false,
  rfParams: { samples: 20000, trees: 50, minLeaf: 5, maxFeatures: 0.5, maxDepth: 20, folds: 5, blockKm: 100, bins: 64, seed: 7 },
  hs: HS.defaults(), profiles: null, shSel: { Production: null, Degradation: null },
};
export const COPYRIGHT = '© 2026 Cenk Dönmez';
const listeners = new Set();
export const onChange = (f) => listeners.add(f);
export const emit = (what) => listeners.forEach(f => f(what));
export let map = null;
let IDX_SCALE = {};

// ------------------------------------------------------------------ status, busy
export function status(msg) { document.getElementById('stMsg').textContent = msg; }
export async function busy(txt, fn) {
  const b = document.getElementById('busy'); document.getElementById('busyTxt').textContent = txt; b.hidden = false; S.busy++;
  await new Promise(r => setTimeout(r, 20));
  try { return await fn(); } finally { if (--S.busy === 0) b.hidden = true; }
}

// ------------------------------------------------------------------ initialisation
export async function init() {
  map = new MapView(document.getElementById('map'), document.getElementById('mapCanvas'));
  for (const o of M.OBJECTIVES) S.cfg[o] = M.referenceConfig(o);
  initProfiles();
  for (const r of D.lte.records) { const [gx, gy] = map.g(r.x, r.y); const i = cellAt(Math.floor(gy), Math.floor(gx)); r.ccode = i >= 0 ? D.country[i] : (countryByName(r.country)?.code ?? 0); }
  map.onClick = inspect; map.onHover = hover; map.onView = () => {};
  await showMode({ kind: 'layer', id: 'airt_pre' });
  await busy('Calculating the reference model (both objectives, three scenarios)', async () => {
    for (const o of M.OBJECTIVES) {
      const r = await M.computeObjective(o, S.cfg[o]); S.ref[o] = r; S.res[o] = r;
      const p = M.percentiles(r.idx.Baseline, [1, 99]); IDX_SCALE[o] = p;
    }
    afterCompute();
  });
  status(`Reference model ready (${fmt(D.n, 0)} cells, ${fmt(S.res.Production.ms + S.res.Degradation.ms, 0)} ms).`);
}

// ------------------------------------------------------------------ configuration changes -> invalidation -> recomputation
const timers = {};   // one debounce timer per objective (a reset of both must recompute both)
export function configChanged(obj, what = 'configuration') {
  S.ver[obj]++; S.sens[obj] = null;
  const r = S.cfg[obj]; r.preset = r.preset === 'custom' ? 'custom' : r._presetLock ? r.preset : 'custom'; delete r._presetLock;
  emit('config'); clearTimeout(timers[obj]);
  timers[obj] = setTimeout(() => recompute(obj, what), 220);
}
export async function recompute(obj = S.objective, why = '') {
  S.computing = true; emit('computing');
  const v = S.ver[obj];
  const r = await M.computeObjective(obj, S.cfg[obj]);
  if (v !== S.ver[obj]) return;                 // superseded by a newer change
  r.ver = v; S.res[obj] = r; S.computing = false;
  afterCompute();
  status(`${obj} MCDA recalculated${why ? ' after ' + why : ''}: ${fmt(D.n * 3, 0)} cell-scenarios in ${fmt(r.ms, 0)} ms · ${r.breakRule}.`);
  return r;
}
function afterCompute() {
  for (const s of M.SCEN) S.types[s] = M.types(S.res.Production.cls[s], S.res.Degradation.cls[s]);
  S.lte = M.evalLTE(S.cfg, S.res);
  refreshMap(); emit('results');
}
export const rfStale = (o) => S.rf[o] && S.rf[o].ver !== S.ver[o];
export const isRef = (o) => M.isReference(o, S.cfg[o]);

export function applyPreset(obj, name) {
  const W = D.man.weights.configurations[obj][name]; if (!W) return false;
  const cfg = S.cfg[obj];
  for (const f of cfg.factors) { if (f.core) { f.on = true; f.w = W[f.id] ?? 0; } else f.on = false; }
  if (name === 'equal') for (const f of cfg.factors) if (f.core) f.w = 1;
  cfg.preset = name; cfg._presetLock = true; configChanged(obj, `weights: ${presetName(name)}`); return true;
}
export const presetName = (n) => ({ equal: 'Equal weights (reference)', expert_vector: 'Expert weight vector', ahp_row: 'Expert AHP (row convention)', ahp_inverted: 'Expert AHP (inverted convention)', custom: 'Custom' }[n] || (String(n).startsWith('sh_') ? `Stakeholder profile: ${shLabel(n.slice(3))} (illustrative)` : n));

// ------------------------------------------------------------------ participatory expert review (illustrative stakeholder profiles)
const SH_KEY = 'suitlte.stakeholderProfiles.v1';
export const shLabel = (id) => D.sh?.groups.find(g => g.id === id)?.label || id;
export function shDefaults() { return JSON.parse(JSON.stringify(D.sh?.profiles || { Production: {}, Degradation: {} })); }
export function initProfiles() {
  S.profiles = shDefaults();
  try { const saved = JSON.parse(localStorage.getItem(SH_KEY) || 'null'); if (saved) mergeProfiles(saved); } catch { /* storage unavailable */ }
}
export function mergeProfiles(p) {
  for (const o of M.OBJECTIVES) for (const [g, v] of Object.entries(p?.[o] || {})) if (S.profiles[o]?.[g]) S.profiles[o][g] = { ...S.profiles[o][g], ...v };
}
export function saveProfiles() { try { localStorage.setItem(SH_KEY, JSON.stringify(S.profiles)); return true; } catch { return false; } }
export const profileModified = (o, g) => JSON.stringify(S.profiles[o][g]) !== JSON.stringify(shDefaults()[o][g]);
export function resetProfile(o, g) { S.profiles[o][g] = shDefaults()[o][g]; if (S.cfg[o].preset === 'sh_' + g) applyStakeholder(o, g); }
// weights of the core criteria = profile values (1–10); added criteria use explicit user-defined values (0 = not set: held out)
export function applyStakeholder(o, g) {
  const P = S.profiles[o][g]; if (!P) return false;
  for (const f of S.cfg[o].factors) { if (f.core) { f.on = true; f.w = P[f.id] ?? 0; } else if (f.on) f.w = P['+' + f.id] ?? 0; }
  S.cfg[o].preset = 'sh_' + g; S.cfg[o]._presetLock = true; S.shSel[o] = g;
  configChanged(o, `stakeholder profile ${shLabel(g)}`); return true;
}
export function setProfileValue(o, g, fid, v, core = true) {
  S.profiles[o][g][core ? fid : '+' + fid] = v;
  if (S.cfg[o].preset === 'sh_' + g) applyStakeholder(o, g);
}

// ------------------------------------------------------------------ research prioritisation (hotspots), cached on the current results
let HS_CACHE = null;
export function hotspots() {
  if (!S.res.Production || !S.res.Degradation) return null;
  const key = JSON.stringify([S.hs.kind, S.hs.focus, S.hs.scen, S.hs.thr, S.hs.basis, S.country]);
  const same = HS_CACHE && HS_CACHE.key === key && HS_CACHE.P === S.res.Production && HS_CACHE.D === S.res.Degradation;
  if (same && HS_CACHE.r.lte.bufferKm === S.hs.buffer) return HS_CACHE.r;
  if (same) {        // only the buffer changed: reuse the hotspot surface, recompute the LTE association
    const r = { ...HS_CACHE.r, st: { ...HS_CACHE.r.st, buffer: S.hs.buffer } }; r.lte = HS.lteAssoc(r, S.hs.buffer); HS_CACHE.r = r; return r;
  }
  const r = HS.compute(S.hs, S.res, countrySel());
  HS_CACHE = { key, P: S.res.Production, D: S.res.Degradation, r }; return r;
}
export const hotspotsStale = () => S.computing || !HS_CACHE || HS_CACHE.P !== S.res.Production || HS_CACHE.D !== S.res.Degradation || M.OBJECTIVES.some(o => (S.res[o].ver ?? 0) !== S.ver[o]);   // results superseded by a pending configuration change
export function setHotspot(patch) { Object.assign(S.hs, patch); if (S.mode.kind !== 'hotspot') S.mode = { kind: 'hotspot' }; refreshMap(); emit('hotspot'); }
export function resetReference(obj = null) {
  for (const o of obj ? [obj] : M.OBJECTIVES) { S.cfg[o] = M.referenceConfig(o); S.cfg[o]._presetLock = true; configChanged(o, 'reference reset'); }
}
export function setWeight(obj, fid, w) {
  const f = S.cfg[obj].factors.find(x => x.id === fid); if (!f) return false;
  f.w = Math.max(0, w); if (f.w > 0) f.on = true; configChanged(obj, `weight of ${M.shortLabel(fid)}`); return true;
}
export function toggleFactor(obj, fid, on) {
  const f = S.cfg[obj].factors.find(x => x.id === fid); if (!f) return;
  if (!on && M.activeFactors(S.cfg[obj]).length <= 1) return;
  f.on = on; if (on && f.w <= 0) f.w = 1; configChanged(obj, `${on ? 'adding' : 'removing'} ${M.shortLabel(fid)}`);
}
export function setMembership(obj, fid, patch) {
  const f = S.cfg[obj].factors.find(x => x.id === fid); Object.assign(f, patch);
  if (f.shape === 'trap') { if (f.b == null) { f.b = f.a + (f.d - f.a) / 3; f.c = f.a + 2 * (f.d - f.a) / 3; } const s = [f.a, f.b, f.c, f.d].sort((x, y) => x - y); [f.a, f.b, f.c, f.d] = s; }
  else if (f.a > f.d) [f.a, f.d] = [f.d, f.a];
  configChanged(obj, `membership of ${M.shortLabel(fid)}`);
}

// ------------------------------------------------------------------ objective, stage, scenario, country
export function setObjective(o) { if (S.objective === o) return; S.objective = o; if (S.mode.obj) S.mode = { ...S.mode, obj: o }; refreshMap(); emit('objective'); }
export function setScenario(s) { S.scenario = s; if ('scen' in S.mode) S.mode = { ...S.mode, scen: s }; refreshMap(); emit('scenario'); }
export function setStage(n) {
  S.stage = n; S.visited.add(n);
  const o = S.objective;
  const def = { 1: null, 2: null, 3: { kind: 'class', obj: o, scen: S.scenario }, 4: S.rf[o] ? { kind: 'rf', obj: o, what: 'pred', scen: 'Baseline' } : { kind: 'index', obj: o, scen: 'Baseline' }, 5: { kind: 'types', scen: S.scenario === 'Baseline' ? 'SSP5-8.5' : S.scenario }, 6: { kind: 'hotspot' } }[n];
  if (n === 2 && S.mode.kind !== 'index') S.mode = { kind: 'index', obj: o, scen: 'Baseline' };
  if (def && !(n === 3 && ['index', 'class', 'diffref', 'change', 'transition'].includes(S.mode.kind)) && !(n === 5 && ['types', 'emerging', 'persist', 'transition', 'change'].includes(S.mode.kind))) S.mode = def;
  if (n === 5 && S.scenario === 'Baseline') S.scenario = 'SSP5-8.5';
  refreshMap(); emit('stage');
}
export function setCountry(iso) {
  const c = iso ? countryByIso(iso) : null; S.country = c && c.status === 'modelled' ? c.code : 0;
  if (c) zoomToCountry(iso); else map.fit();
  refreshMap(); emit('country');
}
export function zoomToCountry(iso) {
  const f = D.countries.features.find(x => x.iso === iso); if (!f) return false;
  let b = [1e9, 1e9, -1e9, -1e9];
  for (const p of f.polys) for (const [x, y] of p[0]) { const [gx, gy] = map.g(x, y); b = [Math.min(b[0], gx), Math.min(b[1], gy), Math.max(b[2], gx), Math.max(b[3], gy)]; }
  map.fit(b); return true;
}
const countryByName = (n) => D.man.countries.find(c => c.NAME.toLowerCase() === String(n).toLowerCase());
export const countrySel = () => S.country ? M.countrySel(S.country) : null;

// ------------------------------------------------------------------ map modes
export async function showMode(mode) { S.mode = mode; if (mode.scen && mode.kind !== 'rf') S.scenario = mode.scen; await refreshMap(); emit('mode'); }
let paintToken = 0;
export async function refreshMap() {
  const tok = ++paintToken, m = S.mode, sel = countrySel();
  let col, legend, title, sub = '', credit = 'Analytical grid 1 km (EPSG:3035) · ';
  const ramp = (stops, lo, hi, vals) => { const L = rampLUT(stops); return (i) => { const v = vals[i]; if (v !== v) return NODATA_PX; let t = (v - lo) / (hi - lo); t = t < 0 ? 0 : t > 1 ? 1 : t; return L[(t * 255) | 0]; }; };
  if (m.kind === 'layer') {
    const L = await layer(m.id); if (tok !== paintToken) return;
    const meta = L.m, stops = RAMPS[rampFor(m.id)], lo = meta.stats.p01, hi = meta.stats.p99, C = rampLUT(stops), lut = new Uint32Array(L.size);
    for (let k = 0; k < L.size; k++) { if (k === L.nodata) { lut[k] = NODATA_PX; continue; } let t = (k * L.scale + L.offset - lo) / (hi - lo || 1); t = t < 0 ? 0 : t > 1 ? 1 : t; lut[k] = C[(t * 255) | 0]; }
    const q = L.q; col = (i) => lut[q[i]];
    title = meta.label; sub = `${meta.group} · ${meta.unit}`;
    legend = { title: `${meta.label} (${meta.unit})`, kind: 'ramp', stops, lo, hi, note: 'Stretch: 1st–99th percentile of the agricultural domain' };
    credit += srcShort(meta.source_key);
  } else if (m.kind === 'index' || m.kind === 'class' || m.kind === 'change' || m.kind === 'diffref' || m.kind === 'transition') {
    const R = S.res[m.obj]; if (!R) return;
    const tag = `${m.obj} · ${m.scen}`;
    if (m.kind === 'index') {
      const [lo, hi] = IDX_SCALE[m.obj]; const stops = RAMPS[m.obj === 'Production' ? 'production' : 'degradation'];
      col = ramp(stops, lo, hi, R.idx[m.scen]); title = `${m.obj} research relevance index`; sub = `${m.scen} · continuous MCDA score (0–1)`;
      legend = { title: 'Research relevance index', kind: 'ramp', stops, lo, hi, note: 'Fixed stretch: reference baseline 1st–99th percentile' };
    } else if (m.kind === 'class') {
      const P = CLASS_COLORS[m.obj].map(h => packHex(h)), c = R.cls[m.scen]; col = (i) => c[i] ? P[c[i] - 1] : NODATA_PX;
      title = `${m.obj} research relevance classes`; sub = `${m.scen} · ${R.breakRule}`;
      legend = { title: 'Relevance class', kind: 'cat', items: [5, 4, 3, 2, 1].map(k => ({ color: CLASS_COLORS[m.obj][k - 1], label: `${k} ${M.CLASS_NAMES[k]}${k >= 4 ? ' — high' : ''}` })) };
    } else if (m.kind === 'change') {
      const a = R.idx[m.scen], b = R.idx.Baseline, d = new Float32Array(D.n); for (let i = 0; i < D.n; i++) d[i] = a[i] - b[i];
      col = ramp(RAMPS.diverging, -0.25, 0.25, d); title = `${m.obj} index change`; sub = `${m.scen} − Baseline (same transformations)`;
      legend = { title: 'Index change', kind: 'ramp', stops: RAMPS.diverging, lo: -0.25, hi: 0.25, note: 'blue: lower · red: higher relevance' };
    } else if (m.kind === 'diffref') {
      const a = R.idx[m.scen], b = S.ref[m.obj].idx[m.scen], d = new Float32Array(D.n); for (let i = 0; i < D.n; i++) d[i] = a[i] - b[i];
      col = ramp(RAMPS.diverging, -0.15, 0.15, d); title = `${m.obj}: your model − reference`; sub = `${m.scen} · index difference`;
      legend = { title: 'Index difference to reference', kind: 'ramp', stops: RAMPS.diverging, lo: -0.15, hi: 0.15 };
    } else {
      const a = R.cls.Baseline, b = R.cls[m.scen], P = TRANSITION_COLORS.map(h => packHex(h));
      col = (i) => (!a[i] || !b[i]) ? NODATA_PX : P[Math.max(-3, Math.min(3, b[i] - a[i])) + 3];
      title = `${m.obj} class transitions`; sub = `Baseline → ${m.scen} (fixed baseline breaks)`;
      legend = { title: 'Class change', kind: 'cat', items: [3, 2, 1, 0, -1, -2, -3].map(k => ({ color: TRANSITION_COLORS[k + 3], label: k > 0 ? `+${k}${k === 3 ? ' or more' : ''} classes` : k < 0 ? `${k}${k === -3 ? ' or more' : ''} classes` : 'unchanged' })) };
    }
    credit += 'Harmonised GIS–MCDA, ' + (R.reference ? 'reference configuration' : 'user configuration'); void tag;
  } else if (m.kind === 'types' || m.kind === 'emerging') {
    const t = S.types[m.scen], P = { 1: packHex(TYPE_COLORS[1]), 2: packHex(TYPE_COLORS[2]), 3: packHex(TYPE_COLORS[3]), 4: packHex(TYPE_COLORS[4]) };
    if (m.kind === 'types') {
      col = (i) => t[i] ? P[t[i]] : NODATA_PX; title = 'Research environment types'; sub = `${m.scen} · production × degradation (high = classes 4–5)`;
      legend = { title: 'Research environment type', kind: 'cat', items: [1, 2, 3, 4].map(k => ({ color: TYPE_COLORS[k], label: M.TYPE_NAMES[k] })) };
    } else {
      const b = S.types.Baseline, E = packHex('#D9803F'), Pp = packHex('#E8C3A4'), O = packHex('#DDE3E7');
      col = (i) => !t[i] ? NODATA_PX : t[i] === 3 && b[i] !== 3 ? E : t[i] === 3 ? Pp : O;
      title = 'Emerging restoration and adaptation environments'; sub = `Type III under ${m.scen}, not type III at baseline`;
      legend = { title: 'Type III dynamics', kind: 'cat', items: [{ color: '#D9803F', label: 'Emerging type III' }, { color: '#E8C3A4', label: 'Type III already at baseline' }, { color: '#DDE3E7', label: 'Other types' }] };
    }
    credit += 'Dual-objective classification of the current MCDA configurations';
  } else if (m.kind === 'persist') {
    const p = M.persistence(S.res[m.obj]), P = Object.fromEntries(Object.entries(PERSIST_COLORS).map(([k, h]) => [k, packHex(h)]));
    col = (i) => p[i] ? P[p[i]] : NODATA_PX; title = `Persistence of high ${m.obj.toLowerCase()} relevance`; sub = 'Baseline, SSP1-2.6, SSP5-8.5 (classes 4–5)';
    legend = { title: 'High relevance across scenarios', kind: 'cat', items: [1, 2, 3, 4, 5].map(k => ({ color: PERSIST_COLORS[k], label: M.PERSIST[k] })) };
    credit += 'Harmonised GIS–MCDA';
  } else if (m.kind === 'rf') {
    const R = S.rf[m.obj]; if (!R || !R.pred[m.scen]) return;
    const pr = R.pred[m.scen];
    if (m.what === 'pred') {
      const [lo, hi] = IDX_SCALE[m.obj], stops = RAMPS[m.obj === 'Production' ? 'production' : 'degradation'];
      col = ramp(stops, lo, hi, pr); title = `RF surrogate prediction — ${m.obj}`; sub = `${m.scen} · trained on the baseline MCDA index`;
      legend = { title: 'RF-predicted index (surrogate)', kind: 'ramp', stops, lo, hi };
    } else if (m.what === 'resid') {
      const y = S.res[m.obj].idx[m.scen], d = new Float32Array(D.n); for (let i = 0; i < D.n; i++) d[i] = pr[i] - y[i];
      col = ramp(RAMPS.diverging, -0.08, 0.08, d); title = `RF − MCDA residual — ${m.obj}`; sub = `${m.scen}`;
      legend = { title: 'RF prediction − MCDA index', kind: 'ramp', stops: RAMPS.diverging, lo: -0.08, hi: 0.08 };
    } else {
      const nv = R.novel[m.scen], A = packHex('#D9803F'), B = packHex('#C9D6DF'); col = (i) => nv[i] ? A : B;
      title = 'Novel climate relative to RF training data'; sub = `${m.scen}: any predictor outside the baseline 0.5–99.5 % range`;
      legend = { title: 'Predictor space', kind: 'cat', items: [{ color: '#D9803F', label: 'Novel (extrapolation)' }, { color: '#C9D6DF', label: 'Analogue (within training range)' }] };
    }
    credit += 'Random Forest surrogate trained in this browser session';
  } else if (m.kind === 'hotspot') {
    const H = hotspots(); if (!H) return;
    const f = H.focus, stops = RAMPS[f === 'prod' ? 'hsProd' : f === 'deg' ? 'hsDeg' : 'hsInt'], C = rampLUT(stops), X = rampLUT(RAMPS.hsCtx);
    const v = H.val, hot = H.hot, cx = H.ctx, lo = H.lo, t0 = H.hmin, t1 = H.hmax, PRE = packHex('#8E9EAB');
    col = (i) => { const x = v[i]; if (x !== x) return NODATA_PX;
      if (hot[i]) { let t = (x - t0) / (t1 - t0 || 1); t = t < 0 ? 0 : t > 1 ? 1 : t; return C[(t * 255) | 0]; }
      if (cx && cx[i]) return PRE;
      let t = (x - lo) / (t0 - lo || 1); t = t < 0 ? 0 : t > 1 ? 1 : t; return X[(t * 255) | 0]; };
    const st = H.st, scenTxt = st.kind === 'persist' ? 'Baseline · SSP1-2.6 · SSP5-8.5' : st.kind === 'emerg' ? `${st.scen} vs Baseline` : st.scen;
    title = st.kind === 'persist' || st.kind === 'emerg' ? `${HS.HS_SHORT[st.kind]} ${HS.HS_FOCUS[f].toLowerCase()} hotspots` : HS.HS_KINDS[f];
    sub = `${scenTxt} · ${HS.HS_THR[st.thr]} · ${st.basis === 'scen' ? 'scenario-specific ranking' : 'fixed baseline threshold'} · potential research priority areas`;
    const unit = f === 'int' ? 'joint percentile' : 'MCDA index';
    legend = { title: f === 'int' ? 'Joint percentile (lower of both objectives)' : `${HS.HS_FOCUS[f]} MCDA index (hotspot cells)`, kind: 'heat', stops, ctx: RAMPS.hsCtx, lo, thr: t0, hi: t1, d: f === 'int' ? 0 : 3,
      extra: cx ? [{ color: '#8E9EAB', label: 'Hotspot already at baseline' }] : [], note: `Actual ${unit} values, 1 km cells, no smoothing. Grey = below threshold.` };
    credit += 'Research prioritisation from the current GIS–MCDA results';
  }
  A_buffers(m);
  if (!col || tok !== paintToken) return;
  map.paint(col, sel);
  setTitle(title, sub, legend, credit);
  updatePoints();
}
function A_buffers(m) {       // LTE buffers (EPSG:3035 radius in grid units) only in the research prioritisation stage
  const H = m.kind === 'hotspot' ? hotspots() : null;
  map.buffers = H && S.hs.buffer > 0 ? { r: S.hs.buffer * 1000 / D.grid.res } : null;
}
function srcShort(k) { return ({ clim_base: 'Baseline climate (source unconfirmed)', clim_fut: 'WorldClim 2.1 CMIP6 (per manuscript)', dem: 'DEM: USGS', texture: 'Soil texture: BGR', soilprop: 'Soil properties: ESDAC', threat: 'Soil threats: ESDAC', gdd: 'Agroclimatic indicators: C3S', road: 'Road distance (processed in GIS)', hist: 'Historical 2024 output (superseded)' }[k] || ''); }
let LEG = null;
function setTitle(title, sub, legend, credit) {
  const cn = S.country ? countryInfo(S.country).NAME : '';
  document.getElementById('mapTitle').innerHTML = `<b>${esc(title)}</b>${cn ? ` · ${esc(cn)}` : ''}<div class="sub">${esc(sub)}</div>`;
  LEG = legend; LEG.title2 = title; LEG.sub = sub; LEG.credit = credit;
  const L = document.getElementById('legend');
  if (legend.kind === 'heat') L.innerHTML = `<h4>${esc(legend.title)}</h4><div class="heat"><div class="ramp" style="background:${rampCSS(legend.ctx)};width:30%"></div><div class="ramp" style="background:${rampCSS(legend.stops)};width:70%"></div></div><div class="rl heatl"><span>${fmt(legend.lo, legend.d)}</span><span style="position:absolute;left:30%;transform:translateX(-50%)">▲ ${fmt(legend.thr, legend.d)}</span><span>${fmt(legend.hi, legend.d)}</span></div>` + (legend.extra || []).map(i => `<div class="it"><span class="sw" style="background:${i.color}"></span>${esc(i.label)}</div>`).join('') + `<div class="muted" style="font-size:10px;margin-top:3px">${esc(legend.note)}</div>`;
  else if (legend.kind === 'ramp') L.innerHTML = `<h4>${esc(legend.title)}</h4><div class="ramp" style="background:${rampCSS(legend.stops)}"></div><div class="rl"><span>${fmt(legend.lo, Math.abs(legend.hi - legend.lo) < 5 ? 2 : 0)}</span><span>${fmt(legend.hi, Math.abs(legend.hi - legend.lo) < 5 ? 2 : 0)}</span></div>${legend.note ? `<div class="muted" style="font-size:10px;margin-top:3px">${esc(legend.note)}</div>` : ''}`;
  else L.innerHTML = `<h4>${esc(legend.title)}</h4>` + legend.items.map(i => `<div class="it"><span class="sw" style="background:${i.color}"></span>${esc(i.label)}</div>`).join('');
  L.innerHTML += S.mode.kind === 'hotspot' ? `<div class="it" style="margin-top:4px"><span class="sw" style="background:#243F52;border:1.5px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #243F52"></span><span class="muted">LTE associated with a hotspot</span></div><div class="it"><span class="sw" style="background:#fff;border:1.5px solid #5F7381;border-radius:50%"></span><span class="muted">Other LTE${S.hs.buffer ? ` · ○ ${S.hs.buffer} km buffer (EPSG:3035)` : ''}</span></div>`
    : `<div class="it" style="margin-top:4px"><span class="sw" style="background:#fff;border:1.5px solid #243F52;border-radius:50%"></span><span class="muted">LTE location (500 m values)</span></div>`;
  document.getElementById('mapCredit').textContent = credit + ' · Boundaries: project borders + Natural Earth';
  const sb = map.scale(); document.getElementById('scalebar').innerHTML = `${sb.label}<div class="bar" style="width:${sb.px}px"></div>`;
}
export const legendSpec = () => LEG;

export function updatePoints() {
  if (!S.lte) return;
  const m = S.mode, F = S.lteFilter;
  const pts = [];
  if (m.kind === 'hotspot') {
    const H = hotspots(); if (!H) return;
    for (const e of S.lte) {
      const a = H.lte.per.get(e.r.id); if (!a) continue;
      if (S.hs.lte === 'assoc' && !a.within) continue;
      if (S.country && e.r.ccode !== S.country && S.hs.lte === 'assoc') continue;
      pts.push({ x: e.r.x, y: e.r.y, color: a.within ? '#243F52' : 'rgba(255,255,255,.9)', stroke: a.within ? '#fff' : '#5F7381', e, assoc: a.within });
    }
    map.setPoints(pts); return;
  }
  for (const e of S.lte) {
    if (F && !F(e)) continue;
    let color = '#243F52', stroke = '#fff';
    if (!e.type.Baseline) { color = 'rgba(255,255,255,.7)'; stroke = '#7D8A94'; }
    else if (['types', 'emerging'].includes(m.kind)) color = TYPE_COLORS[e.type[m.scen]];
    else if (['class', 'index', 'change', 'transition', 'diffref'].includes(m.kind)) { const c = e.cls[m.obj + m.scen]; color = CLASS_COLORS[m.obj][c - 1]; stroke = '#243F52'; }
    pts.push({ x: e.r.x, y: e.r.y, color, stroke, e });
  }
  map.setPoints(pts);
}

// ------------------------------------------------------------------ inspection
function hover(gx, gy) {
  const x = D.grid.x0 + gx * D.grid.res, y = D.grid.y0 - gy * D.grid.res, [lon, lat] = toLonLat(x, y);
  const i = cellAt(Math.floor(gy), Math.floor(gx));
  let v = '';
  if (i >= 0) { const val = valueAt(i); if (val) v = ' · ' + val; }
  document.getElementById('stCursor').textContent = `${lat.toFixed(3)}°N ${lon.toFixed(3)}°E${v}`;
  const sb = map.scale(); document.getElementById('scalebar').innerHTML = `${sb.label}<div class="bar" style="width:${sb.px}px"></div>`;
}
function valueAt(i) {
  const m = S.mode;
  if (m.kind === 'layer') { const L = D.layers.get(m.id); return L && L.then ? '' : ''; }
  if (m.kind === 'index') return `index ${fmt(S.res[m.obj].idx[m.scen][i], 3)}`;
  if (m.kind === 'class') return `class ${S.res[m.obj].cls[m.scen][i]}`;
  if (m.kind === 'types') return M.TYPE_SHORT[S.types[m.scen][i]] || '';
  return '';
}
async function inspect(gx, gy, hit, sx, sy) {
  const pop = document.getElementById('pop');
  if (hit) { pop.innerHTML = ltePopup(hit.e); place(pop, sx, sy); map.hiPoint = hit; map.render(); return; }
  map.hiPoint = null; map.render();
  const i = cellAt(Math.floor(gy), Math.floor(gx));
  if (i < 0) { pop.hidden = true; return; }
  const x = D.grid.x0 + (Math.floor(gx) + .5) * D.grid.res, y = D.grid.y0 - (Math.floor(gy) + .5) * D.grid.res, [lon, lat] = toLonLat(x, y);
  const o = S.objective, R = S.res[o], cty = countryInfo(D.country[i]);
  let h = `<button class="x" onclick="this.parentNode.hidden=true">✕</button><h5>${lat.toFixed(3)}°N, ${lon.toFixed(3)}°E</h5><div class="muted" style="font-size:10.5px;margin-bottom:4px">${esc(cty ? cty.NAME : '')} · 1 km cell · EPSG:3035 ${Math.round(x)} / ${Math.round(y)}</div><table>`;
  if (S.mode.kind === 'layer') { const L = await layer(S.mode.id); h += `<tr><td><b>${esc(L.m.label)}</b></td><td><b>${fmt(L.value(i), 2)} ${esc(L.m.unit)}</b></td></tr>`; }
  for (const f of M.activeFactors(S.cfg[o])) { const L = await layer(M.layerFor(f.id, S.scenario)); h += `<tr><td>${esc(M.shortLabel(f.id))}${f.id === 'T' || f.id === 'P' ? ` <span class="muted">(${S.scenario})</span>` : ''}</td><td>${fmt(L.value(i), 2)} ${esc(L.m.unit)}</td></tr>`; }
  h += `</table><table style="margin-top:5px;border-top:1px solid #DDE4EA">`;
  for (const ob of M.OBJECTIVES) h += `<tr><td>${ob} index / class</td><td>${M.SCEN.map(s => `${fmt(S.res[ob].idx[s][i], 2)}/${S.res[ob].cls[s][i]}`).join(' · ')}</td></tr>`;
  h += `<tr><td>Type (B · 1-2.6 · 5-8.5)</td><td>${M.SCEN.map(s => ['', 'I', 'II', 'III', 'IV'][S.types[s][i]]).join(' · ')}</td></tr></table>`;
  if (S.rf[o]?.pred?.Baseline) h += `<div class="muted" style="font-size:10.5px;margin-top:3px">RF surrogate (baseline): ${fmt(S.rf[o].pred.Baseline[i], 3)} vs MCDA ${fmt(R.idx.Baseline[i], 3)}</div>`;
  pop.innerHTML = h; place(pop, sx, sy);
}
function ltePopup(e) {
  const r = e.r, ok = e.type.Baseline;
  return `<button class="x" onclick="this.parentNode.hidden=true">✕</button><h5>${esc(r.name)}</h5><div class="muted" style="font-size:10.5px;margin-bottom:4px">${esc(r.site)} · ${esc(r.country)} · ${esc(r.landuse)} · ${esc(r.status)}</div>` +
    (ok ? `<table>${M.OBJECTIVES.map(o => `<tr><td>${o} class</td><td>${M.SCEN.map(s => e.cls[o + s]).join(' → ')}</td></tr>`).join('')}<tr><td>Research environment</td><td>${M.SCEN.map(s => ['', 'I', 'II', 'III', 'IV'][e.type[s]]).join(' → ')}</td></tr></table><div class="muted" style="font-size:10.5px;margin-top:3px">Baseline → SSP1-2.6 → SSP5-8.5 · computed from 500 m point values${r.dom ? '' : ' · outside the common domain'}</div>`
      : `<div class="warnbox">No valid values for all criteria at this location (outside the study countries or a criterion is missing).</div>`);
}
function place(pop, sx, sy) { pop.hidden = false; const W = map.W, H = map.H; pop.style.left = Math.min(sx + 12, W - 330) + 'px'; pop.style.top = Math.min(sy + 12, H - pop.offsetHeight - 10) + 'px'; }

// ------------------------------------------------------------------ Random Forest surrogate
let worker = null;
export async function trainRF(obj = S.objective, onProgress = () => {}) {
  const R = S.res[obj]; const P = { ...S.rfParams };
  const fac = M.activeFactors(S.cfg[obj]);
  const feat = {};
  for (const s of M.SCEN) feat[s] = await Promise.all(fac.map(async f => { const L = await layer(M.layerFor(f.id, s)); return { q: L.q, scale: L.scale, offset: L.offset, nodata: L.nodata }; }));
  if (worker) worker.terminate();
  worker = new Worker('js/rf.worker.js');
  const call = (msg, waitFor) => new Promise((res, rej) => {
    worker.onmessage = (ev) => { const d = ev.data; if (d.cmd === 'progress') onProgress(d.p, d.stage); else if (d.cmd === 'error') rej(new Error(d.message)); else if (d.cmd === waitFor) res(d); };
    worker.postMessage(msg);
  });
  const t0 = performance.now();
  await call({ cmd: 'init', feat }, 'ready');
  // training sample: seeded random cells with a valid target and complete predictors
  let a = P.seed >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const y0 = R.idx.Baseline, pick = new Set();
  while (pick.size < Math.min(P.samples, D.n)) { const i = Math.floor(rnd() * D.n); if (Number.isFinite(y0[i])) pick.add(i); }
  const cells = Int32Array.from([...pick].sort((x, z) => x - z)), bk = P.blockKm;
  const blocks = Int32Array.from(cells, i => Math.floor(D.cellRow[i] / bk) * 10000 + Math.floor(D.cellCol[i] / bk));
  const y = Float32Array.from(cells, i => y0[i]);
  const tr = await call({ cmd: 'train', cells, y, blocks, params: P }, 'trained');
  const out = { obj, ver: S.ver[obj], params: P, predictors: fac.map(f => f.id), n: cells.length, cv: tr.cv, importance: tr.importance, nodes: tr.nodes, trainSeconds: tr.seconds, pred: {}, novel: {}, transfer: {}, cfgReference: R.reference, cells, y, oof: tr.oof };
  // predict the three scenarios in parallel workers (same trained forest)
  worker.terminate(); worker = null;
  let doneP = 0;
  await Promise.all(M.SCEN.map(s => new Promise((res, rej) => {
    const w = new Worker('js/rf.worker.js'); let stage = 0;
    w.onmessage = (ev) => { const d = ev.data;
      if (d.cmd === 'error') { w.terminate(); rej(new Error(d.message)); }
      else if (d.cmd === 'ready' && stage === 0) { stage = 1; w.postMessage({ cmd: 'forest', forest: tr.forest }); }
      else if (d.cmd === 'ready' && stage === 1) { stage = 2; w.postMessage({ cmd: 'predict', scen: s }); }
      else if (d.cmd === 'progress') onProgress((doneP + d.p) / 3, 'predicting all cells (3 scenarios in parallel)');
      else if (d.cmd === 'predicted') { out.pred[s] = d.pred; out.novel[s] = d.novel; doneP++; w.terminate(); res(); } };
    w.postMessage({ cmd: 'init', feat: { [s]: feat[s] } });
  })));
  // evaluation against the current MCDA (surrogate fidelity) over all domain cells
  for (const s of M.SCEN) {
    const t = S.res[obj].idx[s], p = out.pred[s], nv = out.novel[s];
    const ok = (i) => Number.isFinite(t[i]) && Number.isFinite(p[i]);   // cells with a defined MCDA value and prediction
    const ev = (m0) => { const mask = (i) => ok(i) && m0(i); let n = 0, m = 0; for (let i = 0; i < D.n; i++) if (mask(i)) { m += t[i]; n++; } m /= n; let ss = 0, sr = 0, ae = 0; for (let i = 0; i < D.n; i++) if (mask(i)) { ss += (t[i] - m) ** 2; sr += (t[i] - p[i]) ** 2; ae += Math.abs(t[i] - p[i]); } return { r2: 1 - sr / ss, mae: ae / n, n }; };
    let nn = 0; for (let i = 0; i < D.n; i++) nn += nv[i];
    out.transfer[s] = { all: ev(() => true), novel: nn > 100 ? ev(i => nv[i] === 1) : null, analogue: ev(i => nv[i] === 0), novelShare: 100 * nn / D.n };
  }
  const G = 40, H = new Float64Array(G * G), [lo, hi] = [0, 1], yb = S.res[obj].idx.Baseline, pb = out.pred.Baseline;
  for (let i = 0; i < D.n; i++) { const gx = Math.min(G - 1, Math.max(0, Math.floor((yb[i] - lo) / (hi - lo) * G))), gy = Math.min(G - 1, Math.max(0, Math.floor((pb[i] - lo) / (hi - lo) * G))); H[gx * G + gy]++; }
  out.density = { H, G, lo, hi }; out.totalSeconds = (performance.now() - t0) / 1000;
  S.rf[obj] = out; emit('rf');
  return out;
}

// ------------------------------------------------------------------ exports
export function download(name, data, type) {
  const b = data instanceof Blob ? data : new Blob([data], { type }); const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export function configJSON() {
  const c = {};
  for (const o of M.OBJECTIVES) c[o] = { preset: S.cfg[o].preset, reference: isRef(o), factors: S.cfg[o].factors.filter(f => f.on).map(({ id, w, shape, a, b, c: cc, d }) => ({ id, weight: w, normalised_weight: M.normWeights(S.cfg[o])[id], shape, a, b, c: cc, d })), class_breaks: S.res[o]?.breaks, class_rule: S.res[o]?.breakRule };
  return {
    application: 'SuitLTE-AI', version: D.man.version, created: new Date().toISOString(), data: D.man.built_from, analytical_grid: D.grid.method,
    note: 'Membership parameters in original units. Baseline temperature corrected by -1.0 degC. Index = sum of normalised weights x memberships.',
    objective: S.objective, configurations: c,
    stakeholder_profiles: { status: D.sh?.status || 'illustrative', values: S.profiles, modified: Object.fromEntries(M.OBJECTIVES.map(o => [o, Object.keys(S.profiles?.[o] || {}).filter(g => profileModified(o, g))])) },
    research_prioritisation: { ...S.hs, interpretation: 'Potential research priority areas from the current MCDA; buffers are visual/geographical aids that do not modify MCDA scores.' },
    rf: Object.fromEntries(Object.entries(S.rf).filter(([, v]) => v).map(([o, r]) => [o, { params: r.params, predictors: r.predictors, cv: r.cv, importance: r.importance, transfer: Object.fromEntries(Object.entries(r.transfer).map(([s, t]) => [s, { r2_all: t.all.r2, r2_novel: t.novel?.r2 ?? null, r2_analogue: t.analogue.r2, novel_share_pct: t.novelShare }])), up_to_date: !rfStale(o) }])),
  };
}
export function loadConfig(js) {
  if (js.application !== 'SuitLTE-AI' || !js.configurations) throw new Error('Not a SuitLTE-AI configuration file');
  for (const o of M.OBJECTIVES) {
    const c = js.configurations[o]; if (!c) continue; const cfg = M.referenceConfig(o);
    for (const f of cfg.factors) { const g = c.factors.find(x => x.id === f.id); f.on = !!g; if (g) Object.assign(f, { w: g.weight, shape: g.shape, a: g.a, b: g.b, c: g.c, d: g.d }); }
    cfg.preset = c.preset || 'custom'; cfg._presetLock = true; S.cfg[o] = cfg; configChanged(o, 'loading a configuration');
  }
  if (js.stakeholder_profiles?.values) mergeProfiles(js.stakeholder_profiles.values);
  if (js.research_prioritisation) { const { interpretation, ...h } = js.research_prioritisation; Object.assign(S.hs, h); }
  if (js.objective) setObjective(js.objective);
}
// provenance statement carried by every export (CSV header lines, GeoTIFF ImageDescription)
export function provenance(what) {
  const cfg = M.OBJECTIVES.map(o => `${o}: ${isRef(o) ? 'reference (equal weights)' : presetName(S.cfg[o].preset)}`).join('; ');
  return [`SuitLTE-AI ${D.man.version} - ${what} - exported ${new Date().toISOString()}`,
    `Analytical grid: ${D.grid.method} (EPSG:3035). Configuration: ${cfg}.`,
    `Derived from ${D.man.built_from}; environmental data remain the property of their providers (see Data & credits / docs/DATA_AND_LICENCES.md). Redistribution permissions unconfirmed.`,
    `Application: SuitLTE-AI ${COPYRIGHT}. Scientific concept and development: Cenk Dönmez. Subject to applicable institutional ownership and intellectual property requirements. No software licence assigned.`];
}
const csvHead = (what) => provenance(what).map(l => '# ' + l).join('\n') + '\n';
export function statisticsCSV() {
  const rows = [['section', 'objective', 'scenario', 'country', 'key', 'value']], sel = countrySel(), cn = S.country ? countryInfo(S.country).ISO : 'ALL';
  for (const o of M.OBJECTIVES) for (const s of M.SCEN) {
    const c = M.classCounts(S.res[o].cls[s], sel);
    c.counts.forEach((v, k) => rows.push(['class_area_km2', o, s, cn, `class_${k + 1}`, v]));
    c.shares.forEach((v, k) => rows.push(['class_share_pct', o, s, cn, `class_${k + 1}`, v.toFixed(3)]));
    rows.push(['high_relevance_pct', o, s, cn, 'classes_4_5', c.high.toFixed(3)]);
    if (s !== 'Baseline') { const t = M.transitions(S.res[o].cls.Baseline, S.res[o].cls[s], sel); for (const k of ['up', 'down', 'same', 'gain', 'loss']) rows.push(['transition_pct', o, s, cn, k, t[k].toFixed(3)]); }
  }
  for (const s of M.SCEN) { const t = M.typeShares(S.types[s], sel); t.shares.forEach((v, k) => rows.push(['type_share_pct', '', s, cn, M.TYPE_NAMES[k + 1], v.toFixed(3)])); }
  for (const c of D.man.countries.filter(c => c.status === 'modelled')) {
    const cs = M.countrySel(c.code);
    for (const o of M.OBJECTIVES) for (const s of M.SCEN) rows.push(['country_high_relevance_pct', o, s, c.ISO, 'classes_4_5', M.classCounts(S.res[o].cls[s], cs).high.toFixed(3)]);
    for (const s of M.SCEN) M.typeShares(S.types[s], cs).shares.forEach((v, k) => rows.push(['country_type_share_pct', '', s, c.ISO, M.TYPE_NAMES[k + 1], v.toFixed(3)]));
  }
  const sites = M.lteSites(S.lte);
  for (const s of M.SCEN) for (let k = 1; k <= 4; k++) rows.push(['lte_sites_by_type', '', s, 'ALL', M.TYPE_NAMES[k], sites.filter(e => e.type[s] === k).length]);
  return csvHead('statistics (lines starting with # are metadata)') + rows.map(r => r.map(v => /[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\n');
}
export function lteCSV() {
  const h = ['record', 'site_id', 'name', 'site', 'country', 'landuse', 'status', 'lon', 'lat', 'in_common_domain', ...M.OBJECTIVES.flatMap(o => M.SCEN.flatMap(s => [`${o}_${M.SCODE[s]}_index`, `${o}_${M.SCODE[s]}_class`])), ...M.SCEN.map(s => `type_${M.SCODE[s]}`)];
  const q = (v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
  return csvHead('LTE sites, exact 500 m values (lines starting with # are metadata)') + [h.join(','), ...S.lte.map(e => [e.r.id, e.r.site_id, e.r.name, e.r.site, e.r.country, e.r.landuse, e.r.status, e.r.lon, e.r.lat, e.r.dom,
    ...M.OBJECTIVES.flatMap(o => M.SCEN.flatMap(s => [Number.isFinite(e.idx[o + s]) ? e.idx[o + s].toFixed(5) : '', e.cls[o + s] || ''])), ...M.SCEN.map(s => e.type[s] || '')].map(q).join(','))].join('\n');
}
// minimal GeoTIFF writer (uncompressed, one strip per row) for the current map values
export function geotiff(values, isFloat, what = 'map') {
  const { width: w, height: h, x0, y0, res } = D.grid, bps = isFloat ? 4 : 1, n = w * h;
  const img = isFloat ? new Float32Array(n).fill(NaN) : new Uint8Array(n);
  for (let i = 0; i < D.n; i++) img[D.cellPix[i]] = values[i];
  const tags = [], push = (tag, type, count, value) => tags.push({ tag, type, count, value });
  const ifdStart = 8, ntag = 16, extra = ifdStart + 2 + ntag * 12 + 4;
  let off = extra; const blobs = [];
  const add = (arr, type) => { const o = off; blobs.push({ o, arr, type }); off += arr.byteLength; if (off % 2) off++; return o; };
  const stripOffs = new Uint32Array(h), stripCounts = new Uint32Array(h).fill(w * bps);
  const so = add(stripOffs, 4), sc = add(stripCounts, 4);
  const scale = add(new Float64Array([res, res, 0]), 12), tie = add(new Float64Array([0, 0, 0, x0, y0, 0]), 12);
  const keys = add(new Uint16Array([1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 3035]), 3);
  const nodata = isFloat ? 'nan\0' : '0\0';
  const desc = new TextEncoder().encode(provenance(what).join(' | ') + '\0'), dsc = add(desc, 1);
  const dataOff = off; for (let r = 0; r < h; r++) stripOffs[r] = dataOff + r * w * bps;
  push(270, 2, desc.length, dsc); push(256, 4, 1, w); push(257, 4, 1, h); push(258, 3, 1, bps * 8); push(259, 3, 1, 1); push(262, 3, 1, 1); push(273, 4, h, so);
  push(277, 3, 1, 1); push(278, 4, 1, 1); push(279, 4, h, sc); push(284, 3, 1, 1); push(339, 3, 1, isFloat ? 3 : 1);
  push(33550, 12, 3, scale); push(33922, 12, 6, tie); push(34735, 3, 16, keys); push(42113, 2, nodata.length, nodata);
  tags.sort((a, b) => a.tag - b.tag);
  const head = new ArrayBuffer(dataOff), dv = new DataView(head);
  dv.setUint16(0, 0x4949); dv.setUint16(2, 42, true); dv.setUint32(4, ifdStart, true); dv.setUint16(ifdStart, tags.length, true);
  tags.forEach((t, k) => {
    const p = ifdStart + 2 + k * 12; dv.setUint16(p, t.tag, true); dv.setUint16(p + 2, t.type, true); dv.setUint32(p + 4, t.count, true);
    const big = (t.type === 4 && t.count > 1) || t.type === 12 || (t.type === 3 && t.count > 2) || (t.type === 2 && t.count > 4) || (t.type === 2 && typeof t.value === 'number');
    if (big) dv.setUint32(p + 8, t.value, true); else if (t.type === 3) dv.setUint16(p + 8, t.value, true); else if (t.type === 2) for (let j = 0; j < t.value.length; j++) dv.setUint8(p + 8 + j, t.value.charCodeAt(j)); else dv.setUint32(p + 8, t.value, true);
  });
  dv.setUint32(ifdStart + 2 + tags.length * 12, 0, true);
  const u8 = new Uint8Array(head); for (const b of blobs) u8.set(new Uint8Array(b.arr.buffer, b.arr.byteOffset, b.arr.byteLength), b.o);
  return new Blob([head, img.buffer], { type: 'image/tiff' });
}
export function currentValues() {      // values of the current map mode (for GeoTIFF export)
  const m = S.mode;
  if (m.kind === 'index') return { v: S.res[m.obj].idx[m.scen], f: true, name: `${m.obj}_${M.SCODE[m.scen]}_index` };
  if (m.kind === 'class') return { v: S.res[m.obj].cls[m.scen], f: false, name: `${m.obj}_${M.SCODE[m.scen]}_class` };
  if (m.kind === 'types') return { v: S.types[m.scen], f: false, name: `types_${M.SCODE[m.scen]}` };
  if (m.kind === 'persist') return { v: M.persistence(S.res[m.obj]), f: false, name: `${m.obj}_persistence` };
  if (m.kind === 'hotspot') { const H = hotspots(), v = new Float32Array(D.n); for (let i = 0; i < D.n; i++) v[i] = H.hot[i] ? H.val[i] : NaN; return { v, f: true, name: `hotspot_${H.st.kind}_${H.focus}_${H.st.thr}_${H.st.kind === 'persist' ? 'all' : M.SCODE[H.st.scen]}_${H.st.basis}` }; }
  if (m.kind === 'rf' && m.what === 'pred') return { v: S.rf[m.obj].pred[m.scen], f: true, name: `${m.obj}_${M.SCODE[m.scen]}_rf_surrogate` };
  return null;
}
export function mapPNG() {
  const W = 1800, H = 1250, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const k = map.view.k * Math.min((W - 40) / map.W, (H - 170) / map.H);
  const mc = document.createElement('canvas'); mc.width = W - 40; mc.height = H - 170;
  map.draw(mc.getContext('2d'), mc.width, mc.height, { ...map.view, k }, 1, { background: '#E7EDF1' });
  x.drawImage(mc, 20, 80); x.strokeStyle = '#C9D4DD'; x.strokeRect(20.5, 80.5, W - 41, H - 171);
  x.fillStyle = '#243F52'; x.font = '700 30px -apple-system,Segoe UI,Arial'; x.fillText(LEG.title2 + (S.country ? ' · ' + countryInfo(S.country).NAME : ''), 20, 44);
  x.fillStyle = '#4A5A66'; x.font = '18px -apple-system,Segoe UI,Arial'; x.fillText(LEG.sub, 20, 68);
  // legend
  let ly = H - 80 - (LEG.kind === 'cat' ? LEG.items.length * 24 + 34 : LEG.kind === 'heat' ? 74 + (LEG.extra?.length || 0) * 24 : 74); x.fillStyle = 'rgba(255,255,255,.95)'; x.fillRect(34, ly - 6, 430, (H - 80) - ly - 8);
  x.fillStyle = '#1E2B35'; x.font = '600 16px -apple-system,Segoe UI,Arial'; x.fillText(LEG.title, 44, ly + 16); ly += 28;
  if (LEG.kind === 'heat') {
    const gc = x.createLinearGradient(44, 0, 152, 0); LEG.ctx.forEach((s, i) => gc.addColorStop(i / (LEG.ctx.length - 1), s)); x.fillStyle = gc; x.fillRect(44, ly, 108, 16);
    const gh = x.createLinearGradient(152, 0, 404, 0); LEG.stops.forEach((s, i) => gh.addColorStop(i / (LEG.stops.length - 1), s)); x.fillStyle = gh; x.fillRect(152, ly, 252, 16);
    x.fillStyle = '#4A5A66'; x.font = '14px -apple-system,Arial'; x.fillText(fmt(LEG.lo, LEG.d), 44, ly + 34); x.textAlign = 'center'; x.fillText('▲ ' + fmt(LEG.thr, LEG.d), 152, ly + 34); x.textAlign = 'right'; x.fillText(fmt(LEG.hi, LEG.d), 404, ly + 34); x.textAlign = 'left';
    let ey = ly + 50; for (const it of LEG.extra || []) { x.fillStyle = it.color; x.fillRect(44, ey, 16, 16); x.fillStyle = '#1E2B35'; x.fillText(it.label, 68, ey + 13); ey += 24; }
  } else if (LEG.kind === 'ramp') { const g = x.createLinearGradient(44, 0, 404, 0); LEG.stops.forEach((s, i) => g.addColorStop(i / (LEG.stops.length - 1), s)); x.fillStyle = g; x.fillRect(44, ly, 360, 16); x.fillStyle = '#4A5A66'; x.font = '14px -apple-system,Arial'; x.fillText(fmt(LEG.lo, 2), 44, ly + 34); x.textAlign = 'right'; x.fillText(fmt(LEG.hi, 2), 404, ly + 34); x.textAlign = 'left'; }
  else for (const it of LEG.items) { x.fillStyle = it.color; x.fillRect(44, ly, 16, 16); x.fillStyle = '#1E2B35'; x.font = '14px -apple-system,Arial'; x.fillText(it.label, 68, ly + 13); ly += 24; }
  // scale bar + north arrow
  const mpp = D.grid.res / k, tgt = 200 * mpp, p = 10 ** Math.floor(Math.log10(tgt)), nice = [1, 2, 5, 10].map(m => m * p).filter(m => m <= tgt).pop(), px = nice / mpp;
  x.strokeStyle = '#1E2B35'; x.lineWidth = 2; x.beginPath(); x.moveTo(W - 60 - px, H - 110); x.lineTo(W - 60 - px, H - 104); x.lineTo(W - 60, H - 104); x.lineTo(W - 60, H - 110); x.stroke();
  x.fillStyle = '#1E2B35'; x.font = '14px -apple-system,Arial'; x.textAlign = 'center'; x.fillText(`${nice / 1000} km`, W - 60 - px / 2, H - 116);
  x.beginPath(); x.moveTo(W - 60, 100); x.lineTo(W - 70, 128); x.lineTo(W - 60, 122); x.lineTo(W - 50, 128); x.closePath(); x.fill(); x.fillText('N', W - 60, 146); x.textAlign = 'left';
  x.fillStyle = '#7D8A94'; x.font = '13px -apple-system,Arial';
  x.fillText(`${LEG.credit} · Boundaries: project borders + Natural Earth · ETRS89-LAEA (EPSG:3035)`, 20, H - 56);
  x.fillText(`SuitLTE-AI · ${new Date().toISOString().slice(0, 10)} · Scientific concept and development: Cenk Dönmez · Application ${COPYRIGHT} · Environmental data: property of their providers (see Data & credits)`, 20, H - 34);
  if (S.mode.kind === 'hotspot') { x.fillStyle = '#7D8A94'; x.fillText(`Potential research priority areas (not demonstrated demand or establishment suitability)${S.hs.buffer ? ` · LTE buffers ${S.hs.buffer} km, EPSG:3035, visual aid only` : ''}`, 20, H - 14); }
  return new Promise(r => c.toBlob(r, 'image/png'));
}
