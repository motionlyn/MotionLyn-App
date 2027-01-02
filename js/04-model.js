'use strict';
/* Model data proyek, animasi keyframe, layer */
(function () {
ML.RATIOS = ['16:9', '9:16', '4:5', '1:1'];
ML.RES = { '720p': 720, '1080p': 1080, '2K': 1440, '4K': 2160 };
ML.FPS = [24, 30, 60, 120, 240];
ML.BLENDS = [['normal', 'Normal', 'source-over'], ['multiply', 'Multiply', 'multiply'], ['screen', 'Screen', 'screen'],
  ['overlay', 'Overlay', 'overlay'], ['darken', 'Darken', 'darken'], ['lighten', 'Lighten', 'lighten'],
  ['add', 'Add', 'lighter'], ['difference', 'Difference', 'difference'], ['exclusion', 'Exclusion', 'exclusion'],
  ['colordodge', 'Color Dodge', 'color-dodge'], ['colorburn', 'Color Burn', 'color-burn'], ['hardlight', 'Hard Light', 'hard-light'], ['softlight', 'Soft Light', 'soft-light'],
  ['hue', 'Hue', 'hue'], ['saturation', 'Saturation', 'saturation'], ['color', 'Color', 'color'], ['luminosity', 'Luminosity', 'luminosity'],
  /* MASK: berlaku pada semua yang ada di bawahnya dalam kanvas yang sama (di dalam grup = hanya isi grup itu) */
  ['mask_in', 'Mask: tampil di dalam', 'destination-in'], ['mask_out', 'Mask: potong', 'destination-out'], ['mask_xor', 'Mask: XOR', 'xor']];
ML.PREVIEW_Q = [[216, 'Ultra rendah'], [360, 'Sangat rendah'], [480, 'Rendah'], [720, 'Sedang'], [1080, 'Tinggi']];
/* v0.4.7: kualitas preview AUDIO (hanya pratinjau; ekspor selalu penuh). Makin rendah = makin stabil/ringan, suara tidak putus-putus.
   lat = latencyHint AudioContext (buffer lebih besar = tahan tersendat), drift = toleransi sinkron (detik) sebelum seek koreksi,
   gap = jeda minimal antar seek koreksi per suara (ms), cap = maks suara yang diputar bersamaan di preview. */
ML.AUDIO_Q = [[1, 'Sangat rendah'], [2, 'Rendah'], [3, 'Sedang'], [4, 'Tinggi']];
ML.AUDIO_PROFILE = { 1: { lat: 'playback', drift: 1.2, gap: 4000, cap: 3, skipSilent: true }, 2: { lat: 'playback', drift: 0.8, gap: 2500, cap: 6, skipSilent: true },
  3: { lat: 'balanced', drift: 0.45, gap: 1500, cap: 12, skipSilent: true }, 4: { lat: 'interactive', drift: 0.3, gap: 0, cap: 1e9, skipSilent: false } };
ML.audioQ = () => { const v = +(ML.lsGet('ml.aq') || 3); return ML.AUDIO_PROFILE[v] ? v : 3; };
ML.oldAndroid = /Android [5-7]\./.test(navigator.userAgent);
ML.previewMax = () => +(ML.lsGet('ml.pv') || (ML.oldAndroid ? 360 : 480)); // HP lama: bawaan lebih ringan
/** sampel Buram Gerak saat preview: kualitas Ultra rendah memakai lebih sedikit supaya ringan */
ML.previewSamples = () => ML.previewMax() <= 216 ? 2 : 5;

/** resolusi = sisi terpendek (1080p di 9:16 => 1080x1920) */
ML.calcSize = (rw, rh, short) => {
  let w, h;
  if (rw >= rh) { h = short; w = Math.round(short * rw / rh); } else { w = short; h = Math.round(short * rh / rw); }
  return [Math.max(2, w & ~1), Math.max(2, h & ~1)];
};

ML.newProject = o => {
  const [w, h] = ML.calcSize(o.rw, o.rh, o.short);
  return {
    id: ML.uid() + ML.uid(), name: o.name || 'Proyek Baru', createdAt: Date.now(), updatedAt: Date.now(),
    w, h, fps: o.fps, ratio: o.ratio, resLabel: o.resLabel, bg: o.bg || '#000000',
    markers: [], layers: [], thumb: null, size: 0, dur: 0
  };
};

/* ---------- animasi (keyframe + kurva) ---------- */
ML.A = v => ({ v, k: [] });
/* warna isi bentuk yang beranimasi: 4 kanal 0..255 di layer.p (ikut potong layer, titik keyframe, undo) */
ML.FILL_KEYS = ['fcr', 'fcg', 'fcb', 'fca'];
/* easing bernama; "Nama@a" = sisa kurva setelah titik a (dipakai saat layer dipotong supaya kurva tetap nyambung) */
/** v0.5.14: kurva lanjutan ala AM: Cyclic (gelombang), Steps (tangga), Elastic Steps (tangga memantul), Acak (acak terkendali). "Nama N": N = jumlah siklus / anak tangga / bibit acak */
/** v0.5.25: kurva dari AM disimpan UTUH sebagai "am:<teks asli>" (parameter asli tidak hilang, ekspor kembali persis). Dievaluasi dengan rumus kurva kustom terkalibrasi; jenis yang belum dikenal = linear. */
ML.easeAm = name => {
  const m = /^am:\s*(?:local\s+)?(reverse\s+)?([A-Za-z]+(?:\s?[Ss]teps)?)\s*(.*)$/.exec(name); if (!m) return null;
  const t = m[2].toLowerCase().replace(' ', ''), ps = m[3].trim().split(/\s+/).map(Number), T = ps[0] > 0 && ps[0] < 1 ? 1 / ps[0] : ps[0];
  const nm = t === 'elastic' && ps[0] > 0 ? 'AElastic:' + ps[0] + ':' + (ps[2] > 0.05 ? Math.min(0.95, ps[2]) : 0.35) + ':1.5'
    : t === 'cyclic' ? 'Cyclic ' + (T >= 1 ? Math.round(T) : 3) : t === 'steps' ? 'Steps ' + (T >= 2 ? Math.round(T) : 4)
    : t === 'elasticsteps' ? 'Elastic Steps ' + (T >= 2 ? Math.round(T) : 4) : t === 'random' ? 'Acak 1' : t === 'bounce' ? 'ABounce:4:0.5' : null;
  let f = nm ? ML.easeAdv(nm) : u => u;
  if (t === 'cyclic' && ps[0] > 0) { // AM "cyclic periode fase rasio": bolak-balik nilai awal-akhir; periode = pecahan durasi segmen (tidak dibulatkan)
    const P = ps[0], ph = ps[1] || 0, r = ps[2] > 0.02 && ps[2] < 0.98 ? ps[2] : 0.5;
    f = u => { if (u <= 0) return 0; const x = u / P + ph, q = x - Math.floor(x), y = q < r ? q / r * 0.5 : 0.5 + (q - r) / (1 - r) * 0.5; return 0.5 - 0.5 * Math.cos(2 * Math.PI * y); };
  }
  return m[1] ? u => 1 - f(1 - u) : f;
};
ML.easeAdv = name => {
  if (name.startsWith('am:')) return ML.easeAm(name);
  const ab = /^ABounce:([\d.]+):([\d.]+)(:r)?$/.exec(name); // pantulan: n = jumlah pantulan, d = redaman (0..1); ":r" = reverse
  if (ab) {
    const n = Math.max(1, Math.round(+ab[1])), d = Math.max(0.05, Math.min(0.95, +ab[2])); let total = 1; for (let i = 1; i <= n; i++) total += 2 * Math.pow(d, i / 2);
    const f = u => { let s = Math.min(1, Math.max(0, u)) * total; if (s <= 1) return s * s; let c = 1; for (let i = 1; i <= n; i++) { const w = 2 * Math.pow(d, i / 2); if (s <= c + w || i === n) { const x = Math.min(2, (s - c) / Math.pow(d, i / 2)); return 1 - Math.pow(d, i) * (1 - (x - 1) * (x - 1)); } c += w; } return 1; };
    return ab[3] ? u => 1 - f(1 - u) : f;
  }
  const ae = /^AElastic:([\d.]+):([\d.]+)(?::([\d.]+))?(:r)?$/.exec(name);
  if (ae) { // elastic AM (dikalibrasi dari kurva AM): a = puncak pertama, c = lonjakan di puncak itu, p = kecuraman redaman (lembah kedua = c^(2^p)); ":r" = reverse
    const a = Math.max(0.02, Math.min(0.9, +ae[1])), c = Math.max(0.01, Math.min(0.95, +ae[2])), p = ae[3] ? Math.max(0.5, Math.min(3.5, +ae[3])) : 1.5, k = -Math.log(c) / Math.pow(a, p);
    const f = u => u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.exp(-k * Math.pow(u, p)) * Math.cos(Math.PI * u / a) * (1 - u * u * u);
    return ae[4] ? u => 1 - f(1 - u) : f;
  }
  const m = /^(Cyclic|Steps|Elastic Steps|Acak)(?:[: ](\d+(?:\.\d+)?))?(?: (\d+(?:\.\d+)?))?$/.exec(name); if (!m) return null;
  const n = m[2] ? +m[2] : { Cyclic: 3, Steps: 4, 'Elastic Steps': 4, Acak: 1 }[m[1]], s = Math.max(2, Math.round(n));
  const eo = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3));
  if (m[1] === 'Cyclic') { const c = Math.floor(n) + 0.5, a = m[3] ? Math.min(1, +m[3]) : 1; return u => (1 - a) * u + a * (0.5 - 0.5 * Math.cos(2 * Math.PI * c * u)); }
  if (m[1] === 'Steps') return u => Math.min(1, Math.floor(u * s) / (s - 1));
  if (m[1] === 'Elastic Steps') return u => { const i = Math.min(s - 1, Math.floor(u * s)); return i === 0 ? 0 : (i - 1) / (s - 1) + eo(u * s - i) / (s - 1); };
  const hash = i => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
  const noise = x => { const i = Math.floor(x), f = x - i, w = f * f * (3 - 2 * f); return hash(i) * (1 - w) + hash(i + 1) * w; };
  return u => u + 0.45 * Math.sin(Math.PI * u) * (noise(u * 24) * 2 - 1);
};
ML.easeNamed = e => {
  const m = /^(.*?)(?:@([\d.]+))?$/.exec(e), f = ML.EASE[m[1]] || ML.easeAdv(m[1]); if (!f) return u => u;
  const a = m[2] ? +m[2] : 0; if (!a) return f;
  const fa = f(a), den = 1 - fa; return w => Math.abs(den) < 1e-6 ? w : (f(a + w * (1 - a)) - fa) / den;
};
/** sisa easing sebuah segmen setelah fraksi waktu u0 (hasil berupa easing segmen baru) */
ML.easeRest = (e, u0) => {
  if (!e || u0 <= 1e-6) return e || null;
  if (e === 'hold') return 'hold';
  if (typeof e === 'string') {
    const m = /^(.*?)(?:@([\d.]+))?$/.exec(e), a0 = m[2] ? +m[2] : 0; return m[1] + '@' + (a0 + u0 * (1 - a0)).toFixed(5);
  }
  const [x1, y1, x2, y2] = e, X = t => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3;
  let lo = 0, hi = 1, s = u0; for (let i = 0; i < 40; i++) { s = (lo + hi) / 2; if (X(s) < u0) lo = s; else hi = s; }
  const L = (p, q) => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s], P1 = [x1, y1], P2 = [x2, y2], P3 = [1, 1];
  const Q0 = L([0, 0], P1), Q1 = L(P1, P2), Q2 = L(P2, P3), R0 = L(Q0, Q1), R1 = L(Q1, Q2), S = L(R0, R1);
  const dx = 1 - S[0], dy = 1 - S[1]; if (dx < 1e-6 || Math.abs(dy) < 1e-6) return null;
  const r = v => Math.round(v * 10000) / 10000;
  return [r((R1[0] - S[0]) / dx), r((R1[1] - S[1]) / dy), r((Q2[0] - S[0]) / dx), r((Q2[1] - S[1]) / dy)];
};
/* easing bernama ala Alight Motion (mode AM): Sine/Quad/Cubic/Quart/Quint/Expo/Circ/Back/Elastic/Bounce */
ML.EASE = (() => {
  const E = {}, P = { Sine: t => 1 - Math.cos(t * Math.PI / 2), Quad: t => t * t, Cubic: t => t ** 3, Quart: t => t ** 4, Quint: t => t ** 5,
    Expo: t => t ? 2 ** (10 * t - 10) : 0, Circ: t => 1 - Math.sqrt(1 - t * t), Back: t => 2.70158 * t ** 3 - 1.70158 * t * t,
    Elastic: t => (t === 0 || t === 1) ? t : -(2 ** (10 * t - 10)) * Math.sin((t * 10 - 10.75) * (2 * Math.PI / 3)),
    Bounce: t => { t = 1 - t; const n = 7.5625, d = 2.75; return 1 - (t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + .75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + .9375 : n * (t -= 2.625 / d) * t + .984375); } };
  for (const k in P) { const f = P[k]; E[k + ' In'] = f; E[k + ' Out'] = t => 1 - f(1 - t); E[k + ' InOut'] = t => t < .5 ? f(t * 2) / 2 : 1 - f(2 - t * 2) / 2; }
  ['Cyclic 3', 'Cyclic 6', 'Steps 4', 'Steps 8', 'Elastic Steps 4', 'Acak 1'].forEach(k => { E[k] = ML.easeAdv(k); });
  return E;
})();
/** v0.5.22: awalan "rev:" membalik kurva apa pun (1 - f(1 - u)) */
ML.easeNamed = (orig => e => { if (typeof e === 'string' && e.startsWith('rev:')) { const f = orig(e.slice(4)); return u => 1 - f(1 - u); } return orig(e); })(ML.easeNamed);
ML.hermite = (a, b, m0, m1, h, u) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * b + (u3 - u2) * h * m1; };
ML.evalAnim = (a, t) => {
  const k = a.k;
  if (!k || !k.length) return a.v;
  if (t <= k[0].t) return k[0].v;
  const n = k.length - 1;
  if (t >= k[n].t) return k[n].v;
  let i = 0; while (k[i + 1].t < t) i++;
  const A = k[i], B = k[i + 1];
  if (t >= B.t) return B.v;
  if (A.e === 'hold') return A.v;
  const u = (t - A.t) / (B.t - A.t);
  /* mode AM: gerakan mulus antar keyframe (kecepatan nyambung, tanpa berhenti di tiap keyframe); segmen berkurva tetap memakai kurvanya */
  if (!A.e && n >= 2 && typeof ML.editVer === 'function' && ML.editVer() === 'am') {
    const hh = B.t - A.t, m0 = ML.kfTan(k, i), m1 = ML.kfTan(k, i + 1);
    return ML.hermite(A.v, B.v, m0, m1, hh, u);
  }
  const f = typeof A.e === 'string' ? ML.easeNamed(A.e)(u) : A.e ? ML.cubic(A.e[0], A.e[1], A.e[2], A.e[3])(u) : u;
  return A.v + (B.v - A.v) * f;
};
/* tangen keyframe (PCHIP: monoton, tanpa overshoot); sisi yang berkurva/tahan dianggap satu sisi */
ML.kfTan = (k, j) => {
  if (k[j].m !== undefined && k[j].mv === k[j].v) return k[j].m;
  const n = k.length - 1, d = q => (k[q + 1].v - k[q].v) / ((k[q + 1].t - k[q].t) || 1e-6);
  const L = j > 0 && !k[j - 1].e ? d(j - 1) : null, R = j < n && !k[j].e ? d(j) : null;
  if (L !== null && R !== null) {
    if (L * R <= 0) return 0;
    const h0 = k[j].t - k[j - 1].t, h1 = k[j + 1].t - k[j].t, w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / L + w2 / R);
  }
  return L !== null ? L : R !== null ? R : 0;
};
ML.keyIndexAt = (a, t, eps) => a.k.findIndex(k => Math.abs(k.t - t) <= eps);
ML.addKey = (a, t, v, e) => { a.k.push({ t, v, e: e || null }); a.k.sort((x, y) => x.t - y.t); };
/** Ubah nilai; jika properti sudah beranimasi, tulis ke keyframe di waktu t (buat baru bila belum ada). */
ML.setAnim = (a, t, v, eps) => {
  if (!a.k.length) { a.v = v; return false; }
  const i = ML.keyIndexAt(a, t, eps);
  if (i >= 0) { a.k[i].v = v; return false; }
  ML.addKey(a, t, v); return true; // true = keyframe baru dibuat
};
ML.toggleKey = (a, t, eps, cur) => {
  const i = ML.keyIndexAt(a, t, eps);
  if (i >= 0) { a.k.splice(i, 1); if (!a.k.length) a.v = cur; return false; }
  ML.addKey(a, t, cur); return true;
};

