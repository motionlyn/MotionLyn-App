'use strict';
/* Renderer: menggambar layer (transform, opacity, blend) + rantai efek + motion blur ke canvas 2D */
(function () {
const mkCv = () => document.createElement('canvas');
/* v0.5.27: kekuatan Buram Gerak (bawaan & XML). 1 = setara AM; 0.5 = rana 180° seperti kamera film, tidak terlalu agresif */
const MB_K = 0.5;
const BLEND = {}; ML.BLENDS.forEach(b => BLEND[b[0]] = b[2]);

function shapePath(sh, w, h) {
  if (sh.am && ML.amShapePath) { const q = ML.amShapePath(sh, w, h); if (q) return q; }
  const p = new Path2D(), x = -w / 2, y = -h / 2;
  if (sh.path) { p.addPath(new Path2D(sh.path.d), { a: w / sh.path.bw * .5, d: h / sh.path.bh * .5 }); return p; } // bentuk bebas AM (<path d>)
  if (sh.kind === 'ellipse') p.ellipse(0, 0, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2);
  else if (sh.kind === 'triangle') { p.moveTo(0, y); p.lineTo(w / 2, h / 2); p.lineTo(-w / 2, h / 2); p.closePath(); }
  else if (sh.kind === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.42 : 1;
      const px = Math.cos(a) * w / 2 * r, py = Math.sin(a) * h / 2 * r;
      i ? p.lineTo(px, py) : p.moveTo(px, py);
    }
    p.closePath();
  } else {
    const r = Math.min(sh.radius || 0, Math.abs(w) / 2, Math.abs(h) / 2);
    if (r > 0) { p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r); p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath(); }
    else p.rect(x, y, w, h);
  }
  return p;
}

/* perekam panjang garis (dipakai Drawing Progress pada bentuk AM) */
function lenPath() {
  let x = 0, y = 0, x0 = 0, y0 = 0;
  const o = { len: 0, moveTo(a, b) { x = x0 = a; y = y0 = b; }, lineTo(a, b) { o.len += Math.hypot(a - x, b - y); x = a; y = b; }, closePath() { o.lineTo(x0, y0); },
    bezierCurveTo(a, b, c, d, e, f) { let px = x, py = y; for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t, qx = u * u * u * x + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * e, qy = u * u * u * y + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * f; o.len += Math.hypot(qx - px, qy - py); px = qx; py = qy; } x = e; y = f; } };
  return o;
}
function shapeLen(sh, w, h) {
  w = Math.abs(w); h = Math.abs(h);
  if (sh.am && ML.amShapePath) { const r = lenPath(); if (ML.amShapePath(sh, w, h, r)) return r.len; }
  if (sh.path) { const el = document.createElementNS('http://www.w3.org/2000/svg', 'path'); el.setAttribute('d', sh.path.d); return el.getTotalLength() * (w / sh.path.bw + h / sh.path.bh) * .25; }
  if (sh.kind === 'ellipse') { const a = w / 2, b = h / 2; return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); }
  if (sh.kind === 'triangle') return w + 2 * Math.hypot(w / 2, h);
  if (sh.kind === 'star') { const q = i => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.42 : 1; return [Math.cos(a) * w / 2 * r, Math.sin(a) * h / 2 * r]; }; let n = 0; for (let i = 0; i < 10; i++) { const A = q(i), B = q((i + 1) % 10); n += Math.hypot(B[0] - A[0], B[1] - A[1]); } return n; }
  const r = Math.min(sh.radius || 0, w / 2, h / 2); return 2 * (w + h) - 8 * r + 2 * Math.PI * r;
}
/** garis tepi bentuk: warna (+alfa), posisi (tengah / dalam / luar), dan efek Drawing Progress */
function strokeShape(ctx, L, p, lt) {
  const sh = L.shape; if (!(sh.strokeW > 0)) return;
  let a = 0, b = 1; const dp = (L.fx || []).find(e => e.type === 'drawprog' && e.on !== false);
  if (dp) { a = ML.clamp(ML.evalAnim(dp.p.start, lt) / 100, 0, 1); b = ML.clamp(ML.evalAnim(dp.p.end, lt) / 100, 0, 1); if (a > b) [a, b] = [b, a]; if (b - a < 1e-4) return; }
  ctx.save();
  let lw = sh.strokeW;
  if (sh.strokeDir === 'inside') { ctx.clip(p); lw *= 2; }
  else if (sh.strokeDir === 'outside') { const o = new Path2D(); o.rect(-1e5, -1e5, 2e5, 2e5); o.addPath(p); ctx.clip(o, 'evenodd'); lw *= 2; }
  if (b - a < 0.9999) { const len = shapeLen(sh, L.bw, L.bh) || 1; ctx.setLineDash([(b - a) * len, len * 2]); ctx.lineDashOffset = -a * len; }
  ctx.lineWidth = lw; ctx.strokeStyle = rgbaOf(sh.strokeColor, sh.strokeA); ctx.lineJoin = 'round'; ctx.stroke(p);
  ctx.restore();
}

