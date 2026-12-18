// SuitLTE-AI — GIS Research Agent: deterministic natural-language command interpreter.
// Each recognised request maps transparently to application functions (shown in the history). No LLM, no network.
// Consequential changes to the analytical configuration are proposed first and applied only after confirmation.
import { D, countryInfo } from './data.js';
import * as M from './mcda.js';
import * as A from './app.js';
import { S } from './app.js';
import { setLteFilter, exportItem } from './stages.js';
import * as HS from './hotspots.js';
import { fmt, esc, km2 } from './charts.js';

const FACT = [
  [/precip|rain/, 'P'], [/temp|heat|warm/, 'T'], [/soil ?depth|rooting|depth/, 'soildepth'], [/sand|texture/, 'sand'], [/slope|gradient/, 'slope'],
  [/elevation|altitude|height/, 'elevation'], [/erosion/, 'erosion'], [/salin|salt/, 'salinity'], [/compact/, 'compaction'], [/clay/, 'clay'], [/silt/, 'silt'],
  [/organic/, 'organic'], [/bulk/, 'Bulk_density'], [/saturat/, 'sat_wc'], [/field capacity/, 'wc_fc'], [/evapo|pet\b/, 'etp'], [/degree|gdd/, 'gdd2020'], [/biomas|npp/, 'biomas'], [/road/, 'road_dist'],
];
const factorIn = (t) => { for (const [re, id] of FACT) if (re.test(t)) return id; return null; };
const scenIn = (t) => /ssp ?5|8\.?5|585|high[- ]emission/.test(t) ? 'SSP5-8.5' : /ssp ?1|2\.?6|126|low[- ]emission/.test(t) ? 'SSP1-2.6' : /baseline|current|present/.test(t) ? 'Baseline' : null;
const objIn = (t) => /degrad|restor/.test(t) ? 'Degradation' : /product/.test(t) ? 'Production' : null;
const countryIn = (t) => D.man.countries.find(c => t.includes(c.NAME.toLowerCase()) || new RegExp(`\\b${c.ISO.toLowerCase()}\\b`).test(t) || (c.ISO === 'GBR' && /\buk\b|britain/.test(t)) || (c.ISO === 'CZE' && /czech/.test(t)));
function layerIn(t, scen) {
  const id = factorIn(t); if (!id) return /histor/.test(t) ? (/degrad/.test(t) ? 'orig_deg_pre' : 'orig_prod_pre') : null;
  if (id === 'T' || id === 'P') return D.man.scenarios[scen || 'Baseline'][id];
  return id;
}

const HELP = [
  ['Show soil erosion', 'display an original environmental layer'], ['Increase the importance of precipitation (by 50 %)', 'propose a weight change'], ['Set the weight of slope to 10 %', 'propose an exact weight'],
  ['Use expert weights', 'apply the expert configuration'], ['Add clay as a criterion', 'extend the model'], ['Calculate my MCDA model', 'recalculate and show classes'],
  ['Train an RF surrogate', 'browser Random Forest'], ['Compare MCDA and RF', 'agreement and residuals'], ['Compare baseline and SSP5-8.5', 'types and transitions'],
  ['Identify emerging restoration environments', 'new type III areas'], ['Show relevant LTEs', 'experiments in high-relevance environments'], ['Focus on Spain', 'country context'],
  ['Show integrated hotspots under SSP5-8.5 (top 10 %)', 'research prioritisation heatmap'], ['Show emerging degradation hotspots', 'future-only priority areas'], ['Set the LTE buffer to 50 km', 'EPSG:3035 buffers'], ['Use the farmers profile', 'illustrative stakeholder weights'],
  ['Switch to degradation', 'change objective'], ['Restore the reference model', 'reset (with confirmation)'], ['Export results', 'statistics, map and configuration'], ['Status', 'summary of the current analysis'],
];

