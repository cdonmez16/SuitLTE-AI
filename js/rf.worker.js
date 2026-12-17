// SuitLTE-AI — Random Forest regression in a Web Worker (original implementation).
// CART regression trees on quantile-binned predictors (<= 64 bins), bootstrap samples, random feature subsets
// (max_features), minimum leaf size, impurity (SSE-decrease) importance. Genuine training: no precomputed results.
'use strict';
let FEAT = null;    // { [scen]: [{q, scale, offset, nodata}] } predictors for every domain cell
let MODEL = null;   // trained forest
let BIN = null;

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const val = (F, i) => { const q = F.q[i]; return q === F.nodata ? NaN : q * F.scale + F.offset; };

function makeBins(X, nb) {     // X: array of Float64Array (features), returns edges per feature
  return X.map(col => {
    const s = Float64Array.from(col).sort(), e = [];
    for (let j = 1; j < nb; j++) { const v = s[Math.floor(j / nb * (s.length - 1))]; if (!e.length || v > e[e.length - 1]) e.push(v); }
    if (e.length && e[e.length - 1] >= s[s.length - 1]) e.pop();
    return Float64Array.from(e);
  });
}
function binOf(edges, x) { let lo = 0, hi = edges.length; while (lo < hi) { const m = (lo + hi) >> 1; if (x <= edges[m]) hi = m; else lo = m + 1; } return lo; }

function buildTree(B, y, rows, p, imp) {
  const { minLeaf, maxDepth, mtry, rand, edges } = p, nf = B.length;
  const feat = [], thr = [], left = [], right = [], value = [];
  const order = Int32Array.from(rows);
  const stack = [[0, order.length, 0, -1, 0]];   // start, end, depth, parent, side
  const cnt = new Float64Array(66), sum = new Float64Array(66), fIdx = Array.from({ length: nf }, (_, i) => i);
  while (stack.length) {
    const [s, e, depth, parent, side] = stack.pop();
    const id = feat.length; let S = 0; for (let k = s; k < e; k++) S += y[order[k]];
    const n = e - s; feat.push(-1); thr.push(0); left.push(-1); right.push(-1); value.push(S / n);
    if (parent >= 0) (side ? right : left)[parent] = id;
    if (n < 2 * minLeaf || depth >= maxDepth) continue;
    for (let i = 0; i < mtry; i++) { const j = i + Math.floor(rand() * (nf - i)); const t = fIdx[i]; fIdx[i] = fIdx[j]; fIdx[j] = t; }
    let bestGain = 1e-12, bf = -1, bb = -1; const base = S * S / n;
    for (let m = 0; m < mtry; m++) {
      const f = fIdx[m], col = B[f], nb = edges[f].length + 1; cnt.fill(0, 0, nb); sum.fill(0, 0, nb);
      for (let k = s; k < e; k++) { const r = order[k], b = col[r]; cnt[b]++; sum[b] += y[r]; }
      let nl = 0, sl = 0;
      for (let b = 0; b < nb - 1; b++) {
        nl += cnt[b]; sl += sum[b]; const nr = n - nl;
        if (nl < minLeaf) continue; if (nr < minLeaf) break;
        const g = sl * sl / nl + (S - sl) * (S - sl) / nr - base;
        if (g > bestGain) { bestGain = g; bf = f; bb = b; }
      }
    }
    if (bf < 0) continue;
    const col = B[bf]; let i = s, j = e - 1;
    while (i <= j) { if (col[order[i]] <= bb) i++; else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; } }
    feat[id] = bf; thr[id] = edges[bf][bb]; imp[bf] += bestGain;
    stack.push([i, e, depth + 1, id, 1], [s, i, depth + 1, id, 0]);
  }
  return { feat: Int16Array.from(feat), thr: Float64Array.from(thr), left: Int32Array.from(left), right: Int32Array.from(right), value: Float64Array.from(value) };
}
function flatten(forest, range) {
  let N = 0; for (const t of forest) N += t.feat.length;
  const F = { feat: new Int16Array(N), thr: new Float64Array(N), left: new Int32Array(N), right: new Int32Array(N), value: new Float64Array(N), roots: new Int32Array(forest.length), range };
  let o = 0;
  forest.forEach((t, k) => { F.roots[k] = o; const n = t.feat.length; F.feat.set(t.feat, o); F.thr.set(t.thr, o); F.value.set(t.value, o);
    for (let j = 0; j < n; j++) { F.left[o + j] = t.left[j] + o; F.right[o + j] = t.right[j] + o; } o += n; });
  return F;
}
function predictFlat(F, x) {
  const feat = F.feat, thr = F.thr, L = F.left, R = F.right, V = F.value, roots = F.roots; let s = 0;
  for (let k = 0; k < roots.length; k++) { let n = roots[k], f = feat[n]; while (f >= 0) { const v = x[f]; n = (v <= thr[n] || v !== v) ? L[n] : R[n]; f = feat[n]; } s += V[n]; }
  return s / roots.length;
}
function predictOne(forest, x) {
  let s = 0;
  for (const t of forest) { let n = 0; while (t.feat[n] >= 0) { const v = x[t.feat[n]]; n = (v <= t.thr[n] || v !== v) ? t.left[n] : t.right[n]; } s += t.value[n]; }
  return s / forest.length;
}
function fitForest(X, B, y, rows, P, edges, seed, onTree) {
  const rand = rng(seed), forest = [], imp = new Float64Array(X.length), n = rows.length;
  const mtry = Math.max(1, Math.round(P.maxFeatures * X.length));
  for (let t = 0; t < P.trees; t++) {
    const boot = new Int32Array(n); for (let k = 0; k < n; k++) boot[k] = rows[Math.floor(rand() * n)];
    forest.push(buildTree(B, y, boot, { minLeaf: P.minLeaf, maxDepth: P.maxDepth, mtry, rand, edges }, imp));
    onTree && onTree(t);
  }
  return { forest, imp };
}
function groupKFold(groups, k) {   // as sklearn GroupKFold: largest groups first, to the lightest fold
  const size = new Map(); for (const g of groups) size.set(g, (size.get(g) || 0) + 1);
  const load = new Array(k).fill(0), foldOf = new Map();
  for (const [g, s] of [...size.entries()].sort((a, b) => b[1] - a[1])) { let f = 0; for (let j = 1; j < k; j++) if (load[j] < load[f]) f = j; foldOf.set(g, f); load[f] += s; }
  return Int32Array.from(groups, g => foldOf.get(g));
}
const metrics = (y, p) => { let n = 0, m = 0; for (let i = 0; i < y.length; i++) if (p[i] === p[i]) { m += y[i]; n++; } m /= n; let ss = 0, sr = 0, ae = 0; for (let i = 0; i < y.length; i++) if (p[i] === p[i]) { ss += (y[i] - m) ** 2; sr += (y[i] - p[i]) ** 2; ae += Math.abs(y[i] - p[i]); } return { r2: 1 - sr / ss, mae: ae / n, rmse: Math.sqrt(sr / n), n }; };