/** bingkai gaya AM (L.border) untuk bentuk / foto / video / grup: mengikuti kotak atau bentuk layer, di luar atau di dalam */
function drawBorder(ctx, L) {
  const b = L.border; if (!b || !(b.w > 0)) return;
  let p;
  if (L.type === 'shape') p = shapePath(L.shape, L.bw, L.bh);
  else { const [w, h] = L.frame ? [L.frame.w, L.frame.h] : [L.bw, L.bh]; p = new Path2D(); p.rect(-Math.abs(w) / 2, -Math.abs(h) / 2, Math.abs(w), Math.abs(h)); }
  ctx.save();
  if (b.dir === 'inside') ctx.clip(p); else { const o = new Path2D(); o.rect(-1e5, -1e5, 2e5, 2e5); o.addPath(p); ctx.clip(o, 'evenodd'); }
  ctx.lineWidth = b.w * 2; ctx.strokeStyle = rgbaOf(b.c || '#ffffff', b.a); ctx.lineJoin = 'miter'; ctx.stroke(p);
  ctx.restore();
}
const hasBorder = L => !!(L.border && L.border.w > 0 && (L.type === 'shape' && !L.glb && !L.ph3 || L.type === 'image' || L.type === 'video' || L.type === 'group'));

const textCache = new WeakMap();
ML.textCanvas = function (L) {
  const t = L.text, key = JSON.stringify(t) + (ML.fonts ? ML.fonts.gen : 0), c = textCache.get(L);
  if (c && c.key === key) { L.bw = c.cv.width / c.k; L.bh = c.cv.height / c.k; return c.cv; }
  const own = !!(t.custom && ML.fonts && ML.fonts.has(t.custom)); // font impor; bila belum ada, t.font jadi cadangan
  const font = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${t.size}px ${own ? ML.fonts.css(t.custom) + ', ' : ''}${t.font}`;
  const m = mkCv().getContext('2d'); m.font = font;
  const lines = String(t.text).split('\n'), lh = t.size * 1.25;
  let w = 0; lines.forEach(l => w = Math.max(w, m.measureText(l).width));
  const pad = Math.ceil(t.size * (own ? 0.35 : 0.15) + t.strokeW); // font hias sering menjorok keluar kotaknya
  const bw = Math.max(2, Math.ceil(w + pad * 2)), bh = Math.max(2, Math.ceil(lh * lines.length + pad * 2));
  /* huruf kecil yang nanti diperbesar digambar pada resolusi lebih tinggi supaya tidak pecah; ukuran layer tetap */
  const k = Math.max(1, Math.min(6, Math.ceil(200 / Math.max(1, t.size)), 4096 / bw, 4096 / bh));
  const cv = mkCv(); cv.width = Math.round(bw * k); cv.height = Math.round(bh * k);
  const x = cv.getContext('2d'); x.scale(cv.width / bw, cv.height / bh); x.font = font; x.textBaseline = 'middle'; x.textAlign = t.align; x.lineJoin = 'round';
  const ax = t.align === 'left' ? pad : t.align === 'right' ? bw - pad : bw / 2;
  lines.forEach((l, i) => {
    const y = pad + lh * (i + .5);
    if (t.strokeW > 0) { x.lineWidth = t.strokeW * 2; x.strokeStyle = t.strokeColor; x.strokeText(l, ax, y); }
    if (!t.noFill) { x.fillStyle = t.color; x.fillText(l, ax, y); }
  });
  const kk = cv.width / bw; textCache.set(L, { key, cv, k: kk }); L.bw = bw; L.bh = cv.height / kk;
  return cv;
};

/* v0.5.2 CELAH: L.gap true = celah hidup (cara lama); kosong/false = mati (bawaan), tepi layer tetap penuh & lurus.
   Hanya efek yang melengkungkan, mengguncang, atau memburamkan yang ditangani; glow, outline, 3D, transform, dll. tidak disentuh. */
const GAP_JS = new Set(['oscillate', 'swing', 'swingv2', 'wave', 'wavev2', 'squeeze', 'randdisp', 'randdispv2', 'spin', 'lensblur']);
const GAP_XML = /^(bend|circularripple\d?|displacemap(\d|-radial)?|fractalwarp\d?|glass\d?|omino-glass|gradientdisplace|pinchbulge(\d|inside)?|pixelate\d?|squeeze|stretchsegment|swirl\d?|turbulentdisplace\d?|wavewarp\d?|(box|fastbox|gaussian|lens|motion|spin|vortex|zoom|warp)blur\d?|dblur|chromatic-(vortex|zoom)blur|shake\d?|shake-parts|jitter|randomdisplace|perlindisplace|oscillate\d?|swing\d?|pulsate\d?|spin)$/;
ML.gapFx = type => { const d = ML.FXDEF[type]; return !!d && (d.xml ? GAP_XML.test(d.stem || '') : GAP_JS.has(type)); };
/** efek yang menyebarkan gambar ke luar kotak layer (ubin, ulang, cermin, transform): hasilnya tidak boleh dipotong lagi */
const spreads = type => { const d = ML.FXDEF[type]; return !!d && /^(tiles\d?|tile|hextile|repeat.*|shapefield|kaleido.*|mirror.*|transform\d?|offset\d?)$/.test(d.xml ? d.stem || '' : type); };
const screenFp = (W, H) => ({ A: [1, 0, 0, 1], T: [W / 2, H / 2], Z: [W, H] });
/** layer punya visual (tombol Celah ditampilkan) */
ML.hasVisual = L => !!L && L.type !== 'audio' && !L.k3;
/** layer punya sisi yang bisa diisi; teks, bentuk outline, dan model 3D tanpa latar tidak punya */
const boxed = L => L.ph3 ? true : L.type === 'image' || L.type === 'video' || L.type === 'group' ? true : L.type === 'text' ? false : L.glb ? !!L.glb.map : L.type === 'shape' && !L.shape.noFill;
const isShape = L => L.type === 'shape' && !L.glb && !L.ph3;
/* v0.5.29: pada layer MASK dan bentuk warna polos, tepi layer ADALAH hasil efeknya (buram = tepi lembut).
   Kalau tetap dipotong seperti "Celah mati", efeknya tidak kelihatan sama sekali. Latar polos selayar penuh tetap tanpa celah. */
const edgeIsEffect = (proj, L, tt) => {
  if (/^mask_/.test(L.blend || '')) return true;
  if (!isShape(L) || L.shape.fillMedia || (L.shape.grad && L.shape.grad.on) || L.fx.some(e => e.on && ML.FXDEF[e.type] && ML.FXDEF[e.type].needsBg)) return false;
  const g = ML.geom(L, tt);
  return Math.abs((L.bw || 0) * g.sx) < proj.w * 0.999 || Math.abs((L.bh || 0) * g.sy) < proj.h * 0.999;
};
const shadowOf = (ctx, sd, s) => {
  const n = parseInt(String(sd.c).slice(1), 16) || 0;
  ctx.shadowColor = 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + (sd.a / 100) + ')';
  ctx.shadowBlur = sd.b * s; ctx.shadowOffsetX = sd.x * s; ctx.shadowOffsetY = sd.y * s;
};

/* v0.5.3: foto/video beda ukuran di dalam kotak layer (isi / sesuaikan / regangkan) + isi warna / gradasi / kosong */
const placeMedia = (ctx, L, src, iw, ih) => {
  const W = L.bw, H = L.bh, m = L.mfit;
  if (!m || m === 'stretch' || !iw || !ih) { ctx.drawImage(src, -W / 2, -H / 2, W, H); return; }
  const k = (m === 'fit' ? Math.min : Math.max)(Math.abs(W) / iw, Math.abs(H) / ih);
  if (m === 'fit') ctx.drawImage(src, -iw * k / 2, -ih * k / 2, iw * k, ih * k);
  else { const sw = Math.abs(W) / k, sh = Math.abs(H) / k; ctx.drawImage(src, (iw - sw) / 2, (ih - sh) / 2, sw, sh, -W / 2, -H / 2, W, H); }
};
const paintBox = (ctx, L) => {
  const q = L.paint; if (q.type === 'none') return;
  const [w, h] = L.frame ? [L.frame.w, L.frame.h] : [L.bw, L.bh];
  let f = q.color || '#ffffff';
  if (q.type === 'grad') {
    f = q.kind === 'radial' ? ctx.createRadialGradient(0, 0, 0, 0, 0, Math.hypot(w, h) / 2)
      : q.kind === 'sweep' && ctx.createConicGradient ? ctx.createConicGradient(0, 0, 0) : ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    f.addColorStop(0, q.c1 || '#000000'); f.addColorStop(1, q.c2 || '#ffffff');
  }
  ctx.fillStyle = f; ctx.fillRect(-w / 2, -h / 2, w, h);
};

/* v0.5.13: isi gradasi bentuk (linear / radial / putar) dan alfa warna isi */
const rgbaOf = (hex, a) => { if (a == null || a >= 1) return hex; const n = parseInt(String(hex).slice(1), 16) || 0; return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; };
const gradOf = (ctx, g, w, h) => {
  const sx = (g.s[0] - .5) * w, sy = (g.s[1] - .5) * h, ex = (g.e[0] - .5) * w, ey = (g.e[1] - .5) * h;
  const q = g.kind === 'radial' ? ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.hypot(ex - sx, ey - sy) || 1)
    : g.kind === 'sweep' && ctx.createConicGradient ? ctx.createConicGradient(Math.atan2(ey - sy, ex - sx), sx, sy) : ctx.createLinearGradient(sx, sy, ex, ey);
  q.addColorStop(0, rgbaOf(g.c1, g.a1)); q.addColorStop(1, rgbaOf(g.c2, g.a2)); return q;
};

ML.Renderer = class {
  constructor(fx) { this.fx = fx || new ML.FX(); this.ownFx = !fx; this.lc = mkCv(); this.ac = mkCv(); this.maxSamples = 6; }
  dispose() { if (this.ownFx) this.fx.dispose(); if (this.sr) this.sr.dispose(); }
  size(W, H) { [this.lc, this.ac].forEach(c => { if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } }); }

  render(target, proj, t, opts = {}) {
    const W = target.width, H = target.height, s = W / proj.w;
    this.size(W, H); this.maxSamples = opts.maxSamples || 6;
    const ctx = target.getContext('2d');
    if (!opts.rootGid) ML.renderProj = proj; // pencarian induk (parent) untuk proyek yang bukan milik pemutar
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (proj.bg === 'transparent') { ctx.clearRect(0, 0, W, H); if (!proj.isGroup && (opts.checker || ML.exportChecker)) ML.drawChecker(ctx, W, H); } else { ctx.fillStyle = proj.bg; ctx.fillRect(0, 0, W, H); }
    const rg = opts.rootGid || null; // layer ber-gid dirender di dalam grupnya; rootGid = grup yang sedang dirender / dibuka di editor
    // MASK: bila ada layer bermode mask dan latar tidak transparan, tumpukan layer digambar di kanvas transparan dulu agar mask tidak ikut menghapus latar
    const useStack = proj.bg !== 'transparent' && proj.layers.some(L => (L.gid || null) === rg && !L.hidden && /^mask_/.test(L.blend || ''));
    let dc = ctx, sk = null;
    if (useStack) { sk = this.sk || (this.sk = mkCv()); if (sk.width !== W || sk.height !== H) { sk.width = W; sk.height = H; } dc = sk.getContext('2d'); dc.setTransform(1, 0, 0, 1, 0, 0); dc.globalAlpha = 1; dc.globalCompositeOperation = 'source-over'; dc.clearRect(0, 0, W, H); }
    for (const L of proj.layers) {
      if (L.hidden || L.k3 || L.type === 'audio' || (L.gid || null) !== rg || t < L.start || t >= L.start + L.dur) continue;
      /* efek yang membaca latar (Lift) harus melihat tumpukan yang sudah jadi, bukan cuma warna latar */
      let under = target;
      if (sk && L.fx.some(e => e.on && ML.FXDEF[e.type] && ML.FXDEF[e.type].needsBg)) {
        under = this.uc || (this.uc = mkCv()); if (under.width !== W || under.height !== H) { under.width = W; under.height = H; }
        const u = under.getContext('2d'); u.clearRect(0, 0, W, H); u.drawImage(target, 0, 0); u.drawImage(sk, 0, 0);
      }
      this.layer(under, dc, proj, L, t, s);
    }
    if (sk) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(sk, 0, 0); }
  }

  /** matriks layer (px kanvas) + ukuran layer, dipakai efek yang butuh batas layer (Ubin V3) */
  fxGeo(L, tt, s) {
    const g = ML.geom(L, tt), c = Math.cos(g.rot), n = Math.sin(g.rot), kx = Math.tan(g.skx || 0), ky = Math.tan(g.sky || 0), sx = g.sx * s, sy = g.sy * s;
    let V = [0, 0, 0, 0];
    try { const P = ML.player && ML.player.proj, fp = (P && P.fps) || 30, g0 = ML.geomPrev ? ML.geomPrev(L, tt, 1 / fp) : ML.geom(L, tt - 1 / fp); V = [(g.x - g0.x) * s, (g.y - g0.y) * s, ((g.sx + g.sy) - (g0.sx + g0.sy)) / 2, (g.rot - g0.rot) * 180 / Math.PI]; } catch (e) { /* tanpa kecepatan */ }
    const A = [c * sx - n * ky * sx, n * sx + c * ky * sx, c * kx * sy - n * sy, n * kx * sy + c * sy], ax = g.ax || 0, ay = g.ay || 0;
    return { A, T: [g.x * s - (A[0] * ax + A[2] * ay), g.y * s - (A[1] * ax + A[3] * ay)], Z: [Math.max(1, g.w || 1), Math.max(1, g.h || 1)], V }; // T = pusat kotak layer di layar
  }

  /** v3.85: render isi layer UTUH di ruang-layer (tanpa terpotong layar) untuk efek Tiles; titik tengah memperhitungkan anchor.
   *  Hasil: geo.ls (kanvas) + geo.lsT (pusat kotak layer di layar). Dilewati bila layer berputar 3D (pakai jalur layar biasa). */
  layerSpaceSrc(proj, L, lt, s, vals, geo) {
    const g = ML.geom(L, L.start + lt), bw = Math.abs(L.bw || 0), bh = Math.abs(L.bh || 0);
    if (!(bw > 0 && bh > 0) || g.rx3 || g.ry3) return;
    const zoom = Math.max(1, +(vals && vals.scale) || 1);
    const q = Math.min(4, 2048 / Math.max(bw, bh), Math.max(.2, s * Math.max(Math.abs(g.sx), Math.abs(g.sy)) * zoom)), cw = Math.max(2, Math.ceil(bw * q)), ch = Math.max(2, Math.ceil(bh * q));
    const cv = this.lsc || (this.lsc = mkCv()); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const tx = cv.getContext('2d'); tx.setTransform(1, 0, 0, 1, 0, 0); tx.globalAlpha = 1; tx.globalCompositeOperation = 'source-over'; tx.clearRect(0, 0, cw, ch);
    tx.setTransform(cw / bw, 0, 0, ch / bh, cw / 2, ch / 2);
    const sa = ML.fxAdj; try { this.content(tx, proj, L, lt, s, true); } finally { ML.fxAdj = sa; tx.setTransform(1, 0, 0, 1, 0, 0); }
    geo.ls = cv; geo.lsT = [geo.T[0], geo.T[1]];
  }

  /** jalankan efek `pre` pada kanvas ruang-layer (geo.ls) sebelum efek ubin membacanya */
  lsPrefix(L, lt, pre, geo) {
    const cv = geo.ls; if (!cv || !(cv.width > 1)) return;
    const g2 = Object.assign({}, geo, { A: [cv.width / Math.abs(L.bw), 0, 0, cv.height / Math.abs(L.bh)], T: [cv.width / 2, cv.height / 2], ls: null, lsOn: false, fp: null, gap: null });
    if (geo.Lz) g2.Lz = [Math.abs(L.bw), Math.abs(L.bh)];
    const res = this.fx.run(cv, cv, pre.map(e => ({ type: e.type, vals: this.vals(e, lt) })), lt, g2), tx = cv.getContext('2d');
    tx.setTransform(1, 0, 0, 1, 0, 0); tx.globalCompositeOperation = 'copy'; tx.drawImage(res, 0, 0); tx.globalCompositeOperation = 'source-over';
  }

  vals(e, lt) {
    const o = {}; for (const k in e.p) o[k] = ML.evalAnim(e.p[k], lt);
    const d = ML.FXDEF[e.type]; if (d && d.xml && /^motionblur\d?$/.test(d.stem || '')) o.tune *= MB_K;
    return o;
  }

  /** celah mati: efek dijalankan dengan pengambilan piksel yang memantul di tepi layer, lalu hasilnya dipotong sesuai bentuk asli layer */
  gapRender(target, proj, L, tt, s, chain, last, moved, sp) {
    const W = target.width, H = target.height, lt = tt - L.start;
    const adj = ML.fxAdj; ML.fxAdj = null;
    let bg; try { bg = this.fxGeo(L, tt, s); } finally { ML.fxAdj = adj; }
    const size = L.frame && (L.type === 'image' || L.type === 'video') ? [L.frame.w, L.frame.h] : [Math.abs(L.bw), Math.abs(L.bh)];
    const A = bg.A;
    const fp = { A, T: [bg.T[0], bg.T[1]], Z: size };
    const cvs = k => { const c = this[k] || (this[k] = mkCv()); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); return [c, x]; };
    const lc = this.lc.getContext('2d');
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalAlpha = 1; lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, W, H);
    this.content(lc, proj, L, lt, s, false, { noShadow: true, noBorder: true, fillBox: true, tiles: moved ? size : null });
    let res = this.lc;
    if (last >= 0) {
      const passes = chain.slice(0, last + 1).map(e => ({ type: e.type, vals: this.vals(e, lt), gap: ML.gapFx(e.type) }));
      const geo = this.fxGeo(L, tt, s); geo.fp = fp;
      if (ML.FXDEF[chain[0].type].layerSpace) this.layerSpaceSrc(proj, L, lt, s, passes[0].vals, geo);
      res = this.fx.run(this.lc, target, passes, lt, geo);
    }
    const [mc, m] = cvs('mc');
    m.drawImage(res, 0, 0);
    m.setTransform(A[0], A[1], A[2], A[3], fp.T[0], fp.T[1]);
    const shape = isShape(L) ? shapePath(L.shape, L.bw, L.bh) : null;
    let clip = shape; if (!clip) { clip = new Path2D(); clip.rect(-size[0] / 2, -size[1] / 2, size[0], size[1]); }
    m.globalCompositeOperation = 'destination-in'; m.fill(clip); m.globalCompositeOperation = 'source-over';
    if (shape) strokeShape(m, L, shape, lt);
    if (hasBorder(L)) drawBorder(m, L);
    const tail = chain.slice(last + 1);
    if (!tail.length) return mc;
    const tg = this.fxGeo(L, tt, s); if (sp >= 0) tg.fp = screenFp(W, H);
    return this.fx.run(mc, target, tail.map((e, j) => ({ type: e.type, vals: this.vals(e, lt), gap: sp >= 0 && last + 1 + j > sp && ML.gapFx(e.type) })), lt, tg);
  }

  layer(target, ctx, proj, L, t, s) {
    ML.sizeAt(L, t);
    const W = target.width, H = target.height;
    const on = this.fx.ok ? L.fx.filter(e => e.on && ML.FXDEF[e.type]) : [];
    const mb = on.find(e => e.type === 'motionblur');
    const chain = on.filter(e => !ML.FXDEF[e.type].special), propFx = on.filter(e => ML.FXDEF[e.type].prop);
    const lt = t - L.start, op = ML.clamp(ML.evalAnim(L.p.op, lt) / 100, 0, 1);
    if (op <= 0) return;
    const blend = BLEND[L.blend] || 'source-over';

    const renderAt = (tt, out, alpha, mode) => {
      const ltt = tt - L.start, adj = propFx.length ? ML.xmlAdj(propFx, L, ltt, proj, tt) : null;
      ML.fxAdj = adj; ML.fxCtx = { L, proj, tt };
      try {
        out.globalAlpha = alpha * (adj ? adj.alpha : 1); out.globalCompositeOperation = mode;
        let last = -1, moved = false, g3 = null, sp = -1;
        const gapOff = this.fx.ok && !L.gap && !L.k3 && boxed(L), soft = gapOff && edgeIsEffect(proj, L, tt); // soft: tepi layer boleh buram, tapi tepi layar tidak
        if (gapOff && !soft) {
          sp = chain.findIndex(e => spreads(e.type)); // sesudah ubin dkk., batas celah = tepi layar
          chain.forEach((e, i) => { if ((sp < 0 || i < sp) && ML.gapFx(e.type)) last = i; });
          moved = sp < 0 && propFx.some(e => ML.gapFx(e.type));
          if (last >= 0 || moved) g3 = ML.geom(L, tt);
        }
        if (g3 && !g3.rx3 && !g3.ry3) {
          const res = this.gapRender(target, proj, L, tt, s, chain, last, moved, sp);
          if (L.shadow && L.shadow.on) shadowOf(out, L.shadow, s);
          out.drawImage(res, 0, 0);
          out.shadowColor = 'transparent'; out.shadowBlur = out.shadowOffsetX = out.shadowOffsetY = 0;
        }
        else if (!chain.length) this.content(out, proj, L, ltt, s);
        else {
          const lc = this.lc.getContext('2d');
          lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalAlpha = 1; lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, W, H);
          this.content(lc, proj, L, ltt, s);
          let pre = []; // v0.5.18 Celah mati: efek sebelum Tiles/Ubin dijalankan di ruang-layer (seperti AM), jadi ubin menutup layar walau layer berputar / keluar kanvas
          if (!L.gap && !L.k3 && chain.length > 1) { const j = chain.findIndex(e => ML.FXDEF[e.type].layerSpace); if (j > 0 && !chain.slice(0, j).some(e => ML.FXDEF[e.type].needsBg)) pre = chain.splice(0, j); } // efek yang membaca latar (Lift) tetap di ruang layar
          const pj = pre.length, passes = chain.map((e, i) => ({ type: e.type, vals: this.vals(e, ltt), gap: (soft || (sp >= 0 && i + pj > sp)) && ML.gapFx(e.type) }));
          const geo = this.fxGeo(L, tt, s), d0 = ML.FXDEF[chain[0].type];
          if (sp >= 0 || soft) geo.fp = screenFp(W, H);
          if (d0.layerSpace && !L.k3) { this.layerSpaceSrc(proj, L, ltt, s, passes[0].vals, geo); if (pj) this.lsPrefix(L, ltt, pre, geo); }
          out.drawImage(this.fx.run(this.lc, target, passes, ltt, geo), 0, 0);
        }
      } finally { ML.fxAdj = null; ML.fxCtx = null; }
      out.globalAlpha = 1; out.globalCompositeOperation = 'source-over';
    };

    let still = false; // layer tidak bergerak selama rana terbuka: tidak perlu diburamkan (warna tetap persis)
    if (mb && !propFx.length && L.type !== 'group' && !L.glb) {
      const half = ML.evalAnim(mb.p.shutter, lt) / 720 / proj.fps * MB_K;
      still = JSON.stringify(ML.geom(L, t - half)) === JSON.stringify(ML.geom(L, t + half));
    }
    if (mb && !still) {
      const n = Math.max(2, Math.min(Math.round(ML.evalAnim(mb.p.samples, lt)), this.maxSamples));
      const exposure = ML.evalAnim(mb.p.shutter, lt) / 360 / proj.fps * MB_K;
      const a = this.ac.getContext('2d');
      a.setTransform(1, 0, 0, 1, 0, 0); a.globalAlpha = 1; a.globalCompositeOperation = 'source-over'; a.clearRect(0, 0, W, H);
      /* v0.5.27: rata-rata yang benar: tiap sampel digambar terpisah, lalu dicampur 1/(i+1) (dulu piksel sampel pertama tetap pekat) */
      const one = this.mbc || (this.mbc = mkCv()); if (one.width !== W || one.height !== H) { one.width = W; one.height = H; }
      const o = one.getContext('2d');
      for (let i = 0; i < n; i++) {
        o.setTransform(1, 0, 0, 1, 0, 0); o.globalAlpha = 1; o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, W, H);
        renderAt(t + (i / (n - 1) - 0.5) * exposure, o, 1, 'source-over');
        a.globalCompositeOperation = 'destination-out'; a.globalAlpha = 1 / (i + 1); a.fillStyle = '#000'; a.fillRect(0, 0, W, H);
        a.globalCompositeOperation = 'lighter'; a.drawImage(one, 0, 0);
      }
      a.globalAlpha = 1; a.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = op; ctx.globalCompositeOperation = blend; ctx.drawImage(this.ac, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    } else if (blend !== 'source-over') {
      /* blend & mask: layer digambar utuh dulu, lalu dicampur SEKALI (isi + garis + klip terpisah akan merusak mask) */
      const bc = this.bc || (this.bc = mkCv()); if (bc.width !== W || bc.height !== H) { bc.width = W; bc.height = H; }
      const b = bc.getContext('2d'); b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1; b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, W, H);
      renderAt(t, b, 1, 'source-over');
      ctx.globalAlpha = op; ctx.globalCompositeOperation = blend; ctx.drawImage(bc, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    } else renderAt(t, ctx, op, blend);
  }

  /** LAYER GRUP: isi grup (layer ber-gid sama) dirender terisolasi ke kanvas sebesar scene grup, lalu kanvas itu digambar sebagai satu layer.
   *  Blend/mask layer di dalam grup hanya memengaruhi isi grup itu. */
  groupCanvas(proj, L, tt, s, g) {
    const ids = new Set([L.id]); let grew = true; // seluruh keturunan grup (anak, cucu, ...), supaya grup di dalam grup ikut terisi
    while (grew) { grew = false; for (const k of proj.layers) if (k.gid && ids.has(k.gid) && !ids.has(k.id)) { ids.add(k.id); grew = true; } }
    ids.delete(L.id);
    const kids = proj.layers.filter(k => ids.has(k.id)), iw = Math.max(1, L.bw || 1), ih = Math.max(1, L.bh || 1);
    if (!kids.length) return null;
    const q = Math.min(2, Math.max(0.1, s * Math.max(Math.abs(g.sx || 1), Math.abs(g.sy || 1))), 2048 / Math.max(iw, ih));
    const cw = Math.max(2, Math.round(iw * q)), ch = Math.max(2, Math.round(ih * q));
    const gm = this.gcv || (this.gcv = new WeakMap()); let cv = gm.get(L); if (!cv) { cv = mkCv(); gm.set(L, cv); }
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const sub = { w: iw, h: ih, fps: proj.fps, dur: proj.dur, bg: 'transparent', layers: kids, isGroup: true };
    const r = this.sr || (this.sr = new ML.Renderer(this.fx)), sa = ML.fxAdj, sc = ML.fxCtx;
    try { r.render(cv, sub, tt, { maxSamples: this.maxSamples, rootGid: L.id }); } finally { ML.fxAdj = sa; ML.fxCtx = sc; }
    return cv;
  }

  /** gambar isi layer (tanpa efek) dengan transform pada waktu-lokal lt */
  /** putar 3D sungguhan: isi layer digambar ke kanvas sementara lalu di-warp (mesh segitiga) dengan proyeksi perspektif */
  content3d(ctx, proj, L, lt, s, g) {
    const bw = L.bw, bh = L.bh; if (!bw || !bh) return;
    const q = Math.min(3, 2048 / Math.max(bw, bh), Math.max(.2, s * Math.max(Math.abs(g.sx), Math.abs(g.sy)))), cw = Math.max(2, Math.ceil(bw * q)), ch = Math.max(2, Math.ceil(bh * q));
    const tc = this.t3 || (this.t3 = document.createElement('canvas')); if (tc.width !== cw || tc.height !== ch) { tc.width = cw; tc.height = ch; }
    const tx = tc.getContext('2d'); tx.setTransform(1, 0, 0, 1, 0, 0); tx.globalAlpha = 1; tx.globalCompositeOperation = 'source-over'; tx.clearRect(0, 0, cw, ch);
    tx.setTransform(cw / bw, 0, 0, ch / bh, cw / 2, ch / 2); this.content(tx, proj, L, lt, s, true); tx.setTransform(1, 0, 0, 1, 0, 0);
    const oc = this.t3o || (this.t3o = document.createElement('canvas')), W = ctx.canvas.width, H = ctx.canvas.height; if (oc.width !== W || oc.height !== H) { oc.width = W; oc.height = H; }
    const o = oc.getContext('2d'); o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, W, H); o.imageSmoothingQuality = 'medium';
    const N = 8, f = proj.w, cr = Math.cos(g.rot), sr = Math.sin(g.rot), cX = Math.cos(g.rx3), sX = Math.sin(g.rx3), cY = Math.cos(g.ry3), sY = Math.sin(g.ry3);
    const pts = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const lx = (i / N - .5) * bw * g.sx, ly = (j / N - .5) * bh * g.sy, y1 = ly * cX, z1 = ly * sX, x2 = lx * cY + z1 * sY, z2 = -lx * sY + z1 * cY, den = f + z2;
      if (den < f * .05) { pts.push(null); continue; }
      const k = f / den, px = x2 * k, py = y1 * k; pts.push([(g.x + px * cr - py * sr) * s, (g.y + px * sr + py * cr) * s]);
    }
    const tri = (s0, s1, s2, d0, d1, d2, bx, by, bwid, bhei) => {
      const dx1 = s1[0] - s0[0], dy1 = s1[1] - s0[1], dx2 = s2[0] - s0[0], dy2 = s2[1] - s0[1], det = dx1 * dy2 - dx2 * dy1; if (!det) return;
      const ex1 = d1[0] - d0[0], ey1 = d1[1] - d0[1], ex2 = d2[0] - d0[0], ey2 = d2[1] - d0[1];
      const a = (ex1 * dy2 - ex2 * dy1) / det, b = (ey1 * dy2 - ey2 * dy1) / det, c = (ex2 * dx1 - ex1 * dx2) / det, d = (ey2 * dx1 - ey1 * dx2) / det;
      const e = d0[0] - a * s0[0] - c * s0[1], f2 = d0[1] - b * s0[0] - d * s0[1], mx = (d0[0] + d1[0] + d2[0]) / 3, my = (d0[1] + d1[1] + d2[1]) / 3;
      const ex = p => { const vx = p[0] - mx, vy = p[1] - my, l = Math.hypot(vx, vy) || 1; return [p[0] + vx / l * .7, p[1] + vy / l * .7]; };
      const A = ex(d0), B = ex(d1), C = ex(d2);
      o.save(); o.beginPath(); o.moveTo(A[0], A[1]); o.lineTo(B[0], B[1]); o.lineTo(C[0], C[1]); o.closePath(); o.clip();
      o.transform(a, b, c, d, e, f2); o.drawImage(tc, bx, by, bwid, bhei, bx, by, bwid, bhei); o.restore();
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const P0 = pts[j * (N + 1) + i], P1 = pts[j * (N + 1) + i + 1], P2 = pts[(j + 1) * (N + 1) + i + 1], P3 = pts[(j + 1) * (N + 1) + i]; if (!P0 || !P1 || !P2 || !P3) continue;
      const x0 = i * cw / N, y0 = j * ch / N, x1 = (i + 1) * cw / N, y1 = (j + 1) * ch / N;
      const bx = Math.max(0, Math.floor(x0) - 1), by = Math.max(0, Math.floor(y0) - 1), bwid = Math.min(cw - bx, Math.ceil(x1 - x0) + 3), bhei = Math.min(ch - by, Math.ceil(y1 - y0) + 3);
      tri([x0, y0], [x1, y0], [x1, y1], P0, P1, P2, bx, by, bwid, bhei); tri([x0, y0], [x1, y1], [x0, y1], P0, P2, P3, bx, by, bwid, bhei);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(oc, 0, 0); ctx.restore();
  }

  content(ctx, proj, L, lt, s, raw, opt) {
    const g = ML.geom(L, L.start + lt);
    if (!raw && (g.rx3 || g.ry3) && !L.k3) { this.content3d(ctx, proj, L, lt, s, g); return; }
    ctx.save();
    if (!raw) {
      ctx.translate(g.x * s, g.y * s); ctx.rotate(g.rot);
      if (g.skx || g.sky) ctx.transform(1, Math.tan(g.sky), Math.tan(g.skx), 1, 0, 0);
      ctx.scale(g.sx * s, g.sy * s);
      if (g.ax || g.ay) ctx.translate(-g.ax, -g.ay);
    }
    ctx.imageSmoothingQuality = 'medium';
    const sd = raw || (opt && opt.noShadow) ? null : L.shadow;
    if (sd && sd.on) shadowOf(ctx, sd, s);
    const draw = () => {
    if (L.ph3) { const c = ML.photo3dCanvas(L, lt); if (c) ctx.drawImage(c, -L.bw / 2, -L.bh / 2, L.bw, L.bh); }
    else if (L.paint && (L.type === 'image' || L.type === 'video')) paintBox(ctx, L);
    else if (L.type === 'image') { const im = ML.media.image(L); if (im) { if (L.frame) { ctx.beginPath(); ctx.rect(-L.frame.w / 2, -L.frame.h / 2, L.frame.w, L.frame.h); ctx.clip(); } placeMedia(ctx, L, im, im.naturalWidth || im.width, im.naturalHeight || im.height); } }
    else if (L.type === 'video') {
      const v = ML.media.el(L);
      if (v && v.readyState >= 2 && v.videoWidth) { if (L.frame) { ctx.beginPath(); ctx.rect(-L.frame.w / 2, -L.frame.h / 2, L.frame.w, L.frame.h); ctx.clip(); } placeMedia(ctx, L, v, v.videoWidth, v.videoHeight); }
    } else if (L.type === 'text') { const c = ML.textCanvas(L); ctx.drawImage(c, -L.bw / 2, -L.bh / 2, L.bw, L.bh); }
    else if (L.type === 'group') { const c = this.groupCanvas(proj, L, lt + L.start, s, g); if (c) ctx.drawImage(c, -L.bw / 2, -L.bh / 2, L.bw, L.bh); }
    else if (L.glb) { const c = ML.glbCanvas(L, lt); if (c) ctx.drawImage(c, -L.bw / 2, -L.bh / 2, L.bw, L.bh); }
    else if (L.type === 'shape') {
      const sh = L.shape; let p = shapePath(sh, L.bw, L.bh);
      if (opt && opt.fillBox) { p = new Path2D(); p.rect(-L.bw / 2, -L.bh / 2, L.bw, L.bh); } // celah mati: isi sekotak penuh, dipotong lagi sesudah efek
      if (!sh.noFill) {
        const fm = sh.fillMedia, it = fm && ML.media.items.get(fm.mediaId), im = it && it.img; let drawn = false;
        if (im && (im.complete !== false) && (it.w || im.width)) { // isi bentuk dengan foto: dipotong mengikuti bentuk, bentuk tidak berubah
          try {
            const iw = it.w || im.width, ih = it.h || im.height, bw = Math.abs(L.bw) || 1, bh = Math.abs(L.bh) || 1, mode = fm.mode || 'fill';
            let dw = bw, dh = bh; if (mode !== 'stretch') { const k = (mode === 'fit' ? Math.min : Math.max)(bw / iw, bh / ih); dw = iw * k; dh = ih * k; }
            ctx.save(); ctx.clip(p); ctx.drawImage(im, -dw / 2 + (fm.ox || 0), -dh / 2 + (fm.oy || 0), dw, dh); ctx.restore(); drawn = true;
          } catch (e) { try { ctx.restore(); } catch (x) { /* abaikan */ } }
        }
        if (!drawn) { const gr = sh.grad && sh.grad.on; ctx.save(); if (!gr && sh.fillA != null) ctx.globalAlpha *= sh.fillA; ctx.fillStyle = gr ? gradOf(ctx, sh.grad, L.bw, L.bh) : sh.fill; ctx.fill(p); ctx.restore(); }
      }
      if (!(opt && opt.fillBox)) strokeShape(ctx, L, p, lt);
    }
    };
    const bd = !(opt && opt.noBorder) && hasBorder(L);
    const noSd = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = ctx.shadowOffsetX = ctx.shadowOffsetY = 0; };
    if (bd && L.border.dir !== 'inside') { drawBorder(ctx, L); noSd(); } // bingkai luar dulu: dia yang membawa bayangan
    ctx.save();
    if (opt && opt.tiles) { // layer diguncang efek: salinan cermin di sekelilingnya menutup tepi yang terbuka
      const [w, h] = opt.tiles;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { ctx.save(); ctx.translate(i * w, j * h); ctx.scale(i ? -1 : 1, j ? -1 : 1); draw(); ctx.restore(); }
    } else draw();
    ctx.restore();
    if (bd && L.border.dir === 'inside') { noSd(); drawBorder(ctx, L); }
    ctx.restore();
  }
};
})();

