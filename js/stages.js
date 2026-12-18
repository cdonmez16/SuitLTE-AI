// SuitLTE-AI — the five analytical stages (context-sensitive panel)
import { D, layer, countryInfo } from './data.js';
import * as M from './mcda.js';
import * as A from './app.js';
import { S } from './app.js';
import { stacked, grouped, hbars, matrix, density, fmt, km2, esc, legendRow } from './charts.js';
import { CLASS_COLORS, TYPE_COLORS, PERSIST_COLORS, RAMPS } from './colors.js';
import * as HS from './hotspots.js';
import { infoButton } from './info.js';

export const STAGES = [
  { n: 1, name: 'Environmental Data', sub: 'Explore original factors & LTEs' },
  { n: 2, name: 'Expert Knowledge', sub: 'Weights & membership functions' },
  { n: 3, name: 'Spatial Modelling', sub: 'Dynamic GIS–MCDA' },
  { n: 4, name: 'Machine Learning', sub: 'Random Forest surrogate' },
  { n: 5, name: 'Research Intelligence', sub: 'Scenarios, types & LTEs' },
  { n: 6, name: 'Research Prioritisation', sub: 'LTE hotspot heatmaps' },
];
const body = () => document.getElementById('panelBody');
const g = (t) => `<div class="guide">${t}</div>`;
const pill = (on, attrs, label, dis = false) => `<button class="pill${on ? ' on' : ''}" ${attrs}${dis ? ' disabled' : ''}>${label}</button>`;
let dragging = false, pending = false;

export function ribbon() {
  const o = S.objective, ref = A.isRef(o);
  document.getElementById('ribbon').innerHTML = STAGES.map(s => {
    let st = '';
    if (s.n === 1 && S.visited.has(1)) st = 'done';
    if (s.n === 2 && S.visited.has(2)) st = 'done';
    if (s.n === 3 && S.res[o] && S.visited.has(3)) st = S.computing ? 'stale' : 'done';
    if (s.n === 4 && S.rf[o]) st = A.rfStale(o) ? 'stale' : 'done';
    if (s.n === 5 && S.visited.has(5)) st = 'done';
    if (s.n === 6 && S.visited.has(6)) st = S.computing ? 'stale' : 'done';
    const sub = s.n === 2 ? (ref ? 'Reference configuration' : 'Custom configuration') : s.n === 4 && S.rf[o] ? (A.rfStale(o) ? 'Retrain: MCDA changed' : `RF trained · CV R² ${fmt(S.rf[o].cv.r2, 3)}`) : s.sub;
    return `<button class="stg ${S.stage === s.n ? 'on' : ''} ${st}" data-stage="${s.n}"><span class="n">${s.n}</span><span class="t"><b>${s.name}</b><span>${sub}</span></span><span class="dot"></span></button>`;
  }).join('');
  const chip = document.getElementById('cfgChip');
  const refAll = A.isRef('Production') && A.isRef('Degradation');
  chip.textContent = refAll ? 'Reference model' : `Custom model · ${o}`; chip.classList.toggle('custom', !refAll);
  document.getElementById('stCfg').textContent = `${o} · ${A.presetName(S.cfg[o].preset)}`;
}

export function render(force = false) {
  ribbon();
  if (dragging && !force) { pending = true; return; }
  const st = STAGES[S.stage - 1];
  document.getElementById('phNum').textContent = st.n; document.getElementById('phTitle').textContent = st.name;
  const el = body(), top = el.scrollTop;
  el.innerHTML = [null, stage1, stage2, stage3, stage4, stage5, stage6][S.stage]();
  el.scrollTop = top;
  bind[S.stage]?.(el);
}
document.addEventListener('pointerup', () => { if (dragging) { dragging = false; if (pending) { pending = false; render(true); } } });

// ------------------------------------------------------------------ helpers
function countrySelect() {
  const cs = D.man.countries.filter(c => c.status === 'modelled').sort((a, b) => a.NAME.localeCompare(b.NAME));
  return `<div class="row"><label>Region</label><select class="grow" data-act="country"><option value="">Europe — all 25 modelled countries</option>${cs.map(c => `<option value="${c.ISO}" ${S.country === c.code ? 'selected' : ''}>${esc(c.NAME)}</option>`).join('')}</select></div>`;
}
function scenPills(attr = 'scen', list = M.SCEN, cur = S.scenario) { return `<div class="pills">${list.map(s => pill(cur === s, `data-${attr}="${s}"`, s)).join('')}</div>`; }
const isActive = (fid) => M.activeFactors(S.cfg[S.objective]).some(f => f.id === fid || M.layerFor(f.id, 'Baseline') === fid || M.layerFor(f.id, 'SSP1-2.6') === fid || M.layerFor(f.id, 'SSP5-8.5') === fid);

// ------------------------------------------------------------------ 1 Environmental data
function stage1() {
  const sel = S.mode.kind === 'layer' ? S.mode.id : null, o = S.objective;
  const groups = {}; for (const L of D.man.layers) (groups[L.group] ||= []).push(L);
  const sites = new Set(D.lte.records.map(r => r.site_id)).size;
  let h = `<div class="sec">${g('Explore the original environmental rasters of the Layer Package on the agricultural domain. Choose the research objective in the header; criteria used by the current model are marked <span class="badge m">in model</span>. Click a map cell to inspect all values.')}
    <div class="row"><label>Objective</label><div class="pills">${M.OBJECTIVES.map(x => pill(o === x, `data-obj="${x}"`, x)).join('')}</div></div>${countrySelect()}
    <div class="meta">Criteria: ${M.activeFactors(S.cfg[o]).map(f => M.shortLabel(f.id)).join(' · ')}</div></div>`;
  h += `<div class="sec"><h3>Environmental layers <span class="r muted">${D.man.layers.filter(L => L.role !== 'historical').length} environmental + ${D.man.layers.filter(L => L.role === 'historical').length} historical</span></h3>`;
  for (const [gname, Ls] of Object.entries(groups)) {
    h += `<div class="grp">${gname}</div>`;
    for (const L of Ls) {
      const inm = isActive(L.id), cand = M.candidateExtras(o).includes(L.id);
      const badge = inm ? '<span class="badge m">in model</span>' : L.role === 'historical' ? '<span class="badge h">historical</span>' : L.role === 'descriptive' ? '<span class="badge">descriptive</span>' : '';
      const chk = cand ? `<input type="checkbox" title="Use as an additional criterion of the ${o} model" data-pred="${L.id}" ${inm ? 'checked' : ''}>` : '<span style="width:13px"></span>';
      h += `<div class="lyr ${sel === L.id ? 'on' : ''}" data-layer="${L.id}">${chk}<span class="nm" title="${esc(L.label)}">${esc(L.label)}</span>${badge}${infoButton(L.id)}</div>`;
    }
  }
  h += `<div class="note">Checkbox = add the layer as an additional criterion (default linear membership between the 1st and 99th percentile; edit it in Stage 2).</div></div>`;
  if (sel) {
    const L = D.meta.get(sel), s = L.stats, hh = L.hist, mx = Math.max(...hh.counts);
    const bars = hh.counts.map((c, k) => `<rect x="${k * 350 / hh.counts.length}" y="${60 - 58 * c / mx}" width="${350 / hh.counts.length - .6}" height="${58 * c / mx}" fill="#94B9CF"/>`).join('');
    h += `<div class="sec"><h3>Layer metadata</h3><div style="font-weight:600;color:var(--navy)">${esc(L.label)}</div>
      <svg class="ch" viewBox="0 0 350 74">${bars}<text x="0" y="72">${fmt(hh.lo, 1)}</text><text x="350" y="72" text-anchor="end">${fmt(hh.hi, 1)} ${esc(L.unit)}</text></svg>
      <dl class="kv"><dt>Unit</dt><dd>${esc(L.unit)}</dd><dt>Min · median · max</dt><dd>${fmt(s.min, 2)} · ${fmt(s.p50, 2)} · ${fmt(s.max, 2)}</dd><dt>1st–99th percentile</dt><dd>${fmt(s.p01, 2)} – ${fmt(s.p99, 2)}</dd><dt>Valid cells</dt><dd>${fmt(L.valid_cells, 0)} km²</dd><dt>Storage</dt><dd>${L.encoding === 'u8' ? 'exact (8-bit)' : `16-bit, max error ${L.max_quantisation_error.toPrecision(2)}`}</dd></dl>
      <div id="ctyStats" class="meta"></div>
      <p class="meta" style="margin:6px 0 2px"><b>Source.</b> ${esc(L.source)} ${infoButton(L.id, 'Dataset reference')}</p><div class="warnbox">Public redistribution permission: <b>unconfirmed</b> — see Data &amp; credits.</div></div>`;
  }
  h += `<div class="sec"><h3>Long-term field experiments</h3><div class="meta">${D.lte.records.length} records at ${sites} locations (BonaRes LTE overview map, as supplied). ${M.lteSites(S.lte || []).length} locations have valid values for all criteria.</div>
    <div class="btns" style="margin-top:6px"><button class="btn sm" data-act="ltetoggle">${A.map.showLTE ? 'Hide' : 'Show'} LTE locations</button></div></div>`;
  return h;
}
async function countryStats(el) {
  const box = el.querySelector('#ctyStats'); if (!box || !S.country || S.mode.kind !== 'layer') return;
  const L = await layer(S.mode.id); let n = 0, s = 0; const v = [];
  for (let i = 0; i < D.n; i++) if (D.country[i] === S.country) { const x = L.value(i); if (x === x) { n++; s += x; if (n % 7 === 0) v.push(x); } }
  v.sort((a, b) => a - b);
  box.innerHTML = `<b>${esc(countryInfo(S.country).NAME)}</b>: mean ${fmt(s / n, 2)}, median ≈ ${fmt(v[v.length >> 1], 2)} (${fmt(n, 0)} km²)`;
}