function interpret(raw) {
  const t = raw.toLowerCase().trim(), o = objIn(t) || S.objective, sc = scenIn(t);
  if (!t) return null;
  if (/^(help|\?|what can you do|commands)/.test(t)) return { calls: ['help()'], run: () => `I translate requests into application functions (deterministic rules, no LLM). Try:<ul style="margin:4px 0 0 16px;padding:0">${HELP.map(([c, d]) => `<li><a href="#" data-try="${esc(c)}">${esc(c)}</a> <span class="muted">— ${d}</span></li>`).join('')}</ul>` };
  if (/^(status|summary|where am i)/.test(t)) return { calls: ['summary()'], run: summary };
  if (/(restore|reset).*(reference|default|original)/.test(t)) return { calls: ['resetReference()'], confirm: 'Restore the reference model (equal weights and reference membership functions) for both objectives?', run: () => { A.resetReference(); return 'Reference model restored. The MCDA is being recalculated; RF results trained on other configurations are now marked as outdated.'; } };
  if (/switch|change|use|set/.test(t) && /objective|^switch to|^use (production|degradation)/.test(t) && objIn(t)) return { calls: [`setObjective("${o}")`], run: () => { A.setObjective(o); return `Objective set to <b>${o}</b>.`; } };
  if (/(go to|open|stage)\s*(\d)/.test(t)) { const n = +t.match(/(\d)/)[1]; if (n >= 1 && n <= 6) return { calls: [`setStage(${n})`], run: () => { A.setStage(n); return `Stage ${n} opened.`; } }; }
  // research prioritisation (hotspots) and LTE buffers
  if (/hotspot|priorit|heat ?map/.test(t) || (/buffer/.test(t) && /\d+\s*km|off|no buffer/.test(t))) {
    const p = {};
    if (/hotspot|priorit|heat ?map/.test(t)) {
      const focus = /integrat|both|combined|dual|joint/.test(t) ? 'int' : /degrad|restor/.test(t) ? 'deg' : /product/.test(t) ? 'prod' : null;
      if (/persist|robust|all scenarios/.test(t)) Object.assign(p, { kind: 'persist', focus: focus || S.hs.focus });
      else if (/emerg|new\b|future/.test(t)) Object.assign(p, { kind: 'emerg', focus: focus || S.hs.focus });
      else p.kind = focus || (['persist', 'emerg'].includes(S.hs.kind) ? S.hs.kind : S.hs.kind || 'prod');
      if (sc) p.scen = sc; if (p.kind === 'emerg' && (p.scen || S.hs.scen) === 'Baseline') p.scen = 'SSP5-8.5';
      const tp = t.match(/top\s*(5|10|20)\b/); if (tp) p.thr = 'top' + tp[1]; else if (/class(es)?\s*4/.test(t)) p.thr = 'cls45';
      if (/scenario[- ]specific|own distribution|within (the )?scenario/.test(t)) p.basis = 'scen'; else if (/fixed|baseline threshold/.test(t)) p.basis = 'fixed';
      if (/only|associated|near|relevant lte/.test(t) && /lte|experiment/.test(t)) p.lte = 'assoc'; else if (/all lte/.test(t)) p.lte = 'all';
    }
    const b = t.match(/(\d+)\s*km/); if (b && /buffer|km/.test(t)) { const v = +b[1]; if (HS.BUFFERS.includes(v)) p.buffer = v; else return { calls: [], run: () => 'Buffer radii available: Off, 10, 25 and 50 km.' }; }
    if (/buffer.*\boff\b|no buffer/.test(t)) p.buffer = 0;
    return { calls: ['setStage(6)', `setHotspot(${JSON.stringify(p)})`], run: () => {
      A.setStage(6); A.setHotspot(p); const H = A.hotspots(), L = HS.lteCounts(H), st = H.st;
      return `${esc(HS.HS_KINDS[st.kind])}${st.kind === 'persist' || st.kind === 'emerg' ? ` (${HS.HS_FOCUS[H.focus].toLowerCase()})` : ''}, ${st.kind === 'persist' ? 'all three scenarios' : st.scen}, ${HS.HS_THR[st.thr]} (${st.basis === 'scen' ? 'scenario-specific ranking' : 'fixed baseline threshold'}): <b>${km2(H.area)}</b> (${fmt(H.pct, 1)} % of the domain). LTEs: ${L.cellRecords} records / ${L.cellSites} locations in hotspot cells${st.buffer ? `, ${L.bufRecords} / ${L.bufSites} with a hotspot within ${st.buffer} km (EPSG:3035)` : ''}. These are potential research priority areas, not demonstrated demand or establishment suitability.`; } };
  }
  // participatory expert review (illustrative stakeholder profiles)
  const shm = t.match(/farmer|lte holder|holder|soil scientist|climate expert/);
  if (shm && /profile|weight|perspective|view|use|apply/.test(t)) {
    const g = /farmer/.test(shm[0]) ? 'farmers' : /holder/.test(shm[0]) ? 'lte_holders' : /soil/.test(shm[0]) ? 'soil_scientists' : 'climate_experts';
    const P = S.profiles[o][g];
    return { calls: [`applyStakeholder("${o}", "${g}")`, `recompute("${o}")`], confirm: `Apply the <b>illustrative ${esc(A.shLabel(g))} profile</b> to the ${o} model (${Object.entries(P).filter(([k]) => !k.startsWith('+')).map(([k, v]) => `${esc(M.shortLabel(k))} ${v}`).join(', ')}; normalised automatically)? This is a workshop profile, not empirically elicited expert weights.`,
      run: () => { A.applyStakeholder(o, g); A.setStage(2); return `${esc(A.shLabel(g))} profile applied to the ${o} model: ${Object.entries(M.normWeights(S.cfg[o])).map(([k, v]) => `${esc(M.shortLabel(k))} ${fmt(100 * v, 1)} %`).join(', ')}. The MCDA is recalculated; RF results and hotspots are updated or marked outdated.`; } };
  }
  // weights
  let m;
  if ((m = t.match(/(increase|raise|boost|strengthen|more|decrease|reduce|lower|weaken|less)\b.*?(importance|weight|influence)?/)) && factorIn(t) && /(importance|weight|influence|increase|decrease|reduce|raise|boost|lower)/.test(t)) {
    const id = factorIn(t), f = S.cfg[o].factors.find(x => x.id === id);
    if (!f || !f.on) return { calls: [], run: () => `${esc(M.shortLabel(id))} is not a criterion of the ${o} model. Say “add ${esc(M.shortLabel(id).toLowerCase())} as a criterion” first.` };
    const pct = +(t.match(/(\d+(\.\d+)?)\s*%/)?.[1] ?? 50), up = /increase|raise|boost|strengthen|more/.test(m[1]);
    const nw = f.w * (up ? 1 + pct / 100 : Math.max(0, 1 - pct / 100));
    const before = M.normWeights(S.cfg[o])[id]; const sim = { ...S.cfg[o], factors: S.cfg[o].factors.map(x => x.id === id ? { ...x, w: nw } : x) }; const after = M.normWeights(sim)[id];
    return { calls: [`setWeight("${o}", "${id}", ${fmt(nw, 3)})`, `recompute("${o}")`], confirm: `${up ? 'Increase' : 'Decrease'} the ${o.toLowerCase()} weight of <b>${esc(M.shortLabel(id))}</b> by ${pct} %: normalised share ${fmt(100 * before, 1)} % → ${fmt(100 * after, 1)} %?`,
      run: () => { A.setWeight(o, id, nw); return `Weight applied: ${esc(M.shortLabel(id))} now ${fmt(100 * after, 1)} % of the ${o} model. The MCDA is recalculated for all scenarios.`; } };
  }
  if ((m = t.match(/(?:set|make).*?(?:weight|importance).*?(\d+(\.\d+)?)\s*%/)) && factorIn(t)) {
    const id = factorIn(t), share = +m[1] / 100, cfg = S.cfg[o], f = cfg.factors.find(x => x.id === id);
    if (!f || !f.on || share <= 0 || share >= 1) return { calls: [], run: () => 'Please give a share between 0 and 100 % for an active criterion.' };
    const rest = M.activeFactors(cfg).filter(x => x.id !== id).reduce((s, x) => s + x.w, 0), nw = share / (1 - share) * rest;
    return { calls: [`setWeight("${o}", "${id}", ${fmt(nw, 3)})`], confirm: `Set the ${o.toLowerCase()} weight of <b>${esc(M.shortLabel(id))}</b> to ${fmt(100 * share, 1)} % (other weights keep their proportions)?`, run: () => { A.setWeight(o, id, nw); return `Done: ${esc(M.shortLabel(id))} = ${fmt(100 * share, 1)} %.`; } };
  }
  if (/(equal|expert|ahp).*weight|weight.*(equal|expert|ahp)/.test(t)) {
    const p = /equal/.test(t) ? 'equal' : /invert/.test(t) ? 'ahp_inverted' : /ahp|pairwise/.test(t) ? 'ahp_row' : o === 'Production' ? 'expert_vector' : 'ahp_row';
    return { calls: [`applyPreset("${o}", "${p}")`], confirm: `Apply <b>${A.presetName(p)}</b> to the ${o} model?`, run: () => { A.applyPreset(o, p); A.setStage(2); return `${A.presetName(p)} applied: ${Object.entries(D.man.weights.configurations[o][p]).map(([k, v]) => `${esc(M.shortLabel(k))} ${fmt(100 * v, 0)} %`).join(', ')}.`; } };
  }
  if (/^(add|include|use)\b/.test(t) && factorIn(t) && /criterion|factor|predictor|add|include/.test(t)) {
    const id = factorIn(t); if (!S.cfg[o].factors.find(x => x.id === id)) return { calls: [], run: () => `${esc(M.shortLabel(id))} cannot be added (climate scenario layers are already represented by temperature/precipitation).` };
    return { calls: [`toggleFactor("${o}", "${id}", true)`], confirm: `Add <b>${esc(M.factorLabel(id))}</b> to the ${o} model (linear increasing membership, 1st–99th percentile; adjust in Stage 2)?`, run: () => { A.toggleFactor(o, id, true); S.selFactor[o] = id; A.setStage(2); return `${esc(M.shortLabel(id))} added. Check its membership direction in Stage 2.`; } };
  }
  if (/^(remove|drop|exclude)\b/.test(t) && factorIn(t)) {
    const id = factorIn(t); return { calls: [`toggleFactor("${o}", "${id}", false)`], confirm: `Remove <b>${esc(M.shortLabel(id))}</b> from the ${o} model?`, run: () => { A.toggleFactor(o, id, false); return `${esc(M.shortLabel(id))} removed.`; } };
  }
  // modelling
  if (/(calculat|run|compute|recalc).*(mcda|model|index|suitab|relevance)/.test(t)) return { calls: [`recompute("${o}")`, `showMode({kind:"class", obj:"${o}", scen:"${sc || S.scenario}"})`], run: async () => {
    const R = await A.recompute(o, 'agent request'); A.setStage(3); await A.showMode({ kind: 'class', obj: o, scen: sc || S.scenario });
    return `${o} MCDA calculated (${fmt(R.ms, 0)} ms). High relevance: ${M.SCEN.map(s => `${s} ${fmt(M.classCounts(R.cls[s]).high, 1)} %`).join(' · ')}. ${R.reference ? 'Reference configuration.' : 'Custom configuration (breaks = its own baseline quintiles).'}`; } };
  if (/train|fit|learn/.test(t) && /\brf\b|random forest|surrogate|model|machine/.test(t)) return { calls: [`setStage(4)`, `trainRF("${o}")`], run: async () => {
    A.setStage(4); const R = await A.busy('Training Random Forest surrogate', () => A.trainRF(o, (p, st) => { document.getElementById('busyTxt').textContent = `${st} ${(100 * p).toFixed(0)} %`; }));
    await A.showMode({ kind: 'rf', obj: o, what: 'pred', scen: 'Baseline' });
    return `RF surrogate trained in this browser on ${fmt(R.n, 0)} samples: spatial-block CV R² ${fmt(R.cv.r2, 3)}, MAE ${fmt(R.cv.mae, 4)}. SSP5-8.5 transfer R² ${fmt(R.transfer['SSP5-8.5'].all.r2, 3)} (novel climate ${R.transfer['SSP5-8.5'].novel ? fmt(R.transfer['SSP5-8.5'].novel.r2, 3) : '–'}). This is agreement with the MCDA, not independent validation.`; } };
  if (/compare/.test(t) && /\brf\b|random forest|surrogate/.test(t) && /mcda/.test(t)) return { calls: [`setStage(4)`, `showMode({kind:"rf", what:"resid"})`], run: async () => {
    const R = S.rf[o]; A.setStage(4); if (!R) return `No RF surrogate has been trained for ${o} yet. Say “train an RF surrogate”.`;
    await A.showMode({ kind: 'rf', obj: o, what: 'resid', scen: sc || 'Baseline' }); const tr = R.transfer[sc || 'Baseline'];
    return `${o}, ${sc || 'Baseline'}: R² ${fmt(tr.all.r2, 3)}, MAE ${fmt(tr.all.mae, 4)} over ${fmt(tr.all.n, 0)} cells${A.rfStale(o) ? ' — <b>outdated</b>: the MCDA changed after training' : ''}. The map shows RF − MCDA residuals.`; } };
  if (/compare|versus|vs\.?|change/.test(t) && (sc && sc !== 'Baseline' || /scenario|future|climate/.test(t))) {
    const s = sc && sc !== 'Baseline' ? sc : 'SSP5-8.5';
    return { calls: ['setStage(5)', `setScenario("${s}")`, `showMode({kind:"types", scen:"${s}"})`], run: async () => {
      A.setStage(5); A.setScenario(s); await A.showMode({ kind: 'types', scen: s });
      const b = M.typeShares(S.types.Baseline).shares, f = M.typeShares(S.types[s]).shares, tp = M.transitions(S.res.Production.cls.Baseline, S.res.Production.cls[s]), td = M.transitions(S.res.Degradation.cls.Baseline, S.res.Degradation.cls[s]);
      return `Baseline → ${s} (fixed baseline thresholds): types I/II/III/IV ${b.map(v => fmt(v, 1)).join('/')} % → ${f.map(v => fmt(v, 1)).join('/')} %. Production: ${fmt(tp.down, 1)} % of the domain moves to a lower class; degradation: ${fmt(td.up, 1)} % moves higher.`; } };
  }
  if (/emerg|new|future/.test(t) && /restor|adapt|type iii|\biii\b/.test(t)) {
    const s = sc && sc !== 'Baseline' ? sc : 'SSP5-8.5';
    return { calls: ['setStage(5)', `showMode({kind:"emerging", scen:"${s}"})`, `setLteFilter("em")`], run: async () => {
      A.setStage(5); A.setScenario(s); await A.showMode({ kind: 'emerging', scen: s }); setLteFilter('em');
      let e = 0; const b = S.types.Baseline, f = S.types[s]; for (let i = 0; i < D.n; i++) if (f[i] === 3 && b[i] !== 3) e++;
      const sites = M.lteSites(S.lte, x => x.type[s] === 3 && x.type.Baseline !== 3).length;
      return `${km2(e)} (${fmt(100 * e / D.n, 1)} % of the domain) become restoration and adaptation environments (type III) under ${s}; ${sites} existing LTE locations lie in these areas (highlighted).`; } };
  }
  if (/lte|experiment|field trial/.test(t)) {
    const s = sc || (S.scenario === 'Baseline' ? 'Baseline' : S.scenario);
    return { calls: ['setStage(5)', `filterLTE(class("${o}", "${s}") >= 4)`], run: () => {
      A.setStage(5); S.lteKey = 'rel'; S.lteFilter = (e) => e.cls[o + s] >= 4; A.map.showLTE = true; document.getElementById('tglLTE').classList.add('on'); A.updatePoints();
      const n = M.lteSites(S.lte, S.lteFilter).length, all = M.lteSites(S.lte).length;
      return `${n} of ${all} valid LTE locations lie in high ${o.toLowerCase()} relevance (classes 4–5) under ${s}; only these are shown. Say “show all LTEs” in Stage 5 (Highlight → All) to reset.`; } };
  }
  if (/persist/.test(t)) return { calls: ['setStage(5)', `showMode({kind:"persist", obj:"${o}"})`], run: async () => { A.setStage(5); await A.showMode({ kind: 'persist', obj: o }); return `Persistence of high ${o.toLowerCase()} relevance across the three scenarios is shown.`; } };
  if (/\btypes?\b|research environment/.test(t)) { const s = sc || S.scenario; return { calls: ['setStage(5)', `showMode({kind:"types", scen:"${s}"})`], run: async () => { A.setStage(5); await A.showMode({ kind: 'types', scen: s }); return `Research environment types under ${s}: ${M.typeShares(S.types[s]).shares.map((v, k) => `${['I', 'II', 'III', 'IV'][k]} ${fmt(v, 1)} %`).join(', ')}.`; } }; }
  if (/sensitiv/.test(t)) return { calls: ['setStage(3)', `sensitivityOAT("${o}")`], run: async () => { A.setStage(3); S.sens[o] = await A.busy('Sensitivity analysis', () => M.sensitivityOAT(o, S.cfg[o])); A.setStage(3); const w = S.sens[o].slice(1).sort((a, b) => a.jb - b.jb)[0]; return `One-at-a-time ±25 % weight sensitivity done. Most influential: ${esc(w.label)} (Jaccard of high relevance ${fmt(w.jb, 3)} at baseline).`; } };
  if (/export|download|save/.test(t)) {
    const what = /map|png|image/.test(t) ? ['png'] : /config|setting|json/.test(t) ? ['cfg'] : /lte|experiment/.test(t) ? ['lte'] : /tif|raster/.test(t) ? ['tif'] : ['stats', 'cfg', 'png'];
    return { calls: what.map(w => `export("${w}")`), run: async () => { for (const w of what) await exportItem(w); return `Exported: ${what.map(w => ({ png: 'map (PNG)', cfg: 'configuration (JSON)', lte: 'LTE table (CSV)', stats: 'statistics (CSV)', tif: 'map raster (GeoTIFF)' }[w])).join(', ')}.`; } };
  }
  const c = countryIn(t);
  if (c && /zoom|focus|show|go|country|in\b/.test(t)) return { calls: [`setCountry("${c.ISO}")`], run: () => { A.setCountry(c.ISO); return c.status === 'modelled' ? `Focused on ${c.NAME}; statistics now refer to this country.` : `${c.NAME} is not modelled (no agricultural mask / criteria coverage); zoomed only.`; } };
  if (/europe|all countries|whole|full extent/.test(t)) return { calls: ['setCountry("")'], run: () => { A.setCountry(''); return 'Showing all 25 modelled countries.'; } };
  if (/class/.test(t)) { const s = sc || S.scenario; return { calls: [`showMode({kind:"class", obj:"${o}", scen:"${s}"})`], run: async () => { A.setStage(3); await A.showMode({ kind: 'class', obj: o, scen: s }); return `${o} relevance classes, ${s}.`; } }; }
  if (/(show|display|map|view|plot)/.test(t) && layerIn(t, sc)) { const id = layerIn(t, sc); return { calls: [`showMode({kind:"layer", id:"${id}"})`], run: async () => { A.setStage(1); await A.showMode({ kind: 'layer', id }); const L = D.meta.get(id); return `${esc(L.label)} (${esc(L.unit)}): median ${fmt(L.stats.p50, 2)}, 1st–99th percentile ${fmt(L.stats.p01, 2)}–${fmt(L.stats.p99, 2)}. Source: ${esc(L.source)}`; } }; }
  if (objIn(t)) return { calls: [`setObjective("${o}")`], run: () => { A.setObjective(o); return `Objective set to <b>${o}</b>.`; } };
  return null;
}
function summary() {
  const lines = M.OBJECTIVES.map(o => { const R = S.res[o]; return `<b>${o}</b>: ${A.presetName(S.cfg[o].preset)}, ${M.activeFactors(S.cfg[o]).length} criteria, high relevance ${M.SCEN.map(s => fmt(M.classCounts(R.cls[s]).high, 1)).join(' / ')} %${S.rf[o] ? `, RF CV R² ${fmt(S.rf[o].cv.r2, 3)}${A.rfStale(o) ? ' (outdated)' : ''}` : ''}`; });
  return `Stage ${S.stage}, objective ${S.objective}, ${S.country ? countryInfo(S.country).NAME : 'Europe'}.<br>${lines.join('<br>')}`;
}