/* ---------- layer ---------- */
ML.fitBox = (mw, mh, proj) => { const s = Math.min(proj.w / mw, proj.h / mh); return [mw * s, mh * s]; };

ML.makeLayer = (proj, type, o = {}) => {
  const L = {
    id: ML.uid(), type, name: o.name || type, mediaId: o.mediaId || null,
    start: o.start || 0, dur: o.dur || +(ML.lsGet('ml.defdur') || 5), trimIn: 0, srcDur: o.srcDur || 0,
    locked: false, hidden: false, muted: false, volume: 100, blend: 'normal',
    bw: o.bw || 0, bh: o.bh || 0,
    p: { x: ML.A(proj.w / 2), y: ML.A(proj.h / 2), sx: ML.A(100), sy: ML.A(100), rot: ML.A(0), op: ML.A(100), skx: ML.A(0), sky: ML.A(0) },
    shadow: { on: false, c: '#000000', a: 60, b: 14, x: 6, y: 8 }, tag: null, fit: null,
    fx: []
  };
  if (type === 'text') {
    L.text = { text: 'Teks', font: 'sans-serif', size: Math.round(Math.min(proj.w, proj.h) * 0.12), color: '#ffffff', bold: true, italic: false, align: 'center', strokeW: 0, strokeColor: '#000000' };
  }
  if (type === 'shape') {
    L.shape = { kind: 'rect', fill: '#6a5cff', radius: 0, strokeW: 0, strokeColor: '#ffffff' };
    L.bw = o.bw || Math.round(Math.min(proj.w, proj.h) * 0.5); L.bh = o.bh || L.bw;
  }
  return L;
};