onmessage = (ev) => {
  const m = ev.data;
  try {
    if (m.cmd === 'init') { FEAT = m.feat; MODEL = null; postMessage({ cmd: 'ready' }); return; }
    if (m.cmd === 'train') {
      const t0 = performance.now(), P = m.params, cells = m.cells, y = Float64Array.from(m.y), nf = FEAT.Baseline.length;
      const X = FEAT.Baseline.map(F => Float64Array.from(cells, i => val(F, i)));
      const edges = makeBins(X, P.bins); BIN = edges;
      const B = X.map((col, f) => Uint8Array.from(col, v => binOf(edges[f], v)));
      const folds = groupKFold(m.blocks, P.folds), oof = new Float64Array(cells.length).fill(NaN);
      const total = P.trees * (P.folds + 1); let done = 0; const tick = () => { if (++done % 5 === 0) postMessage({ cmd: 'progress', p: done / total, stage: 'training' }); };
      for (let f = 0; f < P.folds; f++) {
        const tr = [], te = []; for (let i = 0; i < cells.length; i++) (folds[i] === f ? te : tr).push(i);
        const { forest } = fitForest(X, B, y, tr, P, edges, P.seed + f, tick);
        const x = new Float64Array(nf); for (const i of te) { for (let j = 0; j < nf; j++) x[j] = X[j][i]; oof[i] = predictOne(forest, x); }
      }
      const all = Array.from({ length: cells.length }, (_, i) => i);
      const { forest, imp } = fitForest(X, B, y, all, P, edges, P.seed + 99, tick);
      const lo = [], hi = []; for (const col of X) { const s = Float64Array.from(col).sort(); lo.push(s[Math.floor(0.005 * (s.length - 1))]); hi.push(s[Math.floor(0.995 * (s.length - 1))]); }
      MODEL = flatten(forest, { lo, hi });
      const isum = imp.reduce((a, b) => a + b, 0);
      let nodes = 0; for (const t of forest) nodes += t.feat.length;
      postMessage({ cmd: 'trained', cv: metrics(y, oof), oof: Float32Array.from(oof), importance: Array.from(imp, v => v / isum), folds: Array.from(folds), nodes, seconds: (performance.now() - t0) / 1000, forest: MODEL });
      return;
    }
    if (m.cmd === 'forest') { MODEL = m.forest; postMessage({ cmd: 'ready' }); return; }
    if (m.cmd === 'predict') {
      const F = FEAT[m.scen], n = F[0].q.length, nf = F.length, out = new Float32Array(n), novel = new Uint8Array(n), x = new Float64Array(nf);
      const { lo, hi } = MODEL.range;
      for (let i = 0; i < n; i++) {
        let nov = 0; for (let j = 0; j < nf; j++) { const v = val(F[j], i); x[j] = v; if (v < lo[j] || v > hi[j]) nov = 1; }
        out[i] = predictFlat(MODEL, x); novel[i] = nov;
        if (i % 100000 === 0) postMessage({ cmd: 'progress', p: i / n, stage: 'predicting ' + m.scen });
      }
      postMessage({ cmd: 'predicted', scen: m.scen, pred: out, novel }, [out.buffer, novel.buffer]);
    }
  } catch (err) { postMessage({ cmd: 'error', message: String(err && err.stack || err) }); }
};
