// SuitLTE-AI — cartographic colour schemes (original; designed around the GIS Navy identity)
export const RAMPS = {
  production: ['#F3F1DA', '#D4E3B0', '#A5CB8F', '#6FAE80', '#3F8A72', '#24655F', '#1D4652'],
  degradation: ['#F7EFDF', '#F0D3A8', '#E3AA74', '#CF7E4F', '#B0553A', '#86372F', '#5A2328'],
  climateT: ['#2F5B7C', '#5E8FAE', '#A9C7D6', '#EDEBD7', '#EBC48A', '#D98B4E', '#A8482E'],
  water: ['#F2E8D2', '#D9DDB8', '#A9CBB4', '#6FAFB4', '#3F8AA6', '#2C6489', '#22405E'],
  soil: ['#F6EFE2', '#E6D2B3', '#CDAE84', '#AD875E', '#87643F', '#5E442B'],
  terrain: ['#E8F0E4', '#C9DDB5', '#E6DDA9', '#D3B482', '#A98663', '#8B7E78', '#F2F2F2'],
  threat: ['#F7F4E3', '#F2DF9A', '#EBB561', '#D9803F', '#B9512F', '#7E2A24'],
  seq: ['#EEF3F6', '#C9DCE7', '#94B9CF', '#5F92B1', '#3D6F8E', '#243F52'],
  diverging: ['#2C5F86', '#6E9DBE', '#B8D2E2', '#F4F2EE', '#EBC1A1', '#CF7E57', '#9C3F2E'],
  // Research Prioritisation heatmaps (hotspot cells; continuous MCDA values above the threshold)
  hsProd: ['#B7DA84', '#8DC565', '#62AA4D', '#3C8C3E', '#1F6D32', '#0D4C24', '#06331A'],
  hsDeg: ['#FDDA63', '#FBB548', '#F58C36', '#E25D2A', '#C23524', '#911B1E', '#5C0E17'],
  hsInt: ['#9BD9CE', '#62BAC6', '#3D94B9', '#3B6EA8', '#434A93', '#3B2A74', '#26164F'],
  hsCtx: ['#F3F5F6', '#E3E8EB', '#CDD5DB'],   // context (below threshold): restrained neutral grey, still continuous
};
export const CLASS_COLORS = {
  Production: ['#EDEBD3', '#C4DBA4', '#82BB86', '#3F8A72', '#1D4F55'],
  Degradation: ['#F5E9D3', '#EBC294', '#D98D5C', '#B5553A', '#6E2A2B'],
};
export const TYPE_COLORS = { 1: '#3F8A5E', 2: '#4F7FA3', 3: '#C9703E', 4: '#CBD3D9' };
export const PERSIST_COLORS = { 1: '#243F52', 2: '#D9803F', 3: '#8FB3C9', 4: '#C8B8D8', 5: '#E1E6EA' };
export const TRANSITION_COLORS = ['#2C5F86', '#6E9DBE', '#B8D2E2', '#EEF0F2', '#EBC1A1', '#CF7E57', '#9C3F2E'];
export const NODATA = '#B9C3CB';

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const pack = ([r, g, b], a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
export const packHex = (h, a = 255) => pack(hex(h), a);
export function rampLUT(stops, n = 256) {
  const c = stops.map(hex), out = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * (c.length - 1), k = Math.min(Math.floor(t), c.length - 2), f = t - k;
    out[i] = pack([0, 1, 2].map(j => Math.round(c[k][j] + (c[k + 1][j] - c[k][j]) * f)));
  }
  return out;
}
export const rampCSS = (stops) => `linear-gradient(90deg,${stops.join(',')})`;
export function rampFor(layerId) {
  if (/^airt/.test(layerId) || /^gdd/.test(layerId) || layerId === 'etp') return 'climateT';
  if (/^prec/.test(layerId) || /wc/.test(layerId)) return 'water';
  if (['sand', 'clay', 'silt', 'soildepth', 'organic', 'Bulk_density'].includes(layerId)) return 'soil';
  if (['elevation', 'slope'].includes(layerId)) return 'terrain';
  if (['erosion', 'salinity', 'compaction'].includes(layerId)) return 'threat';
  if (layerId === 'orig_prod_pre') return 'production';
  if (layerId === 'orig_deg_pre') return 'degradation';
  return 'seq';
}