ML.duration = proj => proj.layers.reduce((m, L) => Math.max(m, L.start + L.dur), 0);

ML.splitLayer = (proj, L, t) => {
  const off = t - L.start;
  if (off < 0.02 || L.dur - off < 0.02) return null;
  const B = ML.clone(L);
  B.id = ML.uid(); B.start = t; B.dur = L.dur - off; B.trimIn = L.trimIn + off;
  const shift = a => {
    if (!a.k.length) return;
    const k = a.k, v0 = ML.evalAnim(a, off); let i = -1; k.forEach((q, j) => { if (q.t <= off + 1e-6) i = j; });
    let e = null, m;
    if (i >= 0) {
      const A = k[i], nx = k[i + 1], onKey = Math.abs(A.t - off) < 1e-6;
      if (onKey) e = A.e; else if (nx) e = ML.easeRest(A.e, (off - A.t) / (nx.t - A.t));
      if (nx && !e && typeof ML.editVer === 'function' && ML.editVer() === 'am') m = onKey ? ML.kfTan(k, i) : (ML.evalAnim(a, off + 1e-3) - ML.evalAnim(a, off - 1e-3)) / 2e-3;
    }
    const ks = k.map(q => ({ t: q.t - off, v: q.v, e: q.e })).filter(q => q.t > 1e-6), first = { t: 0, v: v0, e };
    if (m !== undefined && isFinite(m)) { first.m = m; first.mv = v0; }
    ks.unshift(first); a.k = ks;
  };
  Object.values(B.p).forEach(shift);
  B.fx.forEach(e => { e.id = ML.uid(); Object.values(e.p).forEach(shift); });
  L.dur = off;
  proj.layers.splice(proj.layers.indexOf(L) + 1, 0, B);
  return B;
};