// ------------------------------------------------------------------ 2 Expert knowledge
function stage2() {
  const o = S.objective, cfg = S.cfg[o], W = M.normWeights(cfg), presets = Object.keys(D.man.weights.configurations[o]);
  const sf = cfg.factors.find(f => f.id === S.selFactor[o] && f.on) || M.activeFactors(cfg)[0]; S.selFactor[o] = sf.id;
  let h = `<div class="sec">${g('Weights express the relative importance of each criterion and are normalised to 100 %. Equal weights are the reference configuration; the expert configurations come from the supplied expert pairwise comparisons. Every change recalculates the MCDA for all scenarios.')}
    <div class="row"><label>Objective</label><div class="pills">${M.OBJECTIVES.map(x => pill(o === x, `data-obj="${x}"`, x)).join('')}</div></div>
    <h3 style="margin-top:8px">Weight configuration</h3><div class="pills">${presets.map(p => pill(cfg.preset === p, `data-preset="${p}"`, A.presetName(p))).join('')}${cfg.preset === 'custom' ? pill(true, '', 'Custom') : ''}</div>
    ${cfg.preset.startsWith('ahp') ? `<div class="note">${esc(D.man.weights.note)}</div>` : ''}
    ${o === 'Degradation' ? '<div class="note">The recovered expert vector contains no salinisation/compaction weights, so it is offered for production only.</div>' : ''}</div>`;
  h += participatory(o);
  h += `<div class="sec"><h3>Criteria and weights <span class="r muted">normalised</span></h3>`;
  for (const f of cfg.factors.filter(f => f.core || f.on)) {
    const on = f.on && f.w > 0;
    h += `<div class="wt ${on ? '' : 'off'}"><input type="checkbox" data-on="${f.id}" ${f.on ? 'checked' : ''} title="Include criterion"><span class="nm ${sf.id === f.id ? 'sel' : ''}" data-sel="${f.id}">${esc(M.shortLabel(f.id))}${f.core ? '' : ' <span class="badge">added</span>'}</span><span class="pc" data-pc="${f.id}">${on ? fmt(100 * W[f.id], 1) + ' %' : '—'}</span>
      <input type="range" min="0" max="100" step="1" value="${Math.round(f.w / Math.max(...cfg.factors.filter(x => x.on).map(x => x.w)) * 50)}" data-w="${f.id}" ${f.on ? '' : 'disabled'}></div>`;
  }
  const extra = cfg.factors.filter(f => !f.core && !f.on);
  h += `<div class="row"><select class="grow" data-act="addf"><option value="">+ Add an original factor as criterion…</option>${extra.map(f => `<option value="${f.id}">${esc(M.factorLabel(f.id))}</option>`).join('')}</select></div></div>`;
  h += `<div class="sec"><h3>Membership function · ${esc(M.shortLabel(sf.id))} <span class="r muted">${esc(M.unitOf(sf.id))}</span></h3>${g('Drag the handles to change how raw values are transformed to suitability (0–1). Parameters are fixed across scenarios, as in the harmonised methodology.')}
    <div id="curve"></div>
    <div class="note">${sf.shape === 'trap' ? 'Trapezoid: 0 below a, rising to 1 at b, optimum b–c, falling to 0 at d.' : sf.shape === 'native' ? 'Native 0–1 index used as supplied.' : `${sf.shape === 'inc' ? 'Increasing' : 'Decreasing'} linear function between a and d.`}${sf.id === 'T' || sf.id === 'P' ? ' Histogram: baseline (corrected) values.' : ''}</div>
    <details><summary>Advanced parameters</summary>
      <div class="row"><label>Shape</label><select data-shape="${sf.id}">${['trap', 'inc', 'dec', 'native'].map(s => `<option value="${s}" ${sf.shape === s ? 'selected' : ''}>${{ trap: 'Trapezoid (optimum)', inc: 'Linear increasing', dec: 'Linear decreasing', native: 'Native 0–1 index' }[s]}</option>`).join('')}</select></div>
      <div class="row">${['a', 'b', 'c', 'd'].filter(k => sf.shape === 'trap' || k === 'a' || k === 'd').map(k => `<label>${k}</label><input class="num" type="number" step="any" data-par="${k}" value="${+(+sf[k]).toPrecision(6)}">`).join('')}</div>
      <div class="btns"><button class="btn sm" data-act="resetf">Reset this criterion</button></div></details></div>`;
  h += `<div class="sec"><div class="btns"><button class="btn" data-act="reset">Restore reference model</button><button class="btn" data-act="save">Save configuration</button><button class="btn pri" data-goto="3">Continue to Spatial Modelling →</button></div>
    <div class="note">${S.computing ? 'Recalculating…' : `Last calculation: ${fmt(S.res[o]?.ms, 0)} ms for ${fmt(D.n, 0)} cells × 3 scenarios.`}</div></div>`;
  return h;
}
// ------------------------------------------------------------------ participatory expert review (illustrative stakeholder profiles)
const SH_ICON = {   // original line icons, 18 px
  farmers: '<path d="M9 16V6.5M9 9.5c-2.4 0-3.6-1.4-3.8-3.4 2.2 0 3.6 1.1 3.8 3.4zm0 0c2.4 0 3.6-1.4 3.8-3.4-2.2 0-3.6 1.1-3.8 3.4zM9 13c-2.4 0-3.6-1.4-3.8-3.4 2.2 0 3.6 1.1 3.8 3.4zm0 0c2.4 0 3.6-1.4 3.8-3.4-2.2 0-3.6 1.1-3.8 3.4zM9 6.5c-.9-1-.9-2.6 0-4 .9 1.4.9 3 0 4z"/>',
  lte_holders: '<rect x="2.5" y="3" width="13" height="12" rx="1.5"/><path d="M6.8 3v12M11.2 3v12M2.5 9h13"/><circle cx="13.4" cy="5.2" r=".9" fill="currentColor" stroke="none"/>',
  soil_scientists: '<path d="M2.5 5.5h13M2.5 9h13M2.5 12.5h13"/><path d="M5 5.5v-2.5M9 5.5V2M13 5.5v-2" /><circle cx="6" cy="7.3" r=".7" fill="currentColor" stroke="none"/><circle cx="11.5" cy="10.8" r=".7" fill="currentColor" stroke="none"/><circle cx="8" cy="14.4" r=".7" fill="currentColor" stroke="none"/>',
  climate_experts: '<path d="M6 11.2V3.8a1.5 1.5 0 0 1 3 0v7.4a2.8 2.8 0 1 1-3 0z"/><path d="M7.5 7v5.5"/><path d="M11.5 6.5c.4-1.6 2.8-1.9 3.5-.2 1.4.2 1.6 2.3.2 2.7h-3.9"/>',
};
const shIcon = (id) => `<svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SH_ICON[id] || ''}</svg>`;
function participatory(o) {
  if (!D.sh || !S.profiles) return '';
  const cfg = S.cfg[o], g = S.shSel[o], active = cfg.preset.startsWith('sh_') ? cfg.preset.slice(3) : null;
  let h = `<div class="sec sh"><h3>Participatory expert review <span class="r"><span class="badge w" title="${esc(D.sh.status)}">illustrative profiles</span></span></h3>
    <div class="shg">${D.sh.groups.map(x => `<button class="shb${g === x.id ? ' on' : ''}${active === x.id ? ' act' : ''}" data-sh="${x.id}" title="${esc(x.label)} — illustrative workshop profile">${shIcon(x.id)}<span>${esc(x.label)}</span></button>`).join('')}</div>`;
  if (!g) return h + `<div class="note">Select a stakeholder group to review its relative-importance profile (1–10).</div></div>`;
  const P = S.profiles[o][g], core = cfg.factors.filter(f => f.core), extra = cfg.factors.filter(f => !f.core && f.on);
  const vals = [...core.map(f => P[f.id] ?? 0), ...extra.map(f => P['+' + f.id] ?? 0)], sum = vals.reduce((a, b) => a + b, 0);
  const row = (f, v, isCore) => `<div class="shr"><span class="nm">${esc(M.shortLabel(f.id))}${isCore ? '' : ' <span class="badge">user-defined</span>'}</span><input type="range" min="${isCore ? 1 : 0}" max="10" step="1" value="${v}" data-shv="${f.id}" data-core="${isCore ? 1 : 0}"><b data-shn="${f.id}">${v || '–'}</b><span class="pc" data-shp="${f.id}">${sum && v ? fmt(100 * v / sum, 1) + ' %' : 'held out'}</span></div>`;
  h += `<div class="note" style="margin:6px 0 2px"><b>${esc(A.shLabel(g))}</b> · ${active === g ? '<span style="color:var(--ok)">applied to the MCDA</span>' : 'not applied'}${A.profileModified(o, g) ? ' · <span style="color:var(--warn)">customised</span>' : ''}</div>
    ${core.map(f => row(f, P[f.id] ?? 0, true)).join('')}${extra.map(f => row(f, P['+' + f.id] ?? 0, false)).join('')}
    ${extra.length ? '<div class="note">Added criteria have no stakeholder preference: set an explicit weight (0 = not set, held out of this configuration).</div>' : ''}
    <div class="btns" style="margin-top:6px">${active === g ? '' : `<button class="btn sm pri" data-shact="apply">Apply to MCDA</button>`}<button class="btn sm" data-shact="save" title="Save customised profiles in this browser">Save</button><button class="btn sm" data-shact="export">Export profiles</button><button class="btn sm" data-shact="import">Import</button>${A.profileModified(o, g) ? '<button class="btn sm" data-shact="reset">Reset profile</button>' : ''}</div>
    <div class="note">${esc(D.sh.status)} Weights are normalised automatically; reference, expert and AHP configurations above are unchanged.</div></div>`;
  return h;
}
function curveEditor(el) {
  const o = S.objective, f = S.cfg[o].factors.find(x => x.id === S.selFactor[o]); if (!f) return;
  const lid = M.layerFor(f.id, 'Baseline'), Lm = D.meta.get(lid), hh = Lm.hist;
  let lo = Math.min(hh.lo, f.a), hi = Math.max(hh.hi, f.d); const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const Wd = 350, Ht = 150, pl = 6, pr = 6, pt = 10, pb = 22, X = (v) => pl + (v - lo) / (hi - lo) * (Wd - pl - pr), Y = (m) => pt + (1 - m) * (Ht - pt - pb), inv = (x) => lo + (x - pl) / (Wd - pl - pr) * (hi - lo);
  const draw = () => {
    const mx = Math.max(...hh.counts), bw = (hh.hi - hh.lo) / hh.counts.length;
    let s = `<svg class="ch" viewBox="0 0 ${Wd} ${Ht}" id="cv">`;
    hh.counts.forEach((c, k) => { const x0 = X(hh.lo + k * bw), x1 = X(hh.lo + (k + 1) * bw); s += `<rect x="${x0}" y="${Y(0) - (Ht - pt - pb) * 0.85 * c / mx}" width="${Math.max(0.5, x1 - x0 - .5)}" height="${(Ht - pt - pb) * 0.85 * c / mx}" fill="#DCE7EF"/>`; });
    let path = ''; for (let k = 0; k <= 200; k++) { const v = lo + k / 200 * (hi - lo); path += (k ? 'L' : 'M') + X(v).toFixed(1) + ',' + Y(M.mu(v, f)).toFixed(1); }
    s += `<line x1="${pl}" x2="${Wd - pr}" y1="${Y(0)}" y2="${Y(0)}" stroke="#C9D4DD"/><line x1="${pl}" x2="${Wd - pr}" y1="${Y(1)}" y2="${Y(1)}" stroke="#EEF2F5" stroke-dasharray="3 3"/>`;
    s += `<path d="${path}" fill="none" stroke="#243F52" stroke-width="2.2"/>`;
    const keys = f.shape === 'trap' ? ['a', 'b', 'c', 'd'] : f.shape === 'native' ? [] : ['a', 'd'];
    for (const k of keys) { const m = f.shape === 'trap' ? (k === 'a' || k === 'd' ? 0 : 1) : (k === 'a') === (f.shape === 'inc') ? 0 : 1; s += `<g class="curve-h" data-h="${k}"><line x1="${X(f[k])}" x2="${X(f[k])}" y1="${pt}" y2="${Y(0)}" stroke="#65917A" stroke-dasharray="2 3"/><circle cx="${X(f[k])}" cy="${Y(m)}" r="6" fill="#65917A" stroke="#fff" stroke-width="2"/><text x="${X(f[k])}" y="${Ht - 8}" text-anchor="middle" style="fill:#3F6E55;font-weight:600">${k}=${fmt(f[k], Math.abs(f[k]) < 10 ? 2 : 0)}</text></g>`; }
    el.querySelector('#curve').innerHTML = s + '</svg>';
    el.querySelectorAll('[data-h]').forEach(hd => hd.addEventListener('pointerdown', (e) => {
      dragging = true; const k = hd.dataset.h, svg = el.querySelector('#cv'); e.preventDefault();
      const move = (ev) => { const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * Wd; let v = inv(x); const ord = ['a', 'b', 'c', 'd'].filter(q => q in f && f[q] != null && (f.shape === 'trap' || q === 'a' || q === 'd')); const i = ord.indexOf(k); if (i > 0) v = Math.max(v, f[ord[i - 1]]); if (i < ord.length - 1) v = Math.min(v, f[ord[i + 1]]); f[k] = v; draw(); };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); A.configChanged(o, `membership of ${M.shortLabel(f.id)}`); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }));
  };
  draw();
}

