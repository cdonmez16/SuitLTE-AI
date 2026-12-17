// SuitLTE-AI — compact SVG charts (original, dependency-free)
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmt = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–';
export const km2 = (v) => v >= 1e6 ? fmt(v / 1e6, 2) + ' M km²' : v >= 1e3 ? fmt(v / 1e3, 0) + 'k km²' : fmt(v, 0) + ' km²';

// stacked horizontal bars: rows [{label, parts:[{v,color,title}]}], values in %
export function stacked(rows, { w = 350, rh = 18, gap = 7, lw = 70 } = {}) {
  const h = rows.length * (rh + gap);
  let s = `<svg class="ch" viewBox="0 0 ${w} ${h}">`;
  rows.forEach((r, k) => {
    const y = k * (rh + gap); let x = lw;
    s += `<text class="lab" x="0" y="${y + rh * 0.68}">${esc(r.label)}</text>`;
    for (const p of r.parts) {
      const pw = (w - lw) * p.v / 100;
      s += `<rect x="${x}" y="${y}" width="${Math.max(0, pw)}" height="${rh}" fill="${p.color}"><title>${esc(p.title || '')}: ${fmt(p.v)} %</title></rect>`;
      if (pw > 26) s += `<text x="${x + pw / 2}" y="${y + rh * 0.68}" text-anchor="middle" style="fill:${p.ink || '#fff'};font-weight:600">${fmt(p.v, 0)}</text>`;
      x += pw;
    }
  });
  return s + '</svg>';
}
// grouped vertical bars: cats [label], series [{name,color,values[]}]
export function grouped(cats, series, { w = 350, h = 130, max = null, unit = '%' } = {}) {
  const m = max ?? Math.max(1, ...series.flatMap(s => s.values)) * 1.08, pl = 26, pb = 18, cw = (w - pl) / cats.length, bw = Math.min(16, (cw - 8) / series.length);
  let s = `<svg class="ch" viewBox="0 0 ${w} ${h}">`;
  for (let t = 0; t <= 4; t++) { const y = (h - pb) * (1 - t / 4); s += `<line x1="${pl}" x2="${w}" y1="${y}" y2="${y}" stroke="#E6ECF0"/><text x="${pl - 4}" y="${y + 3}" text-anchor="end">${fmt(m * t / 4, 0)}</text>`; }
  cats.forEach((c, i) => {
    const x0 = pl + i * cw + (cw - bw * series.length) / 2;
    series.forEach((se, j) => { const v = se.values[i], bh = (h - pb) * v / m; s += `<rect x="${x0 + j * bw}" y="${h - pb - bh}" width="${bw - 1.5}" height="${bh}" fill="${se.color}" rx="1.5"><title>${esc(se.name)} · ${esc(c)}: ${fmt(v)} ${unit}</title></rect>`; });
    s += `<text x="${pl + i * cw + cw / 2}" y="${h - 4}" text-anchor="middle" class="lab">${esc(c)}</text>`;
  });
  return s + '</svg>';
}
export function legendRow(items) { return `<div class="pills" style="gap:10px;margin:2px 0 4px">${items.map(i => `<span style="font-size:11px;color:var(--ink-2);display:inline-flex;align-items:center;gap:4px"><i style="width:10px;height:10px;border-radius:2px;background:${i.color};display:inline-block"></i>${esc(i.label)}</span>`).join('')}</div>`; }
// horizontal bars [{label,value,color}]
export function hbars(items, { w = 350, rh = 15, lw = 120, max = null, d = 1, unit = '' } = {}) {
  const m = max ?? Math.max(...items.map(i => i.value)) * 1.05, h = items.length * (rh + 5);
  let s = `<svg class="ch" viewBox="0 0 ${w} ${h}">`;
  items.forEach((it, k) => { const y = k * (rh + 5), bw = (w - lw - 44) * it.value / m; s += `<text class="lab" x="0" y="${y + rh * .75}">${esc(it.label)}</text><rect x="${lw}" y="${y}" width="${Math.max(0, bw)}" height="${rh}" rx="2" fill="${it.color || '#507E98'}"/><text x="${lw + bw + 4}" y="${y + rh * .75}">${fmt(it.value, d)}${unit}</text>`; });
  return s + '</svg>';
}
// 5x5 transition matrix (% of domain), rows = from, cols = to
export function matrix(M, n, labels, { w = 350 } = {}) {
  const c = (w - 70) / 5, h = c * 5 + 30; let s = `<svg class="ch" viewBox="0 0 ${w} ${h}">`;
  const max = Math.max(...M.flat()) / n * 100;
  labels.forEach((l, j) => { s += `<text x="${70 + j * c + c / 2}" y="10" text-anchor="middle">${esc(l)}</text><text x="64" y="${22 + j * c + c / 2}" text-anchor="end">${esc(l)}</text>`; });
  M.forEach((row, i) => row.forEach((v, j) => {
    const p = 100 * v / n, a = Math.sqrt(p / max);
    const col = i === j ? `rgba(80,126,152,${0.12 + 0.75 * a})` : j > i ? `rgba(201,112,62,${0.1 + 0.8 * a})` : `rgba(44,95,134,${0.1 + 0.8 * a})`;
    s += `<rect x="${70 + j * c}" y="${16 + i * c}" width="${c - 2}" height="${c - 2}" rx="2" fill="${col}"><title>${labels[i]} → ${labels[j]}: ${fmt(p, 2)} %</title></rect><text x="${70 + j * c + c / 2 - 1}" y="${16 + i * c + c / 2 + 3}" text-anchor="middle" style="fill:${a > .55 ? '#fff' : '#1E2B35'}">${p >= 0.05 ? fmt(p, p < 10 ? 1 : 0) : ''}</text>`;
  }));
  return s + `<text x="0" y="${h - 2}">rows: from · columns: to (% of domain)</text></svg>`;
}
// density scatter from a 2D histogram (G x G), axes 0..1
export function density(H, G, { w = 350, lo = 0, hi = 1, xl = 'MCDA index', yl = 'RF prediction' } = {}) {
  const pl = 30, pb = 24, sz = Math.min(w - pl, 260), c = sz / G, max = Math.max(...H);
  let s = `<svg class="ch" viewBox="0 0 ${pl + sz + 6} ${sz + pb + 4}">`;
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
    const v = H[i * G + j]; if (!v) continue; const a = Math.pow(Math.log1p(v) / Math.log1p(max), 0.9);
    s += `<rect x="${pl + i * c}" y="${sz - (j + 1) * c}" width="${c + .3}" height="${c + .3}" fill="rgba(36,63,82,${0.08 + 0.92 * a})"/>`;
  }
  s += `<line x1="${pl}" y1="${sz}" x2="${pl + sz}" y2="0" stroke="#C9703E" stroke-width="1.2" stroke-dasharray="4 3"/>`;
  s += `<rect x="${pl}" y="0" width="${sz}" height="${sz}" fill="none" stroke="#C9D4DD"/>`;
  [lo, (lo + hi) / 2, hi].forEach((t, k) => { s += `<text x="${pl + k * sz / 2}" y="${sz + 12}" text-anchor="middle">${fmt(t, 2)}</text><text x="${pl - 4}" y="${sz - k * sz / 2 + 3}" text-anchor="end">${fmt(t, 2)}</text>`; });
  s += `<text x="${pl + sz / 2}" y="${sz + 23}" text-anchor="middle" class="lab">${esc(xl)}</text><text x="8" y="${sz / 2}" transform="rotate(-90 8 ${sz / 2})" text-anchor="middle" class="lab">${esc(yl)}</text>`;
  return s + '</svg>';
}
export { esc };