ML.duplicateLayer = (proj, L) => {
  const C = ML.clone(L);
  C.id = ML.uid(); C.name = L.name + ' (salinan)'; C.locked = false;
  C.fx.forEach(e => e.id = ML.uid());
  proj.layers.splice(proj.layers.indexOf(L) + 1, 0, C);
  return C;
};

ML.snapshot = proj => JSON.stringify({ layers: proj.layers, markers: proj.markers, bg: proj.bg, w: proj.w, h: proj.h, fps: proj.fps, ratio: proj.ratio, resLabel: proj.resLabel });
ML.restore = (proj, s) => { const o = JSON.parse(s); proj.layers = o.layers; proj.markers = o.markers; proj.bg = o.bg; if (o.w) { proj.w = o.w; proj.h = o.h; proj.fps = o.fps; proj.ratio = o.ratio; proj.resLabel = o.resLabel; } };

/** proyek lama belum punya skew/bayangan: lengkapi supaya aman */
/** v0.5.4: kotak (hitbox) foto/video = bagian yang terlihat, supaya bingkai pilih dan efek ubin tidak punya area kosong.
    Foto terpotong (frame) jadi kotak seukuran potongannya; mode Sesuaikan menyusut ke gambar, ukuran slot disimpan di L.box. */
ML.snapBox = L => {
  if ((L.type !== 'image' && L.type !== 'video') || L.ph3 || L.glb) return;
  if (L.frame) { L.bw = L.frame.w; L.bh = L.frame.h; L.mfit = 'fill'; delete L.frame; delete L.box; }
  if (L.box) { L.bw = L.box[0]; L.bh = L.box[1]; delete L.box; }
  const it = L.mfit === 'fit' && !L.paint && ML.media.items.get(L.mediaId);
  if (it && it.w && it.h) {
    const k = Math.min(Math.abs(L.bw) / it.w, Math.abs(L.bh) / it.h);
    L.box = [L.bw, L.bh]; L.bw = it.w * k; L.bh = it.h * k;
  }
};