// ------------------------------------------------------------------ 3 Spatial modelling
function stage3() {
  const o = S.objective, R = S.res[o], ref = S.ref[o], sel = A.countrySel(), sc = S.scenario, mk = S.mode.kind;
  if (!R) return '<div class="sec">Calculating…</div>';
  const rows = M.SCEN.map(s => { const c = M.classCounts(R.cls[s], sel); return { label: s, parts: c.shares.map((v, k) => ({ v, color: CLASS_COLORS[o][k], title: `Class ${k + 1}`, ink: k < 2 ? '#1E2B35' : '#fff' })), c }; });
  const cur = rows.find(r => r.label === sc).c;
  let h = `<div class="sec">${g('The map shows the genuine fuzzy-MCDA result of your configuration, recalculated for all 1.62 million cells whenever a weight or membership function changes. High relevance = classes 4–5 (baseline top 40 %).')}
    <div class="row"><label>Objective</label><div class="pills">${M.OBJECTIVES.map(x => pill(o === x, `data-obj="${x}"`, x)).join('')}</div></div>
    <div class="row"><label>Scenario</label>${scenPills()}</div>
    <div class="row"><label>Display</label><div class="pills">${pill(mk === 'class', 'data-view="class"', 'Classes')}${pill(mk === 'index', 'data-view="index"', 'Index')}${pill(mk === 'change', 'data-view="change"', 'Change', sc === 'Baseline')}${pill(mk === 'diffref', 'data-view="diffref"', 'Δ Reference', R.reference)}</div></div>
    ${countrySelect()}
    <div class="btns" style="margin-top:6px"><button class="btn pri" data-act="calc">${S.computing ? 'Calculating…' : 'Calculate my MCDA model'}</button><span class="note" style="margin:0;align-self:center">${R.reference ? 'Reference configuration' : 'Custom configuration'} · ${fmt(R.ms, 0)} ms</span></div></div>`;
  h += `<div class="sec"><h3>Relevance classes <span class="r muted">% of ${S.country ? esc(countryInfo(S.country).NAME) : 'domain'}</span></h3>${stacked(rows)}
    <table class="t" style="margin-top:6px"><tr><th>${sc}</th>${[1, 2, 3, 4, 5].map(k => `<th>${k}</th>`).join('')}<th>High</th></tr><tr><td>km²</td>${cur.counts.map(v => `<td>${fmt(v / 1000, 0)}k</td>`).join('')}<td><b>${fmt(cur.high, 1)} %</b></td></tr></table>
    <div class="note">Breaks: ${R.breaks.map(b => fmt(b, 3)).join(' / ')} — ${esc(R.breakRule)}. Analytical grid 1 km (1 cell = 1 km²).${cur.nodata ? ` <b>${fmt(cur.nodata, 0)} km²</b> without values for an added criterion are excluded from the shares.` : ''}</div></div>`;
  if (R.reference) {
    const pub = { Production: { Baseline: 40, 'SSP1-2.6': 35.6, 'SSP5-8.5': 10.0 }, Degradation: { Baseline: 40, 'SSP1-2.6': 55.7, 'SSP5-8.5': 88.3 } }[o];
    h += `<div class="sec"><h3>Reference check · 1 km vs 500 m</h3><table class="t"><tr><th>High relevance %</th>${M.SCEN.map(s => `<th>${s}</th>`).join('')}</tr><tr><td>This app (1 km)</td>${M.SCEN.map(s => `<td>${fmt(M.classCounts(R.cls[s]).high, 1)}</td>`).join('')}</tr><tr><td>Reference (500 m)</td>${M.SCEN.map(s => `<td>${fmt(pub[s], 1)}</td>`).join('')}</tr></table>
      <div class="note">The 500 m reference was reproduced bit-identically from the Layer Package (pipeline step 3). Differences here come from the 1 km grid and 16-bit storage only.</div></div>`;
  } else {
    const C = M.compare({ idx: R.idx[sc], cls: R.cls[sc] }, { idx: ref.idx[sc], cls: ref.cls[sc] }, sel);
    const rh = M.classCounts(ref.cls[sc], sel).high;
    h += `<div class="sec"><h3>Comparison with the reference · ${sc}</h3><div class="metric"><div><b>${fmt(C.spearman, 3)}</b><span>Spearman ρ</span></div><div><b>${fmt(C.jaccardHigh, 3)}</b><span>Jaccard (high)</span></div><div><b>${fmt(C.classAgreement, 1)} %</b><span>Same class</span></div></div>
      <div class="note">High relevance: ${fmt(cur.high, 1)} % (yours) vs ${fmt(rh, 1)} % (reference). Mean index difference ${fmt(C.meanDiff, 3)}.</div></div>`;
  }
  const sens = S.sens[o];
  h += `<div class="sec"><h3>Focused sensitivity <span class="r muted">weights ±25 %, one at a time</span></h3>${g('Each criterion weight is multiplied by 0.75 and 1.25 in turn. High relevance = own baseline 60th percentile (as in the manuscript). Jaccard compares the high-relevance sets with the current configuration.')}
    ${sens ? `<table class="t"><tr><th>Variant</th><th>Jaccard B</th><th>Jaccard 5-8.5</th><th>High 5-8.5 %</th></tr>${sens.map(r => `<tr${r.f ? '' : ' class="sel"'}><td>${esc(r.label)}</td><td>${fmt(r.jb, 3)}</td><td>${fmt(r.j5, 3)}</td><td>${fmt(r.h5, 1)}</td></tr>`).join('')}</table>` : `<button class="btn" data-act="sens">Run sensitivity (${2 * M.activeFactors(S.cfg[o]).length} recalculations)</button>`}</div>`;
  h += `<div class="sec"><div class="btns"><button class="btn" data-act="export">Export…</button><button class="btn pri" data-goto="4">Continue to Machine Learning →</button></div></div>`;
  return h;
}

