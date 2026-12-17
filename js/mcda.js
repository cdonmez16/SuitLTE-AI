// SuitLTE-AI — GIS-MCDA engine (port of mcda.py / 44_harmonised_mcda.py of the supplied scripts).
// Index = sum_f (w_f / sum w) * mu_f(x_f); classes = 1 + #(breaks <= index); high relevance = classes 4-5.
import { D, layer } from './data.js';

export const OBJECTIVES = ['Production', 'Degradation'];
export const SCEN = ['Baseline', 'SSP1-2.6', 'SSP5-8.5'];
export const SCODE = { Baseline: 'pre', 'SSP1-2.6': 'ssp126', 'SSP5-8.5': 'ssp585' };
export const TYPE_NAMES = { 1: 'I Productive reference systems', 2: 'II Integrated agricultural research environments', 3: 'III Restoration and adaptation environments', 4: 'IV Other research environments' };
export const TYPE_SHORT = { 1: 'I Productive reference', 2: 'II Integrated', 3: 'III Restoration & adaptation', 4: 'IV Other' };
export const CLASS_NAMES = { 1: 'Very low', 2: 'Low', 3: 'Moderate', 4: 'High', 5: 'Very high' };
const CORE = { Production: ['T', 'P', 'soildepth', 'sand', 'slope', 'elevation'], Degradation: ['T', 'P', 'erosion', 'salinity', 'compaction'] };
const CLIMATE_IDS = new Set(['airt_pre', 'airt_ssp126', 'airt_ssp585', 'prec_yr_pre', 'prec_yr_ssp126', 'prec_yr_ssp585', 'gdd45_2080', 'gdd85_2080']);

export const layerFor = (fid, scen) => fid === 'T' ? D.man.scenarios[scen].T : fid === 'P' ? D.man.scenarios[scen].P : fid;
export const factorLabel = (fid) => fid === 'T' ? 'Temperature' : fid === 'P' ? 'Precipitation' : (D.meta.get(fid)?.label || fid);
export const shortLabel = (fid) => ({ T: 'Temperature', P: 'Precipitation', soildepth: 'Soil depth', sand: 'Sand content', slope: 'Slope', elevation: 'Elevation', erosion: 'Soil erosion', salinity: 'Salinisation', compaction: 'Compaction', clay: 'Clay', silt: 'Silt', organic: 'Organic matter', Bulk_density: 'Bulk density', sat_wc: 'Saturated water content', wc_fc: 'Water at field capacity', etp: 'PET', gdd2020: 'Growing degree days', biomas: 'Biomass (NPP)', road_dist: 'Distance to road' }[fid] || fid);
export const unitOf = (fid) => D.meta.get(layerFor(fid, 'Baseline'))?.unit || '';

// ------------------------------------------------------------------ configuration
export function referenceConfig(obj) {
  const mem = D.man.reference.membership.filter(m => m.objective === obj);
  const factors = mem.map(m => ({ id: m.factor, on: true, w: 1, shape: m.shape, a: m.a, b: m.b ?? null, c: m.c ?? null, d: m.d ?? null, core: true }));
  for (const id of candidateExtras(obj)) {
    const s = D.meta.get(id).stats;
    factors.push({ id, on: false, w: 1, shape: 'inc', a: s.p01, b: null, c: null, d: s.p99, core: false });
  }
  return { factors, preset: 'equal' };
}
export function candidateExtras(obj) {
  return D.man.layers.filter(L => (L.role === 'predictor' || L.role === 'additional') && !CLIMATE_IDS.has(L.id) && !CORE[obj].includes(L.id)).map(L => L.id);
}
export const activeFactors = (cfg) => cfg.factors.filter(f => f.on && f.w > 0);
export function isReference(obj, cfg) {
  const ref = referenceConfig(obj);
  return cfg.factors.every(f => {
    const r = ref.factors.find(x => x.id === f.id);
    if (!f.core) return !f.on;
    return f.on && Math.abs(f.w - cfg.factors.find(x => x.core).w) < 1e-12 && f.shape === r.shape &&
      ['a', 'b', 'c', 'd'].every(k => (f[k] ?? null) === null ? (r[k] ?? null) === null : Math.abs(f[k] - r[k]) < 1e-9);
  });
}
export function normWeights(cfg) {
  const a = activeFactors(cfg), s = a.reduce((t, f) => t + f.w, 0);
  return Object.fromEntries(a.map(f => [f.id, s > 0 ? f.w / s : 0]));
}