/** v0.5.11: ukuran bentuk bisa di-keyframe (L.p.sw / L.p.sh). Ada keyframe: bw/bh mengikuti waktu t; tanpa keyframe: slider dan tarik di layar tetap sinkron. */
ML.sizeAt = (L, t) => {
  const sh = L.shape;
  if (sh && sh.am && sh.amA) for (const id in sh.amA) {
    const a = sh.amA[id], v = a.map(x => x.k && x.k.length ? ML.evalAnim(x, t - L.start) : x.v);
    sh.am.p[id] = a.length === 2 ? { x: v[0], y: v[1] } : v[0];
  }
  for (const [k, d] of [['sw', 'bw'], ['sh', 'bh']]) {
    const a = L.p && L.p[k]; if (!a) continue;
    if (a.k && a.k.length) L[d] = Math.max(1, ML.evalAnim(a, t - L.start));
    else { if (a._s !== undefined && a.v !== a._s) L[d] = Math.max(1, a.v); else a.v = L[d]; a._s = L[d]; }
  }
};

ML.ensureLayer = L => {
  ['skx', 'sky', 'ax', 'ay'].forEach(k => { if (!L.p[k]) L.p[k] = ML.A(0); });
  if (!L.shadow) L.shadow = { on: false, c: '#000000', a: 60, b: 14, x: 6, y: 8 };
  if (L.tag === undefined) L.tag = null;
  return L;
};