// ------------------------------------------------------------------ 4 Machine learning
function stage4() {
  const o = S.objective, R = S.rf[o], P = S.rfParams, stale = A.rfStale(o), fac = M.activeFactors(S.cfg[o]);
  const fl = ['Environmental predictors', 'Training samples', 'MCDA target', 'RF learning', 'Prediction', 'Evaluation'];
  let h = `<div class="sec">${g('The Random Forest learns to reproduce the <b>current</b> MCDA index from the raw environmental values. It is a surrogate (emulator): high agreement shows how well the model structure can be learned and transferred, not that the map is scientifically validated.')}
    <div class="flow">${fl.map((t, k) => `<span class="${R && !stale ? 'done' : ''}">${t}</span>${k < 5 ? '<i>→</i>' : ''}`).join('')}</div>
    <div class="row"><label>Objective</label><div class="pills">${M.OBJECTIVES.map(x => pill(o === x, `data-obj="${x}"`, x)).join('')}</div></div>
    <dl class="kv"><dt>Predictors</dt><dd>${fac.map(f => M.shortLabel(f.id)).join(', ')}</dd><dt>Target</dt><dd>${o} MCDA index, baseline (${S.res[o]?.reference ? 'reference' : 'your'} configuration)</dd><dt>Evaluation</dt><dd>${P.folds}-fold spatial block CV (${P.blockKm} km blocks)</dd></dl>
    <details><summary>Training settings (workshop defaults)</summary>
      ${[['samples', 'Training samples', 2000, 60000, 1000], ['trees', 'Trees', 10, 300, 10], ['minLeaf', 'Minimum leaf size', 1, 50, 1], ['maxFeatures', 'Max. features (share)', 0.2, 1, 0.1], ['blockKm', 'CV block size (km)', 25, 300, 25]].map(([k, l, a, b, s]) => `<div class="row"><label style="width:150px">${l}</label><input class="num" type="number" min="${a}" max="${b}" step="${s}" data-rfp="${k}" value="${P[k]}"></div>`).join('')}
      <div class="note">Reference offline model: 300 trees, minimum leaf 5, max. features 0.5, 60,000 samples, 100 km blocks (scikit-learn, 500 m).</div></details>
    <div class="btns" style="margin-top:8px"><button class="btn pri" data-act="train" id="btnTrain">${R ? 'Retrain RF surrogate' : 'Train RF surrogate'}</button></div>
    <div class="prog" id="rfProg" hidden><div></div></div><div class="note" id="rfMsg"></div>
    ${stale ? '<div class="warnbox">The MCDA configuration changed after training. These RF results refer to the earlier configuration — retrain.</div>' : ''}</div>`;
  if (R) {
    const t = R.transfer;
    h += `<div class="sec"><h3>Performance <span class="r muted">surrogate agreement with the MCDA</span></h3>
      <div class="metric"><div><b>${fmt(R.cv.r2, 3)}</b><span>CV R² (spatial blocks)</span></div><div><b>${fmt(R.cv.mae, 4)}</b><span>CV MAE</span></div><div><b>${fmt(t.Baseline.all.r2, 3)}</b><span>R², all cells</span></div></div>
      <div class="note">${fmt(R.n, 0)} samples · ${R.params.trees} trees · ${fmt(R.nodes, 0)} nodes · trained in ${fmt(R.trainSeconds, 1)} s in this browser (total ${fmt(R.totalSeconds, 1)} s incl. ${fmt(D.n * 3, 0)} predictions).</div></div>
      <div class="sec"><h3>Feature importance <span class="r muted">impurity decrease</span></h3>${hbars(R.predictors.map((f, k) => ({ label: M.shortLabel(f), value: 100 * R.importance[k], color: '#507E98' })).sort((a, b) => b.value - a.value), { unit: ' %' })}</div>
      <div class="sec"><h3>MCDA vs RF · baseline, all cells</h3>${density(R.density.H, R.density.G)}</div>
      <div class="sec"><h3>Climate transferability <span class="r muted">trained on baseline only</span></h3>
      <table class="t"><tr><th>Scenario</th><th>R² all</th><th>R² analogue</th><th>R² novel</th><th>Novel %</th></tr>${['SSP1-2.6', 'SSP5-8.5'].map(s => `<tr><td>${s}</td><td>${fmt(t[s].all.r2, 3)}</td><td>${fmt(t[s].analogue.r2, 3)}</td><td>${t[s].novel ? fmt(t[s].novel.r2, 3) : '–'}</td><td>${fmt(t[s].novelShare, 1)}</td></tr>`).join('')}</table>
      <div class="note">Novel = any predictor outside the 0.5–99.5 % range of the training data. Lower R² there shows the limits of extrapolating a present-day model.</div>
      <div class="row" style="margin-top:6px"><label>Map</label><div class="pills">${['pred', 'resid', 'novel'].map(w => pill(S.mode.kind === 'rf' && S.mode.what === w, `data-rfview="${w}"`, { pred: 'RF prediction', resid: 'RF − MCDA', novel: 'Novel climate' }[w])).join('')}</div></div>
      <div class="row"><label>Scenario</label>${scenPills('rfscen', M.SCEN, S.mode.kind === 'rf' ? S.mode.scen : 'Baseline')}</div></div>`;
  }
  const rr = D.man.rf_reference.results[o];
  h += `<div class="sec"><h3>Reference model (offline, not trained here)</h3><div class="meta">${esc(D.man.rf_reference.engine)} on the reference configuration: CV R² ${fmt(rr.cv_r2, 3)}, MAE ${fmt(rr.cv_mae, 4)}; SSP5-8.5 transfer R² ${fmt(rr.transfer['SSP5-8.5'].all.r2, 3)} (novel climate ${fmt(rr.transfer['SSP5-8.5'].novel.r2, 3)}, ${fmt(rr.transfer['SSP5-8.5'].novel_share_pct, 1)} % of cells).</div>
    <div class="note">Run <code>pipeline/run.sh p04_rf_reference_weights.py</code> locally to reproduce it.</div></div>
    <div class="sec"><div class="btns"><button class="btn pri" data-goto="5">Continue to Research Intelligence →</button></div></div>`;
  return h;
}

