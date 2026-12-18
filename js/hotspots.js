// SuitLTE-AI — Research Prioritisation: potential research priority areas ("hotspots") derived from the current MCDA results.
// All values are the actual 1 km MCDA index values (or their percentile ranks); no smoothing, no synthetic patterns.
// LTE buffers are geographical aids in EPSG:3035 metres; they never modify MCDA scores.
import { D } from './data.js';
import * as M from './mcda.js';

export const HS_KINDS = { prod: 'Production hotspots', deg: 'Degradation & restoration hotspots', int: 'Integrated production–degradation hotspots', persist: 'Persistent hotspots across scenarios', emerg: 'Emerging hotspots under future climate' };
export const HS_SHORT = { prod: 'Production', deg: 'Degradation', int: 'Integrated', persist: 'Persistent', emerg: 'Emerging' };
export const HS_FOCUS = { prod: 'Production', deg: 'Degradation', int: 'Integrated' };
export const HS_THR = { cls45: 'Classes 4–5', top5: 'Top 5 %', top10: 'Top 10 %', top20: 'Top 20 %' };
export const BUFFERS = [0, 10, 25, 50];
export const defaults = () => ({ kind: 'prod', focus: 'prod', scen: 'Baseline', thr: 'top10', basis: 'fixed', buffer: 25, lte: 'all' });
const OBJ = { prod: 'Production', deg: 'Degradation' };

// ------------------------------------------------------------------ distributions (cached per index array)
const SORTED = new WeakMap(), RANKS = new WeakMap();
function sorted(a) { let s = SORTED.get(a); if (!s) { s = Float32Array.from(a.filter(Number.isFinite)).sort(); SORTED.set(a, s); } return s; }
export function pct(a, q) { const s = sorted(a), n = s.length, p = q / 100 * (n - 1), lo = Math.floor(p), hi = Math.min(lo + 1, n - 1); return s[lo] + (s[hi] - s[lo]) * (p - lo); }   // = numpy linear
function rankAgainst(a, refArr) {        // empirical percentile (0–100) of each value of a within the distribution of refArr
  let m = RANKS.get(a); if (!m) { m = new WeakMap(); RANKS.set(a, m); }
  let r = m.get(refArr); if (r) return r;
  const s = sorted(refArr), n = s.length; r = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (v !== v) { r[i] = NaN; continue; }
    let lo = 0, hi = n; while (lo < hi) { const md = (lo + hi) >> 1; if (s[md] <= v) lo = md + 1; else hi = md; }
    r[i] = 100 * lo / n;
  }
  m.set(refArr, r); return r;
}

// threshold of one objective for one scenario. Fixed = baseline-derived value applied to every scenario (temporal comparisons);
// scenario = percentile of that scenario's own distribution (ranking within the scenario).
export function threshold(res, obj, scen, thr, basis) {
  const R = res[obj];
  if (thr === 'cls45') return R.breaks[2];                          // lower bound of class 4 (fixed baseline breaks)
  const q = 100 - { top5: 5, top10: 10, top20: 20 }[thr];
  return pct(basis === 'scen' ? R.idx[scen] : R.idx.Baseline, q);
}

// per-scenario measure + mask for a focus (prod | deg | int)
function layerOf(res, focus, scen, thr, basis) {
  if (focus !== 'int') {
    const o = OBJ[focus], v = res[o].idx[scen], t = threshold(res, o, scen, thr, basis), n = v.length, hot = new Uint8Array(n);
    for (let i = 0; i < n; i++) hot[i] = v[i] >= t ? 1 : 0;
    return { val: v, hot, thr: { [o]: t } };
  }
  const p = res.Production.idx[scen], d = res.Degradation.idx[scen];
  const tp = threshold(res, 'Production', scen, thr, basis), td = threshold(res, 'Degradation', scen, thr, basis);
  const refP = basis === 'scen' ? p : res.Production.idx.Baseline, refD = basis === 'scen' ? d : res.Degradation.idx.Baseline;
  const rp = rankAgainst(p, refP), rd = rankAgainst(d, refD), n = p.length, val = new Float32Array(n), hot = new Uint8Array(n);
  for (let i = 0; i < n; i++) { val[i] = rp[i] < rd[i] ? rp[i] : rd[i]; hot[i] = p[i] >= tp && d[i] >= td ? 1 : 0; }   // NaN propagates (NaN < x false -> rd; rd NaN if d NaN)
  for (let i = 0; i < n; i++) if (p[i] !== p[i] || d[i] !== d[i]) val[i] = NaN;
  return { val, hot, thr: { Production: tp, Degradation: td } };
}