// ------------------------------------------------------------------ membership functions
const clip = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
export function mu(x, f) {
  if (!Number.isFinite(x)) return NaN;
  if (f.shape === 'trap') return Math.min(clip((x - f.a) / (f.b - f.a)), clip((f.d - x) / (f.d - f.c)));
  const m = clip((x - f.a) / (f.d - f.a));
  return f.shape === 'dec' ? 1 - m : m;
}
function lutFor(L, f) {
  const lut = new Float32Array(L.size);
  for (let k = 0; k < L.size; k++) lut[k] = k === L.nodata ? NaN : mu(k * L.scale + L.offset, f);
  return lut;
}

export async function ensureLayers(cfg) {
  const ids = new Set();
  for (const f of activeFactors(cfg)) for (const s of SCEN) ids.add(layerFor(f.id, s));
  await Promise.all([...ids].map(layer));
}

async function terms(cfg, scen) {
  const w = normWeights(cfg);
  return Promise.all(activeFactors(cfg).map(async f => { const L = await layer(layerFor(f.id, scen)); return { id: f.id, q: L.q, lut: lutFor(L, f), w: w[f.id] }; }));
}
function sumTerms(T, wOverride) {
  const n = D.n, out = new Float32Array(n);
  let ws = 0; for (const t of T) ws += (wOverride ? wOverride[t.id] : t.w);
  for (const t of T) {
    const w = (wOverride ? wOverride[t.id] : t.w) / ws, q = t.q, lut = t.lut;
    for (let i = 0; i < n; i++) out[i] += w * lut[q[i]];
  }
  return out;
}

// numpy.percentile (linear) on finite values
export function percentiles(arr, qs) {
  const s = Float32Array.from(arr.filter(Number.isFinite)).sort(), n = s.length;
  return qs.map(q => { const p = q / 100 * (n - 1), lo = Math.floor(p), hi = Math.min(lo + 1, n - 1); return s[lo] + (s[hi] - s[lo]) * (p - lo); });
}
export function classify(idx, br) {
  const n = idx.length, c = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const v = idx[i]; if (v !== v) continue; let k = 1; for (let j = 0; j < 4; j++) if (v >= br[j]) k++; c[i] = k; }
  return c;
}
export const classOf = (v, br) => { if (!Number.isFinite(v)) return 0; let k = 1; for (const b of br) if (v >= b) k++; return k; };

export async function computeObjective(obj, cfg) {
  const t0 = performance.now();
  await ensureLayers(cfg);
  const idx = {}, cls = {};
  for (const s of SCEN) idx[s] = sumTerms(await terms(cfg, s));
  const ref = isReference(obj, cfg);
  const breaks = ref ? D.man.reference.class_breaks[obj] : percentiles(idx.Baseline, [20, 40, 60, 80]);
  for (const s of SCEN) cls[s] = classify(idx[s], breaks);
  return { obj, idx, cls, breaks, reference: ref, breakRule: ref ? 'Reference breaks (500 m baseline quintiles)' : 'Baseline quintiles of this configuration (1 km)', ms: performance.now() - t0, weights: normWeights(cfg) };
}