// ------------------------------------------------------------------ UI
const log = () => document.getElementById('agentLog');
export function initAgent() {
  const ag = document.getElementById('agent'), tg = document.getElementById('agentToggle');
  const open = (v) => { ag.classList.toggle('open', v); tg.setAttribute('aria-expanded', v); A.map.resize(); A.map.render(); };
  tg.addEventListener('click', () => open(!ag.classList.contains('open')));
  document.getElementById('agentForm').addEventListener('submit', (e) => { e.preventDefault(); const i = document.getElementById('agentIn'); const q = i.value; i.value = ''; open(true); ask(q); });
  log().addEventListener('click', (e) => { const a = e.target.closest('[data-try]'); if (a) { e.preventDefault(); ask(a.dataset.try); } });
  log().innerHTML = `<div class="msg"><span class="a">Ask in plain English — e.g. <a href="#" data-try="help">help</a>. Every request is mapped to named application functions shown below; configuration changes wait for your confirmation.</span></div>`;
}
export async function ask(q) {
  if (!q.trim()) return;
  const el = document.createElement('div'); el.className = 'msg'; log().appendChild(el);
  const I = interpret(q);
  const head = `<div class="q">› ${esc(q)}</div>`;
  if (!I) { el.classList.add('err'); el.innerHTML = head + `<div class="a">Not recognised. This interpreter uses fixed rules; type <a href="#" data-try="help">help</a> for supported requests.</div>`; log().scrollTop = 1e9; return; }
  const calls = I.calls.map(c => `<span class="fn">${esc(c)}</span>`).join('');
  const exec = async () => {
    el.innerHTML = head + calls + `<div class="a">Running…</div>`;
    try { const r = await I.run(); el.innerHTML = head + calls + `<div class="a">${r}</div>`; }
    catch (e) { el.classList.add('err'); el.innerHTML = head + calls + `<div class="a">Error: ${esc(e.message)}</div>`; }
    log().scrollTop = 1e9;
  };
  if (I.confirm) {
    el.innerHTML = head + calls + `<div class="a">${I.confirm}</div><div class="pend"><button class="ok">Apply</button><button>Cancel</button><span class="muted">human review required</span></div>`;
    const [ok, no] = el.querySelectorAll('.pend button');
    ok.onclick = exec; no.onclick = () => { el.innerHTML = head + calls + `<div class="a muted">Cancelled — nothing changed.</div>`; };
  } else await exec();
  log().scrollTop = 1e9;
}