// ------------------------------------------------------------------ 5 Research intelligence
function stage5() {
  const sel = A.countrySel(), sc = S.scenario === 'Baseline' ? 'SSP5-8.5' : S.scenario, mk = S.mode.kind, o = S.objective;
  if (!S.types.Baseline) return '<div class="sec">Calculating…</div>';
  const TS = M.SCEN.map(s => ({ label: s, parts: M.typeShares(S.types[s], sel).shares.map((v, k) => ({ v, color: TYPE_COLORS[k + 1], title: M.TYPE_NAMES[k + 1], ink: k === 3 ? '#1E2B35' : '#fff' })) }));
  let h = `<div class="sec">${g('Both objectives are combined: high production relevance (classes 4–5) and high degradation relevance define four research environment types. Future scenarios use the same transformations and the fixed baseline thresholds, so changes reflect climate inputs only.')}
    <div class="row"><label>Compare</label><span class="muted">Baseline →</span>${scenPills('scen', ['SSP1-2.6', 'SSP5-8.5'], sc)}</div>
    <div class="row"><label>Map</label><div class="pills">${pill(mk === 'types', 'data-r5="types"', 'Types I–IV')}${pill(mk === 'emerging', 'data-r5="emerging"', 'Emerging restoration')}${pill(mk === 'persist', 'data-r5="persist"', 'Persistence')}${pill(mk === 'transition', 'data-r5="transition"', 'Class transitions')}</div></div>
    ${mk === 'types' ? `<div class="row"><label>Show</label>${scenPills('tscen', M.SCEN, S.mode.scen)}</div>` : ''}
    ${['persist', 'transition'].includes(mk) ? `<div class="row"><label>Objective</label><div class="pills">${M.OBJECTIVES.map(x => pill(o === x, `data-obj="${x}"`, x)).join('')}</div></div>` : ''}
    ${countrySelect()}</div>`;
  h += `<div class="sec"><h3>Research environment types <span class="r muted">% of ${S.country ? esc(countryInfo(S.country).NAME) : 'domain'}</span></h3>${legendRow([1, 2, 3, 4].map(k => ({ color: TYPE_COLORS[k], label: M.TYPE_SHORT[k] })))}${stacked(TS)}</div>`;
  const tr = M.OBJECTIVES.map(ob => ({ ob, t: M.transitions(S.res[ob].cls.Baseline, S.res[ob].cls[sc], sel) }));
  const em = (() => { let e = 0, n = 0; const b = S.types.Baseline, t = S.types[sc]; for (let i = 0; i < D.n; i++) { if (sel && !sel[i]) continue; if (!t[i]) continue; n++; if (t[i] === 3 && b[i] !== 3) e++; } return { e, pct: 100 * e / n }; })();
  h += `<div class="sec"><h3>Transitions · Baseline → ${sc}</h3><table class="t"><tr><th></th><th>Higher</th><th>Lower</th><th>Gain high</th><th>Lose high</th></tr>${tr.map(({ ob, t }) => `<tr><td>${ob}</td><td>${fmt(t.up, 1)} %</td><td>${fmt(t.down, 1)} %</td><td>${fmt(t.gain, 1)} %</td><td>${fmt(t.loss, 1)} %</td></tr>`).join('')}</table>
    <div class="okbox" style="margin-top:6px"><b>Emerging restoration &amp; adaptation environments:</b> ${km2(em.e)} (${fmt(em.pct, 1)} %) become type III under ${sc}.</div>
    <details><summary>Transition matrix (${o})</summary>${matrix(tr.find(x => x.ob === o).t.M, tr.find(x => x.ob === o).t.n, ['1', '2', '3', '4', '5'])}</details>
    <details><summary>Persistence of high relevance</summary>${M.OBJECTIVES.map(ob => { const p = M.persistence(S.res[ob]); const c = [0, 0, 0, 0, 0, 0]; let n = 0; for (let i = 0; i < D.n; i++) { if (sel && !sel[i]) continue; if (p[i]) { c[p[i]]++; n++; } } return `<div class="grp">${ob}</div>` + stacked([{ label: '', parts: [1, 2, 3, 4, 5].map(k => ({ v: 100 * c[k] / n, color: PERSIST_COLORS[k], title: M.PERSIST[k], ink: k >= 4 ? '#1E2B35' : '#fff' })) }], { lw: 0 }); }).join('')}${legendRow([1, 2, 3, 4, 5].map(k => ({ color: PERSIST_COLORS[k], label: M.PERSIST[k] })))}</details></div>`;
  // countries
  const cs = D.man.countries.filter(c => c.status === 'modelled').map(c => {
    const s = M.countrySel(c.code), t0 = M.typeShares(S.types.Baseline, s), t1 = M.typeShares(S.types[sc], s);
    return { c, n: t0.total, pB: M.classCounts(S.res.Production.cls.Baseline, s).high, pS: M.classCounts(S.res.Production.cls[sc], s).high, d3B: t0.shares[2], d3S: t1.shares[2] };
  }).filter(r => r.n > 0).sort((a, b) => (b.d3S - b.d3B) - (a.d3S - a.d3B));
  h += `<div class="sec"><h3>Country comparison <span class="r muted">click a row to focus</span></h3><table class="t"><tr><th>Country</th><th>High prod. B→${sc.slice(3)}</th><th>Type III B→${sc.slice(3)}</th></tr>${cs.map(r => `<tr data-iso="${r.c.ISO}" style="cursor:pointer" class="${S.country === r.c.code ? 'sel' : ''}"><td>${esc(r.c.NAME)}</td><td>${fmt(r.pB, 0)} → ${fmt(r.pS, 0)} %</td><td>${fmt(r.d3B, 0)} → <b>${fmt(r.d3S, 0)} %</b></td></tr>`).join('')}</table><div class="note">Croatia and Switzerland are not modelled (no agricultural mask / compaction / erosion coverage).</div></div>`;
  // LTEs
  const inC = (e) => !S.country || e.r.ccode === S.country;
  const sites = M.lteSites(S.lte, e => e.r.dom), all = M.lteSites(S.lte);
  const land = { B: M.typeShares(S.types.Baseline), S: M.typeShares(S.types[sc]) };
  h += `<div class="sec"><h3>Long-term field experiments <span class="r muted">${all.length} valid locations</span></h3>
    <table class="t"><tr><th>Type</th><th>Sites B</th><th>Sites ${sc.slice(3)}</th><th>Alignment B</th><th>Alignment ${sc.slice(3)}</th></tr>${[1, 2, 3, 4].map(k => { const nb = all.filter(e => e.type.Baseline === k).length, ns = all.filter(e => e.type[sc] === k).length, ab = (100 * sites.filter(e => e.type.Baseline === k).length / sites.length) / land.B.shares[k - 1], as = (100 * sites.filter(e => e.type[sc] === k).length / sites.length) / land.S.shares[k - 1]; return `<tr><td><span class="sw" style="display:inline-block;width:9px;height:9px;background:${TYPE_COLORS[k]};border-radius:2px"></span> ${M.TYPE_SHORT[k]}</td><td>${nb}</td><td>${ns}</td><td>${fmt(ab, 2)}</td><td>${fmt(as, 2)}</td></tr>`; }).join('')}</table>
    <div class="note">Alignment ratio = share of LTE locations in a type ÷ share of the domain in that type (${sites.length} locations inside the common domain). It describes position, not representativeness.</div>
    <div class="row" style="margin-top:6px"><label>Highlight</label><div class="pills">${pill(!S.lteKey, 'data-lte=""', 'All')}${pill(S.lteKey === 'em', 'data-lte="em"', 'Emerging III')}${[1, 2, 3, 4].map(k => pill(S.lteKey === 't' + k, `data-lte="t${k}"`, ['', 'I', 'II', 'III', 'IV'][k])).join('')}</div></div>
    ${S.lteKey ? (() => { const L = all.filter(S.lteFilter || (() => true)).filter(inC); return `<div class="note">${L.length} locations${S.country ? ' in ' + esc(countryInfo(S.country).NAME) : ''}</div><table class="t">${L.slice(0, 40).map(e => `<tr data-lteid="${e.r.id}" style="cursor:pointer"><td>${esc(e.r.site)} <span class="muted">${esc(e.r.country)}</span></td><td>${M.SCEN.map(s => ['', 'I', 'II', 'III', 'IV'][e.type[s]]).join('→')}</td></tr>`).join('')}</table>${L.length > 40 ? '<div class="note">First 40 shown; export the LTE table for all.</div>' : ''}`; })() : ''}</div>`;
  h += `<div class="sec"><h3>Export</h3><div class="btns"><button class="btn" data-x="png">Map (PNG)</button><button class="btn" data-x="stats">Statistics (CSV)</button><button class="btn" data-x="lte">LTE table (CSV)</button><button class="btn" data-x="tif">Map raster (GeoTIFF)</button><button class="btn" data-x="cfg">Configuration (JSON)</button></div></div>`;
  return h;
}