// ------------------------------------------------------------------ statistics
export function classCounts(cls, sel) {
  const c = [0, 0, 0, 0, 0, 0];
  if (sel) { for (let i = 0; i < cls.length; i++) if (sel[i]) c[cls[i]]++; } else for (let i = 0; i < cls.length; i++) c[cls[i]]++;
  const tot = c[1] + c[2] + c[3] + c[4] + c[5];
  return { counts: c.slice(1), total: tot, shares: c.slice(1).map(v => tot ? 100 * v / tot : 0), high: tot ? 100 * (c[4] + c[5]) / tot : 0, nodata: c[0] };
}
export function countrySel(code) {
  if (!code) return null;
  const s = new Uint8Array(D.n); for (let i = 0; i < D.n; i++) s[i] = D.country[i] === code ? 1 : 0; return s;
}
function rank(a) {
  const o = Array.from(a.keys()).sort((i, j) => a[i] - a[j]), r = new Float64Array(a.length);
  for (let k = 0; k < o.length;) { let e = k; while (e + 1 < o.length && a[o[e + 1]] === a[o[k]]) e++; const v = (k + e) / 2; for (let m = k; m <= e; m++) r[o[m]] = v; k = e + 1; }
  return r;
}
export function pearson(a, b, sel) {
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let i = 0; i < a.length; i++) { if (sel && !sel[i]) continue; const x = a[i], y = b[i]; if (x !== x || y !== y) continue; n++; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
  return (n * sab - sa * sb) / Math.sqrt((n * saa - sa * sa) * (n * sbb - sb * sb));
}
export function spearmanSample(a, b, m = 40000) {
  const step = Math.max(1, Math.floor(a.length / m)), xa = [], xb = [];
  for (let i = 0; i < a.length; i += step) if (Number.isFinite(a[i]) && Number.isFinite(b[i])) { xa.push(a[i]); xb.push(b[i]); }
  return pearson(rank(xa), rank(xb));
}
export function compare(cur, ref, sel) {      // agreement of two results (same objective/scenario)
  let inter = 0, uni = 0, same = 0, n = 0, d = 0;
  for (let i = 0; i < cur.cls.length; i++) {
    if (sel && !sel[i]) continue; const a = cur.cls[i], b = ref.cls[i]; if (!a || !b) continue;
    n++; if (a === b) same++; const ha = a >= 4, hb = b >= 4; if (ha && hb) inter++; if (ha || hb) uni++; d += cur.idx[i] - ref.idx[i];
  }
  return { pearson: pearson(cur.idx, ref.idx, sel), spearman: spearmanSample(cur.idx, ref.idx), jaccardHigh: uni ? inter / uni : 1, classAgreement: n ? 100 * same / n : 0, meanDiff: n ? d / n : 0 };
}

// ------------------------------------------------------------------ dual-objective research environments
export function types(prodCls, degCls) {
  const n = prodCls.length, t = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const p = prodCls[i], d = degCls[i]; if (!p || !d) continue; const hp = p >= 4, hd = d >= 4; t[i] = hp && !hd ? 1 : hp && hd ? 2 : !hp && hd ? 3 : 4; }
  return t;
}
export function typeShares(t, sel) {
  const c = [0, 0, 0, 0, 0]; for (let i = 0; i < t.length; i++) if (!sel || sel[i]) c[t[i]]++;
  const tot = c[1] + c[2] + c[3] + c[4]; return { counts: c.slice(1), shares: c.slice(1).map(v => tot ? 100 * v / tot : 0), total: tot };
}
export const PERSIST = { 1: 'Persistent high', 2: 'Emerging', 3: 'Declining', 4: 'Scenario-dependent', 5: 'Persistently lower' };
export function persistence(res) {
  const b = res.cls.Baseline, m = res.cls['SSP1-2.6'], h = res.cls['SSP5-8.5'], n = b.length, p = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!b[i] || !m[i] || !h[i]) continue; const hb = b[i] >= 4, h1 = m[i] >= 4, h5 = h[i] >= 4;
    p[i] = hb && h1 && h5 ? 1 : !hb && h5 ? 2 : hb && !h5 ? 3 : !hb && !h1 && !h5 ? 5 : 4;
  }
  return p;
}
export function transitions(a, b, sel) {
  const M = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]); let up = 0, down = 0, same = 0, gain = 0, loss = 0, n = 0;
  for (let i = 0; i < a.length; i++) {
    if (sel && !sel[i]) continue; const x = a[i], y = b[i]; if (!x || !y) continue;
    M[x - 1][y - 1]++; n++; if (y > x) up++; else if (y < x) down++; else same++; if (x < 4 && y >= 4) gain++; if (x >= 4 && y < 4) loss++;
  }
  const p = v => n ? 100 * v / n : 0;
  return { M, n, up: p(up), down: p(down), same: p(same), gain: p(gain), loss: p(loss) };
}

