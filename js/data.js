// SuitLTE-AI — data access: manifest, domain grid, quantised layers (lazy), vectors, LTE records.
// All values are original environmental values from data_study16122026_2.lpkx (see app/data/manifest.json).

export const D = { man: null, grid: null, n: 0, cellPix: null, cellRow: null, cellCol: null, country: null,
  layers: new Map(), meta: new Map(), lte: null, countries: null, hill: null, base: 'data/', refs: null, sh: null };

async function bytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Cannot load ${url} (${r.status})`);
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b) {           // gzip payload (served without Content-Encoding)
    const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
    b = new Uint8Array(await new Response(s).arrayBuffer());
  }
  return b;
}

export async function loadCore(onStep = () => {}) {
  onStep('Reading manifest');
  D.man = await (await fetch(D.base + 'manifest.json', { cache: 'no-cache' })).json();
  D.grid = D.man.grid;
  const pub = D.man.publication;
  if (pub && pub.functional === false) { const e = new Error('withheld'); e.publication = pub; throw e; }   // public build without required data
  for (const L of D.man.layers) D.meta.set(L.id, L);
  onStep('Reading analytical domain');
  const bits = await bytes(D.base + 'domain.bin');
  const { width: w, height: h, cells } = D.grid;
  const pix = new Int32Array(cells); let k = 0;
  for (let j = 0, N = w * h; j < N; j++) if ((bits[j >> 3] >> (7 - (j & 7))) & 1) pix[k++] = j;
  if (k !== cells) throw new Error('Domain size mismatch');
  D.n = cells; D.cellPix = pix;
  D.cellRow = new Int32Array(cells); D.cellCol = new Int32Array(cells);
  for (let i = 0; i < cells; i++) { D.cellRow[i] = (pix[i] / w) | 0; D.cellCol[i] = pix[i] % w; }
  D.country = await bytes(D.base + 'country.bin');
  onStep('Reading boundaries and LTE locations');
  const [c, l] = await Promise.all([fetch(D.base + 'countries.json').then(r => r.json()), fetch(D.base + 'lte.json').then(r => r.json())]);
  D.countries = c; D.lte = l;
  // central editable configuration: dataset references and illustrative stakeholder profiles (config/*.json)
  const opt = (u) => fetch(u, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
  [D.refs, D.sh] = await Promise.all([opt('config/references.json'), opt('config/stakeholder_profiles.json')]);
  D.hill = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = D.base + 'hillshade.png'; });
}

// Layer: quantised codes + linear decoding. q[i] -> value = q*scale+offset ; nodata code -> NaN
export async function layer(id) {
  if (D.layers.has(id)) return D.layers.get(id);
  const m = D.meta.get(id);
  if (!m) throw new Error(`Unknown layer ${id}`);
  const p = (async () => {
    const b = await bytes(D.base + m.file);
    let q;
    if (m.encoding === 'u8') q = b;
    else {
      const n = D.n; q = new Uint16Array(n); let prev = 0;
      for (let i = 0; i < n; i++) { prev = (prev + ((b[i] << 8) | b[n + i])) & 0xffff; q[i] = prev; }
    }
    const L = { id, m, q, scale: m.scale, offset: m.offset, nodata: m.nodata, size: m.encoding === 'u8' ? 256 : 65536 };
    L.value = (i) => (q[i] === L.nodata ? NaN : q[i] * L.scale + L.offset);
    return L;
  })();
  D.layers.set(id, p);
  return p;
}

export const layersLoaded = (ids) => Promise.all(ids.map(layer));

// cell index of an image pixel (binary search; cellPix is sorted)
export function cellAt(row, col) {
  const { width: w, height: h } = D.grid;
  if (row < 0 || col < 0 || row >= h || col >= w) return -1;
  const t = row * w + col; let lo = 0, hi = D.n - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1, v = D.cellPix[m]; if (v === t) return m; if (v < t) lo = m + 1; else hi = m - 1; }
  return -1;
}
export const worldToRC = (x, y) => [Math.floor((D.grid.y0 - y) / D.grid.res), Math.floor((x - D.grid.x0) / D.grid.res)];

export function countryInfo(code) { return D.man.countries.find(c => c.code === code); }
export function countryByIso(iso) { return D.man.countries.find(c => c.ISO === iso); }

// ETRS89 / LAEA Europe (EPSG:3035) inverse projection, GRS80 (Snyder 1987, eqs. 24-xx)
const A = 6378137, F = 1 / 298.257222101, E2 = 2 * F - F * F, E = Math.sqrt(E2), LAT0 = 52 * Math.PI / 180, LON0 = 10 * Math.PI / 180, FE = 4321000, FN = 3210000;
const qf = (s) => (1 - E2) * (s / (1 - E2 * s * s) - Math.log((1 - E * s) / (1 + E * s)) / (2 * E));
const QP = qf(1), B1 = Math.asin(qf(Math.sin(LAT0)) / QP), RQ = A * Math.sqrt(QP / 2),
  DD = A * Math.cos(LAT0) / Math.sqrt(1 - E2 * Math.sin(LAT0) ** 2) / (RQ * Math.cos(B1));
export function toLonLat(x, y) {
  const X = x - FE, Y = y - FN, rho = Math.hypot(X / DD, DD * Y);
  if (rho < 1e-9) return [10, 52];
  const C = 2 * Math.asin(rho / (2 * RQ));
  const beta = Math.asin(Math.cos(C) * Math.sin(B1) + DD * Y * Math.sin(C) * Math.cos(B1) / rho);
  const lon = LON0 + Math.atan2(X * Math.sin(C), DD * rho * Math.cos(B1) * Math.cos(C) - DD * DD * Y * Math.sin(B1) * Math.sin(C));
  const e4 = E2 * E2, e6 = e4 * E2;
  const lat = beta + (E2 / 3 + 31 * e4 / 180 + 517 * e6 / 5040) * Math.sin(2 * beta) + (23 * e4 / 360 + 251 * e6 / 3780) * Math.sin(4 * beta) + (761 * e6 / 45360) * Math.sin(6 * beta);
  return [lon * 180 / Math.PI, lat * 180 / Math.PI];
}