// ------------------------------------------------------------------ 6 Research prioritisation (LTE hotspot heatmaps)
function stage6() {
  if (!S.res.Production || !S.res.Degradation) return '<div class="sec">Calculating…</div>';
  const st = S.hs, k = st.kind, temporal = k === 'persist' || k === 'emerg', H = A.hotspots(), stale = A.hotspotsStale() || S.computing;
  const scenList = k === 'emerg' ? ['SSP1-2.6', 'SSP5-8.5'] : M.SCEN, scen = k === 'emerg' && st.scen === 'Baseline' ? 'SSP5-8.5' : st.scen;
  const basisOK = !temporal && st.thr !== 'cls45' && scen !== 'Baseline';
  const sw = (stops) => `<i class="hsw" style="background:linear-gradient(90deg,${stops.join(',')})"></i>`;
  let h = `<div class="sec hs6"><h3>Hotspot type</h3>${g('Potential research priority areas for future long-term field experiments, derived from the current MCDA results of both objectives. Heatmaps show the actual 1 km MCDA values of the cells above the selected threshold (no smoothing). Temporal comparisons (persistent, emerging) always use fixed baseline thresholds.')}
    <div class="hsk">${Object.entries(HS.HS_SHORT).map(([id, l]) => `<button class="pill${k === id ? ' on' : ''}" data-hsk="${id}" title="${esc(HS.HS_KINDS[id])}">${id === 'prod' ? sw(RAMPS.hsProd) : id === 'deg' ? sw(RAMPS.hsDeg) : id === 'int' ? sw(RAMPS.hsInt) : ''}${l}</button>`).join('')}</div>
    ${temporal ? `<div class="row"><label>Focus</label><div class="pills">${Object.entries(HS.HS_FOCUS).map(([id, l]) => pill(st.focus === id, `data-hsf="${id}"`, l)).join('')}</div></div>` : ''}
    <div class="row"><label>Scenario</label>${k === 'persist' ? '<span class="muted">Baseline, SSP1-2.6 and SSP5-8.5</span>' : `<div class="pills">${scenList.map(x => pill(scen === x, `data-hss="${x}"`, x)).join('')}</div>`}</div>
    <div class="row"><label>Threshold</label><div class="pills">${Object.entries(HS.HS_THR).map(([id, l]) => pill(st.thr === id, `data-hst="${id}"`, l)).join('')}</div></div>
    <div class="row"><label>Ranking</label><div class="pills">${pill(!basisOK || st.basis === 'fixed', 'data-hsb="fixed"', 'Fixed (baseline)')}${pill(basisOK && st.basis === 'scen', 'data-hsb="scen"', 'Scenario-specific', !basisOK)}</div></div>
    <div class="row"><label>LTE buffer</label><div class="pills">${HS.BUFFERS.map(b => pill(st.buffer === b, `data-hsbuf="${b}"`, b ? b + ' km' : 'Off')).join('')}</div></div>
    <div class="row"><label>LTEs</label><div class="pills">${pill(st.lte === 'all', 'data-hsl="all"', 'All')}${pill(st.lte === 'assoc', 'data-hsl="assoc"', 'Associated with hotspots')}</div></div>
    ${countrySelect()}</div>`;
  if (!H) return h + '<div class="sec">Calculating…</div>';
  if (stale) h += `<div class="warnbox">Upstream modelling parameters changed: the MCDA is being recalculated and these hotspot results will update automatically.</div>`;
  const where = S.country ? esc(countryInfo(S.country).NAME) : 'the agricultural domain';
  const thrTxt = Object.entries(H.thr).map(([o, v]) => `${o} index ≥ ${fmt(v, 4)}`).join(' and ');
  const L = HS.lteCounts(H, r => !S.country || r.ccode === S.country), bk = H.lte.bufferKm;
  h += `<div class="sec"><h3>Hotspot area <span class="r muted">${where}</span></h3>
    <div class="metric"><div><b>${km2(H.area)}</b><span>hotspot area</span></div><div><b>${fmt(H.pct, 1)} %</b><span>of ${S.country ? 'national ' : ''}domain</span></div><div><b>${fmt(H.median, H.focus === 'int' ? 0 : 3)}</b><span>median ${H.focus === 'int' ? 'joint percentile' : 'index'}</span></div></div>
    ${H.ctx ? `<div class="note">${km2(H.ctxArea)} were already hotspots at baseline (shown grey-blue).</div>` : ''}
    <div class="note"><b>Criterion.</b> ${thrTxt}. ${esc(H.note)}</div></div>`;
  h += `<div class="sec"><h3>Long-term field experiments <span class="r muted">${bk ? bk + ' km buffer' : 'buffer off'}</span></h3>
    <table class="t"><tr><th></th><th>Records</th><th>Unique locations</th></tr>
    <tr><td>All LTEs${S.country ? ' in country' : ''}</td><td>${L.records}</td><td>${L.sites}</td></tr>
    <tr><td>In a hotspot cell (1 km)</td><td>${L.cellRecords}</td><td>${L.cellSites}</td></tr>
    ${bk ? `<tr class="sel"><td>Hotspot within ${bk} km</td><td>${L.bufRecords}</td><td>${L.bufSites}</td></tr>` : ''}</table>
    <div class="note">Records = experiment entries; several experiments can share one location. Distances are planar EPSG:3035 distances from the LTE point to hotspot cell centres. Buffers are visual and geographical aids, not empirically established areas of influence; they do not modify MCDA scores.</div>
    ${(() => { const per = H.lte.per, seen = new Set(), rows = D.lte.records.filter(r => per.get(r.id).within && (!S.country || r.ccode === S.country)).filter(r => !seen.has(r.site_id) && seen.add(r.site_id)).sort((a, b) => per.get(b.id).hotKm2 - per.get(a.id).hotKm2);
      return rows.length ? `<details><summary>Associated locations (${rows.length})</summary><table class="t"><tr><th>Location</th><th>${bk ? `Hotspot km² ≤ ${bk} km` : 'In cell'}</th></tr>${rows.slice(0, 40).map(r => `<tr data-hslte="${r.id}" style="cursor:pointer"><td>${esc(r.site)} <span class="muted">${esc(r.country)}</span></td><td>${bk ? fmt(per.get(r.id).hotKm2, 0) : '✓'}</td></tr>`).join('')}</table>${rows.length > 40 ? '<div class="note">First 40 shown; export the statistics for all.</div>' : ''}</details>` : ''; })()}</div>`;
  const cs = H.countries.filter(c => c.hot > 0);
  h += `<div class="sec"><h3>Country summary <span class="r muted">click to focus</span></h3><table class="t"><tr><th>Country</th><th>Hotspot km²</th><th>% of country</th><th>% of all hotspots</th></tr>${cs.slice(0, 12).map(c => `<tr data-iso="${c.iso}" style="cursor:pointer" class="${S.country && countryInfo(S.country).ISO === c.iso ? 'sel' : ''}"><td>${esc(c.name)}</td><td>${fmt(c.hot, 0)}</td><td>${fmt(c.pct, 1)}</td><td>${fmt(c.share, 1)}</td></tr>`).join('')}</table>${cs.length > 12 ? `<div class="note">${cs.length - 12} further countries in the statistics export.</div>` : ''}</div>`;
  h += `<div class="sec"><div class="note" style="margin-top:0">Results describe <b>potential research priority areas</b> derived from the MCDA assumptions. They do not demonstrate institutional demand or guarantee suitability for establishing an LTE.</div>
    <div class="btns" style="margin-top:6px"><button class="btn" data-x="png">Map (PNG)</button><button class="btn" data-x="tif">Hotspot raster (GeoTIFF)</button><button class="btn" data-x="hs">Hotspot statistics (CSV)</button><button class="btn" data-x="cfg">Configuration (JSON)</button></div></div>`;
  return h;
}
export function hotspotCSV() {
  const H = A.hotspots(), st = H.st, rows = [['section', 'key', 'value', 'value2', 'value3', 'value4']];
  rows.push(['settings', 'hotspot', HS.HS_KINDS[st.kind], st.kind === 'persist' || st.kind === 'emerg' ? HS.HS_FOCUS[H.focus] : '', '', '']);
  rows.push(['settings', 'scenario', st.kind === 'persist' ? 'Baseline+SSP1-2.6+SSP5-8.5' : st.scen, '', '', '']);
  rows.push(['settings', 'threshold', HS.HS_THR[st.thr], st.basis === 'scen' ? 'scenario-specific percentile' : 'fixed baseline threshold', '', '']);
  for (const [o, v] of Object.entries(H.thr)) rows.push(['settings', `threshold_value_${o}`, v.toFixed(6), '', '', '']);
  rows.push(['settings', 'lte_buffer_km', st.buffer, 'EPSG:3035 planar distance to hotspot cell centres', '', '']);
  rows.push(['settings', 'region', S.country ? countryInfo(S.country).ISO : 'ALL', '', '', '']);
  rows.push(['area', 'hotspot_km2', H.area, '', '', '']); rows.push(['area', 'valid_km2', H.total, '', '', '']); rows.push(['area', 'hotspot_pct', H.pct.toFixed(3), '', '', '']);
  if (H.ctx) rows.push(['area', 'already_hotspot_at_baseline_km2', H.ctxArea, '', '', '']);
  rows.push(['area', H.focus === 'int' ? 'hotspot_joint_percentile_mean' : 'hotspot_index_mean', H.mean.toFixed(5), '', '', '']);
  const L = HS.lteCounts(H);
  for (const [k, v] of Object.entries(L)) rows.push(['lte_counts', k, v, '', '', '']);
  rows.push(['country', 'ISO', 'hotspot_km2', 'domain_km2', 'pct_of_country', 'pct_of_all_hotspots']);
  for (const c of H.countries) rows.push(['country', c.iso, c.hot, c.total, c.pct.toFixed(3), c.share.toFixed(3)]);
  rows.push(['lte', 'record_id|site_id|site|country', 'in_hotspot_cell', 'hotspot_within_buffer', 'hotspot_km2_within_buffer', 'nearest_hotspot_km']);
  for (const r of D.lte.records) { const a = H.lte.per.get(r.id); rows.push(['lte', `${r.id}|${r.site_id}|${r.site}|${r.country}`, a.inCell ? 1 : 0, a.within ? 1 : 0, a.hotKm2, a.nearKm == null ? '' : a.nearKm.toFixed(2)]); }
  const q = (v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
  return A.provenance('research prioritisation (potential research priority areas; buffers are visual aids and do not modify MCDA scores)').map(l => '# ' + l).join('\n') + '\n' + rows.map(r => r.map(q).join(',')).join('\n');
}

// ------------------------------------------------------------------ event binding
const on = (el, sel, ev, fn) => el.querySelectorAll(sel).forEach(n => n.addEventListener(ev, (e) => fn(n, e)));
function common(el) {
  on(el, '[data-obj]', 'click', n => A.setObjective(n.dataset.obj));
  on(el, '[data-act=country]', 'change', n => A.setCountry(n.value));
  on(el, '[data-goto]', 'click', n => A.setStage(+n.dataset.goto));
  on(el, '[data-act=export]', 'click', () => document.getElementById('btnExport').click());
}
const bind = {
  1(el) {
    common(el);
    on(el, '[data-layer]', 'click', (n, e) => { if (e.target.matches('input')) return; A.showMode({ kind: 'layer', id: n.dataset.layer }); });
    on(el, '[data-pred]', 'change', n => A.toggleFactor(S.objective, n.dataset.pred, n.checked));
    on(el, '[data-act=ltetoggle]', 'click', () => { A.map.showLTE = !A.map.showLTE; document.getElementById('tglLTE').classList.toggle('on', A.map.showLTE); A.map.render(); render(); });
    countryStats(el);
  },
  2(el) {
    common(el); const o = S.objective;
    on(el, '[data-preset]', 'click', n => A.applyPreset(o, n.dataset.preset));
    on(el, '[data-on]', 'change', n => A.toggleFactor(o, n.dataset.on, n.checked));
    on(el, '[data-sel]', 'click', n => { S.selFactor[o] = n.dataset.sel; render(true); });
    on(el, '[data-w]', 'pointerdown', () => { dragging = true; });
    on(el, '[data-w]', 'input', n => {
      const cfg = S.cfg[o], mx = Math.max(...cfg.factors.filter(x => x.on).map(x => x.w)); A.setWeight(o, n.dataset.w, (+n.value / 50) * mx);
      const W = M.normWeights(cfg); el.querySelectorAll('[data-pc]').forEach(p => { p.textContent = W[p.dataset.pc] != null ? fmt(100 * W[p.dataset.pc], 1) + ' %' : '—'; });
    });
    on(el, '[data-act=addf]', 'change', n => { if (n.value) { A.toggleFactor(o, n.value, true); S.selFactor[o] = n.value; } });
    on(el, '[data-shape]', 'change', n => { const f = S.cfg[o].factors.find(x => x.id === n.dataset.shape); if (n.value === 'native') A.setMembership(o, f.id, { shape: 'native', a: 0, d: 1, b: null, c: null }); else A.setMembership(o, f.id, { shape: n.value }); });
    on(el, '[data-par]', 'change', n => A.setMembership(o, S.selFactor[o], { [n.dataset.par]: +n.value }));
    on(el, '[data-act=resetf]', 'click', () => { const r = M.referenceConfig(o).factors.find(x => x.id === S.selFactor[o]); const { shape, a, b, c, d } = r; A.setMembership(o, r.id, { shape, a, b, c, d }); });
    on(el, '[data-act=reset]', 'click', () => { if (confirm('Restore the reference model (equal weights, reference membership functions) for both objectives?')) A.resetReference(); });
    on(el, '[data-act=save]', 'click', () => document.getElementById('btnSave').click());
    on(el, '[data-sh]', 'click', n => { S.shSel[o] = S.shSel[o] === n.dataset.sh ? null : n.dataset.sh; render(true); });
    on(el, '[data-shv]', 'pointerdown', () => { dragging = true; });
    on(el, '[data-shv]', 'input', n => {
      const g = S.shSel[o], v = +n.value; A.setProfileValue(o, g, n.dataset.shv, v, n.dataset.core === '1');
      const P = S.profiles[o][g], cfg = S.cfg[o], ids = [...cfg.factors.filter(f => f.core).map(f => [f.id, f.id]), ...cfg.factors.filter(f => !f.core && f.on).map(f => [f.id, '+' + f.id])];
      const sum = ids.reduce((s, [, k]) => s + (P[k] || 0), 0);
      for (const [id, k] of ids) { const b = el.querySelector(`[data-shn="${id}"]`), p = el.querySelector(`[data-shp="${id}"]`); if (b) b.textContent = P[k] || '–'; if (p) p.textContent = sum && P[k] ? fmt(100 * P[k] / sum, 1) + ' %' : 'held out'; }
    });
    on(el, '[data-shv]', 'change', () => { dragging = false; render(true); });
    on(el, '[data-shact]', 'click', n => {
      const g = S.shSel[o], a = n.dataset.shact;
      if (a === 'apply') A.applyStakeholder(o, g);
      if (a === 'reset') { A.resetProfile(o, g); render(true); }
      if (a === 'save') A.status(A.saveProfiles() ? 'Stakeholder profiles saved in this browser (also included in saved configurations).' : 'Profiles could not be stored in this browser; use Export.');
      if (a === 'export') exportItem('profiles');
      if (a === 'import') { const f = document.createElement('input'); f.type = 'file'; f.accept = 'application/json'; f.onchange = async () => { try { const js = JSON.parse(await f.files[0].text()); A.mergeProfiles(js.profiles || js.values || js); A.status('Stakeholder profiles imported.'); if (S.cfg[o].preset.startsWith('sh_')) A.applyStakeholder(o, S.cfg[o].preset.slice(3)); render(true); } catch (e) { alert('Could not import: ' + e.message); } }; f.click(); }
    });
    curveEditor(el);
  },
  3(el) {
    common(el);
    on(el, '[data-scen]', 'click', n => A.setScenario(n.dataset.scen));
    on(el, '[data-view]', 'click', n => A.showMode({ kind: n.dataset.view, obj: S.objective, scen: S.scenario }));
    on(el, '[data-act=calc]', 'click', () => A.busy('Calculating MCDA', () => A.recompute(S.objective, 'manual calculation')));
    on(el, '[data-act=sens]', 'click', async () => { const o = S.objective; S.sens[o] = await A.busy('Sensitivity analysis', () => M.sensitivityOAT(o, S.cfg[o], (t) => { document.getElementById('busyTxt').textContent = 'Sensitivity: ' + t; })); render(); });
  },
  4(el) {
    common(el);
    on(el, '[data-rfp]', 'change', n => { S.rfParams[n.dataset.rfp] = +n.value; });
    on(el, '[data-act=train]', 'click', () => runTraining(el));
    on(el, '[data-rfview]', 'click', n => A.showMode({ kind: 'rf', obj: S.objective, what: n.dataset.rfview, scen: S.mode.kind === 'rf' ? S.mode.scen : 'Baseline' }));
    on(el, '[data-rfscen]', 'click', n => A.showMode({ kind: 'rf', obj: S.objective, what: S.mode.kind === 'rf' ? S.mode.what : 'pred', scen: n.dataset.rfscen }));
  },
  5(el) {
    common(el);
    on(el, '[data-scen]', 'click', n => { A.setScenario(n.dataset.scen); if (S.mode.kind === 'types' || S.mode.kind === 'emerging' || S.mode.kind === 'transition') A.showMode({ ...S.mode, scen: n.dataset.scen }); });
    on(el, '[data-tscen]', 'click', n => A.showMode({ kind: 'types', scen: n.dataset.tscen }));
    on(el, '[data-r5]', 'click', n => { const k = n.dataset.r5, sc = S.scenario === 'Baseline' ? 'SSP5-8.5' : S.scenario; A.showMode(k === 'persist' ? { kind: k, obj: S.objective } : k === 'transition' ? { kind: k, obj: S.objective, scen: sc } : { kind: k, scen: sc }); });
    on(el, '[data-iso]', 'click', n => A.setCountry(S.country && countryInfo(S.country).ISO === n.dataset.iso ? '' : n.dataset.iso));
    on(el, '[data-lte]', 'click', n => setLteFilter(n.dataset.lte));
    on(el, '[data-lteid]', 'click', n => { const e = S.lte.find(x => x.r.id === +n.dataset.lteid); const [gx, gy] = A.map.g(e.r.x, e.r.y); A.map.view = { cx: gx, cy: gy, k: Math.max(A.map.view.k, 2) }; A.map.hiPoint = A.map.points.find(p => p.e === e) || null; A.map.render(); });
    on(el, '[data-x]', 'click', n => exportItem(n.dataset.x));
  },
  6(el) {
    common(el);
    on(el, '[data-hsk]', 'click', n => { const k = n.dataset.hsk; A.setHotspot({ kind: k, ...(k === 'emerg' && S.hs.scen === 'Baseline' ? { scen: 'SSP5-8.5' } : {}) }); });
    on(el, '[data-hsf]', 'click', n => A.setHotspot({ focus: n.dataset.hsf }));
    on(el, '[data-hss]', 'click', n => A.setHotspot({ scen: n.dataset.hss }));
    on(el, '[data-hst]', 'click', n => A.setHotspot({ thr: n.dataset.hst }));
    on(el, '[data-hsb]', 'click', n => A.setHotspot({ basis: n.dataset.hsb }));
    on(el, '[data-hsbuf]', 'click', n => A.setHotspot({ buffer: +n.dataset.hsbuf }));
    on(el, '[data-hsl]', 'click', n => A.setHotspot({ lte: n.dataset.hsl }));
    on(el, '[data-iso]', 'click', n => A.setCountry(S.country && countryInfo(S.country).ISO === n.dataset.iso ? '' : n.dataset.iso));
    on(el, '[data-hslte]', 'click', n => { const e = S.lte.find(x => x.r.id === +n.dataset.hslte); const [gx, gy] = A.map.g(e.r.x, e.r.y); A.map.view = { cx: gx, cy: gy, k: Math.max(A.map.view.k, 2) }; A.map.hiPoint = A.map.points.find(p => p.e === e) || null; A.map.render(); });
    on(el, '[data-x]', 'click', n => exportItem(n.dataset.x));
  },
};
export function setLteFilter(key) {
  const sc = S.scenario === 'Baseline' ? 'SSP5-8.5' : S.scenario;
  S.lteKey = key || null;
  S.lteFilter = !key ? null : key === 'em' ? (e => e.type[sc] === 3 && e.type.Baseline && e.type.Baseline !== 3) : (e => e.type[sc] === +key.slice(1));
  A.updatePoints(); render();
}
async function runTraining(el) {
  const btn = el.querySelector('#btnTrain'), pr = el.querySelector('#rfProg'), msg = el.querySelector('#rfMsg');
  btn.disabled = true; pr.hidden = false;
  try {
    const R = await A.trainRF(S.objective, (p, st) => { pr.firstElementChild.style.width = (100 * p).toFixed(0) + '%'; msg.textContent = `${st} … ${(100 * p).toFixed(0)} %`; });
    A.status(`RF surrogate trained: CV R² ${fmt(R.cv.r2, 3)} (spatial blocks), ${fmt(R.totalSeconds, 1)} s.`);
    await A.showMode({ kind: 'rf', obj: S.objective, what: 'pred', scen: 'Baseline' });
  } catch (e) { msg.textContent = 'Training failed: ' + e.message; btn.disabled = false; }
}
export async function exportItem(k) {
  const d = new Date().toISOString().slice(0, 10);
  if (k === 'png') A.download(`suitlte_map_${d}.png`, await A.mapPNG());
  if (k === 'stats') A.download(`suitlte_statistics_${d}.csv`, A.statisticsCSV(), 'text/csv');
  if (k === 'lte') A.download(`suitlte_lte_${d}.csv`, A.lteCSV(), 'text/csv');
  if (k === 'cfg') A.download(`suitlte_configuration_${d}.json`, JSON.stringify(A.configJSON(), null, 1), 'application/json');
  if (k === 'profiles') A.download(`suitlte_stakeholder_profiles_${d}.json`, JSON.stringify({ application: 'SuitLTE-AI', type: 'stakeholder_profiles', status: D.sh?.status, scale: D.sh?.scale, created: new Date().toISOString(), copyright: A.COPYRIGHT, profiles: S.profiles }, null, 1), 'application/json');
  if (k === 'hs') A.download(`suitlte_research_prioritisation_${d}.csv`, hotspotCSV(), 'text/csv');
  if (k === 'tif') { const v = A.currentValues(); if (!v) { alert('GeoTIFF export is available for index, class, type, persistence, hotspot and RF prediction maps.'); return; } A.download(`suitlte_${v.name}_1km_EPSG3035.tif`, A.geotiff(v.v, v.f, v.name.replace(/_/g, ' '))); }
  A.status(`Exported ${k.toUpperCase()}.`);
}
