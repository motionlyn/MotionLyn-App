'use strict';
/* Editor 3D layar penuh untuk layer model .glb: lihat dari segala arah, lalu atur model, tulang, animasi, material, dan cahaya.
   Yang tersimpan ke layer hanya parameter (L.p) dan setelan model (L.glb.opt); sudut pandang editor tidak mengubah hasil. */
(function () {
const D = Math.PI / 180;
/* ---- matematika kecil (matriks kolom-utama 4x4, kuaternion [x,y,z,w]) ---- */
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let t = 0; for (let k = 0; k < 4; k++) t += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = t; } return o; };
const rX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const rY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const rZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qi = q => [-q[0], -q[1], -q[2], q[3]];
const qn = q => { const l = Math.hypot(...q) || 1; return q.map(x => x / l); };
const qax = (ax, deg) => { const l = Math.hypot(...ax) || 1, s = Math.sin(deg * D / 2) / l; return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(deg * D / 2)]; };
const qrot = (q, v) => { const r = qm(qm(q, [v[0], v[1], v[2], 0]), qi(q)); return [r[0], r[1], r[2]]; };
const qOfEuler = e => qm(qax([0, 0, 1], e[2]), qm(qax([0, 1, 0], e[1]), qax([1, 0, 0], e[0]))); // urutan sama dengan pose(): Z·Y·X
const eulerOf = (r00, r10, r20, r21, r22) => [Math.atan2(r21, r22) / D, Math.asin(Math.max(-1, Math.min(1, -r20))) / D, Math.atan2(r10, r00) / D];
const eulerOfQ = ([x, y, z, w]) => eulerOf(1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y));
/** pilih penulisan sudut yang paling dekat dengan nilai sebelumnya (agar keyframe tidak berputar 360°) */
const nearEuler = (e, prev) => {
  const fit = c => c.map((a, i) => a + 360 * Math.round((prev[i] - a) / 360)), cost = c => c.reduce((s, a, i) => s + Math.abs(a - prev[i]), 0);
  const a = fit(e), b = fit([e[0] + 180, 180 - e[1], e[2] + 180]);
  return (cost(a) <= cost(b) ? a : b).map(x => Math.round(x * 100) / 100);
};
const colLen = (M, c) => Math.hypot(M[c * 4], M[c * 4 + 1], M[c * 4 + 2]) || 1;
/** rotasi dunia sebuah matriks node (skala dibuang) sebagai kuaternion */
const qOfMat = M => {
  const s0 = colLen(M, 0), s1 = colLen(M, 1), s2 = colLen(M, 2), a = M[0] / s0, b = M[4] / s1, c = M[8] / s2, d = M[1] / s0, e = M[5] / s1, f = M[9] / s2, g = M[2] / s0, h = M[6] / s1, i = M[10] / s2, t = a + e + i;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return qn([(h - f) / s, (c - g) / s, (d - b) / s, s / 4]); }
  if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; return qn([s / 4, (b + d) / s, (c + g) / s, (h - f) / s]); }
  if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; return qn([(b + d) / s, s / 4, (f + h) / s, (c - g) / s]); }
  const s = Math.sqrt(1 + i - a - e) * 2; return qn([(c + g) / s, (f + h) / s, s / 4, (d - b) / s]);
};
const tr3 = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[4] * v[0] + M[5] * v[1] + M[6] * v[2], M[8] * v[0] + M[9] * v[1] + M[10] * v[2]]; // transpose(rotasi) · v

const VIEWS = [['Depan', 0, 0], ['Belakang', 180, 0], ['Kiri', -90, 0], ['Kanan', 90, 0], ['Atas', 0, 90], ['Bawah', 0, -90], ['Serong', -35, 18]];
const BGS = [['gelap', 'Gelap', '#140a19'], ['abu', 'Abu', '#3a3d48'], ['terang', 'Terang', '#e9e9ef'], ['hijau', 'Hijau', '#0c7a3a']];
const LIGHTS = [['Netral', { rt: 0 }, { la: 40, amb: 35 }], ['Studio', { rt: true }, { la: 35, le: 45, amb: 55, li: 110, lw: 0, rim: 40, spc: 100, ex: 0 }],
  ['Senja', { rt: true }, { la: 70, le: 12, amb: 35, li: 130, lw: 70, rim: 90, spc: 110, ex: 0 }], ['Malam', { rt: true }, { la: -60, le: 30, amb: 15, li: 70, lw: -80, rim: 120, spc: 120, ex: -.3 }],
  ['Dramatis', { rt: true }, { la: 110, le: 35, amb: 8, li: 170, lw: -10, rim: 140, spc: 140, ex: 0 }]];
const KEYS3D = /^((m_)?b\d+(x|y|z|px|py|pz|s)|rx|ry|rz|ms|spin|la|amb|rf|ff|fy|fd|li|le|lw|rim|spc|ex|cx|cy|cz|yaw|pitch|fov|m_(x|y|z|rx|ry|rz|ms|spin))$/;

