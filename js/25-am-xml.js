'use strict';
/* Ekspor / impor proyek XML format Alight Motion (AM).
   Struktur mengikuti contoh ekspor AM: <scene> > <media>, <bookmark>, <audio>, <shape>, <text>, <nullobj>;
   <transform> (location/scale/rotation/opacity, keyframe t = pecahan 0..1 dari durasi layer),
   <effect id="com.alightcreative.effects.*"> + <property>. Efek XML dibaca dari engine efek (23-xml-engine.js),
   jadi id & nama parameter sama persis dengan Alight Motion.
   Keyframe AM: atribut e pada sebuah kf = kurva segmen yang MASUK ke kf itu; MotionLyn menyimpan kurva di kf awal segmen. */
(function () {
/* Skala: di MotionLyn 100% = 1.0 di AM dikali SCALE_K (AM 1.0 tampil setengah di MotionLyn, jadi impor x2 dan ekspor /2). */
const SCALE_K = 2;
/* ukuran huruf teks AM sedikit lebih besar dari size x SCALE_K (diukur dari tampilan preset AM asli) */
const TEXT_K = 1.3;
/** skala "diam" layer (terbesar di antara keyframe): tebal bingkai AM ditulis dalam piksel komposisi */
const restScale = Ly => Math.max(.05, ...[Ly.p.sx, Ly.p.sy].flatMap(a => a.k && a.k.length ? a.k.map(k => Math.abs(k.v)) : [Math.abs(a.v)])) / 100 || 1;
/* nama blending AM -> id blend MotionLyn */
const BLEND_MAP = { mask: 'mask_in', diff: 'difference', excl: 'exclusion', lineardodge: 'add', exclude: 'mask_out', include: 'mask_in', exclusion: 'exclusion', darken: 'darken', lighten: 'lighten', screen: 'screen', multiply: 'multiply', overlay: 'overlay', add: 'add', difference: 'difference', colordodge: 'colordodge', colorburn: 'colorburn', hardlight: 'hardlight', softlight: 'softlight', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity', normal: 'normal' };
const BLEND_OUT = { mask_in: 'mask', mask_out: 'exclude', difference: 'diff' }; // ekspor: id blend MotionLyn -> nama AM
const AMVER = { amver: '1028425', ffver: '106', am: 'com.alightcreative.motion/5.0.273.1028425' };
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f6 = n => (isFinite(n) ? +n : 0).toFixed(6);
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const nums = s => String(s == null ? '' : s).split(',').map(x => parseFloat(x)).filter(x => isFinite(x));
const hex2 = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const amColor = (hex, a) => '#' + hex2(a == null ? 255 : a) + String(hex || '#000000').replace('#', '').padStart(6, '0').slice(0, 6);
const parseColor = s => { let h = String(s || '').replace('#', ''); if (h.length === 6) h = 'ff' + h; if (h.length !== 8) return { r: 255, g: 255, b: 255, a: 255 }; const [a, r, g, b] = [0, 2, 4, 6].map(i => parseInt(h.substr(i, 2), 16)); return { r, g, b, a }; };
const hexOf = c => '#' + hex2(c.r) + hex2(c.g) + hex2(c.b);

/* ---- kurva: easing MotionLyn <-> cubicBezier AM ---- */
const BZ = { Sine: { In: [.12, 0, .39, 0], InOut: [.37, 0, .63, 1] }, Quad: { In: [.11, 0, .5, 0], InOut: [.45, 0, .55, 1] }, Cubic: { In: [.32, 0, .67, 0], InOut: [.65, 0, .35, 1] },
  Quart: { In: [.5, 0, .75, 0], InOut: [.76, 0, .24, 1] }, Quint: { In: [.64, 0, .78, 0], InOut: [.83, 0, .17, 1] }, Expo: { In: [.7, 0, .84, 0], InOut: [.87, 0, .13, 1] },
  Circ: { In: [.55, 0, 1, .45], InOut: [.85, 0, .15, 1] }, Back: { In: [.36, 0, .66, -.56], InOut: [.68, -.6, .32, 1.6] } };
function easeToBezier(e) {
  if (!e || e === 'hold') return null;
  if (Array.isArray(e)) return e;
  const m = /^(\w+) (In|Out|InOut)$/.exec(e); if (!m || !BZ[m[1]]) return null;
  const b = BZ[m[1]][m[2] === 'Out' ? 'In' : m[2]]; if (!b) return null;
  return m[2] === 'Out' ? [1 - b[2], 1 - b[3], 1 - b[0], 1 - b[1]] : b;
}
const bzn = v => (Number.isInteger(+v) ? (+v).toFixed(1) : String(+(+v).toFixed(8)));
/* kurva lanjutan AM ("cyclic 0.33 0 0.5 0 0", dst.) -> nama easing MotionLyn; hanya parameter pertama yang dipakai (periode / jumlah langkah) */
ML.amUnknown = new Set();
const parseAdv = s => { // semua kurva non-bezier AM disimpan utuh sebagai "am:<teks asli>"
  const raw = String(s || '').trim().replace(/^local\s+/i, ''); if (!raw || /^cubicBezier/.test(raw)) return null;
  const k = (/^(?:reverse\s+)?([A-Za-z]+(?:\s?[Ss]teps)?)/.exec(raw) || [])[1];
  if (!/^(elastic|cyclic|steps|elasticsteps|random|bounce)$/i.test((k || '').replace(' ', ''))) ML.amUnknown.add(raw.split(/\s+/)[0] || raw);
  return 'am:' + raw;
};
const bezStr = b => 'cubicBezier ' + b.map(bzn).join(' ');
const parseBez = s => { const m = /^(?:local\s+)?cubicBezier\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)$/.exec(String(s || '').trim()); return m && m.slice(1).every(x => isFinite(+x)) ? [+m[1], +m[2], +m[3], +m[4]] : null; };

/* ---- animasi -> XML ---- */
/** anims: daftar ML.A (komponen), fmt(values[])->string. Mengembalikan {value} atau {kfs:[{t,v,e}]} */
function animOut(anims, dur, fmt) {
  const times = new Set(); anims.forEach(a => (a.k || []).forEach(k => times.add(+k.t.toFixed(5))));
  if (!times.size) return { value: fmt(anims.map(a => a.v)) };
  const ts = [...times].sort((a, b) => a - b), kfs = [];
  ts.forEach((t, i) => {
    let e = null;
    if (i > 0) { // kurva segmen masuk = kurva yang tersimpan di kf sebelumnya
      for (const a of anims) { const k = (a.k || []).find(q => Math.abs(q.t - ts[i - 1]) < 1e-5); if (k && k.e) { e = typeof k.e === 'string' && k.e.startsWith('am:') ? { raw: k.e.slice(3) } : easeToBezier(k.e); if (e) break; } }
    }
    kfs.push({ t: dur > 0 ? t / dur : 0, v: fmt(anims.map(a => ML.evalAnim(a, t))), e });
  });
  return { kfs };
}
function kfXml(kfs, ind) { return kfs.map(k => ind + '<kf t="' + f6(k.t) + '" v="' + esc(k.v) + '"' + (k.e ? ' e="' + (k.e.raw || bezStr(k.e)) + '"' : '') + ' />').join('\r\n'); }

/* ---- XML -> animasi ---- */
/** el: elemen dengan atribut value ATAU anak <kf>. conv(str)->[komponen]; n = jumlah komponen. Kembalikan array ML.A per komponen. */
function animIn(el, dur, conv, n, defs) {
  const out = Array.from({ length: n }, (_, i) => ML.A(defs ? defs[i] : 0));
  if (!el) return out;
  const kids = [...el.children].filter(c => c.nodeName === 'kf');
  if (!kids.length) { const v = conv(el.getAttribute('value')); if (v) v.forEach((x, i) => { if (i < n) out[i].v = x; }); return out; }
  const list = kids.map(k => ({ t: num(k.getAttribute('t'), 0) * dur, v: conv(k.getAttribute('v')), e: parseBez(k.getAttribute('e')) || parseAdv(k.getAttribute('e')) })).filter(k => k.v).sort((a, b) => a.t - b.t);
  const seen = []; list.forEach(k => { if (!seen.length || k.t - seen[seen.length - 1].t > 1e-6) seen.push(k); });
  out.forEach((a, c) => {
    a.v = seen.length ? seen[0].v[c] : a.v;
    a.k = seen.map((k, i) => ({ t: k.t, v: k.v[c] == null ? a.v : k.v[c], e: i + 1 < seen.length ? seen[i + 1].e : null }));
    if (a.k.length === 1) { a.v = a.k[0].v; a.k = []; }
  });
  return out;
}
const vec = s => { const v = nums(s); return v.length ? v : null; };
const one = s => { const v = nums(s); return v.length ? [v[0]] : null; };
const colConv = s => { const c = parseColor(s); return [c.r, c.g, c.b, c.a]; };
/* <fillColor> AM: atribut value, atau anak <kf> (warna beranimasi) -> warna awal */
const colorOf = el => { if (!el) return { r: 255, g: 255, b: 255, a: 255 }; const k = [...el.children].find(c => c.nodeName === 'kf'); return parseColor(el.getAttribute('value') || (k && k.getAttribute('v'))); };

/* ---- peta id efek AM <-> kunci efek MotionLyn ---- */
const revFx = () => { const r = {}; for (const id in (ML.XML_ID || {})) r[ML.XML_ID[id]] = id; return r; };
const mimeOf = it => it.mime || (it.kind === 'image' ? 'image/png' : it.kind === 'video' ? 'video/mp4' : 'audio/mpeg');
const FONT_TO_AM = { 'sans-serif': 'Roboto', serif: 'Merriweather', monospace: 'Roboto Mono', cursive: 'Lora', fantasy: 'Montserrat' };
const SERIF = /merriweather|lora|playfair|serif|slab/i, MONO = /mono/i;
const SHAPE_TO_AM = { rect: '.rect', ellipse: '.circle', triangle: '.triangle', star: '.star' };
const NULL_MOVE = /\.(oscillate\d?|swing\d?|shake\d?|spin|transform|pulsate\d?|move-along-path\d?)$/;
const AM_IN_FX = { 'com.alightcreative.effects.drawing.progress': 'drawprog' }; // efek AM tanpa shader, ditangani renderer
const AM_TO_SHAPE = { rect: 'rect', circle: 'ellipse', ellipse: 'ellipse', triangle: 'triangle', star: 'star' };
/* ---- bentuk bebas AM: <shape><path d="..."/> (koordinat piksel relatif terhadap posisi layer) ---- */
const pathBox = d => { const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden'); svg.append(p); document.body.append(svg); let b; try { b = p.getBBox(); } finally { svg.remove(); } return b; };
/** kalikan semua koordinat path SVG (kx, ky) */
const scalePath = (d, kx, ky) => {
  if (Math.abs(kx - 1) < 1e-6 && Math.abs(ky - 1) < 1e-6) return d;
  return String(d).replace(/([a-zA-Z])([^a-zA-Z]*)/g, (m, c, rest) => {
    const n = (rest.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number), u = c.toUpperCase();
    const out = n.map((v, i) => {
      if (u === 'H') return v * kx;
      if (u === 'V') return v * ky;
      if (u === 'A') { const j = i % 7; return j === 0 ? v * Math.abs(kx) : j === 1 ? v * Math.abs(ky) : j === 5 ? v * kx : j === 6 ? v * ky : v; }
      return v * (i % 2 ? ky : kx);
    });
    return c + out.map(v => Math.round(v * 1000) / 1000).join(' ');
  });
};
/** path yang hanya persegi panjang di tengah -> setengah ukuran [x,y] (sama dengan bentuk .rect), selain itu null */
const rectOfPath = d => {
  if (!/^[MLZ0-9eE.,\s+-]+$/.test(d)) return null;
  const n = (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi) || []).map(Number); if (n.length < 8 || n.length > 10 || n.length % 2) return null;
  let X = 0, Y = 0; const c = new Set();
  for (let i = 0; i < n.length; i += 2) { X = Math.max(X, Math.abs(n[i])); Y = Math.max(Y, Math.abs(n[i + 1])); }
  for (let i = 0; i < n.length; i += 2) { if (Math.abs(Math.abs(n[i]) - X) > 0.5 || Math.abs(Math.abs(n[i + 1]) - Y) > 0.5) return null; c.add((n[i] > 0) + ',' + (n[i + 1] > 0)); }
  return X > 0 && Y > 0 && c.size === 4 ? [X, Y] : null;
};
/** setengah ukuran alami bentuk parametrik AM (satuan yang sama dengan properti size) */
const amShapeSize = (id, pv) => {
  const d = ML.AM_SHAPES && ML.AM_SHAPES[id]; if (!d) return null;
  let pts; try { pts = d.fn(pv); } catch (e) { return null; } if (!Array.isArray(pts)) return null;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  pts.forEach(q => [].concat(Array.isArray(q) ? [q] : q && q.p ? [q.p, q.in, q.out] : []).forEach(a => { if (a) { x0 = Math.min(x0, a[0]); y0 = Math.min(y0, a[1]); x1 = Math.max(x1, a[0]); y1 = Math.max(y1, a[1]); } }));
  return x1 > x0 && y1 > y0 ? [(x1 - x0) / 2, (y1 - y0) / 2] : null;
};
const rid = (used) => { let n; do { n = 100000000 + Math.floor(Math.random() * 899999999); } while (used.has(n)); used.add(n); return String(n); };

/* ---- efek bawaan MotionLyn -> efek Alight Motion (id + parameter). Kunci = kunci ML.FXDEF; tanda ~ = pendekatan (bukan 1:1). ---- */
const sc = (a, f) => { const c = JSON.parse(JSON.stringify(a)); c.v *= f; (c.k || []).forEach(k => { k.v *= f; }); return c; };
const ev0 = a => ML.evalAnim(a, 0);
const F = (n, a) => ({ n, t: 'float', a: [a] }), B = (n, v) => ({ n, t: 'bool', v: !!v }), N = (n, v) => ({ n, t: 'int', v: Math.round(v) }), C = (n, r, g, b) => ({ n, t: 'color', a: [r, g, b] });
const FXA = 'com.alightcreative.effects.';
const NATIVE = {
  tiles3: [FXA + 'tile', A => [F('scale', A('crop')), F('phase', A('off')), B('mirror', ev0(A('mirror')) > .5), B('vertoffs', false), F('angle', ML.A(0))]],
  oscillate: [FXA + 'oscillate3', A => [N('direction', 0), F('angle', A('angle')), F('freq', A('freq')), F('mag', A('amp')), N('type', 0), F('phase', A('phase'))], '~'],
  swing: [FXA + 'swing2', A => [F('freq', A('freq')), F('a1', sc(A('amp'), -1)), F('a2', A('amp')), F('phase', A('phase')), N('type', 0)], '~'],
  swingv2: [FXA + 'swing2', A => [F('freq', A('freq')), F('a1', A('a1')), F('a2', A('a2')), F('phase', A('phase')), N('type', ev0(A('type')))]],
  motionblur: [FXA + 'motionblur4', A => [F('tune', sc(A('shutter'), 1 / 360)), B('usePos', true), B('useScale', true), B('useAngle', true)], '~'],
  lumakeyv2: [FXA + 'lumakey3', A => [F('lowThreshold', sc(A('low'), .01)), F('highThreshold', sc(A('high'), .01)), F('feather', sc(A('feather'), .01)), B('invert', ev0(A('invert')) > .5), B('weighted', ev0(A('weighted')) > .5)]],
  lensblur: [FXA + 'lensblur2', A => [F('strength', sc(A('strength'), .01)), F('radius', sc(A('radius'), .01))], '~'],
  exposurev2: [FXA + 'exposure', A => [F('exposure', A('exposure')), F('gamma', A('gamma')), F('offset', A('offset'))]],
  expgamma: [FXA + 'exposure', A => [F('exposure', A('exp')), F('gamma', A('gamma')), F('offset', sc(A('off'), .01))]],
  wavev2: [FXA + 'wavewarp2', A => [F('phase', A('phase')), F('a1d', A('a1d')), F('m1', A('m1')), F('m2', A('m2')), F('a2d', A('a2d')), F('damping', sc(A('damping'), .01)), F('dampingSpace', ML.A(0)), F('dampingOrigin', sc(A('dorigin'), .01)), B('screenSpace', ev0(A('screen')) > .5)], '~'],
  squeeze: [FXA + 'squeeze', A => [F('strength', sc(A('amt'), .01)), F('radius', sc(A('rad'), .01))], '~'],
  blink: [FXA + 'blink', A => [F('freq', A('freq'))], '~'],
  spin: [FXA + 'spin', A => [F('rpm', A('rpm'))]],
  drawprog: [FXA + 'drawing.progress', A => [F('start', A('start')), F('end', A('end'))]],
  chromav2: [FXA + 'chromakey', A => [C('keyColor', A('kr'), A('kg'), A('kb')), F('threshold', sc(A('threshold'), .01)), F('feather', sc(A('feather'), .01)), B('defringe', ev0(A('defringe')) > .5), B('invert', ev0(A('invert')) > .5)]],
  gradoverlay: [FXA + 'gradientoverlay2', A => [C('color1', A('pr'), A('pg'), A('pb')), C('color2', A('qr'), A('qg'), A('qb')), F('angle', A('angle')), F('scale', sc(A('scale'), .01)), F('alpha', sc(A('alpha'), .01)), N('gradType', ev0(A('gtype')))], '~']
};
ML.AM_NATIVE_FX = NATIVE;

/* ================= EKSPOR ================= */
async function build(proj, opts = {}) {
  const rep = { layers: 0, skipped: [], fxSkipped: [], fxApprox: [], media: [] };
  const rev = revFx(), used = new Set(), uniq = new Set();
  const recs = new Map((await ML.db.mediaOf(proj.id)).map(m => [m.id, m]));
  const fileOf = new Map(); // mediaId -> nama file unik
  const phMedia = new Map(); // slot kosong hasil impor: alamat media asli dipertahankan supaya Alight Motion bisa menautkan ulang
  const nameFor = id => {
    if (fileOf.has(id)) return fileOf.get(id);
    const m = recs.get(id); if (!m) return null;
    let n = (m.name || id).replace(/[\\/:*?"<>|]+/g, '_'), base = n, i = 1;
    while (uniq.has(n.toLowerCase())) { const dot = base.lastIndexOf('.'); n = dot > 0 ? base.slice(0, dot) + '_' + (i++) + base.slice(dot) : base + '_' + (i++); }
    uniq.add(n.toLowerCase()); fileOf.set(id, n); return n;
  };
  const uriOf = id => 'file:///storage/emulated/0/MotionLyn/' + encodeURI(nameFor(id));
  const ms = s => Math.round(s * 1000);
  const total = ms(ML.duration(proj));
  ML.renderProj = proj; // untuk mencari induk
  const L = [];
  const push = s => L.push(s);

  let body = []; // elemen layer
  const transformXml = (Ly, I) => {
    const o = [], p = Ly.p, dur = Ly.dur, K = Ly.k3 || Ly.type === 'group' ? 1 : SCALE_K; // null & grup: skala apa adanya
    const pvx = (p.ax ? ML.evalAnim(p.ax, 0) : 0) * K, pvy = (p.ay ? ML.evalAnim(p.ay, 0) : 0) * K; // titik jangkar -> pivot AM
    const loc = animOut([p.x, p.y], dur, v => f6(v[0] - pvx) + ',' + f6(v[1] - pvy) + ',0.000000');
    o.push(loc.kfs ? I + '  <location>\r\n' + kfXml(loc.kfs, I + '    ') + '\r\n' + I + '  </location>' : I + '  <location value="' + loc.value + '" />');
    if (pvx || pvy) o.push(I + '  <pivot value="' + f6(pvx) + ',' + f6(pvy) + ',0.000000" />');
    const sc = animOut([p.sx, p.sy], dur, v => f6(v[0] / 100 / K) + ',' + f6(v[1] / 100 / K));
    if (sc.kfs) o.push(I + '  <scale>\r\n' + kfXml(sc.kfs, I + '    ') + '\r\n' + I + '  </scale>');
    else if (Math.abs(p.sx.v / K - 100) > 1e-6 || Math.abs(p.sy.v / K - 100) > 1e-6) o.push(I + '  <scale value="' + sc.value + '" />');
    const ro = animOut([p.rot], dur, v => f6(v[0]));
    if (ro.kfs) o.push(I + '  <rotation>\r\n' + kfXml(ro.kfs, I + '    ') + '\r\n' + I + '  </rotation>');
    else if (Math.abs(p.rot.v) > 1e-6) o.push(I + '  <rotation value="' + ro.value + '" />');
    const op = animOut([p.op], dur, v => f6(v[0] / 100));
    if (op.kfs) o.push(I + '  <opacity>\r\n' + kfXml(op.kfs, I + '    ') + '\r\n' + I + '  </opacity>');
    else if (Math.abs(p.op.v - 100) > 1e-6) o.push(I + '  <opacity value="' + op.value + '" />');
    return I + '<transform>\r\n' + o.join('\r\n') + '\r\n' + I + '</transform>';
  };
  const propXml = (name, type, anims, dur, fmt, I) => {
    const r = animOut(anims, dur, fmt);
    return r.kfs ? I + '<property name="' + esc(name) + '" type="' + type + '">\r\n' + kfXml(r.kfs, I + '  ') + '\r\n' + I + '</property>'
      : I + '<property name="' + esc(name) + '" type="' + type + '" value="' + esc(r.value) + '" />';
  };
  const effectsXml = (Ly, I) => {
    const out = [];
    for (const e of Ly.fx || []) {
      const d = ML.FXDEF[e.type], nat = NATIVE[e.type], id = rev[e.type] || (nat && nat[0]);
      if (d && nat && !rev[e.type] && e.on !== false) { // efek bawaan MotionLyn yang punya padanan AM
        const Ap = k => e.p[k] || ML.A(0), J2 = I + '  ', pr2 = nat[1](Ap).map(q => q.t === 'float' ? propXml(q.n, 'float', q.a, Ly.dur, v => f6(v[0]), J2)
          : q.t === 'bool' ? J2 + '<property name="' + q.n + '" type="bool" value="' + q.v + '" />' : q.t === 'int' ? J2 + '<property name="' + q.n + '" type="int" value="' + q.v + '" />'
          : propXml(q.n, 'color', q.a, Ly.dur, v => '#ff' + hex2(v[0]) + hex2(v[1]) + hex2(v[2]), J2));
        out.push(I + '<effect id="' + esc(id) + '" locallyApplied="true">\r\n' + pr2.join('\r\n') + '\r\n' + I + '</effect>');
        if (nat[2]) rep.fxApprox.push(d.name.split(' (')[0] + ' — ' + Ly.name);
        continue;
      }
      if (!d || !id) { rep.fxSkipped.push((d ? d.name.split(' (')[0] : e.type) + ' — ' + Ly.name); continue; }
      if (e.on === false) { rep.fxSkipped.push(d.name.split(' (')[0] + ' (nonaktif) — ' + Ly.name); continue; }
      const A = k => e.p[k] || ML.A(0), pr = [], J = I + '  ';
      for (const pm of d.pmap || []) {
        const g = pm.g, dur = Ly.dur;
        if (pm.kind === 'n') pr.push(propXml(pm.id, 'float', [A(g)], dur, v => f6(v[0]), J));
        else if (pm.kind === 'b') pr.push(J + '<property name="' + esc(pm.id) + '" type="bool" value="' + (ML.evalAnim(A(g), 0) > 0.5) + '" />');
        else if (pm.kind === 's') { const ix = Math.max(0, Math.min(pm.values.length - 1, Math.round(ML.evalAnim(A(g), 0)))); pr.push(J + '<property name="' + esc(pm.id) + '" type="int" value="' + pm.values[ix] + '" />'); }
        else if (pm.kind === 'c') pr.push(propXml(pm.id, 'color', pm.alpha ? [A(g + '_r'), A(g + '_g'), A(g + '_b'), A(g + '_a')] : [A(g + '_r'), A(g + '_g'), A(g + '_b')], dur, v => '#' + hex2(v[3] == null ? 255 : v[3]) + hex2(v[0]) + hex2(v[1]) + hex2(v[2]), J));
        else if (pm.kind === 'p') pr.push(propXml(pm.id, 'vec2', [A(g + '_x'), A(g + '_y')], dur, v => f6(v[0]) + ',' + f6(v[1]), J));
        else if (pm.kind === 'h') pr.push(propXml(pm.id, 'vec3', [A(g + '_x'), A(g + '_y'), pm.bias ? A(g + '_z') : ML.A(0)], dur, v => f6(v[0]) + ',' + f6(v[1]) + ',' + f6(v[2]), J));
        else if (pm.kind === 'v3') pr.push(propXml(pm.id, 'vec3', [A(g + '_x'), A(g + '_y'), A(g + '_z')], dur, v => f6(v[0]) + ',' + f6(v[1]) + ',' + f6(v[2]), J));
      }
      out.push(I + '<effect id="' + esc(id) + '" locallyApplied="true">' + (pr.length ? '\r\n' + pr.join('\r\n') + '\r\n' + I : '') + '</effect>');
    }
    return out;
  };

  const styleXml = (Ly, I) => {
    const o = [], one1 = (tag, attr, color, size) => I + '<' + tag + attr + '>\r\n' + I + '  <color value="' + color + '" />\r\n' + I + '  <size value="' + f6(size) + '" />\r\n' + I + '</' + tag + '>';
    const b = Ly.border;
    if (b && b.w > 0) o.push(one1('border', ' direction="' + (b.dir === 'inside' ? 'inside' : 'outside') + '" id="1"', amColor(b.c, b.a != null ? b.a * 255 : 255), b.w * restScale(Ly)));
    else if (Ly.type === 'text' && Ly.text && Ly.text.strokeW > 0) o.push(one1('border', ' direction="outside" id="1"', amColor(Ly.text.strokeColor), Ly.text.strokeW * restScale(Ly) / TEXT_K));
    const sd = Ly.shadow;
    if (sd && sd.on) { o.push(one1('shadow', ' direction="outside"', amColor(sd.c, sd.a * 2.55), sd.b)); if (sd.x || sd.y) rep.fxApprox.push('geser bayangan tidak ikut ditulis — ' + Ly.name); }
    return o;
  };

  /* yang bisa ditulis; id XML dibuat dulu supaya anak bisa menunjuk induknya */
  proj.layers.forEach(ML.ensureLayer);
  const writable = l => !l.glb && l.type !== '3d' && l.k3 !== 'camera' && (l.k3 === 'null' || ['audio', 'image', 'video', 'shape', 'text', 'group'].includes(l.type));
  const xid = new Map(proj.layers.filter(writable).map(l => [l.id, rid(used)]));
  const emit = async (gid, t0, depth) => { // tulis semua layer milik satu grup (null = scene utama)
  for (let Ly of proj.layers) {
    if ((Ly.gid || null) !== gid) continue;
    if (!writable(Ly)) { rep.skipped.push(Ly.name + (Ly.glb || Ly.type === '3d' ? ' (model 3D)' : Ly.k3 === 'camera' ? ' (kamera 3D)' : ' (jenis ' + Ly.type + ')')); continue; }
    let parentAttr = '';
    if (Ly.parent) {
      const P0 = proj.layers.find(l => l.id === Ly.parent);
      if (P0 && Ly.plocal && xid.has(P0.id) && (P0.gid || null) === gid) parentAttr = ' parent="' + xid.get(P0.id) + '"';
      else { Ly = Object.assign({}, Ly, { p: ML.clone(Ly.p) }); ML.detach(Ly); } // induk tidak bisa ditulis: gerakannya dijadikan keyframe
    }
    const I = '  '.repeat(depth), st = ms(Ly.start) - t0, en = ms(Ly.start + Ly.dur) - t0, idv = xid.get(Ly.id);
    const bl = Ly.blend && Ly.blend !== 'normal' ? (Ly.blend === 'mask_xor' ? '' : ' blending="' + (BLEND_OUT[Ly.blend] || Ly.blend) + '"') : '';
    if (Ly.blend === 'mask_xor') rep.fxApprox.push('blending Mask XOR (tidak ada di AM) — ' + Ly.name);
    const common = ' id="' + idv + '" label="' + esc(Ly.name) + '"' + (Ly.hidden ? ' hidden="true"' : '') + ' startTime="' + st + '" endTime="' + en + '"' + bl + parentAttr;
    if (Ly.k3 === 'null') { body.push(I + '<nullobj' + common + '>\r\n' + transformXml(Ly, I + '  ') + '\r\n' + I + '</nullobj>'); rep.layers++; continue; }
    if (Ly.type === 'group') {
      const outer = body; body = [];
      await emit(Ly.id, ms(Ly.start), depth + 2);
      const inner = body; body = outer;
      const kids = [transformXml(Ly, I + '  '), ...styleXml(Ly, I + '  '), ...effectsXml(Ly, I + '  ')];
      if (Ly.gfill) kids.push(I + '  <fillColor value="' + amColor(Ly.gfill, (Ly.gfillA == null ? 1 : Ly.gfillA) * 255) + '" />');
      kids.push(I + '  <scene title="' + esc(Ly.name) + '" width="' + Math.round(Ly.bw) + '" height="' + Math.round(Ly.bh) + '" fps="' + proj.fps + '" totalTime="' + ms(Ly.dur) + '">\r\n' + inner.join('\r\n') + '\r\n' + I + '  </scene>');
      body.push(I + '<embedScene' + common + (Ly.gfill ? ' fillType="color"' : '') + '>\r\n' + kids.join('\r\n') + '\r\n' + I + '</embedScene>'); rep.layers++; continue;
    }
    if (Ly.ph && Ly.type === 'shape' && Ly.ph.uri) { // slot media kosong: tulis kembali sebagai layer media dengan alamat aslinya
      const ph = Ly.ph, src = esc(ph.uri), inT = ph.inTime > 0 ? ' inTime="' + ms(ph.inTime) + '"' : '', outT = ' outTime="' + ms((ph.inTime || 0) + Ly.dur) + '"'; phMedia.set(ph.uri, ph);
      const cm = ' id="' + idv + '" label="' + esc(ph.label || Ly.name) + '"' + (ph.kind !== 'audio' && Ly.hidden ? ' hidden="true"' : '') + ' startTime="' + st + '" endTime="' + en + '"' + bl + parentAttr;
      if (ph.kind === 'audio') { body.push(I + '<audio' + cm + ' src="' + src + '"' + inT + outT + ' mediaFillMode="fill" />'); rep.layers++; continue; }
      const op2 = ph.kind === 'video' ? '<video' + cm + ' src="' + src + '"' + inT + outT + ' mediaFillMode="fill"' : '<shape' + cm + ' fillType="media" fillImage="' + src + '" mediaFillMode="fill" s="' + (ph.keepShape && Ly.shape ? (Ly.shape.am ? '.' + Ly.shape.am.id : SHAPE_TO_AM[Ly.shape.kind] || '.rect') : '.rect') + '"';
      const k2 = [transformXml(Ly, I + '  '), ...styleXml(Ly, I + '  '), ...effectsXml(Ly, I + '  '), I + '  <property name="size" type="vec2" value="' + f6(Ly.bw) + ',' + f6(Ly.bh) + '" />'];
      body.push(I + op2 + '>\r\n' + k2.join('\r\n') + '\r\n' + I + '</' + op2.slice(1).split(' ')[0] + '>'); rep.layers++; continue;
    }
    if (Ly.type === 'audio') {
      const fn = nameFor(Ly.mediaId); if (!fn) { rep.skipped.push(Ly.name + ' (media tidak ada)'); continue; }
      body.push(I + '<audio id="' + idv + '" label="' + esc(Ly.name) + '" startTime="' + st + '" endTime="' + en + '" src="' + esc(uriOf(Ly.mediaId)) + '"' + (Ly.trimIn > 0 ? ' inTime="' + ms(Ly.trimIn) + '"' : '') + ' outTime="' + ms((Ly.trimIn || 0) + Ly.dur) + '" mediaFillMode="fill" />');
      rep.layers++; continue;
    }
    const kids = [transformXml(Ly, I + '  ')];
    let open;
    if (Ly.type === 'image' || Ly.type === 'video') {
      const fn = nameFor(Ly.mediaId); if (!fn) { rep.skipped.push(Ly.name + ' (media tidak ada)'); continue; }
      if (Ly.type === 'video') open = '<video' + common + ' src="' + esc(uriOf(Ly.mediaId)) + '"' + (Ly.trimIn > 0 ? ' inTime="' + ms(Ly.trimIn) + '"' : '') + ' outTime="' + ms((Ly.trimIn || 0) + Ly.dur) + '" mediaFillMode="fill"';
      else open = '<shape' + common + ' fillType="media" fillImage="' + esc(uriOf(Ly.mediaId)) + '" mediaFillMode="fill" s=".rect"';
    } else if (Ly.type === 'shape') {
      const s = Ly.shape || {}, am = s.am && ML.AM_SHAPES && ML.AM_SHAPES[s.am.id];
      const fmN = s.fillMedia && nameFor(s.fillMedia.mediaId), gr = s.grad && s.grad.on;
      open = '<shape' + common + (fmN ? ' fillType="media" fillImage="' + esc(uriOf(s.fillMedia.mediaId)) + '" mediaFillMode="' + (s.fillMedia.mode || 'fill') + '"' : ' fillType="' + (s.noFill ? 'none' : gr ? 'gradient' : 'color') + '" mediaFillMode="fill"') + (s.path ? '' : ' s="' + (am ? '.' + s.am.id : SHAPE_TO_AM[s.kind] || '.rect') + '"') + (am && s.am.fix ? ' ml-fix="' + s.am.fix.map(f6).join(',') + '"' : '');
      const fk = ML.FILL_KEYS.map(k => Ly.p[k]), fcx = fk[0] && animOut(fk, Ly.dur, v => amColor('#' + hex2(v[0]) + hex2(v[1]) + hex2(v[2]), v[3]));
      kids.push(fcx && fcx.kfs ? I + '  <fillColor>\r\n' + kfXml(fcx.kfs, I + '    ') + '\r\n' + I + '  </fillColor>' : I + '  <fillColor value="' + amColor(s.fill, s.fillA != null ? s.fillA * 255 : 255) + '" />');
      if (gr) { const g = s.grad; kids.push(I + '  <gradient type="' + (g.kind || 'linear') + '" startColor="' + amColor(g.c1, (g.a1 == null ? 1 : g.a1) * 255) + '" endColor="' + amColor(g.c2, (g.a2 == null ? 1 : g.a2) * 255) + '" start="' + g.s.map(f6).join(',') + '" end="' + g.e.map(f6).join(',') + '" />'); }
      if (s.strokeW > 0) kids.push(I + '  <path-stroke direction="' + (s.strokeDir || 'centered') + '" end-size="1.500000">\r\n' + I + '    <color value="' + amColor(s.strokeColor, s.strokeA != null ? s.strokeA * 255 : 255) + '" />\r\n' + I + '    <size value="' + f6(s.strokeW * SCALE_K) + '" />\r\n' + I + '  </path-stroke>');
      if (s.path) kids.push(I + '  <path d="' + esc(scalePath(s.path.d, Ly.bw / (s.path.bw || Ly.bw), Ly.bh / (s.path.bh || Ly.bh))) + '" />'); // skala ke ukuran layer (AM tidak menulis properti size untuk path)
      if (am && !s.path) am.params.forEach(q => { // parameter bentuk AM (jari-jari, sudut, ...) ikut ditulis, juga yang ber-keyframe
        const v = s.am.p[q.id], an = (s.amA && s.amA[q.id]) || (v === undefined ? null : q.pt ? [{ v: v.x }, { v: v.y }] : [{ v }]); if (!an) return;
        const o = animOut(an, Ly.dur, a => q.pt ? f6(a[0]) + ',' + f6(a[1]) : f6(a[0])), tag = '<property name="' + q.id + '" type="' + (q.pt ? 'vec2' : 'float') + '"';
        kids.push(o.kfs ? I + '  ' + tag + '>\r\n' + kfXml(o.kfs, I + '    ') + '\r\n' + I + '  </property>' : I + '  ' + tag + ' value="' + o.value + '" />');
      });
    } else if (Ly.type === 'text') {
      const t = Ly.text || {}, fam = FONT_TO_AM[t.font] || String(t.font || 'Roboto').split(',')[0].replace(/["']/g, '');
      const fontAm = t.custom ? (t.amFont && ML.fonts.famOf(decodeURIComponent((/name=([^&]+)/.exec(t.amFont) || [0, ''])[1].replace(/\+/g, ' '))) === t.custom ? t.amFont : 'imported?name=' + ML.fonts.fileOf(t.custom)) : 'googlefonts?name=' + fam + '&weight=' + (t.bold ? 700 : 400);
      open = '<text' + common + ' fillType="color" size="' + f6(t.size / TEXT_K) + '" font="' + esc(fontAm) + '" wrapWidth="' + Math.round(proj.w) + '" align="' + (t.align || 'center') + '"';
      kids.push(I + '  <fillColor value="' + amColor(t.color) + '" />');
    } else { rep.skipped.push(Ly.name + ' (jenis ' + Ly.type + ')'); continue; }
    kids.push(...styleXml(Ly, I + '  '), ...effectsXml(Ly, I + '  '));
    if (Ly.type === 'text') kids.push(I + '  <content>' + esc(Ly.text && Ly.text.text != null ? Ly.text.text : Ly.name) + '</content>');
    if (Ly.type !== 'text' && !(Ly.shape && Ly.shape.path)) kids.push(I + '  <property name="size" type="vec2" value="' + (Ly.frame && Ly.type === 'image' ? f6(Ly.frame.w) + ',' + f6(Ly.frame.h) : f6(Ly.bw) + ',' + f6(Ly.bh)) + '" />');
    body.push(I + open + '>\r\n' + kids.join('\r\n') + '\r\n' + I + '</' + open.slice(1).split(' ')[0] + '>');
    rep.layers++;
  }
  };
  await emit(null, 0, 1);

  // daftar media (hanya yang dipakai layer yang tertulis)
  const mediaXml = [];
  for (const [id, fn] of fileOf) {
    const m = recs.get(id), isV = m.kind === 'video', isA = m.kind === 'audio';
    mediaXml.push('  <media uri="' + esc(uriOf(id)) + '" filename="' + esc(fn) + '" title="' + esc(fn) + '" type="' + esc(mimeOf(m)) + '"' + (isV || isA ? ' duration="' + Math.round((m.dur || 0) * 1e6) + '"' : '') + ' size="' + (m.size || 0) + '" orientation="0" infoUpdated="' + Date.now() + '"' + (!isA ? ' width="' + (m.w || 0) + '" height="' + (m.h || 0) + '"' : '') + ' />');
    rep.media.push({ id, file: fn, blob: m.blob });
  }
  phMedia.forEach(ph => {
    const mt = ph.kind === 'video' ? 'video/mp4' : ph.kind === 'audio' ? 'audio/mpeg' : /\.jpe?g$/i.test(ph.file) ? 'image/jpeg' : /\.webp$/i.test(ph.file) ? 'image/webp' : 'image/png';
    mediaXml.push('  <media uri="' + esc(ph.uri) + '" filename="' + esc(ph.file) + '" title="' + esc(ph.file) + '" type="' + mt + '" size="0" orientation="0" infoUpdated="' + Date.now() + '"' + (ph.kind !== 'audio' && ph.w ? ' width="' + ph.w + '" height="' + ph.h + '"' : '') + ' />');
  });
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  const bg = proj.bg === 'transparent' ? '#00000000' : amColor(proj.bg);
  push("<?xml version='1.0' encoding='UTF-8' ?><!--\r\nCreated by MotionLyn (format kompatibel Alight Motion)\r\nml-text=am\r\nExported: " + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '\r\n' + AMVER.am + '\r\n-->\r\n');
  push('<scene title="' + esc(proj.name) + '" width="' + proj.w + '" height="' + proj.h + '" exportWidth="' + proj.w + '" exportHeight="' + proj.h + '" precompose="dynamicResolution" bgcolor="' + bg + '" totalTime="' + total + '" fps="' + proj.fps + '" modifiedTime="' + Date.now() + '" amver="' + AMVER.amver + '" ffver="' + AMVER.ffver + '" am="' + AMVER.am + '" amplatform="android" retime="freeze" retimeAdaptFPS="false">\r\n');
  mediaXml.forEach(s => push(s + '\r\n'));
  (proj.markers || []).slice().sort((a, b) => b.t - a.t).forEach(m => push('  <bookmark t="' + ms(m.t) + '" />\r\n'));
  body.forEach(s => push(s + '\r\n'));
  push('</scene>\r\n');
  rep.xml = L.join('');
  return rep;
}

/** Ekspor: 'xml' = hanya .xml; 'zip' = .xml + folder media/ dalam satu .zip */
ML.buildAMXML = build;
ML.exportAMXML = async (proj, mode) => {
  const rep = await build(proj), xmlBlob = new Blob([rep.xml], { type: 'application/xml' });
  let loc;
  if (mode === 'zip') {
    const entries = [{ name: ML.exportFileName(proj, 'xml'), blob: xmlBlob }];
    rep.media.forEach(m => entries.push({ name: 'media/' + m.file, blob: m.blob }));
    loc = await ML.saveBlob(await ML.zip.build(entries), ML.exportFileName(proj, 'zip', 'XML'), 'application/zip');
  } else {
    try { loc = await ML.saveBlob(xmlBlob, ML.exportFileName(proj, 'xml'), 'application/xml'); }
    catch (e) { if (!/tidak diizinkan/.test(e.message)) throw e; loc = await ML.saveBlob(await ML.zip.build([{ name: ML.exportFileName(proj, 'xml'), blob: xmlBlob }]), ML.exportFileName(proj, 'zip', 'XML'), 'application/zip'); }
  }
  rep.loc = loc; return rep;
};

/** Transformasi lokal sebuah elemen AM (objek null atau layer biasa). Dipakai untuk rantai induk (parent -> parent -> ...). */
function readXf(el, W, H) {
  const st = num(el.getAttribute('startTime'), 0) / 1000, dur = Math.max(0.05, num(el.getAttribute('endTime'), 0) / 1000 - st);
  const tr = [...el.children].find(c => c.nodeName === 'transform'), sub = nm => tr && [...tr.children].find(c => c.nodeName === nm);
  const scv = q => { const v = vec(q); return v && [v[0] * 100, (v.length > 1 ? v[1] : v[0]) * 100]; };
  const par = el.getAttribute('parent') || null, loc = animIn(sub('location'), dur, vec, 2, par ? [0, 0] : [num(el.getAttribute('ml-w'), W) / 2, num(el.getAttribute('ml-h'), H) / 2]), sc = animIn(sub('scale'), dur, scv, 2, [100, 100]);
  const ro = animIn(sub('rotation'), dur, one, 1, [0]), op = animIn(sub('opacity'), dur, q => { const v = one(q); return v && [v[0] * 100]; }, 1, [100]);
  const off = (el.getAttribute('ml-off') || '').split(',').map(Number); // isi scene bersarang: lokasi AM absolut di kanvas scene -> relatif terhadap tengah scene
  if (off.length === 2 && off.every(isFinite) && sub('location')) [0, 1].forEach(i => { loc[i].v -= off[i]; (loc[i].k || []).forEach(q => { q.v -= off[i]; }); });
  /* pivot AM: pusat putar/skala digeser dari tengah layer. Dunia = lokasi + pivot + R*S*(isi - pivot) */
  const pv = sub('pivot'), pk = pv && (pv.getAttribute('value') || (pv.querySelector('kf') && pv.querySelector('kf').getAttribute('v'))), pa = vec(pk);
  const piv = pa && pa.length > 1 && (pa[0] || pa[1]) ? [pa[0], pa[1]] : null;
  if (piv) [0, 1].forEach(i => { loc[i].v += piv[i]; (loc[i].k || []).forEach(q => { q.v += piv[i]; }); });
  return { id: el.getAttribute('id'), parent: el.getAttribute('parent') || null, start: st, dur, loc, sc, ro, op, piv };
}
const keyed = N => [].concat(N.loc, N.sc, N.ro).some(a => a.k.length);
const nonIdentity = (N, W, H) => keyed(N) || Math.abs(N.loc[0].v - (N.parent ? 0 : W / 2)) > 1e-3 || Math.abs(N.loc[1].v - (N.parent ? 0 : H / 2)) > 1e-3 || Math.abs(N.sc[0].v - 100) > 1e-3 || Math.abs(N.sc[1].v - 100) > 1e-3 || Math.abs(N.ro[0].v) > 1e-3;
/** adakah leluhur (bukan node itu sendiri) yang menggeser/memutar/menskala? */
function ancestorMoves(N, nodes, W, H) {
  const seen = new Set([N.id]); let q = N.parent && nodes.get(N.parent);
  while (q && !seen.has(q.id)) { if (nonIdentity(q, W, H)) return true; seen.add(q.id); q = q.parent && nodes.get(q.parent); }
  return false;
}
/** nilai lokal node pada waktu global tg */
function evalLocal(N, tg) {
  const t = Math.max(0, Math.min(N.dur, tg - N.start)), ev = ML.evalAnim;
  return { x: ev(N.loc[0], t), y: ev(N.loc[1], t), sx: ev(N.sc[0], t) / 100, sy: ev(N.sc[1], t) / 100, r: ev(N.ro[0], t) };
}
/** nilai dunia = rantai induk diterapkan: dunia = P + R*S*(anak - pusat komposisi); skala dikali, rotasi dijumlah */
function evalWorld(N, tg, nodes, W, H, depth) {
  const l = evalLocal(N, tg), Pn = N.parent && (depth || 0) < 24 ? nodes.get(N.parent) : null;
  if (!Pn) return l;
  const w = evalWorld(Pn, tg, nodes, W, H, (depth || 0) + 1), d = Math.PI / 180, dx = l.x * w.sx, dy = l.y * w.sy, c = Math.cos(w.r * d), s = Math.sin(w.r * d);
  return { x: w.x + c * dx - s * dy, y: w.y + s * dx + c * dy, sx: l.sx * w.sx, sy: l.sy * w.sy, r: l.r + w.r };
}
/** Cadangan: bakar rantai induk ke keyframe (hanya bila induknya elemen yang tidak diimpor). Disampel rapat di tiap segmen supaya kurva tetap halus. */
function bakeChain(Ly, N, nodes, W, H) {
  const ts = new Set([0, +Ly.dur.toFixed(5)]), add = (a, off) => (a.k || []).forEach(k => { const t = k.t + off; if (t >= 0 && t <= Ly.dur) ts.add(+t.toFixed(5)); });
  [N.loc[0], N.loc[1], N.sc[0], N.sc[1], N.ro[0]].forEach(a => add(a, 0));
  const seen = new Set([N.id]); let q = N.parent && nodes.get(N.parent);
  while (q && !seen.has(q.id)) { [q.loc[0], q.loc[1], q.sc[0], q.sc[1], q.ro[0]].forEach(a => add(a, q.start - Ly.start)); seen.add(q.id); q = q.parent && nodes.get(q.parent); }
  const base = [...ts].sort((a, b) => a - b), cache = new Map();
  const world = t => { const k = +t.toFixed(6); let v = cache.get(k); if (!v) { const w = evalWorld(N, Ly.start + t, nodes, W, H); v = [w.x, w.y, w.sx * 100, w.sy * 100, w.r]; cache.set(k, v); } return v; };
  const TOL = [0.3, 0.3, 0.1, 0.1, 0.1]; // toleransi per kanal: px, px, %, %, derajat (tak terlihat mata)
  /* tiap kanal disampel SENDIRI-SENDIRI; titik uji (0.25/0.5/0.75) hanya untuk mengukur galat, BUKAN dijadikan keyframe.
     Keyframe baru dibuat hanya di titik belah segmen yang memang galat, jadi jumlahnya mendekati keyframe asli AM. */
  const LIN = [0, 0, 1, 1], names = ['x', 'y', 'sx', 'sy', 'rot'];
  names.forEach((nm, c) => {
    const keys = new Set(base), g = t => world(t)[c];
    const refine = (a, b, d) => {
      const va = g(a), vb = g(b); let bad = false;
      for (const f of [0.25, 0.5, 0.75]) if (Math.abs(g(a + (b - a) * f) - (va + (vb - va) * f)) > TOL[c]) { bad = true; break; }
      if (bad && d < 9 && b - a > 1e-4) { const m = +((a + b) / 2).toFixed(6); keys.add(m); refine(a, m, d + 1); refine(m, b, d + 1); }
    };
    base.forEach((t, i) => { if (i + 1 < base.length) refine(t, base[i + 1], 0); });
    const all = [...keys].sort((x, y) => x - y), vs = all.map(g);
    if (Math.max(...vs) - Math.min(...vs) < 1e-6) { Ly.p[nm] = { v: vs[0], k: [] }; return; } // kanal tak berubah: tanpa keyframe
    Ly.p[nm] = { v: vs[0], k: all.map((t, i) => ({ t, v: vs[i], e: i + 1 < all.length ? LIN : null })) };
  });
}

/** Opacity grup AM berlaku ke semua isinya: kalikan ke opacity layer (statis: skala nilai; beranimasi: disampel linear). */
function composeGroupOpacity(Ly, N, nodes) {
  const gs = [], seen = new Set([N.id]); let q = N.parent && nodes.get(N.parent);
  while (q && !seen.has(q.id)) { if (q.group) gs.push(q); seen.add(q.id); q = q.parent && nodes.get(q.parent); }
  if (!gs.length) return;
  const op = Ly.p.op, animated = [op].concat(gs.map(g => g.op[0])).some(a => a.k && a.k.length);
  if (!animated) { const f = gs.reduce((m, g) => m * g.op[0].v / 100, 1); if (Math.abs(f - 1) < 1e-6) return; op.v *= f; return; }
  const LIN = [0, 0, 1, 1], ts = new Set([0, Ly.dur]);
  const addKeys = (a, off) => (a.k || []).forEach(k => { const t = k.t + off; if (t > 0 && t < Ly.dur) ts.add(+t.toFixed(6)); });
  addKeys(op, 0); gs.forEach(g => addKeys(g.op[0], g.start - Ly.start));
  const base = [...ts].sort((a, b) => a - b), all = new Set(base);
  base.forEach((t, i) => { if (i + 1 < base.length) for (const f of [0.25, 0.5, 0.75]) all.add(+(t + (base[i + 1] - t) * f).toFixed(6)); });
  const arr = [...all].sort((a, b) => a - b), val = t => gs.reduce((m, g) => m * ML.evalAnim(g.op[0], t + Ly.start - g.start) / 100, ML.evalAnim(op, t));
  const vs = arr.map(val);
  Ly.p.op = { v: vs[0], k: arr.map((t, i) => ({ t, v: vs[i], e: i + 1 < arr.length ? LIN : null })) };
}

/** Gabungkan induk ke layer anak SECARA ANALITIK bila bisa: keyframe + kurva easing induk disalin apa adanya (jumlah keyframe & kurva sama dengan AM).
 *  Kanal yang tidak bisa dihitung eksak (dua-duanya beranimasi sekaligus, induk berotasi, anak hidup di luar umur induk) jatuh ke pembakaran rapat (bakeChain). */
function composeParent(Ly, N, nodes, W, H) {
  bakeChain(Ly, N, nodes, W, H); // dasar: seluruh kanal dibakar dulu, lalu kanal yang eksak ditimpa
  const P = N.parent && nodes.get(N.parent); if (!P || ancestorMoves(P, nodes, W, H)) return;
  const e = 1e-3; if (Ly.start < P.start - e || Ly.start + Ly.dur > P.start + P.dur + e) return; // anak harus hidup di dalam umur induk
  const off = P.start - Ly.start, still = a => !a.k.length || a.k.every(q => Math.abs(q.v - a.k[0].v) < 1e-9), copy = a => JSON.parse(JSON.stringify(a));
  const map = (a, dt, mul, add) => ({ v: a.v * mul + add, k: a.k.map(k => ({ t: k.t + dt, v: k.v * mul + add, e: k.e })) });
  const cx = N.loc[0], cy = N.loc[1], csx = N.sc[0], csy = N.sc[1], cr = N.ro[0], px = P.loc[0], py = P.loc[1], psx = P.sc[0], psy = P.sc[1], pr = P.ro[0];
  const noRot = still(pr) && Math.abs(pr.v) < 1e-9;
  const pos = (c, pc, ps, half) => { // world = Pc(t) + ps(t)/100 * (c(t) - half)
    if (!noRot) return null;
    if (still(c)) { const d0 = c.v - half; if (Math.abs(d0) < 1e-9) return map(pc, off, 1, 0); if (still(ps)) return map(pc, off, 1, ps.v / 100 * d0); return null; }
    if (still(pc) && still(ps)) return map(c, 0, ps.v / 100, pc.v - ps.v / 100 * half);
    return null;
  };
  const scl = (c, ps) => still(c) ? map(ps, off, c.v / 100, 0) : still(ps) ? map(c, 0, ps.v / 100, 0) : null;
  const rot = () => still(cr) ? map(pr, off, 1, cr.v) : still(pr) ? map(cr, 0, 1, pr.v) : null;
  const res = { x: pos(cx, px, psx, 0), y: pos(cy, py, psy, 0), sx: scl(csx, psx), sy: scl(csy, psy), rot: rot() };
  for (const k in res) if (res[k]) Ly.p[k] = res[k];
}

/* ================= IMPOR ================= */
const waitXml = async () => { for (let i = 0; i < 40 && !Object.keys(ML.XML_ID || {}).length; i++) await ML.sleep(100); };
const baseName = u => { try { return decodeURIComponent(String(u || '').split('?')[0].split('/').pop()); } catch (e) { return String(u || '').split('/').pop(); } };

const cleanName = u => { let t = String(u || '').split('#')[0].split('?')[0]; t = t.replace(/^[a-z][a-z0-9+.-]*:(\/\/\/?)?/i, ''); t = t.split('/').pop(); try { t = decodeURIComponent(t); } catch (e) { /* biarkan */ } return t; }; // v3.92: buang skema amproj: / am-internal:/// / content:// dari alamat media
const normName = n => String(n || '').toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '');
async function collectFiles(files) { // File[] -> Map(nama huruf kecil -> File/Blob bernama); zip dibuka. File font dipisah ke map.fonts
  const map = new Map(), fonts = [];
  const isFont = n => ML.fonts && ML.fonts.EXT.test(n);
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      try { const z = await ML.zip.read(f); for (const n of z.names) { if (/\/$/.test(n) || /\.xml$/i.test(n)) continue; const b = await z.get(n); const nm = n.split('/').pop(), fo = new File([b], nm, { type: b.type || '' }); if (isFont(nm)) fonts.push(fo); else map.set(nm.toLowerCase(), fo); } } catch (e) { /* abaikan zip rusak */ }
    } else if (isFont(f.name)) fonts.push(f);
    else if (!/\.xml$/i.test(f.name)) map.set(f.name.toLowerCase(), f);
  }
  map.fonts = fonts;
  const nmap = new Map(); map.forEach((f, k) => { const n = normName(k); if (n && !nmap.has(n)) nmap.set(n, f); }); map.norm = nmap;
  const sz = new Map(); new Set(map.values()).forEach(f => { if (!sz.has(f.size)) sz.set(f.size, []); sz.get(f.size).push(f); }); map.sizes = sz;
  return map;
}
async function xmlTextFrom(files) {
  for (const f of files) if (/\.xml$/i.test(f.name)) return { text: await f.text(), name: f.name };
  for (const f of files) if (/\.zip$/i.test(f.name)) { const z = await ML.zip.read(f); const n = z.names.find(x => /\.xml$/i.test(x) && !/\/$/.test(x)); if (n) return { text: await (await z.get(n)).text(), name: n.split('/').pop() }; }
  return null;
}

ML.importAMXML = async files => {
  files = Array.from(files || []);
  const src = await xmlTextFrom(files); if (!src) throw new Error('File .xml tidak ditemukan (pilih file .xml proyek Alight Motion)');
  const doc = new DOMParser().parseFromString(src.text.replace(/^\uFEFF/, ''), 'text/xml'), root = doc.documentElement;
  if (!root || root.nodeName === 'parsererror' || doc.getElementsByTagName('parsererror').length) throw new Error('XML tidak valid');
  if (root.nodeName !== 'scene') throw new Error('Bukan proyek Alight Motion (elemen <scene> tidak ada)');
  await waitXml();
  if (ML.fonts) await ML.fonts.ready;
  const pool = await collectFiles(files);
  for (const f of pool.fonts) { try { await ML.fonts.add(f); } catch (e) { /* bukan font sah: abaikan */ } }
  const rep = { layers: 0, missingMedia: [], unreadable: [], fxSkipped: [], fxApprox: [], skipped: [], groups: [], parentNote: 0, nulls: 0, linked: 0, shapeUnknown: 0, noColorBorder: 0, fontSub: new Set(), name: '' };
  const W = Math.max(2, Math.round(num(root.getAttribute('width'), 1080))), H = Math.max(2, Math.round(num(root.getAttribute('height'), 1920)));
  const g = (a, b) => b ? g(b, a % b) : a, gg = g(W, H);
  const bgc = parseColor(root.getAttribute('bgcolor') || '#ff000000');
  const id = ML.uid() + ML.uid();
  const proj = { id, name: root.getAttribute('title') || (ML.rename ? ML.rename.stem(src.name) : src.name.replace(/\.xml$/i, '')) || 'Proyek AM', createdAt: Date.now(), updatedAt: Date.now(), w: W, h: H,
    fps: Math.max(1, Math.round(num(root.getAttribute('fps'), 30))), ratio: (W / gg) + ':' + (H / gg), resLabel: Math.min(W, H) + 'p', bg: bgc.a === 0 ? 'transparent' : hexOf(bgc),
    markers: [], layers: [], thumb: null, size: 0, dur: 0 };
  rep.name = proj.name;
  const LAYER_TAGS = ['audio', 'shape', 'text', 'video', 'image', 'nullobj', 'group', 'embedScene'];
  const kids = []; // daftar datar. <group> berisi layer, dan <embedScene> (= "Group" di AM: scene bersarang dengan kanvas sendiri) diratakan:
  // isinya diangkat ke linimasa utama, berinduk ke grupnya; id diberi awalan agar unik; waktu digeser ke awal grup; lokasi dihitung dari tengah kanvas scene.
  /* waktu isi grup -> linimasa utama. speed grup AM: isi diputar k = 1/speed kali panjangnya (keyframe AM berupa pecahan durasi, jadi ikut sendiri) */
  const shiftT = (e, t0, k = 1, cut = 0) => { if (!t0 && k === 1 && !cut) return; ['startTime', 'endTime'].forEach(a => { if (e.getAttribute(a) != null) e.setAttribute(a, String(Math.round(t0 + (num(e.getAttribute(a), 0) - cut) * k))); }); };
  const expand = (list, ctx) => {
    for (const e of list) {
      const tg = e.nodeName, isL = LAYER_TAGS.includes(tg);
      if (isL) {
        if (ctx.pre && e.getAttribute('id') != null) e.setAttribute('id', ctx.pre + ':' + e.getAttribute('id')); // id unik per scene
        const pa = e.getAttribute('parent');
        if (pa && ctx.pre) e.setAttribute('parent', ctx.pre + ':' + pa);
        else if (!pa && ctx.pid && e.getAttribute('id') != null) e.setAttribute('parent', ctx.pid); // isi <group> lama: berinduk ke grupnya
        if (ctx.gid) e.setAttribute('gid', ctx.gid); // layer di dalam <embedScene> (Group AM) = anak layer grup
        if (ctx.w) { e.setAttribute('ml-w', ctx.w); e.setAttribute('ml-h', ctx.h); } // ukuran scene grup: posisi bawaan = tengahnya
        shiftT(e, ctx.t0, ctx.k, ctx.cut); if (ctx.hidden) e.setAttribute('hidden', 'true');
      }
      kids.push(e);
      if (tg === 'group') expand([...e.children].filter(c => LAYER_TAGS.includes(c.nodeName)), { pid: e.getAttribute('id'), pre: ctx.pre, gid: ctx.gid, t0: ctx.t0, k: ctx.k, cut: ctx.cut, w: ctx.w, h: ctx.h, hidden: ctx.hidden || e.getAttribute('hidden') === 'true' });
      else if (tg === 'embedScene') {
        const sc = [...e.children].find(c => c.nodeName === 'scene'); if (!sc) continue;
        const id = e.getAttribute('id');
        expand([...sc.children].filter(c => LAYER_TAGS.includes(c.nodeName) || c.nodeName === 'media'), { pid: null, pre: id, gid: id, t0: num(e.getAttribute('startTime'), 0), k: (ctx.k || 1) / (num(e.getAttribute('speed'), 1) > 0.01 ? num(e.getAttribute('speed'), 1) : 1), cut: num(e.getAttribute('inTime'), 0), w: sc.getAttribute('width'), h: sc.getAttribute('height'), hidden: ctx.hidden || e.getAttribute('hidden') === 'true' });
      }
    }
  };
  expand([...root.children], { pid: null, pre: null, gid: null, t0: 0, hidden: false });
  const mediaInfo = new Map(); kids.filter(k => k.nodeName === 'media').forEach(m => mediaInfo.set(m.getAttribute('uri'), { file: m.getAttribute('filename') || cleanName(m.getAttribute('uri')), sig: m.getAttribute('sig') || '', title: m.getAttribute('title') || '', size: num(m.getAttribute('size'), 0), type: m.getAttribute('type') || '', w: num(m.getAttribute('width'), 0), h: num(m.getAttribute('height'), 0) }));
  let n = 0; kids.filter(k => k.nodeName === 'bookmark').forEach(b => proj.markers.push({ id: ML.uid(), t: num(b.getAttribute('t'), 0) / 1000, name: 'Penanda ' + (++n) }));
  proj.markers.sort((a, b) => a.t - b.t);

  const loaded = new Map(), usedFiles = new Set(); let size = 0;
  /** v3.92: cari file media dengan beberapa cara: nama file, alamat tanpa skema, sig (hash), judul, lalu ukuran file yang unik */
  function findFile(info, uri) {
    const names = [info && info.file, cleanName(uri), baseName(uri), info && info.sig, info && info.title].filter(Boolean);
    for (const n of names) { const f = pool.get(String(n).toLowerCase()) || pool.norm.get(normName(n)); if (f) return f; }
    const sg = info && info.sig ? info.sig.toLowerCase() : '';
    if (sg.length >= 8) for (const [k, f] of pool) if (k.startsWith(sg)) return f;
    if (info && info.size > 0) { const c = (pool.sizes.get(info.size) || []).filter(f => !usedFiles.has(f)); if (c.length === 1) return c[0]; }
    return null;
  }
  async function mediaFor(uri) { // -> item media atau null
    if (loaded.has(uri)) return loaded.get(uri);
    const info = mediaInfo.get(uri), fname = (info && info.file) || cleanName(uri);
    const f = findFile(info, uri);
    let it = null;
    if (f) {
      try { it = await ML.media.importFile(proj, f); size += f.size; usedFiles.add(f); }
      catch (e) { it = null; rep.unreadable.push(f.name + ' — ' + (e && e.message || 'gagal dibaca')); }
    } else rep.missingMedia.push(fname);
    loaded.set(uri, it); return it;
  }
  const kindOfInfo = (info, fname, hint) => {
    const ty = (info && info.type) || '', fn = String(fname || '');
    if (/^video\//i.test(ty) || /\.(mp4|mov|webm|mkv|3gp|m4v)$/i.test(fn)) return 'video';
    if (/^audio\//i.test(ty) || /\.(mp3|m4a|wav|ogg|opus|aac|flac)$/i.test(fn)) return 'audio';
    if (/^image\//i.test(ty) || /\.(png|jpe?g|webp|gif|bmp|heic|avif)$/i.test(fn)) return 'image';
    return hint || 'image';
  };
  const nodes = new Map(); // id -> transform lokal (objek null & layer) untuk rantai induk
  for (const el of kids) { if (['media', 'bookmark'].includes(el.nodeName) || el.getAttribute('id') == null) continue; const n = readXf(el, W, H); n.group = el.nodeName === 'group'; n.isNull = el.nodeName === 'nullobj'; if (n.group || n.isNull) { n.fxEls = [...el.children].filter(c => c.nodeName === 'effect'); n.label = el.getAttribute('label') || el.nodeName; } nodes.set(n.id, n); }

  /** bangun satu efek MotionLyn dari elemen <effect> AM. fdur = durasi pemilik efek (untuk skala kunci), shift = geseran waktu ke linimasa layer. null bila tak punya padanan. */
  const fxFrom = (fe, fdur, shift) => {
    const amId = fe.getAttribute('id'), key = (ML.XML_ID && ML.XML_ID[amId]) || AM_IN_FX[amId];
    if (!key || !ML.FXDEF[key]) return { skip: amId.replace('com.alightcreative.effects.', '') };
    const e = ML.makeEffect(key), d = ML.FXDEF[key], moved = [];
    const A1 = (pe, cnt, defs, conv) => { const a = animIn(pe, fdur, conv, cnt, defs); a.forEach(x => moved.push(x)); return a; };
    for (const pe of [...fe.children].filter(c => c.nodeName === 'property')) {
      const pm = (d.pmap || []).find(q => q.id === pe.getAttribute('name')); if (!pm) continue;
      const gk = pm.g, set = (suf, a) => { e.p[gk + suf] = a; };
      if (pm.kind === 'n') e.p[gk] = A1(pe, 1, [e.p[gk].v], one)[0];
      else if (pm.kind === 'b') e.p[gk] = ML.A(/^true$/i.test(pe.getAttribute('value')) ? 1 : 0);
      else if (pm.kind === 's') { const ix = pm.values.indexOf(Math.round(num(pe.getAttribute('value'), pm.values[0]))); e.p[gk] = ML.A(ix < 0 ? e.p[gk].v : ix); }
      else if (pm.kind === 'c') { const a = A1(pe, 4, [255, 255, 255, 255], colConv); set('_r', a[0]); set('_g', a[1]); set('_b', a[2]); if (pm.alpha) set('_a', a[3]); }
      else if (pm.kind === 'p') { const a = A1(pe, 2, [0, 0], vec); set('_x', a[0]); set('_y', a[1]); }
      else if (pm.kind === 'h') { const a = A1(pe, 3, [0, 0, 0], vec); set('_x', a[0]); set('_y', a[1]); if (pm.bias) set('_z', a[2]); }
      else if (pm.kind === 'v3') { const a = A1(pe, 3, [0, 0, 0], vec); set('_x', a[0]); set('_y', a[1]); set('_z', a[2]); }
    }
    if (shift) moved.forEach(a => (a.k || []).forEach(q => { q.t += shift; }));
    return { e };
  };
  /* bayangan layer AM (efek internal "shadow") -> pengaturan Bayangan bawaan layer, supaya tombol Border & Bayangan ikut menyala */
  const shadowFx = (fe, Ly, fdur) => {
    if (!/\.shadow$/.test(fe.getAttribute('id') || '') || !/internal/.test(fe.getAttribute('id'))) return false;
    const gp = n => [...fe.children].find(c => c.nodeName === 'property' && c.getAttribute('name') === n);
    const val = (n, d) => { const pe = gp(n); return pe ? animIn(pe, fdur, one, 1, [d])[0].v : d; };
    const pc = gp('color'), cc = pc ? animIn(pc, fdur, colConv, 4, [0, 0, 0, 170]).map(x => x.v) : [0, 0, 0, 170];
    const hx = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    Ly.shadow = { on: true, c: '#' + hx(cc[0]) + hx(cc[1]) + hx(cc[2]), a: Math.round(cc[3] / 255 * 100 * Math.max(0, Math.min(1, val('alpha', 1)))), b: Math.round(val('sigma', 1) * 10), x: val('sdx', 5), y: val('sdy', 5) };
    return true;
  };
  /* <border> dan <shadow> AM (menu Border & Bayangan). Tebal ditulis dalam piksel pada skala layer 1. */
  const borderAndShadow = (el, Ly, fdur) => {
    const kid = n => [...el.children].find(c => c.nodeName === n), sub = (e, n) => [...e.children].find(c => c.nodeName === n);
    const size = (e, d) => { const q = sub(e, 'size'); return q ? animIn(q, fdur, one, 1, [d])[0].v : d; };
    const color = (e, d) => { const q = sub(e, 'color'), v = q && (q.getAttribute('value') || (q.querySelector('kf') && q.querySelector('kf').getAttribute('v'))); return parseColor(v || d); };
    const b = kid('border');
    if (b && b.getAttribute('enabled') !== 'false') {
      const w = size(b, 10), rs = restScale(Ly), c = color(b, '#ffffffff'), dir = b.getAttribute('direction') === 'inside' ? 'inside' : 'outside';
      if (w > 0) {
        if (Ly.type === 'text') { Ly.text.strokeW = w * textK / rs; Ly.text.strokeColor = hexOf(c); }
        else { Ly.border = { w: w / rs, c: hexOf(c), dir }; if (c.a < 255) Ly.border.a = c.a / 255; }
        if (!sub(b, 'color')) rep.noColorBorder++;
      }
    }
    const sd = kid('shadow');
    if (sd && sd.getAttribute('enabled') !== 'false') { const c = color(sd, '#e6000000'); Ly.shadow = { on: true, c: hexOf(c), a: Math.round(c.a / 255 * 100), b: size(sd, 10), x: 0, y: 0 }; }
  };
  const grpFxNoted = new Set(), gidMap = new Map();
  const byAm = new Map(), links = []; // id AM -> layer MotionLyn, dan daftar anak yang perlu dikaitkan ke induknya
  const parentIds = new Set(); nodes.forEach(n => { if (n.parent) parentIds.add(n.parent); });
  const byML = /Created by MotionLyn/.test(src.text.slice(0, 400)), textK = byML && !/ml-text=am/.test(src.text.slice(0, 400)) ? 1 : TEXT_K; // ekspor MotionLyn lama tidak memakai TEXT_K
  const oldPre = !/<color /.test(src.text) && byML; // ekspor MotionLyn lama menulis tebal garis tanpa dikali SCALE_K
  /** objek null AM (atau <group> lama yang jadi induk) -> Null object MotionLyn dengan keyframe aslinya */
  const addNull = (el, ND, label) => {
    const Ly = ML.makeLayer(proj, 'shape', { name: label, start: ND.start, dur: ND.dur, bw: 100, bh: 100 });
    Ly.start = ND.start; Ly.dur = ND.dur; Ly.name = label; Ly.k3 = 'null'; Ly.shape = { kind: 'rect', fill: '#ffffff', radius: 0, strokeW: 0, strokeColor: '#ffffff', noFill: true };
    const c = ML.clone; Ly.p.x = c(ND.loc[0]); Ly.p.y = c(ND.loc[1]); Ly.p.sx = c(ND.sc[0]); Ly.p.sy = c(ND.sc[1]); Ly.p.rot = c(ND.ro[0]); Ly.p.op = c(ND.op[0]);
    if (el.getAttribute('gid')) Ly.gid = gidMap.get(el.getAttribute('gid')) || null;
    byAm.set(el.getAttribute('id'), Ly); if (ND.parent) links.push({ Ly, ND });
    proj.layers.push(Ly); rep.nulls++;
  };
  for (const el of kids) {
    const tag = el.nodeName; if (['media', 'bookmark'].includes(tag)) continue;
    const label = el.getAttribute('label') || tag, st = num(el.getAttribute('startTime'), 0) / 1000, en = num(el.getAttribute('endTime'), 0) / 1000, dur = Math.max(0.05, en - st);
    if (tag === 'nullobj') { const nd = nodes.get(el.getAttribute('id')); if (nd) addNull(el, nd, el.getAttribute('label') || 'Null'); continue; }
    if (tag === 'group') { rep.groups.push(label); const gid0 = el.getAttribute('id'), nd = gid0 != null && nodes.get(gid0); if (nd && parentIds.has(gid0) && (nd.parent || nonIdentity(nd, W, H))) addNull(el, nd, label); continue; }
    if (tag === 'embedScene') rep.groups.push(label);
    if (!['audio', 'shape', 'text', 'video', 'image', 'embedScene'].includes(tag)) { rep.skipped.push(label + ' (<' + tag + '>)'); continue; }
    const ND = nodes.get(el.getAttribute('id')) || readXf(el, W, H);
    const ft = el.getAttribute('fillType');
    let type, it = null, bw = 0, bh = 0, phUri = null, phHint = null;
    const pathEl = tag === 'shape' && [...el.children].find(c => c.nodeName === 'path' && c.getAttribute('d'));
    const rectP = pathEl ? rectOfPath(pathEl.getAttribute('d')) : null, freeD = pathEl && !rectP ? pathEl.getAttribute('d') : null;
    const sEarly = (el.getAttribute('s') || '.rect').replace(/^\./, '');
    const strokeEl = tag === 'shape' && [...el.children].find(c => c.nodeName === 'path-stroke'), strokeSz = strokeEl ? strokeEl.querySelector('size') : null;
    const strokeW = strokeSz ? animIn(strokeSz, dur, one, 1, [0])[0].v : 0;
    // bentuk non-persegi / bergaris tepi berisi foto: tetap layer bentuk (bentuk & garisnya dipertahankan)
    const keepShape = tag === 'shape' && ft === 'media' && (!!freeD || strokeW > 0 || (!rectP && sEarly !== 'rect' && !!(AM_TO_SHAPE[sEarly] || (ML.AM_SHAPES && ML.AM_SHAPES[sEarly]))));
    const sizeEl = [...el.children].find(c => c.nodeName === 'property' && c.getAttribute('name') === 'size');
    const vsrc = el.getAttribute('fillImage') || el.getAttribute('fillVideo');
    if (tag === 'audio') { phUri = el.getAttribute('src'); phHint = 'audio'; it = await mediaFor(phUri); type = it ? 'audio' : 'shape'; }
    else if (tag === 'video' || tag === 'image') { phUri = el.getAttribute('src') || vsrc; phHint = tag; it = await mediaFor(phUri); type = it ? (it.kind === 'video' ? 'video' : it.kind === 'audio' ? 'audio' : 'image') : 'shape'; }
    else if (tag === 'text') type = 'text';
    else if (tag === 'embedScene') { type = 'group'; const sc0 = [...el.children].find(c => c.nodeName === 'scene'); bw = num(sc0 && sc0.getAttribute('width'), W); bh = num(sc0 && sc0.getAttribute('height'), H); }
    else if (ft === 'media') { phUri = vsrc; if (el.getAttribute('fillVideo')) phHint = 'video'; it = await mediaFor(phUri); if (it && it.kind !== 'image') it = keepShape ? null : it; type = keepShape ? 'shape' : it ? (it.kind === 'video' ? 'video' : it.kind === 'audio' ? 'audio' : 'image') : 'shape'; }
    else type = 'shape';
    if ((type === 'video' || type === 'audio' || phHint === 'video') && el.getAttribute('speed') && Math.abs(num(el.getAttribute('speed'), 1) - 1) > 1e-3) rep.fxApprox.push('kecepatan ' + el.getAttribute('speed') + 'x belum didukung — ' + label);
    const isPh = !!phUri && !it, phInfo = isPh ? (mediaInfo.get(phUri) || {}) : null;
    const szA = sizeEl && tag !== 'embedScene' && sizeEl.querySelector('kf') ? animIn(sizeEl, dur, vec, 2, [100, 100]) : null; // ukuran ber-keyframe (Edit Bentuk)
    let sz = szA ? [szA[0].v, szA[1].v] : sizeEl && tag !== 'embedScene' ? nums(sizeEl.getAttribute('value')) : null;
    let freePath = null, amFix = null;
    if (rectP) sz = rectP;
    else if (freeD) { const bb = pathBox(freeD); const X = Math.max(Math.abs(bb.x), Math.abs(bb.x + bb.width), 1), Y = Math.max(Math.abs(bb.y), Math.abs(bb.y + bb.height), 1); sz = [X, Y]; freePath = { d: freeD, bw: X, bh: Y }; }
    else if (tag === 'shape') { // bentuk AM: ukuran dari parameternya (bawaan .rect dkk. = 100,100 = setengah ukuran)
      const d = ML.AM_SHAPES && ML.AM_SHAPES[sEarly];
      if (d && !szA) { const pv = {}; d.params.forEach(q => { pv[q.id] = q.pt ? { x: q.def.x, y: q.def.y } : q.def; const e = [...el.children].find(c => c.nodeName === 'property' && c.getAttribute('name') === q.id); if (!e) return; const a = q.pt ? animIn(e, dur, vec, 2, [q.def.x, q.def.y]) : animIn(e, dur, one, 1, [q.def]); pv[q.id] = q.pt ? { x: a[0].v, y: a[1].v } : a[0].v; });
        const fx0 = el.getAttribute('ml-fix') ? nums(el.getAttribute('ml-fix')) : null;
        if (fx0 && fx0.length > 1) amFix = fx0;
        else if (byML && sizeEl) { /* ekspor MotionLyn: ukuran yang ditulis sudah benar */ }
        else if (!sizeEl && 'radius' in pv) { const r = Math.max(1, +pv.radius || 0); amFix = sz = [r, r]; } // Pie dkk.: kotak = jari-jari, walau sudutnya sedang nol
        else sz = amShapeSize(sEarly, pv) || sz; }
      if (!sz || sz.length < 2) sz = [100, 100];
    }
    if (sz && sz.length >= 2) { bw = sz[0]; bh = sz[1]; } else if (it && it.w) { [bw, bh] = ML.fitBox(it.w, it.h, proj); }
    else if (isPh && phInfo.w && phInfo.h) { [bw, bh] = ML.fitBox(phInfo.w, phInfo.h, proj); }
    const Ly = ML.makeLayer(proj, type, { name: label, mediaId: it ? it.id : null, start: st, dur, bw, bh, srcDur: it ? it.dur || 0 : 0 });
    Ly.dur = dur; Ly.start = st; Ly.name = label; if (el.getAttribute('hidden') === 'true') Ly.hidden = true;
    if (type === 'group') gidMap.set(el.getAttribute('id'), Ly.id);
    if (type === 'group' && ft === 'color') { // Color & Fill pada Group AM: seluruh isi grup jadi satu warna (bentuknya tetap)
      const fc = [...el.children].find(c => c.nodeName === 'fillColor'), c = colorOf(fc);
      Ly.gfill = hexOf(c); if (c.a < 255) Ly.gfillA = c.a / 255;
      if (fc && fc.querySelector('kf')) { const a = animIn(fc, dur, colConv, 4, [255, 255, 255, 255]); if (a.some(x => x.k.length)) ML.FILL_KEYS.forEach((k, i) => { Ly.p[k] = a[i]; }); }
    }
    if (el.getAttribute('gid')) Ly.gid = gidMap.get(el.getAttribute('gid')) || null;
    if (szA) { Ly.p.sw = szA[0]; Ly.p.sh = szA[1]; }
    { const bl = el.getAttribute('blending'); if (bl) { Ly.blend = BLEND_MAP[bl] || (ML.BLENDS.some(b => b[0] === bl) ? bl : 'normal'); if (!BLEND_MAP[bl] && Ly.blend === 'normal') rep.fxApprox.push('blending “' + bl + '” → Normal — ' + label); } }
    if (it && ft === 'media' && tag === 'shape' && type === 'image' && bw > 0 && bh > 0 && it.w && it.h) { // AM: gambar mengisi bentuk (dipotong) / pas, tidak dirangkang
      const mf = el.getAttribute('mediaFillMode') || 'fill';
      if (mf !== 'stretch') { const sc = (mf === 'fit' ? Math.min : Math.max)(bw / it.w, bh / it.h); Ly.bw = it.w * sc; Ly.bh = it.h * sc; if (mf !== 'fit') Ly.frame = { w: bw, h: bh }; }
      ML.snapBox(Ly);
    }
    if (it && (type === 'video' || type === 'audio')) { Ly.trimIn = num(el.getAttribute('inTime'), 0) / 1000; Ly.srcDur = it.dur || 0; }
    if (type === 'shape') {
      const miss = isPh;
      const fc = [...el.children].find(c => c.nodeName === 'fillColor'), c = colorOf(fc);
      const sRaw = sEarly, kind = pathEl ? 'rect' : AM_TO_SHAPE[sRaw];
      Ly.shape = { kind: miss && !keepShape ? 'rect' : kind || 'rect', fill: miss ? '#555555' : hexOf(c), radius: 0, strokeW: 0, strokeColor: '#ffffff' };
      if (c.a < 255) Ly.shape.fillA = c.a / 255; // alfa warna isi
      if (!miss && fc && fc.querySelector('kf')) { const a = animIn(fc, dur, colConv, 4, [255, 255, 255, 255]); if (a.some(x => x.k.length)) ML.FILL_KEYS.forEach((k, i) => { Ly.p[k] = a[i]; }); }
      if (ft === 'none') Ly.shape.noFill = true; // hanya garis tepi
      if (freePath) Ly.shape.path = freePath;
      const gEl = ft === 'gradient' && [...el.children].find(k => k.nodeName === 'gradient');
      if (gEl) { const g1 = parseColor(gEl.getAttribute('startColor')), g2 = parseColor(gEl.getAttribute('endColor')), sp = nums(gEl.getAttribute('start')), ep = nums(gEl.getAttribute('end')), ty = gEl.getAttribute('type') || 'linear';
        Ly.shape.grad = { on: true, kind: ty === 'radial' ? 'radial' : /sweep|conic|angular/.test(ty) ? 'sweep' : 'linear', c1: hexOf(g1), c2: hexOf(g2), a1: g1.a / 255, a2: g2.a / 255, s: sp.length > 1 ? sp : [0, 0], e: ep.length > 1 ? ep : [1, 1] }; }
      if (keepShape && it) { const mf0 = el.getAttribute('mediaFillMode') || 'fill'; Ly.shape.fillMedia = { mediaId: it.id, mode: mf0 === 'fit' || mf0 === 'stretch' ? mf0 : 'fill' }; }
      if ((!miss || keepShape) && !kind) { if (ML.AM_SHAPES && ML.AM_SHAPES[sRaw]) { const d = ML.AM_SHAPES[sRaw], p = {}; d.params.forEach(q => { p[q.id] = q.pt ? { x: q.def.x, y: q.def.y } : q.def; }); Ly.shape.am = { id: sRaw, p }; if (amFix) Ly.shape.am.fix = amFix;
        const pe = n => [...el.children].find(c => c.nodeName === 'property' && c.getAttribute('name') === n); // nilai + keyframe parameter bentuk AM
        d.params.forEach(q => { const e = pe(q.id); if (!e) return;
          const a = q.pt ? animIn(e, dur, vec, 2, [q.def.x, q.def.y]) : animIn(e, dur, one, 1, [q.def]);
          p[q.id] = q.pt ? { x: a[0].v, y: a[1].v } : a[0].v;
          if (a.some(x => x.k && x.k.length)) (Ly.shape.amA = Ly.shape.amA || {})[q.id] = a; }); } else rep.shapeUnknown++; }
      if (miss) {
        const file = phInfo.file || baseName(phUri), kd = tag === 'audio' ? 'audio' : kindOfInfo(phInfo, file, phHint); // <audio> boleh menunjuk file .mp4: tetap slot audio
        Ly.name = '⚠ ' + label;
        Ly.ph = { keepShape, kind: kd, file, uri: phUri, label, w: phInfo.w || 0, h: phInfo.h || 0, inTime: num(el.getAttribute('inTime'), 0) / 1000, hid: kd === 'audio' };
        if (kd === 'audio') { Ly.hidden = true; Ly.bw = Ly.bh = Math.round(Math.min(W, H) * 0.25); } // slot audio: tidak tampil di layar
      }
      if (strokeW > 0) {
        const cEl = strokeEl.querySelector('color'), sc1 = parseColor(cEl ? cEl.getAttribute('value') : '#ffffffff'), dir = strokeEl.getAttribute('direction') || '';
        Ly.shape.strokeW = oldPre ? strokeW : strokeW / SCALE_K; Ly.shape.strokeColor = hexOf(sc1);
        if (sc1.a < 255) Ly.shape.strokeA = sc1.a / 255;
        if (/inside|outside/.test(dir)) Ly.shape.strokeDir = /inside/.test(dir) ? 'inside' : 'outside';
      }
      if (!bw) { Ly.bw = Math.round(Math.min(W, H) * 0.5); Ly.bh = Ly.bw; }
    }
    if (type === 'text') {
      const c = colorOf([...el.children].find(c => c.nodeName === 'fillColor'));
      const fAttr = el.getAttribute('font') || '', fm = /name=([^&]+)/.exec(fAttr), wm = /weight=(\d+)/.exec(fAttr);
      let fam = fm ? fm[1].replace(/\+/g, ' ') : 'Roboto'; try { fam = decodeURIComponent(fam); } catch (e) { /* nama apa adanya */ }
      const ctEl = [...el.children].find(c => c.nodeName === 'content');
      Ly.text = { text: ctEl ? ctEl.textContent : label, font: MONO.test(fam) ? 'monospace' : SERIF.test(fam) ? 'serif' : 'sans-serif', size: Math.round(num(el.getAttribute('size'), 48) * textK * 10) / 10, color: hexOf(c), bold: wm ? +wm[1] >= 600 : /bold|black|heavy/i.test(fam), italic: /italic|oblique/i.test(fam), align: el.getAttribute('align') || 'center', strokeW: 0, strokeColor: '#000000' };
      // font bernama (impor / Google selain Roboto): dicatat supaya bisa dipasang atau diganti
      const own = /^imported/.test(fAttr) || !/^(Roboto|Roboto Mono|Merriweather|Lora|Montserrat)$/.test(fam);
      if (own) { Ly.text.custom = ML.fonts.famOf(fam); Ly.text.amFont = fAttr; if (!ML.fonts.has(Ly.text.custom)) rep.fontSub.add(Ly.text.custom); }
    }
    // transform (lokal) + rantai induk
    { const c = ML.clone; Ly.p.x = c(ND.loc[0]); Ly.p.y = c(ND.loc[1]); Ly.p.sx = c(ND.sc[0]); Ly.p.sy = c(ND.sc[1]); Ly.p.rot = c(ND.ro[0]); Ly.p.op = c(ND.op[0]); } // salinan: node tetap utuh
    if (el.getAttribute('id') != null) byAm.set(el.getAttribute('id'), Ly);
    if (ND.parent && nodes.has(ND.parent)) links.push({ Ly, ND });
    { const K = type === 'group' ? 1 : SCALE_K; ['sx', 'sy'].forEach(k => { const a = Ly.p[k]; a.v *= K; (a.k || []).forEach(q => { q.v *= K; }); }); } // ukuran bentuk AM -> MotionLyn (x2); layer grup memakai ukuran scene apa adanya
    if (ND.piv) { const K = type === 'group' ? 1 : SCALE_K; Ly.p.ax = ML.A(ND.piv[0] / K); Ly.p.ay = ML.A(ND.piv[1] / K); }
    borderAndShadow(el, Ly, dur);
    // efek milik layer sendiri
    for (const fe of [...el.children].filter(c => c.nodeName === 'effect')) {
      if (fe.getAttribute('hidden') === 'true') continue; // efek dimatikan di AM
      if (shadowFx(fe, Ly, dur)) continue;
      const r = fxFrom(fe, dur, 0);
      if (r.skip) rep.fxSkipped.push(r.skip + ' — ' + label); else Ly.fx.push(r.e);
    }
    // efek milik GRUP: MotionLyn belum punya layer grup, jadi efek grup diterapkan ke tiap layer di dalamnya (setelah efek layer itu sendiri)
    { const seenG = new Set(); let q = ND.parent && nodes.get(ND.parent);
      while (q && !seenG.has(q.id)) {
        seenG.add(q.id);
        if ((q.group || q.isNull) && q.fxEls && q.fxEls.length) for (const fe of q.fxEls) {
          if (fe.getAttribute('hidden') === 'true') continue;
          if (q.isNull && !NULL_MOVE.test(fe.getAttribute('id') || '')) continue; // Null tak bergambar: hanya efek gerak yang berpengaruh ke anaknya
          const r = fxFrom(fe, q.dur, q.start - ND.start), nk = q.id + '|' + fe.getAttribute('id');
          if (r.skip) { if (!grpFxNoted.has(nk)) { grpFxNoted.add(nk); rep.fxSkipped.push(r.skip + ' — grup ' + q.label); } }
          else { Ly.fx.push(r.e); if (!grpFxNoted.has(nk)) { grpFxNoted.add(nk); rep.fxApprox.push(((ML.FXDEF[r.e.type] && ML.FXDEF[r.e.type].name) || r.e.type).split(' (')[0] + ' — diterapkan ke tiap layer di grup ' + q.label); } }
        }
        q = q.parent && nodes.get(q.parent);
      } }
    proj.layers.push(Ly); rep.layers++;
  }
  /* kaitkan anak ke induk: keyframe tetap asli, gerakan induk dihitung saat diputar (seperti AM) */
  for (const { Ly, ND } of links) {
    const P = byAm.get(ND.parent);
    if (P && P !== Ly && P.type !== 'audio') { Ly.parent = P.id; Ly.plocal = { div: P.k3 || P.type === 'group' ? 1 : SCALE_K }; if (!Ly.k3) rep.linked++; }
    else if (nodes.has(ND.parent)) { // induk berupa elemen yang tidak diimpor: terpaksa dijadikan keyframe
      const K = Ly.type === 'group' || Ly.k3 ? 1 : SCALE_K; composeParent(Ly, ND, nodes, W, H);
      ['sx', 'sy'].forEach(k => { const a = Ly.p[k]; a.v *= K; (a.k || []).forEach(q => { q.v *= K; }); }); if (ancestorMoves(ND, nodes, W, H)) rep.parentNote++;
    }
  }
  links.forEach(({ Ly, ND }) => { if (!Ly.k3) composeGroupOpacity(Ly, ND, nodes); });
  proj.dur = ML.duration(proj); proj.size = size + JSON.stringify(proj.layers).length;
  proj.layers.forEach(ML.ensureLayer);
  await ML.db.putProject(proj);
  ML.amUnknown.forEach(t => rep.fxApprox.push('Kurva AM belum dikenal (dibuat linear, data asli disimpan): ' + t)); ML.amUnknown.clear();
  rep.fontSub.forEach(f => rep.fxApprox.unshift('font “' + f + '” belum ada: impor atau ganti lewat Editor Template → Font'));
  if (rep.noColorBorder) rep.fxApprox.unshift(rep.noColorBorder + ' bingkai tanpa warna di XML dibuat putih (bisa diganti di Border & Bayangan)');
  delete rep.fontSub;
  rep.id = id; rep.missingMedia = [...new Set(rep.missingMedia)]; rep.unreadable = [...new Set(rep.unreadable)];
  { const all = [...new Set(pool.values())]; rep.mediaTotal = all.length; rep.mediaUsed = all.filter(f => usedFiles.has(f)).length; rep.unused = all.filter(f => !usedFiles.has(f)).map(f => f.name); } rep.slots = proj.layers.filter(l => l.ph).length;
  return rep;
};

/* ================= UI ================= */
const lines = (arr, max = 8) => arr.slice(0, max).map(x => '• ' + esc(x)).join('<br>') + (arr.length > max ? '<br>… +' + (arr.length - max) + ' lagi' : '');
ML.amReportSheet = (title, rep, imported) => {
  const parts = [];
  if (imported) parts.push('<b>' + rep.layers + ' layer</b> berhasil diimpor.');
  else parts.push('<b>' + rep.layers + ' layer</b> ditulis ke XML.');
  if (rep.missingMedia && rep.missingMedia.length) parts.push('<b>Media belum terhubung (' + rep.missingMedia.length + '):</b> layernya jadi <b>slot kosong</b> (kotak abu-abu ⚠) lengkap dengan posisi, ukuran, dan gerakannya. Isi lewat <b>Editor Template</b> di bawah, atau impor lagi bersama file medianya (.xml + foto/video/audio, atau .zip).<br>' + lines(rep.missingMedia));
  if (rep.unreadable && rep.unreadable.length) parts.push('<b>Media ditemukan tapi gagal dibaca (' + rep.unreadable.length + '):</b> file ada di paket, tetapi browser perangkat ini tidak bisa memutarnya (mis. kodek HEVC/H.265). Layernya jadi slot kosong; ganti lewat <b>Editor Template</b> atau konversi ke MP4/H.264.<br>' + lines(rep.unreadable));
  if (imported && rep.mediaTotal) parts.push('Media terpasang: <b>' + rep.mediaUsed + '</b> dari <b>' + rep.mediaTotal + '</b> file di paket.' + (rep.unused && rep.unused.length ? '<br>Belum terpakai layer mana pun:<br>' + lines(rep.unused) : ''));
  if (rep.fxSkipped && rep.fxSkipped.length) parts.push('<b>Efek dilewati (' + rep.fxSkipped.length + '):</b> tidak punya padanan efek Alight Motion' + (imported ? ' di engine MotionLyn' : '') + '.<br>' + lines(rep.fxSkipped));
  if (rep.fxApprox && rep.fxApprox.length) parts.push('<b>Efek dipetakan perkiraan (' + rep.fxApprox.length + '):</b> padanan AM-nya mirip, tapi tampilannya bisa sedikit beda.<br>' + lines(rep.fxApprox));
  if (rep.skipped && rep.skipped.length) parts.push('<b>Layer dilewati (' + rep.skipped.length + '):</b><br>' + lines(rep.skipped));
  if (rep.groups && rep.groups.length) parts.push('<b>Grup (' + rep.groups.length + '):</b> grup AM (scene bersarang) dibuat sebagai <b>layer grup</b>: isinya dirender terpisah, jadi blend/mask di dalam grup hanya memengaruhi isi grup itu, dan efek/transform grup berlaku ke seluruh isinya.<br>' + lines(rep.groups));
  if (rep.linked) parts.push('<b>' + rep.linked + ' layer</b> dikaitkan ke induknya' + (rep.nulls ? ' (' + rep.nulls + ' Null object)' : '') + ': gerakan induk tidak dibakar, keyframe tetap seperti di Alight Motion. Atur di Move & Transform → 3D / Z.');
  if (rep.parentNote) parts.push(rep.parentNote + ' layer berinduk ke elemen yang tidak diimpor: gerakan induknya dijadikan keyframe.');
  if (rep.shapeUnknown) parts.push(rep.shapeUnknown + ' bentuk khusus AM diganti persegi.');
  if (!imported && rep.media && rep.media.length) parts.push('Alamat media di XML bersifat lokal perangkat; di Alight Motion hubungkan ulang medianya bila diminta.');
  ML.sheet(title, (b, close) => {
    b.append(...parts.map(p => ML.h('p', { class: 'dlg-text', html: p })));
    if (imported && rep.id && ML.tpl) b.append(ML.h('div', { class: 'btn-row' },
      ML.h('button', { class: 'btn soft', text: 'Buka proyek', onclick: () => { close(); ML.openEditor(rep.id); } }),
      ML.h('button', { class: 'btn primary', text: 'Editor Template', onclick: () => { close(); ML.tpl.open(rep.id); } })));
  });
};
ML.amImportUi = async () => {
  const files = await ML.pickFiles('.xml,.zip,image/*,video/*,audio/*,.mp3,.ogg,.opus,.m4a,.wav,.flac,.aac,.ttf,.otf,font/*', true); if (!files.length) return;
  ML.toast('Mengimpor XML…', 4000);
  try {
    const rep = await ML.importAMXML(files);
    if (ML.editVer() !== 'am') { ML.setEditVer('am'); }
    if (ML.home && ML.home.show) await ML.home.show();
    const bad = rep.missingMedia.length || (rep.unreadable && rep.unreadable.length) || (rep.unused && rep.unused.length) || rep.fxSkipped.length || rep.skipped.length || rep.shapeUnknown || (rep.groups && rep.groups.length);
    ML.toast('Proyek “' + rep.name + '” diimpor (mode AM aktif)' + (rep.linked ? ', ' + rep.linked + ' layer ikut induk/Null' : ''));
    if (bad) { ML.amReportSheet('Hasil impor XML', rep, true); } else ML.openEditor(rep.id);
    ML.amLast = rep.id;
  } catch (e) { ML.toast('Gagal impor XML: ' + e.message, 5000); }
};
ML.amExportUi = proj => {
  const go = async mode => {
    ML.toast('Menyiapkan XML…');
    try { const rep = await ML.exportAMXML(proj, mode); ML.toast('Tersimpan: ' + rep.loc, 4500); if (rep.fxSkipped.length || rep.skipped.length || rep.fxApprox.length) ML.amReportSheet('Hasil ekspor XML', rep, false); }
    catch (e) { ML.toast('Gagal ekspor XML: ' + e.message, 5000); }
  };
  ML.sheet('Ekspor XML (Alight Motion)', (b, close) => {
    const h = ML.h || ((t, a, ...c) => { const e = document.createElement(t); Object.entries(a || {}).forEach(([k, v]) => { if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }); c.flat().forEach(x => x && e.append(x)); return e; });
    b.append(h('button', { class: 'row-btn', text: 'Hanya file .xml', onclick: () => { close(); go('xml'); } }),
      h('button', { class: 'row-btn', text: '.zip: XML + folder media', onclick: () => { close(); go('zip'); } }));
  });
};
})();