/** Sesuaikan / Isi / Regangkan ke area komposisi. nw,nh = ukuran asli media (bila ada). */
ML.fitLayer = (proj, L, mode, nw, nh, keep) => {
  const W = proj.w, H = proj.h; nw = nw || L.bw; nh = nh || L.bh;
  if (!nw || !nh) return false;
  let bw, bh;
  if (mode === 'stretch') { bw = W; bh = H; }
  else { const s = mode === 'fill' ? Math.max(W / nw, H / nh) : Math.min(W / nw, H / nh); bw = nw * s; bh = nh * s; }
  L.bw = bw; L.bh = bh; L.fit = mode;
  const reset = (a, v, keepSign) => { if (!a.k.length) a.v = keepSign ? (a.v < 0 ? -v : v) : v; };
  if (!keep) { reset(L.p.x, W / 2); reset(L.p.y, H / 2); reset(L.p.sx, 100, true); reset(L.p.sy, 100, true); reset(L.p.rot, 0); } // keep: ganti media mempertahankan transformasi
  return true;
};

/** Ubah ukuran komposisi di tengah proyek: posisi (semua keyframe), ukuran layer, teks, border, bayangan ikut diskalakan. */
ML.resizeProject = (proj, nw, nh) => {
  const ow = proj.w, oh = proj.h; if (nw === ow && nh === oh) return;
  const px = nw / ow, py = nh / oh, s = Math.abs(px - py) < 1e-3 ? px : Math.min(px, py);
  const sc = (a, f) => { if (!a) return; a.v *= f; a.k.forEach(k => { k.v *= f; }); };
  for (const L of proj.layers) {
    const full = Math.abs(L.bw - ow) < 1.5 && Math.abs(L.bh - oh) < 1.5;
    sc(L.p.x, px); sc(L.p.y, py); sc(L.p.z, px);
    if (full) { L.bw = nw; L.bh = nh; } else { L.bw *= s; L.bh *= s; }
    if (L.text) { L.text.size = Math.max(4, Math.round(L.text.size * s)); L.text.strokeW *= s; }
    if (L.shape) { L.shape.strokeW *= s; L.shape.radius *= s; }
    if (L.border) L.border.w *= s;
    if (L.shadow) { L.shadow.b *= s; L.shadow.x *= s; L.shadow.y *= s; }
    (L.fx || []).forEach(e => { if (e.type === 'randdispv2') sc(e.p.mag, s); if (e.type === 'wavev2') sc(e.p.m1, s); });
  }
  proj.w = nw; proj.h = nh;
  for (const L of proj.layers) { const it = ML.media && ML.media.items.get(L.mediaId); if (L.fit && it && it.w) ML.fitLayer(proj, L, L.fit, it.w, it.h, true); }
};