// main computation. state = S.hs, res = S.res, sel = optional country selection
export function compute(st, res, sel = null) {
  const t0 = performance.now(), n = D.n;
  const focus = st.kind === 'persist' || st.kind === 'emerg' ? st.focus : st.kind;
  let val, hot, ctx = null, thr, scen = st.scen, basis = st.basis, note;
  if (st.kind === 'persist') {           // hotspot in all three scenarios, fixed baseline thresholds
    basis = 'fixed'; scen = 'all';
    const L = M.SCEN.map(s => layerOf(res, focus, s, st.thr, 'fixed'));
    val = new Float32Array(n); hot = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const a = L[0].val[i], b = L[1].val[i], c = L[2].val[i]; val[i] = Math.min(a, b, c); hot[i] = L[0].hot[i] & L[1].hot[i] & L[2].hot[i]; }
    thr = L[0].thr; note = 'Hotspot under Baseline, SSP1-2.6 and SSP5-8.5 (fixed baseline thresholds). Value = lowest of the three scenarios.';
  } else if (st.kind === 'emerg') {      // hotspot under the future scenario, not at baseline (fixed baseline thresholds)
    basis = 'fixed'; if (scen === 'Baseline') scen = 'SSP5-8.5';
    const B = layerOf(res, focus, 'Baseline', st.thr, 'fixed'), F = layerOf(res, focus, scen, st.thr, 'fixed');
    val = F.val; hot = new Uint8Array(n); ctx = new Uint8Array(n);
    for (let i = 0; i < n; i++) { hot[i] = F.hot[i] && !B.hot[i] ? 1 : 0; ctx[i] = F.hot[i] && B.hot[i] ? 1 : 0; }
    thr = B.thr; note = `Hotspot under ${scen} but not at baseline (fixed baseline thresholds). Cells already hotspots at baseline are shown separately.`;
  } else {
    if (st.thr === 'cls45' || scen === 'Baseline') basis = 'fixed';
    const L = layerOf(res, focus, scen, st.thr, basis); val = L.val; hot = L.hot; thr = L.thr;
    note = basis === 'scen' ? `Scenario-specific ranking: ${HS_THR[st.thr].toLowerCase()} of the ${scen} distribution (not comparable in area across scenarios).` : st.thr === 'cls45' ? 'Fixed class breaks of the baseline (classes 4–5), applied to every scenario.' : `Fixed threshold: ${HS_THR[st.thr].toLowerCase()} of the baseline distribution, applied to ${scen}.`;
  }
  if (focus === 'int') note += ' Integrated = high relevance for BOTH objectives (each above its own threshold); value = joint percentile (lower of the production and degradation percentile ranks).';
  // statistics on the actual cell values (1 cell = 1 km²)
  let area = 0, total = 0, ctxArea = 0; const hv = [];
  for (let i = 0; i < n; i++) { if (sel && !sel[i]) continue; if (val[i] !== val[i]) continue; total++; if (hot[i]) { area++; hv.push(val[i]); } else if (ctx && ctx[i]) ctxArea++; }
  hv.sort((a, b) => a - b);
  const q = (p) => hv.length ? hv[Math.min(hv.length - 1, Math.floor(p * (hv.length - 1)))] : NaN;
  const all = Float32Array.from(val.filter(Number.isFinite)).sort();
  const lo = all[Math.floor(0.005 * (all.length - 1))], hiAll = all[Math.floor(0.995 * (all.length - 1))];
  const hmin = hv.length ? hv[0] : hiAll, hmax = Math.max(q(0.995), hmin + 1e-6);
  const ctry = [];
  const byC = new Map();
  for (let i = 0; i < n; i++) { if (val[i] !== val[i]) continue; const c = D.country[i]; let e = byC.get(c); if (!e) byC.set(c, e = [0, 0]); e[1]++; if (hot[i]) e[0]++; }
  let hotAll = 0; for (const [, e] of byC) hotAll += e[0];
  for (const c of D.man.countries) { const e = byC.get(c.code); if (!e || c.status !== 'modelled') continue; ctry.push({ iso: c.ISO, name: c.NAME, hot: e[0], total: e[1], pct: 100 * e[0] / e[1], share: hotAll ? 100 * e[0] / hotAll : 0 }); }
  ctry.sort((a, b) => b.hot - a.hot);
  const out = { st: { ...st, scen, basis }, focus, val, hot, ctx, thr, note, area, total, ctxArea, pct: total ? 100 * area / total : 0, lo, hmin, hmax, mean: hv.length ? hv.reduce((s, v) => s + v, 0) / hv.length : NaN, median: q(0.5), countries: ctry, ms: 0 };
  out.lte = lteAssoc(out, st.buffer);
  out.ms = performance.now() - t0;
  return out;
}

