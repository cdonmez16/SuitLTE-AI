// SuitLTE-AI — dataset reference catalogue (config/references.json) and layer information buttons.
import { D } from './data.js';
import { esc } from './charts.js';

export function openModal(html) { document.getElementById('modalBody').innerHTML = html; document.getElementById('modal').hidden = false; }
export const refFor = (layerId) => D.refs?.datasets.find(d => d.layers.includes(layerId)) || null;
export const infoButton = (layerId, label = '') => refFor(layerId) ? `<button class="info${label ? ' lbl' : ''}" data-info="${esc(layerId)}" title="Dataset reference and resolution">${label ? esc(label) + ' ' : ''}<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="4.9" r="1" fill="currentColor"/></svg></button>` : '';

export function refCard(d, hi = null) {
  const R = D.refs, lyr = d.layers.map(id => D.meta.get(id)).filter(Boolean);
  const units = [...new Set(lyr.map(L => L.unit))];
  const verify = d.verify || [];
  return `<div class="refcard${hi ? ' hi' : ''}" id="ref-${esc(d.id)}"><div class="rc-h"><b>${esc(d.dataset)}</b>${verify.length ? `<span class="badge w" title="Information to be verified by the author">⚑ verify</span>` : ''}</div>
  <dl class="rc">
   <dt>Layers in app</dt><dd>${lyr.length ? lyr.map(L => `<span class="${hi === L.id ? 'hl' : ''}">${esc(L.label)} <code>${esc(L.id)}</code></span>`).join('<br>') : esc(d.also || '—')}${lyr.length && d.also ? `<br><span class="muted">${esc(d.also)}</span>` : ''}</dd>
   <dt>Original resolution</dt><dd>${d.original_resolution ? esc(d.original_resolution) : '<span class="flag">not stated — to be verified</span>'}</dd>
   <dt>Application resolution</dt><dd>${esc(d.application_resolution || (lyr.length ? R.application_resolution : 'not used as a raster layer'))}</dd>
   ${units.length ? `<dt>Units</dt><dd>${units.map(esc).join(' · ')}</dd>` : ''}
   <dt>Provider / source</dt><dd>${esc(d.provider)}${d.url ? ` · <a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.url)}</a>` : ''}</dd>
   <dt>References</dt><dd>${d.references.map(esc).join('; ')}</dd>
   <dt>Copyright / licence</dt><dd>${esc(d.copyright || R.copyright_default)} ${esc(d.licence || R.licence_default)}</dd>
   <dt>Basis</dt><dd class="muted">${esc(d.basis || '')}</dd>
  </dl>${verify.length ? `<ul class="flags">${verify.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : ''}</div>`;
}
export function catalogueHTML() {
  if (!D.refs) return '<div class="warnbox">Reference catalogue (config/references.json) could not be loaded.</div>';
  return `<p class="muted" style="margin:0 0 6px">${esc(D.refs.edit_note)} Source file: <code>config/references.json</code>. Items marked ⚑ need verification.</p><div class="refcat">${D.refs.datasets.map(d => refCard(d)).join('')}</div>`;
}
export function layerInfo(layerId) {
  const d = refFor(layerId), L = D.meta.get(layerId); if (!d) return;
  openModal(`<h2>${esc(L?.label || layerId)}</h2><p class="muted" style="margin:0 0 8px">Dataset reference · application layer <code>${esc(layerId)}</code>${L ? ` · ${esc(L.unit)} · ${L.encoding === 'u8' ? 'exact 8-bit values' : `16-bit, max. quantisation error ${L.max_quantisation_error.toPrecision(2)}`}` : ''}</p>${refCard(d, layerId)}
  <div class="warnbox">Public redistribution, commercial use and institutional IP permissions are <b>not confirmed</b>. The data remain the property of the provider.</div>
  <p><a href="#" data-open="credits">Full reference catalogue in Data &amp; credits →</a></p>`);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-info]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); layerInfo(b.dataset.info);
}, true);