/** geometri layer pada waktu t (koordinat komposisi) */
ML.geom = (L, t) => {
  const lt = t - L.start, v = k => ML.evalAnim(L.p[k], lt), d = Math.PI / 180;
  return { x: v('x'), y: v('y'), sx: v('sx') / 100, sy: v('sy') / 100, rot: v('rot') * d, w: L.bw, h: L.bh, op: v('op') / 100,
    skx: L.p.skx ? v('skx') * d : 0, sky: L.p.sky ? v('sky') * d : 0, ax: L.p.ax ? v('ax') : 0, ay: L.p.ay ? v('ay') : 0 };
};
/* bentuk bebas (vektor / <path d>): hitbox mengikuti bagian yang benar-benar terlihat, bukan kotak matematisnya.
   Bentuk digambar kecil lalu dicari piksel yang pekat, jadi "ekor" setipis rambut tidak ikut melebarkan hitbox. */
const visCache = new Map();
ML.pathShape = L => L.type === 'shape' && L.shape && L.shape.path && !L.shape.am ? L.shape : null;
ML.visRect = (L, w, h) => { // pecahan terhadap lebar/tinggi layer: titik tengah (cx, cy) dan ukuran (w, h) bagian terlihat
  const s = ML.pathShape(L); if (!s) return null;
  w = Math.max(1, Math.abs(w)); h = Math.max(1, Math.abs(h));
  const line = s.strokeW > 0 ? s.strokeW : 0, key = [s.path.d, Math.round(w), Math.round(h), line, s.noFill ? 1 : 0].join('|');
  let r = visCache.get(key); if (r !== undefined) return r;
  r = null;
  try {
    const N = 256, f = N / (Math.max(w, h) + line), cw = Math.max(1, Math.ceil((w + line) * f)), ch = Math.max(1, Math.ceil((h + line) * f));
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d', { willReadFrequently: true }), p = new Path2D();
    p.addPath(new Path2D(s.path.d), { a: w * f / (s.path.bw * 2), d: h * f / (s.path.bh * 2), e: cw / 2, f: ch / 2 });
    if (!s.noFill) g.fill(p);
    if (line) { g.lineWidth = Math.max(1.5, line * f); g.lineJoin = g.lineCap = 'round'; g.stroke(p); }
    const d = g.getImageData(0, 0, cw, ch).data;
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4 + 3] >= 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) r = { cx: ((x0 + x1 + 1) / 2 - cw / 2) / (w * f), cy: ((y0 + y1 + 1) / 2 - ch / 2) / (h * f), w: (x1 + 1 - x0) / (w * f), h: (y1 + 1 - y0) / (h * f) };
  } catch (e) { r = null; }
  if (visCache.size > 80) visCache.clear();
  visCache.set(key, r); return r;
};
ML.hit = (L, t, px, py) => {
  const g = ML.geom(L, t), dx = px - g.x, dy = py - g.y, c = Math.cos(g.rot), s = Math.sin(g.rot);
  let lx = dx * c + dy * s + (g.ax || 0) * g.sx, ly = -dx * s + dy * c + (g.ay || 0) * g.sy, hw = Math.abs(g.w * g.sx) / 2, hh = Math.abs(g.h * g.sy) / 2;
  const v = ML.visRect(L, g.w, g.h);
  if (v) { lx -= v.cx * g.w * g.sx; ly -= v.cy * g.h * g.sy; hw *= v.w; hh *= v.h; }
  return Math.abs(lx) <= hw && Math.abs(ly) <= hh;
};
})();