// ------------------------------------------------------------------ LTE association with hotspot cells (EPSG:3035 distances)
// buffer = 0: the 1 km cell containing the LTE is a hotspot cell; buffer = r km: at least one hotspot cell centre lies within r km.
export function lteAssoc(H, bufferKm) {
  const { width: w, height: h, x0, y0, res } = D.grid, grid = new Uint8Array(w * h);
  for (let i = 0; i < D.n; i++) if (H.hot[i]) grid[D.cellPix[i]] = 1;
  const R = bufferKm * 1000, R2 = R * R, k = Math.ceil(R / res) + 1, per = new Map();
  for (const r of D.lte.records) {
    const fc = (r.x - x0) / res, fr = (y0 - r.y) / res, c0 = Math.floor(fc), r0 = Math.floor(fr);
    const inCell = r0 >= 0 && c0 >= 0 && r0 < h && c0 < w && grid[r0 * w + c0] === 1;
    let near = Infinity, cnt = 0;
    if (R > 0) for (let rr = Math.max(0, r0 - k); rr <= Math.min(h - 1, r0 + k); rr++) {
      const dy = y0 - (rr + 0.5) * res - r.y;
      for (let cc = Math.max(0, c0 - k); cc <= Math.min(w - 1, c0 + k); cc++) {
        if (!grid[rr * w + cc]) continue; const dx = x0 + (cc + 0.5) * res - r.x, d2 = dx * dx + dy * dy;
        if (d2 <= R2) { cnt++; if (d2 < near) near = d2; }
      }
    }
    per.set(r.id, { inCell, within: R > 0 ? cnt > 0 : inCell, hotKm2: cnt, nearKm: Number.isFinite(near) ? Math.sqrt(near) / 1000 : null, area: Math.PI * bufferKm * bufferKm });
  }
  return { bufferKm, per };
}
export function lteCounts(H, filter = () => true) {
  const recs = D.lte.records.filter(filter), uniq = (a) => new Set(a.map(r => r.site_id)).size;
  const inC = recs.filter(r => H.lte.per.get(r.id).inCell), wi = recs.filter(r => H.lte.per.get(r.id).within);
  return { records: recs.length, sites: uniq(recs), cellRecords: inC.length, cellSites: uniq(inC), bufRecords: wi.length, bufSites: uniq(wi) };
}