ML.editor3d = function (E, L) {
  if (document.querySelector('.e3d') || !E.guard(L) || !ML.glbInfo(L)) return;
  const h = ML.h, I = ML.icon, P = E.P, proj = E.proj, clamp = ML.clamp;
  P.pause(); ML.ensureLayer(L);
  L.glb.opt = L.glb.opt || {}; if (L.glb.mod) L.glb.mod.opt = L.glb.mod.opt || {};

  /* ---- keadaan ---- */
  const cfg = Object.assign({ grid: true, axes: true, bones: false, bg: 'gelap', ortho: false, fov: 40 }, (() => { try { return JSON.parse(ML.lsGet('ml.e3d') || '{}'); } catch (e) { return {}; } })());
  const saveCfg = () => ML.lsSet('ml.e3d', JSON.stringify(cfg));
  const view = { yaw: -20, pitch: 10, dist: 3.2, px: 0, py: 0, c: [0, 0, 0] };
  let focusComp = !!L.glb.mod; // mode Map: saat pertama ke tab Rig, perbesar ke karakter
  let tab = 'model', target = L.glb.mod ? 1 : 0, lt = clamp(P.t - L.start, 0, L.dur), playing = false, result = false, xray = false, wire = false, hidePanel = false;
  let dragMode = 'cam', boneSel = [null, null], matSel = [0, 0], boneQ = '', listOpen = false, upds = [], pts = [], giz = [], raf = 0, lastTs = 0, dead = false;

  const T = () => target && L.glb.mod ? { glb: L.glb.mod, get opt() { return L.glb.mod.opt; }, pref: 'm_', key: 1 } : { glb: L.glb, get opt() { return L.glb.opt; }, pref: '', key: 0 };
  const info = () => ML.glbInfo({ glb: T().glb }) || { anims: [], lens: [], mats: [], bones: { joints: [], all: [] }, parts: [], variants: [], scenes: 1, morphs: 0 };

  /* ---- undo sendiri (hanya data 3D layer ini) ---- */
  const snap = () => JSON.stringify({ p: L.p, o: L.glb.opt, mo: L.glb.mod ? L.glb.mod.opt : null, dur: L.dur });
  const restore = s => { const q = JSON.parse(s); L.p = q.p; L.glb.opt = q.o; if (L.glb.mod) L.glb.mod.opt = q.mo; L.dur = q.dur; };
  const orig = snap(); const undo = [], redo = []; let lastKey = '', lastAt = 0;
  function push(key) {
    const now = performance.now(); if (key && key === lastKey && now - lastAt < 900) { lastAt = now; return; }
    undo.push(snap()); if (undo.length > 60) undo.shift(); redo.length = 0; lastKey = key || ''; lastAt = now;
  }
  const edited = () => { E.scheduleSave(); need(); };
  const step = (from, to) => { if (!from.length) return; to.push(snap()); restore(from.pop()); lastKey = ''; edited(); rebuild(); };

  /* ---- parameter ber-keyframe ---- */
  const val = (k, def = 0) => L.p[k] ? ML.evalAnim(L.p[k], lt) : def;
  const anim = (k, def) => L.p[k] || (L.p[k] = ML.A(def));
  const setP = (k, v, def = 0) => ML.setAnim(anim(k, def), lt, v, E.eps());

  /* ---- kontrol panel ---- */
  const sec = t => h('div', { class: 'e3-sec', text: t });
  const note = t => h('p', { class: 'e3-note', text: t });
  const btn = (text, fn, cls) => h('button', { class: 'e3-chip' + (cls ? ' ' + cls : ''), text, onclick: fn });
  const row = (...kids) => h('div', { class: 'e3-chips' }, ...kids);
  const chips = (opts, get, set, viewOnly) => row(...opts.map(([v, l]) => h('button', { class: 'e3-chip' + (get() === v ? ' on' : ''), text: l, onclick: () => {
    if (viewOnly) { set(v); saveCfg(); need(); } else { push(); set(v); edited(); } rebuild(); } })));
  function slider(label, d, get, set, akey, adef) {
    const sl = h('input', { type: 'range', min: d.min, max: d.max, step: d.step || 1 }), num = h('input', { type: 'number', step: d.step || 1, class: 'e3-num' });
    const dia = akey ? h('button', { class: 'e3-dia', 'aria-label': 'Keyframe ' + label, html: I('diamond') }) : h('i', { class: 'e3-dia ph' });
    const upd = () => {
      const v = get(); sl.value = v; if (document.activeElement !== num) num.value = Math.round(v * 1000) / 1000;
      if (akey) { const a = L.p[akey]; dia.className = 'e3-dia' + (a && a.k.length ? (ML.keyIndexAt(a, lt, E.eps()) >= 0 ? ' on' : ' has') : ''); }
    };
    const on = v => { if (!isFinite(v)) return; push('s' + (akey || label)); set(v); edited(); upd(); };
    sl.addEventListener('input', () => on(+sl.value)); num.addEventListener('change', () => on(parseFloat(num.value)));
    if (akey) dia.addEventListener('click', () => { push(); const a = anim(akey, adef || 0); ML.toggleKey(a, lt, E.eps(), ML.evalAnim(a, lt)); edited(); upd(); });
    upds.push(upd);
    return h('div', { class: 'e3-row' }, h('span', { class: 'e3-lab', text: label + (d.unit ? ' (' + d.unit + ')' : '') }), sl, num, dia);
  }
  const P_ = (k, label, min, max, stp = 1, unit = '', def = 0) => slider(label, { min, max, step: stp, unit }, () => val(k, def), v => setP(k, v, def), k, def);
  const vslider = (label, d, get, set) => { // khusus tampilan: tidak masuk undo dan tidak disimpan ke layer
    const sl = h('input', { type: 'range', min: d.min, max: d.max, step: d.step || 1 }), out = h('span', { class: 'e3-num' });
    const upd = () => { sl.value = get(); out.textContent = Math.round(get()) + (d.unit || ''); };
    sl.addEventListener('input', () => { set(+sl.value); saveCfg(); upd(); need(); }); upds.push(upd);
    return h('div', { class: 'e3-row' }, h('span', { class: 'e3-lab', text: label }), sl, out, h('i', { class: 'e3-dia ph' }));
  };
  const targetChips = () => L.glb.mod ? chips([[1, 'Model (karakter)'], [0, 'Map']], () => target, v => { target = v; }, true) : null;

  /* ================= isi tiap tab ================= */
  const TABS = {
    model() {
      const o = L.glb.opt, inf = ML.glbInfo(L), out = [];
      out.push(sec('Putar & skala model'), P_('rx', 'Rotasi X', -360, 360, 1, '°'), P_('ry', 'Rotasi Y', -360, 360, 1, '°'), P_('rz', 'Rotasi Z', -360, 360, 1, '°'),
        P_('ms', 'Skala', 5, 300, 1, '%', 100), P_('spin', 'Auto-putar Y', -360, 360, 1, '°/dtk'),
        row(btn('⟲ 90°', () => { push(); setP('ry', val('ry') - 90); edited(); rebuild(); }), btn('⟳ 90°', () => { push(); setP('ry', val('ry') + 90); edited(); rebuild(); }),
          ...(L.glb.map ? [] : [btn('Pakai sudut pandang ini', useView, 'accent')]),
          btn('Reset putar & skala', () => { push(); for (const [k, v] of [['rx', 0], ['ry', 0], ['rz', 0], ['ms', 100], ['spin', 0]]) { L.p[k] = ML.A(v); } edited(); rebuild(); })));
      if (L.glb.map) out.push(sec('Kamera map (terlihat di mode Hasil)'), P_('cx', 'Kamera X', -5, 5, .01), P_('cy', 'Kamera Y', -5, 5, .01), P_('cz', 'Kamera Z', -8, 8, .01, '', 2.5), P_('yaw', 'Yaw', -360, 360, 1, '°'), P_('pitch', 'Pitch', -89, 89, 1, '°'), P_('fov', 'FOV', 10, 120, 1, '°', 50));
      if (L.glb.mod) out.push(sec('Posisi model di dalam map'), P_('m_x', 'Posisi X', -2, 2, .01), P_('m_y', 'Posisi Y', -2, 2, .01), P_('m_z', 'Posisi Z', -2, 2, .01), P_('m_rx', 'Rotasi X', -360, 360, 1, '°'), P_('m_ry', 'Rotasi Y', -360, 360, 1, '°'), P_('m_rz', 'Rotasi Z', -360, 360, 1, '°'), P_('m_ms', 'Skala', 1, 100, 1, '%', 12), P_('m_spin', 'Auto-putar', -360, 360, 1, '°/dtk'),
        row(btn('Taruh di lantai map', () => { push(); ML.glbFloor(L); edited(); rebuild(); })));
      if (inf.parts.length) out.push(sec('Bagian model (ketuk untuk tampil/sembunyi)'), row(...inf.parts.map(p => btn(p.name, () => { push(); o.hide = o.hide || {}; o.hide[p.i] = !o.hide[p.i]; edited(); rebuild(); }, o.hide && o.hide[p.i] ? '' : 'on'))),
        row(btn('Tampilkan semua', () => { push(); delete o.hide; edited(); rebuild(); })));
      if (inf.scenes > 1) out.push(sec('Scene'), chips(Array.from({ length: inf.scenes }, (_, i) => [i, 'Scene ' + (i + 1)]), () => o.scene || 0, v => { o.scene = v; }));
      return out;
    },
    rig() {
      const t = T(), o = t.opt, inf = info(), bn = inf.bones, list = bn.joints.length ? bn.joints : bn.all, out = [targetChips()];
      if (!list.length) return [...out, note('Model ini tidak punya tulang atau objek yang bisa diputar.')];
      if (boneSel[t.key] == null || !bn.all.concat(bn.joints).some(b => b.i === boneSel[t.key])) boneSel[t.key] = list[0].i;
      const i = boneSel[t.key], B = list.find(b => b.i === i) || bn.all.find(b => b.i === i) || { name: '?', t: 0 }, m = modelOf(t), par = parents(m);
      const go = j => { boneSel[t.key] = j; rebuild(); need(); };
      const kid = (m.nodes[i].children || [])[0], par1 = par[i];
      out.push(h('div', { class: 'e3-bone' }, btn('↑ Induk', () => par1 != null && go(par1), par1 == null ? 'dis' : ''), h('b', { text: B.name }), btn('Anak ↓', () => kid != null && go(kid), kid == null ? 'dis' : '')),
        note('Ketuk titik tulang di layar untuk memilih. Pilih fungsi seret di bawah.'),
        chips([['cam', 'Seret: kamera'], ['rot', 'Putar tulang'], ['twist', 'Puntir'], ['move', 'Geser tulang']], () => dragMode, v => { dragMode = v; }, true),
        chips([[0, 'Animasi + koreksi'], [1, 'Pose manual (animasi mati)']], () => (o.pose === 1 ? 1 : 0), v => { o.pose = v; if (!v) o.add = true; }));
      const pf = t.pref + 'b' + i, R = Math.max(.5, +((B.t || 0) * 2).toPrecision(2));
      const touch = () => { if (o.pose !== 1) o.add = true; };
      const bs = (a, label, mn, mx, stp, unit, def) => slider(label, { min: mn, max: mx, step: stp, unit }, () => val(pf + a, def), v => { touch(); setP(pf + a, v, def); }, pf + a, def);
      out.push(bs('x', 'Putar X (tekuk)', -180, 180, 1, '°', 0), bs('y', 'Putar Y (puntir)', -180, 180, 1, '°', 0), bs('z', 'Putar Z (miring)', -180, 180, 1, '°', 0),
        bs('px', 'Geser X', -R, R, R / 200, '', 0), bs('py', 'Geser Y', -R, R, R / 200, '', 0), bs('pz', 'Geser Z', -R, R, R / 200, '', 0), bs('s', 'Skala', 1, 300, 1, '%', 100),
        row(btn('◆ Keyframe tulang ini', () => { push(); touch(); for (const a of ['x', 'y', 'z']) keyAt(pf + a, 0); edited(); rebuild(); ML.toast('Keyframe dibuat di ' + ML.fmt(L.start + lt, proj.fps)); }, 'accent'),
          btn('◆ Keyframe seluruh pose', () => { const ks = boneKeys(t); if (!ks.length) return ML.toast('Belum ada tulang yang diubah'); push(); ks.forEach(k => keyAt(k, k.endsWith('s') ? 100 : 0)); edited(); rebuild(); ML.toast('Seluruh pose di-keyframe'); }, 'accent'),
          btn('Reset tulang ini', () => { push(); ['x', 'y', 'z', 'px', 'py', 'pz', 's'].forEach(a => delete L.p[pf + a]); edited(); rebuild(); }),
          btn('Reset semua tulang', () => { push(); boneKeys(t).forEach(k => delete L.p[k]); delete o.add; edited(); rebuild(); })));
      out.push(sec('Preset pose (butuh rig humanoid)'), row(...[['Preset 1: hati', 0], ['Preset 2: menoleh', 1]].map(([label, id]) => btn(label, () => preset(t, id)))));
      const listBox = h('div', { class: 'e3-list' }), inp = h('input', { class: 'e3-search', type: 'text', placeholder: 'Cari tulang / objek…', value: boneQ });
      const fill = () => { const q = boneQ.toLowerCase(), src = bn.joints.length ? bn.joints : bn.all; listBox.replaceChildren(...src.filter(b => !q || b.name.toLowerCase().includes(q)).slice(0, 250).map(b => h('button', { class: 'e3-li' + (b.i === i ? ' on' : ''), style: 'padding-left:' + (10 + Math.min(b.d, 12) * 10) + 'px', text: b.name, onclick: () => go(b.i) }))); };
      inp.oninput = () => { boneQ = inp.value; fill(); };
      if (listOpen) fill();
      out.push(row(btn(listOpen ? 'Tutup daftar tulang ▴' : 'Daftar tulang (' + list.length + ') ▾', () => { listOpen = !listOpen; rebuild(); })), ...(listOpen ? [inp, listBox] : []));
      return out;
    },
    anim() {
      const t = T(), o = t.opt, inf = info(), out = [targetChips()];
      if (inf.anims.length) {
        const cur = () => (o.anim === undefined ? -2 : o.anim);
        out.push(sec('Klip animasi'), chips([[-2, 'Gabung semua'], [-1, 'Mati']].concat(inf.anims.map((n, i) => [i, n + ' (' + (inf.lens[i] || 0).toFixed(1) + ' d)'])), cur, v => { o.anim = v; if (o.pose === 1) { o.pose = 0; o.add = true; } }),
          o.pose === 1 ? note('Sekarang mode pose manual, animasi dimatikan. Pilih klip untuk menghidupkannya lagi.') : null,
          slider('Kecepatan', { min: .1, max: 4, step: .05, unit: 'x' }, () => o.speed || 1, v => { o.speed = v; }),
          chips([[1, 'Ulang'], [0, 'Sekali']], () => (o.loop === 0 ? 0 : 1), v => { o.loop = v; }),
          row(btn('Samakan durasi layer dengan klip', () => { const i = cur(); const len = i >= 0 ? inf.lens[i] : Math.max(0, ...inf.lens); if (i === -1 || !(len > 0)) return ML.toast('Pilih klip dulu'); push(); L.dur = Math.max(.1, +(len / (o.speed || 1)).toFixed(3)); lt = Math.min(lt, L.dur); edited(); rebuild(); ML.toast('Durasi layer: ' + L.dur + ' dtk'); })));
      } else out.push(note('File ini tidak membawa animasi bawaan. Buat gerakan sendiri lewat tab Rig dan keyframe.'));
      if (inf.morphs) out.push(note(inf.morphs + ' morph target (mulut/wajah) digerakkan oleh animasi bawaan.'));
      const keys = keyTimes();
      out.push(sec('Keyframe 3D (' + keys.length + ')'), keys.length ? row(...keys.map(k => btn(ML.fmt(L.start + k, proj.fps), () => seek(k), Math.abs(k - lt) <= E.eps() ? 'on' : ''))) : note('Belum ada. Tekan ◆ di samping parameter untuk membuatnya.'));
      if (keys.length) out.push(row(btn('Hapus keyframe di waktu ini', () => { push(); let n = 0; for (const k in L.p) if (KEYS3D.test(k)) { const a = L.p[k], x = ML.keyIndexAt(a, lt, E.eps()); if (x >= 0) { const v = a.k[x].v; a.k.splice(x, 1); if (!a.k.length) a.v = v; n++; } } if (!n) return ML.toast('Tidak ada keyframe di waktu ini'); edited(); rebuild(); })));
      return out;
    },
    mat() {
      const t = T(), o = t.opt, inf = info(), out = [targetChips()];
      if (inf.variants.length) out.push(sec('Varian material'), chips([[-1, 'Asli']].concat(inf.variants.map((n, i) => [i, n])), () => (o.variant === undefined ? -1 : o.variant), v => { o.variant = v; }));
      if (inf.mats.length) {
        const mi = Math.min(matSel[t.key], inf.mats.length - 1), M = inf.mats[mi], cur = () => (o.mat && o.mat[mi]) || {}, ed = () => { o.mat = o.mat || {}; return o.mat[mi] = o.mat[mi] || {}; };
        out.push(sec('Material (' + inf.mats.length + ')'), row(...inf.mats.map(x => btn(x.name, () => { matSel[t.key] = x.i; rebuild(); }, x.i === mi ? 'on' : ''))),
          row(h('button', { class: 'e3-chip', html: '<i class="e3-sw" style="background:' + (cur().tint || '#ffffff') + '"></i>Warna', onclick: () => ML.colorPicker(cur().tint || '#ffffff', c => { push('tint' + mi); ed().tint = c; edited(); rebuild(); }) }),
            btn(cur().hide ? 'Tersembunyi' : 'Terlihat', () => { push(); ed().hide = !cur().hide; edited(); rebuild(); }, cur().hide ? '' : 'on'),
            btn('Reset material', () => { push(); if (o.mat) delete o.mat[mi]; edited(); rebuild(); })),
          slider('Kekasaran', { min: 0, max: 100, unit: '%' }, () => (cur().rg != null ? cur().rg : M.rg), v => { ed().rg = v; }),
          slider('Kesan logam', { min: 0, max: 100, unit: '%' }, () => (cur().mt != null ? cur().mt : M.mt), v => { ed().mt = v; }),
          slider('Pendar (glow)', { min: 0, max: 200, unit: '%' }, () => cur().em || 0, v => { ed().em = v; }));
      } else out.push(note('Model ini tidak punya daftar material.'));
      out.push(sec('Kualitas tekstur & render'), chips([[0, 'Tekstur asli'], [1, 'Ringan']], () => (o.q || 0), v => { o.q = v; }),
        chips([[0, 'Render normal'], [1, 'HD 2x']], () => (L.glb.opt.hd ? 1 : 0), v => { L.glb.opt.hd = !!v; }));
      return out;
    },
    light() {
      const o = L.glb.opt, out = [sec('Preset cahaya'), row(...LIGHTS.map(([n, opt, ps]) => btn(n, () => { push(); o.rt = !!opt.rt; for (const k in ps) setP(k, ps[k], ps[k]); edited(); rebuild(); }))),
        P_('la', 'Sudut cahaya', -180, 180, 1, '°', 40), P_('amb', 'Cahaya sekitar', 0, 100, 1, '%', 35),
        sec('Pencahayaan realistis'), chips([[0, 'Mati'], [1, 'Hidup']], () => (o.rt ? 1 : 0), v => { o.rt = !!v; })];
      if (o.rt) out.push(P_('li', 'Intensitas', 0, 300, 1, '%', 100), P_('le', 'Ketinggian', -10, 90, 1, '°', 45), P_('lw', 'Suhu warna', -100, 100), P_('rim', 'Cahaya tepi', 0, 200, 1, '%', 40), P_('spc', 'Kilap', 0, 300, 1, '%', 100), P_('ex', 'Eksposur', -3, 3, .05, 'EV'));
      out.push(sec('Efek tambahan'), chips([[0, 'RT MotionLyn mati'], [1, 'RT MotionLyn hidup']], () => (o.rx ? 1 : 0), v => { o.rx = v; }),
        chips([[0, 'Refleksi mati'], [1, 'Refleksi hidup']], () => (o.rl ? 1 : 0), v => { o.rl = !!v; }));
      if (o.rl) out.push(chips([[0, 'Siang'], [1, 'Senja'], [2, 'Malam'], [3, 'Studio']], () => o.env || 0, v => { o.env = v; }),
        P_('rf', 'Refleksi permukaan', 0, 100, 1, '%', 50), P_('ff', 'Refleksi lantai', 0, 100, 1, '%', 40), P_('fy', 'Tinggi lantai', -100, 100), P_('fd', 'Pudar refleksi', 0, 10, 1, '', 2));
      return out;
    },
    look() {
      const tg = (k, label) => btn(label, () => { cfg[k] = !cfg[k]; saveCfg(); need(); rebuild(); syncBar(); }, cfg[k] ? 'on' : '');
      return [note('Hanya untuk tampilan editor, tidak mengubah hasil video.'), sec('Bantuan'), row(tg('grid', 'Grid lantai'), tg('axes', 'Sumbu'), tg('bones', 'Tulang'),
        btn('X-ray', () => { xray = !xray; need(); rebuild(); syncBar(); }, xray ? 'on' : ''), btn('Wireframe', () => { wire = !wire; need(); rebuild(); }, wire ? 'on' : '')),
        sec('Latar'), chips(BGS.map(b => [b[0], b[1]]), () => cfg.bg, v => { cfg.bg = v; }, true),
        sec('Kamera editor'), chips([[false, 'Perspektif'], [true, 'Ortografik']], () => !!cfg.ortho, v => { cfg.ortho = v; }, true),
        vslider('Sudut pandang (FOV)', { min: 15, max: 90, unit: '°' }, () => cfg.fov, v => { cfg.fov = v; }),
        row(...VIEWS.map(([n, y, p]) => btn(n, () => setView(y, p))))];
    }
  };

  /* ---- bantuan tulang ---- */
  const modelOf = t => (t.key ? ML.glbLast && ML.glbLast.comp && ML.glbLast.comp.m : ML.glbLast && ML.glbLast.m) || { nodes: [] };
  const pmap = new WeakMap();
  const parents = m => { let p = pmap.get(m); if (!p) { p = {}; (m.nodes || []).forEach((n, i) => (n.children || []).forEach(c => { p[c] = i; })); pmap.set(m, p); } return p; };
  const boneKeys = t => Object.keys(L.p).filter(k => (t.pref ? /^m_b\d+(x|y|z|px|py|pz|s)$/ : /^b\d+(x|y|z|px|py|pz|s)$/).test(k));
  const keyAt = (k, def) => { const a = anim(k, def); if (ML.keyIndexAt(a, lt, E.eps()) < 0) ML.toggleKey(a, lt, E.eps(), ML.evalAnim(a, lt)); };
  function preset(t, id) {
    const r = ML.glbPreset({ glb: t.glb }, id);
    if (!r) return ML.toast('Preset butuh rig humanoid (tulang lengan, siku, tangan) bernama standar. Rig model ini tidak dikenali.', 4500);
    push(); const o = t.opt; o.pose = 1;
    boneKeys(t).filter(k => /\d(x|y|z)$/.test(k)).forEach(k => { L.p[k] = ML.A(0); });
    for (const i in r.v) ['x', 'y', 'z'].forEach((a, n) => { L.p[t.pref + 'b' + i + a] = ML.A(r.v[i][n]); });
    edited(); rebuild(); ML.toast('Preset diterapkan' + (r.missing.length ? ' (tidak ditemukan: ' + r.missing.join(', ') + ')' : ''), 3000);
  }
  /** jadikan sudut pandang editor sekarang sebagai rotasi model di hasil video */
  function useView() {
    const spin = val('spin') * lt, M = mul(mul(rX(view.pitch * D), rY(view.yaw * D)), mul(rZ(val('rz') * D), mul(rY((val('ry') + spin) * D), rX(val('rx') * D))));
    const e = nearEuler(eulerOf(M[0], M[1], M[2], M[6], M[10]), [val('rx'), val('ry') + spin, val('rz')]);
    push(); setP('rx', e[0]); setP('ry', Math.round((e[1] - spin) * 100) / 100); setP('rz', e[2]); view.yaw = view.pitch = 0; edited(); rebuild();
    ML.toast('Sudut ini sekarang dipakai di hasil');
  }

  /* ================= tampilan ================= */
  const cvs = h('canvas', { class: 'e3-cv' }), infoEl = h('div', { class: 'e3-info' });
  const bUndo = h('button', { class: 'e3-fab', 'aria-label': 'Undo', html: I('undo'), onclick: () => step(undo, redo) });
  const bRedo = h('button', { class: 'e3-fab', 'aria-label': 'Redo', html: I('redo'), onclick: () => step(redo, undo) });
  const stage = h('div', { class: 'e3-stage' }, cvs, infoEl, h('button', { class: 'e3-fab e3-help', 'aria-label': 'Bantuan', text: 'i', onclick: help }), h('div', { class: 'e3-hist' }, bUndo, bRedo));
  const panel = h('div', { class: 'e3-panel' });
  const scrub = h('input', { type: 'range', min: 0, step: .001, class: 'e3-scrub' }), timeEl = h('span', { class: 'e3-time' });
  scrub.addEventListener('input', () => { stop(); seek(+scrub.value, true); }); scrub.addEventListener('change', rebuild);
  const bPlay = h('button', { class: 'e3-ic', 'aria-label': 'Putar', html: I('play'), onclick: () => (playing ? stop(true) : start()) });
  const jump = dir => { const ks = keyTimes(), e = E.eps(), k = dir > 0 ? ks.find(x => x > lt + e) : ks.filter(x => x < lt - e).pop(); if (k == null) return ML.toast('Tidak ada keyframe lagi'); stop(); seek(k); };
  const transport = h('div', { class: 'e3-transport' }, bPlay, h('button', { class: 'e3-ic', 'aria-label': 'Keyframe sebelumnya', html: I('prev'), onclick: () => jump(-1) }), scrub, h('button', { class: 'e3-ic', 'aria-label': 'Keyframe berikutnya', html: I('next'), onclick: () => jump(1) }), timeEl);
  const tabBtns = {}; const tabBtn = (k, label) => (tabBtns[k] = h('button', { class: 'e3-tab', text: label, onclick: () => { tab = k; hidePanel = false; if (k === 'rig') result = false; panel.scrollTop = 0; rebuild(); syncBar(); need(); if (k === 'rig' && focusComp && target) { focusComp = false; draw(); focus(); } } }));
  const barBtns = {};
  const bview = btn('Depan ▾', () => ML.sheet('Lihat dari', (body, close) => body.append(h('div', { class: 'chips' }, VIEWS.map(([n, y, p]) => h('button', { class: 'chip', text: n, onclick: () => { close(); setView(y, p); } }))))));
  barBtns.grid = btn('Grid', () => { cfg.grid = !cfg.grid; saveCfg(); syncBar(); need(); if (tab === 'look') rebuild(); });
  barBtns.xray = btn('X-ray', () => { xray = !xray; syncBar(); need(); if (tab === 'look') rebuild(); });
  barBtns.result = btn('Hasil', () => { result = !result; syncBar(); need(); if (result) ML.toast('Tampilan persis seperti di video'); });
  barBtns.panel = btn('Tutup panel', () => { hidePanel = !hidePanel; syncBar(); need(); });
  const el = h('div', { class: 'e3d' },
    h('div', { class: 'e3-head' }, h('button', { class: 'e3-cancel', html: I('x') + '<span>Batal</span>', onclick: () => cancel() }),
      h('div', { class: 'e3-tabs' }, tabBtn('model', 'Model'), tabBtn('rig', 'Rig'), tabBtn('anim', 'Animasi')),
      h('button', { class: 'e3-done', html: I('check') + '<span>Selesai</span>', onclick: () => close(true) })),
    h('div', { class: 'e3-bar' }, bview, btn('Fokus', () => focus(tab === 'rig')), btn('Reset tampilan', resetView), barBtns.grid, barBtns.xray, barBtns.result, barBtns.panel),
    stage, transport, panel,
    h('div', { class: 'e3-bottom' }, tabBtn('mat', 'Material'), tabBtn('light', 'Cahaya'), tabBtn('look', 'Tampilan')));
  function syncBar() {
    for (const k in tabBtns) tabBtns[k].classList.toggle('on', k === tab && !hidePanel);
    barBtns.grid.classList.toggle('on', cfg.grid); barBtns.xray.classList.toggle('on', xray); barBtns.result.classList.toggle('on', result);
    barBtns.panel.textContent = hidePanel ? 'Buka panel' : 'Tutup panel'; panel.hidden = hidePanel;
  }
  function help() {
    ML.sheet('Cara pakai Editor 3D', body => body.append(...['Seret 1 jari: putar kamera. Cubit: perbesar. Seret 2 jari: geser.', 'Ketuk sumbu X/Y/Z di kanan atas untuk melihat dari arah itu. Ketuk 2x layar: tampilan awal.', 'Fokus: perbesar ke model yang diedit; di tab Rig, ke tulang terpilih.',
      'Tab Rig: ketuk titik tulang untuk memilih, lalu pakai "Putar tulang", "Puntir", atau "Geser tulang" dan seret di layar.', 'Tombol ◆ membuat keyframe di waktu yang sedang dipilih.',
      'Sudut kamera editor tidak mengubah video. Tombol "Hasil" menampilkan persis seperti di video.'].map(t => h('p', { class: 'dlg-text', text: t }))));
  }
  function rebuild() {
    if (dead) return; const y = panel.scrollTop; upds = []; panel.replaceChildren(...TABS[tab]().filter(Boolean)); panel.scrollTop = y; sync();
  }
  function sync() {
    upds.forEach(f => f()); scrub.max = L.dur; scrub.value = lt; timeEl.textContent = ML.fmt(lt, proj.fps);
    infoEl.textContent = (playing ? 'Memutar ' : 'Mengedit pada ') + ML.fmt(L.start + lt, proj.fps);
    bUndo.disabled = !undo.length; bRedo.disabled = !redo.length;
  }
  function seek(t, live) { lt = clamp(t, 0, L.dur); need(); if (live) sync(); else rebuild(); }
  function setView(y, p) { view.yaw = y; view.pitch = p; result = false; syncBar(); need(); }
  const keyTimes = () => { const s = new Set(); for (const k in L.p) if (KEYS3D.test(k)) for (const q of L.p[k].k) if (q.t <= L.dur + 1e-6) s.add(Math.round(q.t * 1000) / 1000); return [...s].sort((a, b) => a - b); };
  function start() { playing = true; lastTs = 0; bPlay.innerHTML = I('pause'); need(); }
  function stop(refresh) { if (!playing) return; playing = false; bPlay.innerHTML = I('play'); if (refresh) rebuild(); else sync(); }
  function need() { if (!raf && !dead) raf = requestAnimationFrame(tick); }
  function tick(ts) {
    raf = 0; if (dead) return;
    if (playing) { if (lastTs) lt = (lt + Math.min(.25, (ts - lastTs) / 1000)) % Math.max(.05, L.dur); lastTs = ts; }
    draw(); sync(); if (playing) need();
  }

  /* ---- gambar ---- */
  function draw() {
    const cw = stage.clientWidth, ch = stage.clientHeight; if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
    const g = cvs.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = BGS.find(b => b[0] === cfg.bg)[2]; g.fillRect(0, 0, cw, ch); pts = []; giz = [];
    if (result) {
      const img = ML.glbCanvas(L, lt); if (!img) return;
      const k = Math.min(cw / L.bw, ch / L.bh), w = L.bw * k, hh = L.bh * k, x = (cw - w) / 2, y = (ch - hh) / 2;
      g.drawImage(img, x, y, w, hh); g.strokeStyle = ML.accentColor(); g.lineWidth = 1; g.strokeRect(x, y, w, hh); return;
    }
    const asp = cw / ch, opts = { yaw: view.yaw, pitch: view.pitch, dist: view.dist / Math.min(1, asp * 1.05), px: view.px, py: view.py, c: view.c, fov: cfg.fov, ortho: cfg.ortho, w: W, h: H, xray, wire };
    // fov lain dari 40°: jarak disesuaikan agar besar model tetap
    opts.dist *= Math.tan(20 * D) / Math.tan(cfg.fov * D / 2);
    const img = ML.glbCanvas(L, lt, opts); if (!img) { g.fillStyle = '#fff'; g.fillText('WebGL tidak tersedia', 20, 40); return; }
    const G = ML.glbLast; G.dist = opts.dist; G.fov = cfg.fov;
    const proj3 = (M, x, y, z) => { const X = M[0] * x + M[4] * y + M[8] * z + M[12], Y = M[1] * x + M[5] * y + M[9] * z + M[13], w = M[3] * x + M[7] * y + M[11] * z + M[15]; return w > .05 ? [(X / w * .5 + .5) * cw, (.5 - Y / w * .5) * ch, w] : null; };
    const line = (a, b, col) => { if (!a || !b) return; g.strokeStyle = col; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
    g.lineWidth = .7;
    const ink = cfg.bg === 'terang' ? '0,0,0' : '255,255,255';
    if (cfg.grid) {
      const y = G.y0, at = (x, z) => proj3(G.PVw, x, y, z);
      for (let i = -8; i <= 8; i++) for (let j = -8; j < 8; j++) {
        const a = i / 4, s0 = j / 4, s1 = (j + 1) / 4;
        line(at(a, s0), at(a, s1), i === 0 && cfg.axes ? '#4f8cff' : 'rgba(' + ink + ',.14)');
        line(at(s0, a), at(s1, a), i === 0 && cfg.axes ? '#ff4d6d' : 'rgba(' + ink + ',.14)');
      }
      if (cfg.axes) line(at(0, 0), proj3(G.PVw, 0, y + 1.6, 0), '#5ee08a');
    }
    g.drawImage(img, 0, 0, cw, ch);
    if (cfg.bones || tab === 'rig') drawBones(g, G, proj3);
    drawGizmo(g, cw);
  }
  function drawBones(g, G, proj3) {
    const t = T(), src = t.key ? G.comp : G; if (!src) return;
    const inf = info(), list = inf.bones.joints.length ? inf.bones.joints : inf.bones.all.slice(0, 200), set = new Set(list.map(b => b.i)), par = parents(src.m), sel = boneSel[t.key];
    const at = {}; for (const b of list) { const M = src.W[b.i]; if (!M) continue; const p = proj3(src.PVm, M[12], M[13], M[14]); if (p) { at[b.i] = p; pts.push({ i: b.i, x: p[0], y: p[1], w: p[2] }); } }
    g.lineWidth = 1;
    for (const b of list) { let q = par[b.i]; while (q != null && !set.has(q)) q = par[q]; if (q != null && at[q] && at[b.i]) { g.strokeStyle = 'rgba(61,245,192,.7)'; g.beginPath(); g.moveTo(at[q][0], at[q][1]); g.lineTo(at[b.i][0], at[b.i][1]); g.stroke(); } }
    for (const i in at) { g.fillStyle = 'rgba(61,245,192,.95)'; g.beginPath(); g.arc(at[i][0], at[i][1], 2.6, 0, 7); g.fill(); }
    const s = at[sel]; if (s && tab === 'rig') {
      g.strokeStyle = ML.accentColor(); g.lineWidth = 1.5; g.beginPath(); g.arc(s[0], s[1], 8, 0, 7); g.stroke(); g.fillStyle = ML.accentColor(); g.beginPath(); g.arc(s[0], s[1], 3.5, 0, 7); g.fill();
    }
  }
  function drawGizmo(g, cw) {
    const R = mul(rX(view.pitch * D), rY(view.yaw * D)), cx = cw - 46, cy = 46, r = 28;
    const axes = [[0, 1, '#ff4d6d', 'X', -90, 0], [1, 1, '#5ee08a', 'Y', 0, 90], [2, 1, '#4f8cff', 'Z', 0, 0], [0, -1, '#ff4d6d', '', 90, 0], [1, -1, '#5ee08a', '', 0, -90], [2, -1, '#4f8cff', '', 180, 0]]
      .map(([ax, s, col, lab, yaw, pitch]) => ({ x: cx + R[ax * 4] * s * r, y: cy - R[ax * 4 + 1] * s * r, z: R[ax * 4 + 2] * s, col, lab, yaw, pitch })).sort((a, b) => a.z - b.z);
    g.fillStyle = 'rgba(10,4,14,.45)'; g.beginPath(); g.arc(cx, cy, 40, 0, 7); g.fill();
    for (const a of axes) {
      g.lineWidth = 1.5; if (a.lab) { g.strokeStyle = a.col; g.beginPath(); g.moveTo(cx, cy); g.lineTo(a.x, a.y); g.stroke(); }
      g.beginPath(); g.arc(a.x, a.y, a.lab ? 8.5 : 5.5, 0, 7); if (a.lab) { g.fillStyle = a.col; g.fill(); g.fillStyle = '#10060f'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a.lab, a.x, a.y + .5); } else { g.strokeStyle = a.col; g.stroke(); }
      giz.push(a);
    }
  }

  /** perbesar ke model yang sedang diedit (atau ke tulang terpilih) dan jadikan pusat putaran */
  function focus(bone) {
    const t = T(), G = ML.glbLast, src = G && (t.key ? G.comp : G); if (!src) return;
    const at = i => { const W = src.W[i], M = src.M; if (!W) return null; const x = W[12], y = W[13], z = W[14]; return [0, 1, 2].map(k => M[k] * x + M[4 + k] * y + M[8 + k] * z + M[12 + k]); };
    const inf = info(), list = inf.bones.joints.length ? inf.bones.joints : inf.bones.all.slice(0, 200), all = list.map(b => at(b.i)).filter(Boolean); if (!all.length) return;
    const mid = [0, 1, 2].map(k => (Math.min(...all.map(p => p[k])) + Math.max(...all.map(p => p[k]))) / 2), rad = Math.max(...all.map(p => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])));
    const one = bone && at(boneSel[t.key]);
    view.c = one || mid; view.px = view.py = 0; view.dist = clamp(Math.max(rad * 1.25, .06) * (one ? 1.8 : 3.2), .25, 14); result = false; syncBar(); need();
  }
  function resetView() { Object.assign(view, { dist: 3.2, px: 0, py: 0, c: [0, 0, 0] }); setView(-20, 10); }

  /* ---- gestur di layar ---- */
  const ptrs = new Map(); let gs = null, lastTap = 0;
  const local = e => { const r = cvs.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cvs.addEventListener('pointerdown', e => {
    try { cvs.setPointerCapture(e.pointerId); } catch (er) { /* abaikan */ }
    ptrs.set(e.pointerId, local(e));
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; gs = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, v: Object.assign({}, view) }; }
    else if (ptrs.size === 1) gs = { mode: 'tap', s: local(e), p: local(e) };
  });
  cvs.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId) || !gs) return; const p = local(e); ptrs.set(e.pointerId, p);
    if (result) return;
    if (gs.mode === 'pinch') {
      if (ptrs.size < 2) return; const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      view.dist = clamp(gs.v.dist * gs.d0 / d, .25, 14);
      const u = 2 * view.dist * Math.tan(20 * D) / Math.max(1, stage.clientHeight) / Math.min(1, stage.clientWidth / Math.max(1, stage.clientHeight) * 1.05);
      view.px = clamp(gs.v.px + ((a.x + b.x) / 2 - gs.mx) * u, -3, 3); view.py = clamp(gs.v.py - ((a.y + b.y) / 2 - gs.my) * u, -3, 3); need(); return;
    }
    if (gs.mode === 'tap') {
      if (Math.hypot(p.x - gs.s.x, p.y - gs.s.y) < 6) return;
      gs.mode = tab === 'rig' && dragMode !== 'cam' && !hidePanel && beginBone(gs) ? 'bone' : 'orbit';
    }
    const dx = p.x - gs.p.x, dy = p.y - gs.p.y;
    if (gs.mode === 'orbit') { view.yaw = ((view.yaw + dx * .45 + 540) % 360) - 180; view.pitch = clamp(view.pitch + dy * .45, -90, 90); need(); }
    else if (gs.mode === 'bone') moveBone(gs, p, dx, dy);
    gs.p = p;
  });
  const up = e => {
    if (!ptrs.delete(e.pointerId)) return;
    if (gs && gs.mode === 'tap' && !ptrs.size && e.type === 'pointerup') tap(gs.s);
    if (gs && gs.mode === 'bone') rebuild();
    if (!ptrs.size) gs = null; else if (gs && gs.mode === 'pinch') gs = { mode: 'none' };
  };
  cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
  function tap(p) {
    const gz = [...giz].reverse().find(a => Math.hypot(a.x - p.x, a.y - p.y) < 14); if (gz) return setView(gz.yaw, gz.pitch);
    if (pts.length) {
      let best = null, bd = 22; for (const q of pts) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
      if (best) { boneSel[T().key] = best.i; if (tab !== 'rig') { tab = 'rig'; hidePanel = false; syncBar(); } rebuild(); need(); return; }
    }
    const now = performance.now(); if (now - lastTap < 320) { resetView(); lastTap = 0; } else lastTap = now;
  }
  function beginBone(st) {
    const t = T(), G = ML.glbLast, src = G && (t.key ? G.comp : G), i = boneSel[t.key], q = pts.find(x => x.i === i);
    if (!src || i == null || !src.W[i] || !q) return false;
    push(); const o = t.opt; if (o.pose !== 1) o.add = true;
    const pf = t.pref + 'b' + i, par = parents(src.m)[i], PW = par != null ? src.W[par] : null;
    st.b = { pf, src, key: t.key, q, e: ['x', 'y', 'z'].map(a => val(pf + a)), t: ['px', 'py', 'pz'].map(a => val(pf + a)), Qw: qOfMat(src.W[i]), Qp: PW ? qOfMat(PW) : [0, 0, 0, 1], sp: PW ? colLen(PW, 0) : 1 };
    st.b.Qo = qOfEuler(st.b.e);
    return true;
  }
  function moveBone(st, p, dx, dy) {
    const b = st.b, Rm = b.src.Rm;
    if (dragMode === 'move') {
      const G = ML.glbLast, ch = stage.clientHeight, hh = G.dist * Math.tan(G.fov * D / 2), u = 2 * (cfg.ortho ? hh : b.q.w * Math.tan(G.fov * D / 2)) / ch;
      const k = b.key ? G.comp.k : G.m.k, world = tr3(Rm, [dx * u, -dy * u, 0]).map(x => x / k), loc = qrot(qi(b.Qp), world).map(x => x / b.sp);
      b.t = b.t.map((x, n) => x + loc[n]); ['px', 'py', 'pz'].forEach((a, n) => setP(b.pf + a, +b.t[n].toPrecision(5)));
    } else {
      let dq;
      if (dragMode === 'twist') {
        let a = Math.atan2(p.y - b.q.y, p.x - b.q.x) - Math.atan2(st.p.y - b.q.y, st.p.x - b.q.x); a = Math.atan2(Math.sin(a), Math.cos(a));
        dq = qax(tr3(Rm, [0, 0, 1]), -a / D);
      } else dq = qm(qax(tr3(Rm, [1, 0, 0]), dy * .55), qax(tr3(Rm, [0, 1, 0]), dx * .55));
      b.Qo = qn(qm(b.Qo, qm(qi(b.Qw), qm(dq, b.Qw)))); b.Qw = qn(qm(dq, b.Qw));
      b.e = nearEuler(eulerOfQ(b.Qo), b.e); ['x', 'y', 'z'].forEach((a, n) => setP(b.pf + a, b.e[n]));
    }
    edited();
  }

  /* ---- buka / tutup ---- */
  const onResize = () => need();
  const back = () => cancel();
  function cancel() {
    if (snap() === orig) return close(false);
    if (document.querySelector('.sheet.e3-ask')) return;
    ML.sheet('Simpan perubahan 3D?', (body, shut) => body.append(
      h('button', { class: 'btn primary wide', text: 'Simpan', onclick: () => { shut(); close(true); } }),
      h('button', { class: 'btn wide', text: 'Buang perubahan', onclick: () => { shut(); close(false); } }),
      h('button', { class: 'btn soft wide', text: 'Lanjut mengedit', onclick: () => shut() })), { cls: 'e3-ask' });
  }
  function close(save) {
    stop(); dead = true; cancelAnimationFrame(raf); ML.popBack(back); ML.onGlbAsset = null; window.removeEventListener('resize', onResize); if (ro) ro.disconnect(); el.remove();
    const now = snap(); restore(orig);
    if (save && now !== orig) { E.cp(); restore(now); }
    P.t = clamp(L.start + lt, 0, Math.max(0, P.dur())); P.seek(P.t);
    E.changed(true); E.renderBar(); E.draw();
  }
  document.body.append(el); ML.pushBack(back); ML.onGlbAsset = need; window.addEventListener('resize', onResize);
  const ro = window.ResizeObserver ? new ResizeObserver(() => need()) : null; if (ro) ro.observe(stage);
  draw(); rebuild(); syncBar(); need();
};
})();