// ------------------------------------------------------------------ LTE locations (point values at 500 m)
export function evalLTE(cfgs, results) {
  const out = [];
  for (const r of D.lte.records) {
    const e = { r, idx: {}, cls: {}, type: {} };
    for (const obj of OBJECTIVES) {
      const w = normWeights(cfgs[obj]), act = activeFactors(cfgs[obj]);
      for (const s of SCEN) {
        let v = 0; for (const f of act) { const x = r.v[layerFor(f.id, s)]; v += w[f.id] * mu(x == null ? NaN : x, f); }
        e.idx[obj + s] = v; e.cls[obj + s] = classOf(v, results[obj].breaks);
      }
    }
    for (const s of SCEN) { const p = e.cls['Production' + s], d = e.cls['Degradation' + s]; e.type[s] = p && d ? (p >= 4 && d < 4 ? 1 : p >= 4 ? 2 : d >= 4 ? 3 : 4) : 0; }
    out.push(e);
  }
  return out;
}
export function lteSites(ev, filter = () => true) {        // unique locations with valid values
  const seen = new Set(), s = [];
  for (const e of ev) if (e.type.Baseline && filter(e) && !seen.has(e.r.site_id)) { seen.add(e.r.site_id); s.push(e); }
  return s;
}

// ------------------------------------------------------------------ focused sensitivity: one-at-a-time weights +/-25 %
export async function sensitivityOAT(obj, cfg, onStep = () => {}) {
  const Tb = await terms(cfg, 'Baseline'), T5 = await terms(cfg, 'SSP5-8.5');
  const base = normWeights(cfg);
  const run = (w) => {
    const ib = sumTerms(Tb, w), i5 = sumTerms(T5, w); const thr = percentiles(ib, [60])[0];
    return { ib, i5, thr };
  };
  const R = run(base);
  const hiRef = (a, thr) => { const h = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) h[i] = a[i] >= thr ? 1 : 0; return h; };
  const rb = hiRef(R.ib, R.thr), r5 = hiRef(R.i5, R.thr);
  const jac = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { if (a[k] && b[k]) i++; if (a[k] || b[k]) u++; } return u ? i / u : 1; };
  const share = (h) => { let s = 0; for (let k = 0; k < h.length; k++) s += h[k]; return 100 * s / h.length; };
  const rows = [{ label: 'Current configuration', f: null, k: 1, jb: 1, j5: 1, h5: share(r5) }];
  const ids = Object.keys(base);
  for (const f of ids) for (const k of [0.75, 1.25]) {
    onStep(`${shortLabel(f)} ×${k}`); await new Promise(r => setTimeout(r, 0));
    const w = { ...base, [f]: base[f] * k }; const S = run(w);
    const hb = hiRef(S.ib, S.thr), h5 = hiRef(S.i5, S.thr);
    rows.push({ label: `${shortLabel(f)} ×${k}`, f, k, jb: jac(hb, rb), j5: jac(h5, r5), h5: share(h5) });
  }
  return rows;
}
