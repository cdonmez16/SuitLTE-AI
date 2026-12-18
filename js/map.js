// SuitLTE-AI — lightweight GIS map renderer (original implementation, Canvas 2D, EPSG:3035 grid space).
// Map units = analytical grid cells (1 km); x right, y down from the grid origin.
import { D } from './data.js';
import { packHex } from './colors.js';

export class MapView {
  constructor(el, canvas) {
    this.el = el; this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.view = { cx: 0, cy: 0, k: 0.2 };
    this.raster = document.createElement('canvas'); this.raster.width = D.grid.width; this.raster.height = D.grid.height;
    this.img = this.raster.getContext('2d').createImageData(D.grid.width, D.grid.height);
    this.u32 = new Uint32Array(this.img.data.buffer);
    this.showLTE = true; this.showBorders = true; this.points = []; this.hiPoint = null; this.buffers = null;
    this.onClick = () => {}; this.onHover = () => {}; this.onView = () => {};
    this.buildPaths(); this.events(); this.resize(); this.fit();
    new ResizeObserver(() => { this.resize(); this.render(); }).observe(el);
  }
  g(x, y) { return [(x - D.grid.x0) / D.grid.res, (D.grid.y0 - y) / D.grid.res]; }
  buildPaths() {
    this.study = new Path2D(); this.context = new Path2D(); this.nm = new Path2D(); this.labels = [];
    for (const f of D.countries.features) {
      const P = f.status === 'context' ? this.context : f.status === 'not modelled' ? this.nm : this.study;
      let best = null, ba = 0;
      for (const poly of f.polys) for (const [ri, ring] of poly.entries()) {
        let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
        ring.forEach(([x, y], i) => { const [gx, gy] = this.g(x, y); i ? P.lineTo(gx, gy) : P.moveTo(gx, gy); minx = Math.min(minx, gx); maxx = Math.max(maxx, gx); miny = Math.min(miny, gy); maxy = Math.max(maxy, gy); });
        P.closePath();
        if (ri === 0 && (maxx - minx) * (maxy - miny) > ba) { ba = (maxx - minx) * (maxy - miny); best = [(minx + maxx) / 2, (miny + maxy) / 2]; }
      }
      if (f.status !== 'context' && best) this.labels.push({ iso: f.iso, name: f.name, at: best, area: ba, nm: f.status === 'not modelled' });
    }
  }
  resize() {
    const r = this.el.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    this.W = r.width; this.H = r.height; this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d); this.dpr = d;
  }
  fit(bbox) {   // bbox in grid units [x0,y0,x1,y1]
    const b = bbox || [0, 0, D.grid.width, D.grid.height];
    const k = Math.min(this.W / (b[2] - b[0]), this.H / (b[3] - b[1])) * 0.92;
    this.view = { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, k };
    this.render(); this.onView(this.view);
  }
  zoom(f, sx = this.W / 2, sy = this.H / 2) {
    const v = this.view, gx = v.cx + (sx - this.W / 2) / v.k, gy = v.cy + (sy - this.H / 2) / v.k;
    const kFit = Math.min(this.W / D.grid.width, this.H / D.grid.height);   // never smaller than ~70 % of the full-extent view
    const k = Math.max(0.7 * kFit, Math.min(40, v.k * f));
    this.view = { k, cx: gx - (sx - this.W / 2) / k, cy: gy - (sy - this.H / 2) / k };
    this.render(); this.onView(this.view);
  }
  screenToGrid(sx, sy) { const v = this.view; return [v.cx + (sx - this.W / 2) / v.k, v.cy + (sy - this.H / 2) / v.k]; }
  gridToScreen(gx, gy) { const v = this.view; return [(gx - v.cx) * v.k + this.W / 2, (gy - v.cy) * v.k + this.H / 2]; }

  // paint the analytical raster: colorOf(i) -> packed RGBA (uint32) for domain cell i
  paint(colorOf, dimSel = null) {
    const u = this.u32, pix = D.cellPix; u.fill(0);
    for (let i = 0; i < D.n; i++) {
      let c = colorOf(i);
      if (dimSel && !dimSel[i]) c = (c & 0x00ffffff) | (60 << 24);
      u[pix[i]] = c;
    }
    this.raster.getContext('2d').putImageData(this.img, 0, 0);
    this.render();
  }
  render() {
    if (this.raf) return;   // next animation frame; timer fallback where frames are throttled (hidden/headless pages)
    const go = () => { if (!this.raf) return; cancelAnimationFrame(this.raf); clearTimeout(this.rafT); this.raf = 0; this.draw(this.ctx, this.W, this.H, this.view, this.dpr); };
    this.raf = requestAnimationFrame(go); this.rafT = setTimeout(go, 120);
  }
  draw(ctx, W, H, v, dpr = 1, opts = {}) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, W, H); }
    const T = () => ctx.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * (W / 2 - v.cx * v.k), dpr * (H / 2 - v.cy * v.k));
    T();
    ctx.fillStyle = '#F1F3F4'; ctx.fill(this.context); ctx.fillStyle = '#ECEFF1'; ctx.fill(this.study); ctx.fill(this.nm);
    ctx.imageSmoothingEnabled = v.k < 1.5;
    if (D.hill) {   // hillshade only inside study + not-modelled countries (avoids the raster extent edge on context land)
      if (!this.hillClip) { this.hillClip = new Path2D(); this.hillClip.addPath(this.study); this.hillClip.addPath(this.nm); }
      ctx.save(); ctx.clip(this.hillClip); ctx.globalAlpha = 0.85; ctx.drawImage(D.hill, 0, 0); ctx.restore(); }
    ctx.drawImage(this.raster, 0, 0);
    if (!this.hatch) {
      const p = document.createElement('canvas'); p.width = p.height = 8; const c = p.getContext('2d');
      c.strokeStyle = 'rgba(36,63,82,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 8); c.lineTo(8, 0); c.stroke(); this.hatch = ctx.createPattern(p, 'repeat');
    }
    if (this.showBorders) {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(120,135,145,.55)'; ctx.lineWidth = 0.7 / v.k; ctx.stroke(this.context);
      this.hatch.setTransform?.(new DOMMatrix([1 / v.k, 0, 0, 1 / v.k, 0, 0])); ctx.fillStyle = this.hatch; ctx.fill(this.nm);
      ctx.strokeStyle = 'rgba(36,63,82,.75)'; ctx.lineWidth = 0.8 / v.k; ctx.stroke(this.study); ctx.stroke(this.nm);
    }
    if (this.showLTE && this.buffers && this.buffers.r > 0) {   // transparent LTE buffers: true radius in EPSG:3035 grid units
      const r = this.buffers.r, a = new Path2D(), o = new Path2D();
      for (const p of this.points) { const P = p.assoc ? a : o; P.moveTo(p.gx + r, p.gy); P.arc(p.gx, p.gy, r, 0, 6.2832); }
      ctx.fillStyle = 'rgba(36,63,82,.07)'; ctx.fill(a); ctx.fillStyle = 'rgba(36,63,82,.035)'; ctx.fill(o);
      ctx.lineWidth = 0.9 / v.k; ctx.strokeStyle = 'rgba(36,63,82,.55)'; ctx.stroke(a); ctx.strokeStyle = 'rgba(95,115,129,.35)'; ctx.stroke(o);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.showBorders && v.k > 0.28) {
      ctx.font = '600 10px -apple-system,Segoe UI,Arial'; ctx.textAlign = 'center';
      for (const L of this.labels) {
        if (L.area * v.k * v.k < 2500) continue;
        const [x, y] = [(L.at[0] - v.cx) * v.k + W / 2, (L.at[1] - v.cy) * v.k + H / 2];
        if (x < 0 || y < 0 || x > W || y > H) continue;
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.fillStyle = L.nm ? '#7D8A94' : '#243F52';
        const t = v.k > 0.9 ? L.name + (L.nm ? ' (not modelled)' : '') : L.iso; ctx.strokeText(t, x, y); ctx.fillText(t, x, y);
      }
    }
    if (this.showLTE) {
      const r = Math.max(2.2, Math.min(5, 1.6 + v.k * 2));
      for (const p of this.points) {
        const x = (p.gx - v.cx) * v.k + W / 2, y = (p.gy - v.cy) * v.k + H / 2;
        if (x < -5 || y < -5 || x > W + 5 || y > H + 5) continue;
        ctx.beginPath(); ctx.arc(x, y, p === this.hiPoint ? r + 2.5 : r, 0, 6.2832);
        ctx.fillStyle = p.color; ctx.fill(); ctx.lineWidth = p === this.hiPoint ? 2 : 1.1; ctx.strokeStyle = p.stroke || '#fff'; ctx.stroke();
      }
    }
  }
  setPoints(pts) { this.points = pts.map(p => ({ ...p, gx: (p.x - D.grid.x0) / D.grid.res, gy: (D.grid.y0 - p.y) / D.grid.res })); this.render(); }
  hit(sx, sy) {
    if (!this.showLTE) return null; let best = null, bd = 64;
    for (const p of this.points) { const [x, y] = this.gridToScreen(p.gx, p.gy); const d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = p; } }
    return best;
  }
  scale() {     // nice scale bar for current zoom
    const mpp = D.grid.res / this.view.k, target = 110 * mpp, p = 10 ** Math.floor(Math.log10(target));
    const nice = [1, 2, 5, 10].map(m => m * p).filter(m => m <= target).pop();
    return { px: nice / mpp, label: nice >= 1000 ? `${nice / 1000} km` : `${nice} m` };
  }
  events() {
    let down = null, moved = false;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target !== this.cv) return; down = { x: e.clientX, y: e.clientY, v: { ...this.view } }; moved = false;
      this.cv.setPointerCapture(e.pointerId); this.el.classList.add('drag');
    });
    this.el.addEventListener('pointermove', (e) => {
      const r = this.el.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (down) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        this.view = { ...down.v, cx: down.v.cx - dx / down.v.k, cy: down.v.cy - dy / down.v.k }; this.render();
      } else if (e.target === this.cv) this.onHover(...this.screenToGrid(sx, sy));
    });
    this.el.addEventListener('pointerup', (e) => {
      if (!down) return; this.el.classList.remove('drag');
      const r = this.el.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (!moved) this.onClick(...this.screenToGrid(sx, sy), this.hit(sx, sy), sx, sy); else this.onView(this.view);
      down = null;
    });
    this.el.addEventListener('wheel', (e) => {
      e.preventDefault(); const r = this.el.getBoundingClientRect();
      this.zoom(Math.pow(1.0018, -e.deltaY), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    this.el.addEventListener('dblclick', (e) => { const r = this.el.getBoundingClientRect(); this.zoom(2, e.clientX - r.left, e.clientY - r.top); });
  }
}
export const NODATA_PX = packHex('#B9C3CB', 200);
