'use strict';
/* Editor: preview, timeline (playhead di tengah), toolbar layer, panel properti/efek/keyframe */
ML.openEditor = async function (pid) {
  const proj = await ML.db.getProject(pid);
  if (!proj) { ML.toast('Proyek tidak ditemukan'); return; }
  try { await ML.media.load(proj); } catch (e) { ML.toast('Sebagian media gagal dimuat'); }
  proj.layers.forEach(ML.snapBox); // proyek lama / hasil impor: hitbox disamakan dengan visual
  const ed = ML.editor = ML.Editor(proj);
  ML.fonts.ready.then(() => { if (ML.editor !== ed) return; ed.E.renderBar(); ed.E.draw(); if (ML.fonts.missing(proj).size) ML.tpl.openEd(ed.E, { focus: 'font' }); });
};

ML.Editor = function (proj) {
  const h = ML.h, I = ML.icon, P = ML.player, clamp = ML.clamp;
  P.init(proj); proj.layers.forEach(ML.ensureLayer);
  const rend = new ML.Renderer();
  const ST = { sel: null, pps: 90, panel: null, snap: ML.lsGet('ml.snap') !== '0', center: ML.lsGet('ml.center') !== '0', centerShow: ML.lsGet('ml.centershow') !== '0', pvH: 0, pvMode: ML.lsGet('ml.pvmode') === 'normal' ? 'normal' : 'edit', desk: ML.uiMode() === 'desk', kf: null, link: true, openFx: new Set(), grp: null, mm: false, multi: [] };
  const undo = [], redo = []; let lastKey = null, lastTime = 0, dirty = false, saveT = 0, updT = 0;
  const sel = () => proj.layers.find(l => l.id === ST.sel) || null;
  const eps = () => 0.5 / proj.fps;
  const isMedia = L => L.type === 'video' || L.type === 'audio';
  const inRange = (L, t = P.t) => t >= L.start && t < L.start + L.dur;

  /* ================= DOM ================= */
  const cv = h('canvas', { class: 'pv-cv' }), ov = h('canvas', { class: 'pv-ov' });
  const box = h('div', { class: 'pv-box' }, cv), pv = h('div', { class: 'pv' }, box, ov); // overlay menutupi seluruh area preview (bukan cuma bingkai) agar hitbox layer tetap terlihat & bisa disentuh di luar bingkai
  const nameIn = h('input', { class: 'ed-name', type: 'text', value: proj.name, oninput: () => { dirty = true; scheduleSave(); } });
  const btn = (ic, cls, fn) => h('button', { class: 'icon-btn ' + (cls || ''), html: I(ic), onclick: fn });
  const bUndo = btn('undo', '', () => doUndo()), bRedo = btn('redo', '', () => doRedo());
  const bPlay = btn('play', 'play', e => { if (!e.detail) togglePlay(); }); // sentuhan ditangani di pointerup (lihat bawah); click hanya untuk keyboard
  const top = h('header', { class: 'ed-top' });
  const splitter = h('div', { class: 'splitter' }, h('i'));
  const bFlag = btn('flag', '', () => addMarker());
  const flagUpd = () => bFlag.classList.toggle('act', proj.markers.some(m => Math.abs(m.t - P.t) < 1 / proj.fps));
  const transport = h('div', { class: 'transport' }, bUndo, bRedo, btn('prev', '', () => gotoMarker(-1)), bPlay, btn('next', '', () => gotoMarker(1)), bFlag, h('button', { class: 'icon-btn', title: 'Keyframe sebelumnya', text: '◀◆', onclick: () => gotoKey(-1) }), h('button', { class: 'icon-btn', title: 'Keyframe berikutnya', text: '◆▶', onclick: () => gotoKey(1) }), h('button', { class: 'icon-btn', title: 'Mode preview', 'aria-label': 'Mode preview', html: I('expand'), onclick: () => previewMode() }));
  const ruler = h('canvas', { class: 'ruler' }), inner = h('div', { class: 'tl-inner' }), lheads = h('div', { class: 'lheads' }), lanes = h('div', { class: 'lanes' }, inner, lheads);
  const chip = h('div', { class: 'ph-chip' }), phLine = h('div', { class: 'ph-line' });
  const hint = h('div', { class: 'tl-hint', text: 'Ketuk + untuk menambah video, foto, audio, teks, atau bentuk' });
  const fab = h('button', { class: 'fab', html: I('plus'), onclick: () => addSheet() });
  const tl = h('div', { class: 'tl' }, ruler, lanes, phLine, chip, hint, fab);
  const tools = h('div', { class: 'tools' }); tools.hidden = true;
  const pframe = h('div', { class: 'pframe' }); pframe.hidden = true;
  const sideEmpty = h('div', { class: 'side-empty', text: 'Pilih layer di timeline untuk mengatur Move & Transform, efek, warna, dan lainnya.' });
  const gbar = h('div', { class: 'gbar' }), mbar = h('div', { class: 'mbar' }); gbar.hidden = mbar.hidden = true;
  const edEl = h('div', { class: 'editor' + (ST.desk ? ' desk' : '') }, top, pv, splitter, transport, gbar, mbar, tl, sideEmpty, tools, pframe);
  ML.$('#app').replaceChildren(edEl);
  { const edT = h('span', { class: 'edtime' }); transport.append(edT); proj.editSecs = proj.editSecs || 0;
    const fmtT = n => [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map(x => String(x).padStart(2, '0')).join(':');
    const tmr = setInterval(() => { if (!document.body.contains(edT)) { clearInterval(tmr); return; }
      if (!document.hidden) { proj.editSecs++; if (proj.editSecs % 30 === 0) { try { ML.editor.changed(); } catch (e) { /* abaikan */ } } }
      edT.textContent = '⏱ ' + fmtT(proj.editSecs); }, 1000); edT.textContent = '⏱ ' + fmtT(proj.editSecs); }

  /* ================= undo / redo / simpan ================= */
  const locked = L => !!ST.pre || !!(L && L.locked); // pre-render/pre-export aktif = semua layer terkunci
  function cp(key) {
    const now = performance.now();
    if (key && key === lastKey && now - lastTime < 900) { lastTime = now; return; }
    undo.push(ML.snapshot(proj)); if (undo.length > 80) undo.shift();
    redo.length = 0; lastKey = key; lastTime = now; updHist();
  }
  function updHist() { bUndo.disabled = !undo.length || !!ST.pre; bRedo.disabled = !redo.length || !!ST.pre; }
  function afterRestore() {
    if (ST.sel && !sel()) ST.sel = null;
    if (ST.grp && !gLayer()) ST.grp = null; ST.multi = ST.multi.filter(id => proj.layers.some(l => l.id === id)); renderGM();
    ST.kf = null; P.t = clamp(P.t, 0, P.dur()); lastKey = null;
    scheduleSave(); layoutPv(); buildLanes(); renderBar(); PN.rebuild(); draw(); updHist();
  }
  function doUndo() { if (ST.pre) return askUnlock(); if (!undo.length) return; redo.push(ML.snapshot(proj)); ML.restore(proj, undo.pop()); afterRestore(); }
  function doRedo() { if (ST.pre) return askUnlock(); if (!redo.length) return; undo.push(ML.snapshot(proj)); ML.restore(proj, redo.pop()); afterRestore(); }
  function scheduleSave() { dirty = true; if (ST.pre) { clearTimeout(chkT); chkT = setTimeout(checkPre, 60); } clearTimeout(saveT); saveT = setTimeout(() => save(false), 700); }
  async function save(thumb) {
    if (!dirty && !thumb) return; dirty = false;
    proj.name = nameIn.value.trim() || proj.name; proj.updatedAt = Date.now(); proj.dur = P.dur();
    proj.size = ML.media.total() + JSON.stringify(proj.layers).length;
    if (thumb) {
      const k = 256 / Math.max(cv.width, cv.height), c = document.createElement('canvas');
      c.width = Math.max(2, Math.round(cv.width * k)); c.height = Math.max(2, Math.round(cv.height * k));
      c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); proj.thumb = c.toDataURL('image/jpeg', 0.7);
    }
    await ML.db.putProject(proj);
  }
  function changed(structure) { scheduleSave(); if (structure) buildLanes(); if (!P.playing) draw(); }
  function guard(L) { if (ST.pre) { askUnlock(); return false; } if (L && L.locked) { ML.toast('Layer terkunci'); return false; } return true; }

  /* ================= pre-render / pre-export di editor ================= */
  let chkT = 0;
  const preName = r => r.slot === 'exp' ? 'Pre-Export' : 'Pre-render';
  const preBar = h('button', { class: 'pre-bar', onclick: () => stopPre() }); preBar.hidden = true;
  function startPre(rec) {
    stopPre(true); P.pause();
    if (ST.panel) PN.closePanel(); if (ST.mm) multiMode(false); while (ST.grp) exitGroup();
    ST.sel = null; ST.kf = null; ST.guide = null; ST.drag = false;
    const url = URL.createObjectURL(rec.blob), vid = h('video', { class: 'pv-vid', playsinline: '', preload: 'auto' });
    ST.pre = { rec, url, vid }; vid.onloadedmetadata = () => P.extSeek(); vid.onerror = () => { ML.toast('Video hasil render tidak bisa diputar'); stopPre(); };
    P.pauseAll(); P.ext = vid; vid.src = url; box.append(vid); box.classList.add('pre');
    preBar.innerHTML = I('lock'); preBar.title = preName(rec) + ' aktif · ketuk untuk buka kunci'; preBar.setAttribute('aria-label', preBar.title); preBar.hidden = false;
    ML.toast(preName(rec) + ' aktif. Ketuk gembok oranye di kiri untuk membuka kunci.', 2600);
    updHist(); buildLanes(); renderBar(); draw();
  }
  function stopPre(quiet) {
    if (!ST.pre) return; P.pause();
    const { vid, url } = ST.pre; ST.pre = null; P.ext = null;
    vid.onerror = vid.onloadedmetadata = null; vid.removeAttribute('src'); vid.load(); vid.remove(); URL.revokeObjectURL(url);
    box.classList.remove('pre'); preBar.hidden = true;
    if (quiet) return;
    updHist(); buildLanes(); renderBar(); P.syncMedia(false); draw();
  }
  /** jaring pengaman: kalau isi proyek berubah (mis. warna latar), video lama tidak dipakai lagi */
  function checkPre() { if (ST.pre && !ML.prv.valid(proj, ST.pre.rec)) { const n = preName(ST.pre.rec); stopPre(); ML.toast(n + ' dimatikan karena proyek berubah'); } }
  function askUnlock(id) {
    if (!ST.pre || document.querySelector('.sheet.unlock-sheet')) return;
    const n = preName(ST.pre.rec); P.pause();
    ML.sheet('Layer terkunci', (body, close) => body.append(h('p', { class: 'dlg-text', text: 'Semua layer terkunci selama ' + n + ' aktif. Buka kunci akan mematikan ' + n + '; hasil rendernya tetap tersimpan.' }),
      h('button', { class: 'btn primary wide', html: I('unlock') + 'Buka kunci (matikan ' + n + ')', onclick: () => { close(); stopPre(); if (id) select(id); } })), { cls: 'unlock-sheet' });
  }
  async function runPre(slot, o) {
    P.pause(); stopPre();
    const r = await ML.prv.make(proj, o, slot, slot === 'exp' ? 'Pre-Export' : 'Pre-render preview');
    if (!document.body.contains(cv)) return;
    if (r) startPre(r); else draw();
  }

  /* ================= preview ================= */
  /** tinggi preview per mode: edit = timeline lega (preview kecil), normal = preview besar (timeline kecil) */
  const modeH = m => Math.round(innerHeight * (ST.desk ? { edit: 0.45, normal: 0.64 } : { edit: 0.3, normal: 0.56 })[m]);
  function previewMode() {
    P.pause();
    ML.sheet('Mode preview', (body, close) => {
      const row = (on, icon, name, desc, fn) => h('button', { class: 'opt' + (on ? ' on' : ''), onclick: () => { close(); fn(); } }, h('span', { class: 'rd' }), h('span', { html: I(icon) }), h('span', { style: 'flex:1' }, h('b', { text: name }), h('small', { text: desc })));
      const set = m => () => { ST.pvMode = m; ML.lsSet('ml.pvmode', m); ST.pvH = modeH(m); layoutPv(); buildLanes(); };
      body.append(row(ST.pvMode === 'edit', 'layers', 'Edit', 'Preview kecil, timeline lega', set('edit')),
        row(ST.pvMode === 'normal', 'video', 'Normal', 'Preview besar, timeline kecil', set('normal')),
        row(false, 'expand', 'Preview penuh', 'Layar penuh', () => { const was = ST.pre && ST.pre.rec; stopPre(); ML.prv.full({ proj, use: was, onClose: r => { if (r && ML.editor && ML.editor.proj === proj) startPre(r); } }); }));
      const on = ST.pre && ST.pre.rec.slot;
      body.append(h('p', { class: 'dlg-text', text: 'Render dulu supaya lancar (bisa dipakai di ketiga mode; layer terkunci selama aktif):' }),
        row(on === 'pre', 'film', 'Pre-render', on === 'pre' ? 'Aktif: ketuk untuk mematikan' : 'Video ringan untuk efek berat', () => on === 'pre' ? stopPre() : runPre('pre', ML.prv.preOpts(proj))),
        row(on === 'exp', 'video', 'Pre-Export', on === 'exp' ? 'Aktif: ketuk untuk mematikan' : 'Kualitas ekspor, tonton dulu', () => on === 'exp' ? stopPre() : ML.prv.expSheet(proj, { run: o => runPre('exp', o), use: startPre })));
      if (on === 'exp') body.append(h('button', { class: 'btn primary wide', html: I('export') + 'Simpan hasil Pre-Export', onclick: () => { const r = ST.pre.rec; close(); ML.prv.save(proj, r, true); } }));
    });
  }
  function pvSize(draft) {
    const sc = Math.min(1, ML.previewMax() / Math.max(vw(), vh())) * (draft ? 0.75 : 1);
    const cw = Math.max(2, Math.round(vw() * sc)), ch = Math.max(2, Math.round(vh() * sc));
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  }
  function layoutPv() {
    const bottom = ST.desk ? 0 : (!pframe.hidden ? pframe.offsetHeight : (!tools.hidden ? tools.offsetHeight : 0));
    const pvh = clamp(ST.pvH, 110, Math.max(120, innerHeight - (top.offsetHeight || 52) - 16 - ((document.querySelector('.transport') || {}).offsetHeight || 54) - bottom - 150)); ST.pvEff = pvh;
    pv.style.height = pvh + 'px';
    const aw = pv.clientWidth - 28, ah = pvh - 28, ar = vw() / vh(); // sisakan tepi 14px agar garis seleksi di luar bingkai kelihatan
    let w = aw, hh = w / ar; if (hh > ah) { hh = ah; w = hh * ar; }
    box.style.width = w + 'px'; box.style.height = hh + 'px';
    pvSize(false);
    const dpr = window.devicePixelRatio || 1; ov.width = Math.max(2, Math.round(pv.clientWidth * dpr)); ov.height = Math.max(2, Math.round(pvh * dpr));
    draw(); drawRuler();
  }
  /* Mode draf otomatis: selama preview sedang bergerak (diputar, digeser, disetel) DAN terasa berat, frame dirender lebih kecil;
     begitu berhenti, frame yang sama digambar ulang dengan kualitas penuh. */
  let lastDraw = 0, heavyUntil = 0, hqT = 0;
  function draw(t = P.t) {
    const dur = P.dur(), rt = Math.min(t, Math.max(0, dur - 0.001));
    if (ST.pre) { drawOverlay(rt); updateTime(t); return; }
    const t0 = performance.now(), gap = t0 - lastDraw, busy = P.playing || gap < 250; lastDraw = t0;
    if (P.playing && gap > 60 && gap < 2500) heavyUntil = t0 + 4000;
    const draft = busy && t0 < heavyUntil;
    if (draft) heavyUntil = t0 + 4000; // tetap draf selama masih bergerak (tidak bolak-balik tajam/draf)
    pvSize(draft);
    rend.render(cv, view(), rt, { maxSamples: draft ? 2 : ML.previewSamples(), rootGid: ST.grp || null, checker: !!ST.grp, draft });
    const t1 = performance.now(); if (t1 - t0 > 45) heavyUntil = t1 + 4000;
    clearTimeout(hqT); if (draft) hqT = setTimeout(() => { if (!P.playing && !ML.exporting) { lastDraw = 0; draw(); } }, 280);
    drawOverlay(rt); updateTime(t);
  }
  /** titik tengah gambar layer di layar (memperhitungkan titik jangkar & miring), sama dengan perhitungan renderer */
  const midPt = q => {
    const c = Math.cos(q.rot), n = Math.sin(q.rot), kx = Math.tan(q.skx || 0), ky = Math.tan(q.sky || 0), ax = q.ax || 0, ay = q.ay || 0;
    return { x: q.x - ((c - n * ky) * q.sx * ax + (c * kx - n) * q.sy * ay), y: q.y - ((n + c * ky) * q.sx * ax + (n * kx + c) * q.sy * ay) };
  };
  /** bingkai hitbox: titik tengah & setengah ukuran (satuan komposisi). Vektor memakai bagian yang terlihat saja. */
  const hitBox = (L, q) => {
    const m = midPt(q), v = ML.visRect(L, q.w, q.h);
    if (!v) return { x: m.x, y: m.y, hw: q.w * q.sx / 2, hh: q.h * q.sy / 2 };
    const dx = v.cx * q.w * q.sx, dy = v.cy * q.h * q.sy, c = Math.cos(q.rot), n = Math.sin(q.rot);
    return { x: m.x + dx * c - dy * n, y: m.y + dx * n + dy * c, hw: q.w * q.sx * v.w / 2, hh: q.h * q.sy * v.h / 2 };
  };
  /** magnet ke garis +: s = titik tengah layer saat mulai digeser, (dx, dy) = geseran dalam satuan komposisi, k = piksel layar per satuan.
      Menempel bila jarak < 9 px (seperti penanda), baru lepas bila ditarik > 13 px. */
  function snapCenter(s, dx, dy, k) {
    ST.drag = true;
    if (!ST.center) { ST.guide = null; return { x: dx, y: dy }; }
    const was = ST.guide || {}, near = (d, on) => Math.abs(d) < (on ? 13 : 9) / k;
    const hx = near(s.x + dx - vw() / 2, was.x), hy = near(s.y + dy - vh() / 2, was.y);
    ST.guide = { x: hx, y: hy };
    return { x: hx ? vw() / 2 - s.x : dx, y: hy ? vh() / 2 - s.y : dy };
  }
  function endDrag() { if (ST.guide || ST.drag) { ST.guide = null; ST.drag = false; if (!P.playing) draw(); } }
  function drawOverlay(t) {
    const g = ov.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, ov.width, ov.height);
    const k = box.clientWidth / vw(), dpr = window.devicePixelRatio || 1, ox = box.offsetLeft, oy = box.offsetTop; // k = piksel CSS per satuan komposisi
    const frame = (L, handle) => {
      const q = ML.geom(L, t), b = hitBox(L, q), hw = b.hw * k, hh = b.hh * k; // posisi bingkai di dalam area preview
      g.save(); g.scale(dpr, dpr); g.translate(ox + b.x * k, oy + b.y * k); g.rotate(q.rot);
      g.strokeStyle = locked(L) ? '#ff7a45' : ML.accentColor(); g.lineWidth = 1;
      const s = ML.pathShape(L);
      if (s) { // garis hitbox mengikuti bentuknya; kotak putus-putus tipis untuk pegangan ubah ukuran
        const m = midPt(q), p = new Path2D();
        p.addPath(new Path2D(s.path.d), { a: q.w * q.sx * k / (s.path.bw * 2), d: q.h * q.sy * k / (s.path.bh * 2) });
        g.save(); g.rotate(-q.rot); g.translate((m.x - b.x) * k, (m.y - b.y) * k); g.rotate(q.rot); g.lineWidth = 1.4; g.stroke(p); g.restore();
        g.save(); g.globalAlpha = .55; g.setLineDash([4, 4]); g.strokeRect(-hw, -hh, 2 * hw, 2 * hh); g.restore();
      } else g.strokeRect(-hw, -hh, 2 * hw, 2 * hh);
      if (handle && !locked(L)) { g.fillStyle = '#1d0f26'; g.beginPath(); g.arc(hw, hh, 8, 0, Math.PI * 2); g.fill(); g.stroke(); }
      // titik tengah hitbox: patokan untuk dipaskan ke garis +; berubah hijau saat menempel
      const hit = handle && ST.guide && (ST.guide.x || ST.guide.y);
      g.beginPath(); g.arc(0, 0, 3, 0, Math.PI * 2); g.fillStyle = hit ? '#3df5c0' : g.strokeStyle; g.fill(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = .8; g.stroke();
      g.restore();
    };
    // garis + di tengah komposisi: selalu tampil (bila diaktifkan) atau hanya saat layer digeser; menyala saat menempel
    if (!P.playing && !ST.pre && (ST.centerShow || (ST.drag && ST.center))) {
      const W = box.clientWidth, H = box.clientHeight, hit = ST.guide || {};
      const line = (x0, y0, x1, y1, on) => {
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1.5; g.stroke(); // bayangan tipis agar terlihat di latar terang
        g.strokeStyle = on ? '#3df5c0' : 'rgba(255,255,255,.6)'; g.lineWidth = on ? 1 : .6; g.stroke();
      };
      g.save(); g.scale(dpr, dpr); g.translate(ox, oy);
      line(W / 2, 0, W / 2, H, hit.x); line(0, H / 2, W, H / 2, hit.y);
      g.restore();
    }
    if (ST.mm) { /* pilih banyak: tiap layer terpilih punya bingkai + titik tengah, tetap tampil saat diputar (tanpa pegangan) */
      for (const id of ST.multi) { const M = proj.layers.find(l => l.id === id); if (M && M.type !== 'audio' && !M.hidden && inRange(M, t)) frame(M, false); }
      return;
    }
    const L = sel(); if (!L || L.type === 'audio' || !inRange(L, t)) return;
    frame(L, true);
  }
  /* koordinat relatif ke bingkai komposisi (boleh negatif / di luar bingkai) */
  const toComp = e => { const r = box.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * vw(), y: (e.clientY - r.top) / r.height * vh(), k: r.width / vw() }; };
  const ptrs = new Map(); let pm = null;
  ov.addEventListener('pointerdown', e => {
    if (ST.pre) { // terkunci: hanya memilih untuk melihat hitbox, tidak bisa digeser
      const c = toComp(e), hit = q => inView(q) && q.type !== 'audio' && !q.hidden && inRange(q) && ML.hit(q, P.t, c.x, c.y), S = sel();
      const q = S && hit(S) ? S : proj.layers.slice().reverse().find(hit);
      if (!q) { if (!ST.mm) select(null); } else if (ST.mm) toggleMulti(q.id); else if (q.id !== ST.sel) select(q.id); else ML.toast('Terkunci selama ' + preName(ST.pre.rec) + ' aktif');
      return;
    }
    ov.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const L = sel();
    if (ptrs.size === 2 && L && !L.locked && inRange(L)) {
      const [a, b] = [...ptrs.values()], q = ML.geom(L, P.t);
      pm = Object.assign({ mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), a0: Math.atan2(b.y - a.y, b.x - a.x) }, baseSR(L, q)); return;
    }
    const c = toComp(e);
    if (L && !L.locked && L.type !== 'audio' && inRange(L)) {
      const q = ML.geom(L, P.t), cs = Math.cos(q.rot), sn = Math.sin(q.rot);
      const m = hitBox(L, q), hx = m.x + m.hw * cs - m.hh * sn, hy = m.y + m.hw * sn + m.hh * cs;
      if (Math.hypot(c.x - hx, c.y - hy) * c.k < 20) {
        pm = Object.assign({ mode: 'handle', cx: q.x, cy: q.y, r0: Math.hypot(c.x - q.x, c.y - q.y) || 1, a0: Math.atan2(c.y - q.y, c.x - q.x) }, baseSR(L, q)); return;
      }
    }
    let target = null;
    if (L && L.type !== 'audio' && !L.hidden && inRange(L) && ML.hit(L, P.t, c.x, c.y)) target = L;
    else for (let i = proj.layers.length - 1; i >= 0; i--) { const q = proj.layers[i]; if (inView(q) && q.type !== 'audio' && !q.hidden && inRange(q) && ML.hit(q, P.t, c.x, c.y)) { target = q; break; } }
    if (target && ST.mm) { toggleMulti(target.id); pm = { mode: 'none' }; return; }
    if (target) {
      if (target.id !== ST.sel) select(target.id);
      const g = ML.geom(target, P.t);
      const raw = k => ML.evalAnim(target.p[k], clamp(P.t - target.start, 0, target.dur));
      const m = hitBox(target, g); // titik tengah tampak (memperhitungkan titik jangkar & bentuk vektor)
      pm = { mode: target.locked ? 'locked' : 'move', c0: c, x: target.parent ? raw('x') : g.x, y: target.parent ? raw('y') : g.y, mx: m.x, my: m.y, moved: false, L: target };
    } else pm = { mode: 'empty', c0: c, moved: false };
  });
  ov.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const L = sel(); if (!pm) return;
    if (pm.mode === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], f = Math.hypot(a.x - b.x, a.y - b.y) / pm.d0, ang = Math.atan2(b.y - a.y, b.x - a.x);
      cp('pinch' + L.id); setProp(L, 'sx', pm.sx * f); setProp(L, 'sy', pm.sy * f); setProp(L, 'rot', pm.rot + (ang - pm.a0) * 180 / Math.PI); changed(); refreshPanel(); return;
    }
    const c = toComp(e);
    if (pm.mode === 'handle') {
      const f = (Math.hypot(c.x - pm.cx, c.y - pm.cy) || 1) / pm.r0, da = Math.atan2(c.y - pm.cy, c.x - pm.cx) - pm.a0;
      cp('handle' + L.id); setProp(L, 'sx', pm.sx * f); setProp(L, 'sy', pm.sy * f); setProp(L, 'rot', pm.rot + da * 180 / Math.PI); changed(); refreshPanel();
    } else if (pm.mode === 'move') {
      let dx = c.x - pm.c0.x, dy = c.y - pm.c0.y;
      if (!pm.moved && Math.hypot(dx, dy) * c.k < 4) return; pm.moved = true;
      ({ x: dx, y: dy } = snapCenter({ x: pm.mx, y: pm.my }, dx, dy, c.k));
      const d = pm.L.parent ? ML.parentDelta(pm.L, P.t, dx, dy) : { x: dx, y: dy };
      cp('move' + pm.L.id); setProp(pm.L, 'x', pm.x + d.x); setProp(pm.L, 'y', pm.y + d.y); changed(); refreshPanel();
    } else if (pm.mode === 'empty' && Math.hypot(c.x - pm.c0.x, c.y - pm.c0.y) * c.k > 4) pm.moved = true;
  });
  const pvUp = e => {
    ptrs.delete(e.pointerId);
    if (pm && pm.mode === 'empty' && !pm.moved && ptrs.size === 0) select(null);
    if (pm && pm.mode === 'locked') ML.toast('Layer terkunci');
    if (ptrs.size === 0) pm = null; else if (pm && pm.mode === 'pinch') pm = null;
    if (!ptrs.size) endDrag();
  };
  ov.addEventListener('pointerup', pvUp); ov.addEventListener('pointercancel', pvUp);

  /** skala & putar awal untuk gestur: layer berinduk memakai nilainya sendiri (bukan nilai layar) */
  function baseSR(L, q) {
    if (!L.parent) return { sx: q.sx * 100, sy: q.sy * 100, rot: q.rot * 180 / Math.PI };
    const raw = k => ML.evalAnim(L.p[k], clamp(P.t - L.start, 0, L.dur)); return { sx: raw('sx'), sy: raw('sy'), rot: raw('rot') };
  }
  /** sebelum layer induk dihapus: anaknya dilepas tanpa berubah tampilan */
  function detachFrom(dead) { proj.layers.forEach(l => { if (l.parent && dead.has(l.parent) && !dead.has(l.id)) ML.detach(l); }); }
  function setProp(L, key, v) { ML.setAnim(L.p[key], clamp(P.t - L.start, 0, L.dur), v, eps()); }

  splitter.addEventListener('pointerdown', e => {
    splitter.setPointerCapture(e.pointerId); const y0 = e.clientY, h0 = ST.pvEff || ST.pvH;
    const mv = ev => { ST.pvH = clamp(h0 + ev.clientY - y0, 110, innerHeight * 0.66); layoutPv(); buildLanes(); };
    const up = () => { splitter.removeEventListener('pointermove', mv); splitter.removeEventListener('pointerup', up); };
    splitter.addEventListener('pointermove', mv); splitter.addEventListener('pointerup', up);
  });

  /* ================= timeline ================= */
  const esc = s => s;
  function positionInner() { inner.style.transform = 'translateX(' + (lanes.clientWidth / 2 - P.t * ST.pps) + 'px)'; }
  /** v0.5.20: saat panel properti terbuka (Posisi, Skala, Rotasi, dst.), timeline hanya menampilkan keyframe properti itu */
  const kfFocus = L => ST.panel && ST.kfFocus && ST.kfFocus.L === L ? ST.kfFocus.anims : null;
  function kfTimes(L) {
    const f = kfFocus(L); if (f) { const s = new Set(); f.forEach(a => a.k.forEach(k => s.add(Math.round(k.t * 1000) / 1000))); return [...s]; }
    const s = new Set(), add = a => a.k.forEach(k => s.add(Math.round(k.t * 1000) / 1000));
    Object.values(L.p).forEach(add); L.fx.forEach(e => Object.values(e.p).forEach(add)); return [...s];
  }
  function buildLanes() {
    const pps = ST.pps, dur = Math.max(P.dur(), 6);
    inner.style.width = (dur * pps + lanes.clientWidth) + 'px';
    inner.replaceChildren();
    proj.markers.forEach(m => inner.append(h('div', { class: 'mk-line', style: { left: m.t * pps + 'px' } })));
    const vis = proj.layers.filter(inView);
    for (let i = vis.length - 1; i >= 0; i--) inner.append(rowEl(vis[i]));
    lheads.replaceChildren(...vis.slice().reverse().map(headEl));
    hint.hidden = vis.length > 0 || !!ST.grp;
    positionInner(); drawRuler();
  }
  function headEl(L) {
    const it = ML.media.items.get(L.mediaId), th = h('div', { class: 'lh-th' });
    if (L.type === 'image' && it) th.style.backgroundImage = 'url(' + it.url + ')';
    else if (L.type === 'video' && it) { if (it.thumb) th.style.backgroundImage = 'url(' + it.thumb + ')'; else ML.media.thumb(it).then(u => { if (u && th.isConnected) th.style.backgroundImage = 'url(' + u + ')'; }); }
    else th.innerHTML = I(L.type === 'audio' ? 'audio' : L.type === 'text' ? 'text' : 'shape');
    return h('div', { class: 'lh' + (L.id === ST.sel ? ' sel' : '') + (ST.multi.includes(L.id) ? ' msel' : '') + (L.hidden ? ' off' : ''), style: L.tag ? { borderColor: L.tag } : null, onclick: e => { if (e.target.closest('.lh-eye')) return; if (ST.mm) toggleMulti(L.id); else select(L.id); } },
      h('button', { class: 'lh-eye', title: L.hidden ? 'Tampilkan layer' : 'Sembunyikan layer', html: I(L.hidden ? 'eyeoff' : 'eye'), onclick: () => { if (ST.pre) return askUnlock(); cp(); L.hidden = !L.hidden; P.syncMedia(false); buildLanes(); draw(); scheduleSave(); } }), th);
  }
  const waves = new Map(); // mediaId -> kanvas gelombang yang tampil (v3.91: digambar ulang saat kualitas naik)
  ML.media.onPeaks = it => { const S = waves.get(it.id); if (!S) return; S.forEach(o => { if (!o.c.isConnected) S.delete(o); else drawWave(o.c, it.peaks, o.L, it); }); };
  function rowEl(L) {
    const pps = ST.pps, on = L.id === ST.sel;
    const clip = h('div', { class: 'clip ' + L.type + (on ? ' sel' : '') + (ST.multi.includes(L.id) ? ' msel' : '') + (locked(L) ? ' locked' : '') + (L.hidden ? ' hid' : ''), style: { left: L.start * pps + 'px', width: Math.max(6, L.dur * pps) + 'px' } });
    clip.dataset.id = L.id;
    if (L.tag) { clip.dataset.tag = '1'; clip.style.setProperty('--tag', L.tag); }
    const it = ML.media.items.get(L.mediaId);
    if (L.type === 'image' && it) clip.style.backgroundImage = 'url(' + it.url + ')';
    else if (L.type === 'video' && it) {
      if (it.thumb) clip.style.backgroundImage = 'url(' + it.thumb + ')';
      else ML.media.thumb(it).then(u => { if (u && clip.isConnected) clip.style.backgroundImage = 'url(' + u + ')'; });
    } else if (L.type === 'audio' && it) {
      const c = h('canvas', { class: 'wave' }); clip.append(c);
      (waves.get(it.id) || waves.set(it.id, new Set()).get(it.id)).add({ c, L });
      if (it.peaks) { drawWave(c, it.peaks, L, it); ML.media.peaks(it); }
      else { drawWave(c, null, L, it); ML.media.peaks(it).then(pk => { if (pk && c.isConnected) drawWave(c, it.peaks || pk, L, it); }); }
    }
    clip.append(h('span', { class: 'clip-name' }, locked(L) ? h('i', { html: I('lock') }) : null, L.name));
    if (on && !locked(L)) clip.append(h('i', { class: 'hdl l' }), h('i', { class: 'hdl r' }));
    if (on && !locked(L) && (L.type === 'image' || L.type === 'video' || L.type === 'audio') && L.dur * pps >= 110) clip.append(h('button', { class: 'clip-act', title: 'Ganti media', html: I('swap') + '<span>Ganti</span>', onclick: e => { e.stopPropagation(); PN.replaceSheet(L); } }));
    if (on && L.type === 'group' && L.dur * pps >= 70) clip.append(h('button', { class: 'clip-act', title: 'Buka grup', html: I('layers') + '<span>Buka</span>', onclick: e => { e.stopPropagation(); openGroup(L.id); } }));
    if (on) kfTimes(L).forEach(t => { const foc = !!kfFocus(L), d = h('i', { class: 'kfd' + (foc ? ' kff' : ''), html: I('diamond'), style: { left: t * pps - (foc ? 5 : 6) + 'px' } }); d.dataset.t = t; clip.append(d); });
    return h('div', { class: 'row' }, clip);
  }
  function drawWave(c, pk, L, it) {
    const w = clamp(Math.round(L.dur * ST.pps), 4, 4000), hh = 40; c.width = w; c.height = hh;
    const g = c.getContext('2d'); g.fillStyle = 'rgba(255,255,255,.75)';
    const sd = it.dur || L.srcDur || L.dur;
    if (!pk) { g.globalAlpha = .35; g.fillRect(0, hh / 2 - 1, w, 2); g.globalAlpha = 1; return; } // placeholder sambil menghitung
    for (let x = 0; x < w; x++) {
      const i = clamp(Math.floor((L.trimIn + x / w * L.dur) / sd * pk.length), 0, pk.length - 1), a = Math.max(1, pk[i] * hh * 0.9);
      g.fillRect(x, (hh - a) / 2, 1, a);
    }
  }
  function drawRuler() {
    const W = tl.clientWidth, dpr = window.devicePixelRatio || 1, H = document.documentElement.getAttribute('data-density') === 'normal' ? 32 : 28;
    if (!W) return;
    if (ruler.width !== Math.round(W * dpr)) { ruler.width = Math.round(W * dpr); ruler.height = H * dpr; ruler.style.height = H + 'px'; }
    const g = ruler.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const pps = ST.pps, t0 = P.t - W / 2 / pps, t1 = P.t + W / 2 / pps;
    const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600], step = steps.find(s => s * pps >= 64) || 600;
    g.fillStyle = '#b896bf'; g.strokeStyle = '#4a4f6e'; g.font = '10px sans-serif'; g.lineWidth = 1;
    for (let i = Math.floor(t0 / step); i * step <= t1; i++) {
      const t = i * step; if (t < -1e-9) continue;
      const x = Math.round(W / 2 + (t - P.t) * pps) + 0.5;
      g.beginPath(); g.moveTo(x, 18); g.lineTo(x, H); g.stroke();
      for (let j = 1; j < 4; j++) { const xs = Math.round(W / 2 + (t + step * j / 4 - P.t) * pps) + 0.5; g.beginPath(); g.moveTo(xs, 26); g.lineTo(xs, H); g.stroke(); }
      const m = Math.floor(t / 60), s = t - m * 60;
      g.fillText(step < 1 ? m + ':' + ML.pad(Math.floor(s)) + '.' + String(Math.round((s % 1) * 100)).padStart(2, '0') : m + ':' + ML.pad(Math.round(s)), x + 3, 11);
    }
    g.fillStyle = ML.accentColor();
    proj.markers.forEach(m => { const x = W / 2 + (m.t - P.t) * pps; if (x < -10 || x > W + 10) return; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 9, 5); g.lineTo(x, 10); g.closePath(); g.fillRect(x - 1, 0, 2, H); g.fill(); });
  }
  /* v3.49: playhead putih = belum pas; pink/magenta = tepat di penanda (toleransi setengah frame, sama dengan tombol penanda berikutnya/sebelumnya) */
  let phHit = false;
  function markerHit(t) { const e = 0.5 / proj.fps + 1e-6; return proj.markers.some(m => Math.abs(m.t - t) <= e); }
  function updateTime(t) {
    const s = ML.fmt(t, proj.fps); if (chip.textContent !== s) chip.textContent = s;
    const hit = markerHit(t); if (hit !== phHit) { phHit = hit; phLine.classList.toggle('hit', hit); chip.classList.toggle('hit', hit); }
    positionInner(); drawRuler();
    if (ST.toolZone && ST.sel && !ST.panel) { const L = sel(); if (L && zoneOf(L, t) !== ST.toolZone) PN.renderTools(); }
    const now = performance.now(); if (now - updT > 90) { updT = now; refreshPanel(); }
  }

  /* --- gestur timeline --- */
  const tp = new Map(); let drag = null;
  const snapPts = L => { const a = [P.t, 0]; proj.markers.forEach(m => a.push(m.t)); proj.layers.forEach(o => { if (o !== L) a.push(o.start, o.start + o.dur); }); return a; };
  function snapMove(L, s) {
    if (!ST.snap) return s; const thr = 9 / ST.pps; let best = null;
    for (const p of snapPts(L)) for (const edge of [s, s + L.dur]) { const d = p - edge; if (Math.abs(d) < thr && (best === null || Math.abs(d) < Math.abs(best))) best = d; }
    return best === null ? s : s + best;
  }
  function snapEdge(L, t) {
    if (!ST.snap) return t; const thr = 9 / ST.pps; let best = t, bd = thr;
    for (const p of snapPts(L)) if (Math.abs(p - t) < bd) { bd = Math.abs(p - t); best = p; }
    return best;
  }
  tl.addEventListener('pointerdown', e => {
    if (e.target.closest('.fab,.clip-act,.lh')) return;
    tl.setPointerCapture(e.pointerId); tp.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tp.size === 2) { const [a, b] = [...tp.values()]; drag = { mode: 'zoom', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, pps0: ST.pps }; return; }
    const clip = e.target.closest('.clip'), L = clip && proj.layers.find(l => l.id === clip.dataset.id);
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: P.t, moved: false, L, mode: 'scrub', onRuler: e.target === ruler, kfd: e.target.closest('.kfd') };
    if (drag.kfd && drag.kfd.classList.contains('kff') && L && !locked(L)) { // geser keyframe properti
      const kt = +drag.kfd.dataset.t; drag.mode = 'kfmove'; drag.kt = kt;
      drag.keys = kfFocus(L).flatMap(a => a.k.filter(k => Math.abs(k.t - kt) < 0.0006).map(k => ({ a, k })));
    }
    if (L && L.id === ST.sel && !locked(L) && !drag.kfd) {
      drag.mode = e.target.classList.contains('hdl') ? (e.target.classList.contains('l') ? 'trimL' : 'trimR') : 'move';
      drag.s0 = L.start; drag.d0 = L.dur; drag.tr0 = L.trimIn;
    }
  });
  tl.addEventListener('pointermove', e => {
    if (!tp.has(e.pointerId)) return; tp.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    if (drag.mode === 'zoom') {
      if (tp.size < 2) return; const [a, b] = [...tp.values()];
      ST.pps = clamp(drag.pps0 * (Math.hypot(a.x - b.x, a.y - b.y) / drag.d0), 8, 1500); buildLanes(); return;
    }
    if (drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) < 6 && Math.abs(e.clientY - drag.y0) < 6) return;
    if (!drag.moved) { drag.moved = true; if (drag.mode === 'scrub' && P.playing) P.pause(); }
    const L = drag.L, d = dx / ST.pps;
    if (drag.mode === 'scrub') P.seek(drag.t0 - d);
    else if (drag.mode === 'kfmove') {
      cp('kf' + L.id); const nt = clamp(Math.round((drag.kt + d) * 100) / 100, 0, L.dur);
      drag.keys.forEach(({ a, k }) => { k.t = nt; }); drag.keys.forEach(({ a }) => a.k.sort((p, q) => p.t - q.t));
      drag.kfd.style.left = nt * ST.pps - 5 + 'px'; drag.kfd.dataset.t = nt; draw(); scheduleSave();
    }
    else if (drag.mode === 'move') { cp('mv' + L.id); shiftLayer(L, Math.max(0, snapMove(L, Math.max(0, drag.s0 + d))) - L.start); buildLanes(); P.syncMedia(false); draw(); scheduleSave(); }
    else if (drag.mode === 'trimL') {
      cp('tl' + L.id);
      let s = snapEdge(L, drag.s0 + d), delta = s - drag.s0;
      delta = clamp(delta, isMedia(L) ? -Math.min(drag.s0, drag.tr0) : -drag.s0, drag.d0 - 0.05);
      L.start = drag.s0 + delta; L.dur = drag.d0 - delta; if (isMedia(L)) L.trimIn = drag.tr0 + delta;
      buildLanes(); P.syncMedia(false); draw(); scheduleSave();
    } else if (drag.mode === 'trimR') {
      cp('tr' + L.id);
      let end = snapEdge(L, drag.s0 + drag.d0 + d), nd = Math.max(0.05, end - drag.s0);
      if (isMedia(L) && L.srcDur) nd = Math.min(nd, L.srcDur - L.trimIn);
      L.dur = nd; buildLanes(); draw(); scheduleSave();
    }
  });
  const tlUp = e => {
    tp.delete(e.pointerId);
    if (!drag) return;
    if (drag.mode === 'zoom') { if (tp.size === 0) drag = null; return; }
    if (drag.id !== e.pointerId) return;
    const dd = drag; drag = null;
    if (!dd.moved && e.type === 'pointerup') {
      if (dd.kfd) { P.seek((dd.L ? dd.L.start : 0) + +dd.kfd.dataset.t); return; }
      if (dd.onRuler) { const r = ruler.getBoundingClientRect(), t = P.t + (e.clientX - r.left - r.width / 2) / ST.pps, m = proj.markers.find(k => Math.abs(k.t - t) < 14 / ST.pps); if (m) { markersSheet(); return; } P.seek(t); return; }
      if (dd.L) { if (ST.mm) toggleMulti(dd.L.id); else if (dd.L.id !== ST.sel) select(dd.L.id); } else if (!ST.mm) select(null);
    } else if (dd.moved) { buildLanes(); }
  };
  tl.addEventListener('pointerup', tlUp); tl.addEventListener('pointercancel', tlUp);


  /* ================= grup & pilih banyak ================= */
  const gLayer = () => (ST.grp && proj.layers.find(l => l.id === ST.grp)) || null;
  const inView = L => (L.gid || null) === (ST.grp || null);
  const vw = () => { const G = gLayer(); return G ? G.bw : proj.w; }, vh = () => { const G = gLayer(); return G ? G.bh : proj.h; };
  function descIds(id) { const ids = new Set([id]); let grew = true; while (grew) { grew = false; for (const k of proj.layers) if (k.gid && ids.has(k.gid) && !ids.has(k.id)) { ids.add(k.id); grew = true; } } ids.delete(id); return ids; }
  function view() {
    const G = gLayer(); if (!G) return proj;
    const ids = descIds(G.id);
    return { w: G.bw, h: G.bh, fps: proj.fps, dur: proj.dur, bg: 'transparent', markers: proj.markers, layers: proj.layers.filter(l => ids.has(l.id)) };
  }
  const gname = id => { const g = proj.layers.find(l => l.id === id); return g ? g.name : ''; };
  function renderGM() {
    gbar.hidden = !ST.grp; mbar.hidden = !ST.mm;
    gbar.replaceChildren(); mbar.replaceChildren();
    if (ST.grp) {
      const G = gLayer(), n = proj.layers.filter(l => l.gid === ST.grp).length;
      gbar.append(h('button', { class: 'gb-btn', text: '‹ Keluar grup', onclick: exitGroup }), h('span', { class: 'gb-t', text: (G ? G.name : 'Grup') + ' · ' + n + ' layer' }));
    }
    if (ST.mm) {
      const n = ST.multi.length, mb = (t, fn, cls) => h('button', { class: 'mb-btn ' + (cls || ''), text: t, onclick: fn });
      mbar.append(h('span', { class: 'mb-n', text: n + ' dipilih' }), mb('Semua', selectAll), mb('Grupkan', groupMulti, n && !ST.pre ? '' : 'dis'), mb('Duplikat', dupMulti, n && !ST.pre ? '' : 'dis'), mb('Hapus', delMulti, n && !ST.pre ? 'dis2' : 'dis'), mb('Selesai', () => multiMode(false), 'done'));
    }
    fab.hidden = !!ST.sel || ST.mm || !!ST.pre;
  }
  function multiMode(on, firstId) {
    ST.mm = !!on; ST.multi = on && firstId ? [firstId] : []; ST.kf = null;
    if (on) { ST.sel = null; if (ST.panel) PN.closePanel(); }
    renderBar(); buildLanes(); draw();
  }
  function toggleMulti(id) { const i = ST.multi.indexOf(id); if (i >= 0) ST.multi.splice(i, 1); else ST.multi.push(id); renderGM(); buildLanes(); draw(); }
  function selectAll() { const all = proj.layers.filter(inView).map(l => l.id); ST.multi = ST.multi.length === all.length ? [] : all; if (!ST.mm) { ST.mm = true; ST.sel = null; if (ST.panel) PN.closePanel(); renderBar(); } renderGM(); buildLanes(); draw(); }
  const multiLayers = () => ST.multi.map(id => proj.layers.find(l => l.id === id)).filter(Boolean);
  function groupLayers(ls) {
    ls = ls.filter(l => l.type !== 'audio');
    if (!ls.length) { ML.toast('Pilih layer visual dulu (audio tidak bisa masuk grup)'); return null; }
    cp();
    const st = Math.min(...ls.map(l => l.start)), en = Math.max(...ls.map(l => l.start + l.dur));
    const G = ML.makeLayer({ w: vw(), h: vh() }, 'group', { name: 'Grup', start: st, dur: Math.max(0.05, en - st), bw: vw(), bh: vh() });
    G.gid = ST.grp || null;
    const top = Math.max(...ls.map(l => proj.layers.indexOf(l)));
    proj.layers.splice(top + 1, 0, G);
    ls.forEach(l => { l.gid = G.id; });
    return G;
  }
  function groupMulti() {
    if (ST.pre) return askUnlock();
    const all = multiLayers(), free = all.filter(l => !l.locked);
    if (all.length && !free.length) { ML.toast('Layer terkunci tidak bisa digabung'); return; }
    const G = groupLayers(free); if (!G) return;
    if (free.length < all.length) setTimeout(() => ML.toast((all.length - free.length) + ' layer terkunci tidak ikut digabung', 3000), 1800);
    ST.mm = false; ST.multi = []; ST.sel = G.id; renderBar(); changed(true); ML.toast('Grup dibuat. Buka lewat tombol “Buka” atau menu layer.');
  }
  function groupSel() { const L = sel(); if (!L || !guard(L)) return; const G = groupLayers([L]); if (!G) return; ST.sel = G.id; renderBar(); changed(true); }
  function openGroup(id) {
    if (ST.pre) return askUnlock();
    const G = proj.layers.find(l => l.id === (id || ST.sel)); if (!G || G.type !== 'group') return;
    ST.grp = G.id; ST.sel = null; ST.mm = false; ST.multi = []; if (ST.panel) PN.closePanel();
    P.seek(clamp(P.t, G.start, G.start + G.dur - 0.001));
    renderBar(); layoutPv(); buildLanes(); draw();
  }
  function exitGroup() {
    const G = gLayer(); if (!G) return;
    ST.grp = G.gid || null; ST.sel = G.id; ST.mm = false; ST.multi = []; renderBar(); layoutPv(); buildLanes(); draw();
  }
  const evA = (a, t) => ML.evalAnim(a, t);
  function ungroupSel() {
    const G = sel(); if (!G || G.type !== 'group' || !guard(G)) return;
    const kids = proj.layers.filter(l => l.gid === G.id); cp();
    const stat = G.p.x.k.length + G.p.y.k.length + G.p.sx.k.length + G.p.sy.k.length + G.p.rot.k.length + G.p.op.k.length === 0;
    const neutral = stat && Math.abs(G.p.x.v - G.bw / 2) < 1e-6 && Math.abs(G.p.y.v - G.bh / 2) < 1e-6 && Math.abs(G.p.sx.v - 100) < 1e-6 && Math.abs(G.p.sy.v - 100) < 1e-6 && Math.abs(G.p.rot.v) < 1e-6 && Math.abs(G.p.op.v - 100) < 1e-6;
    const gx = (G.gid ? proj.layers.find(l => l.id === G.gid) : null), pw = gx ? gx.bw : proj.w, ph = gx ? gx.bh : proj.h;
    detachFrom(new Set([G.id]));
    const linked = new Set(kids.filter(c => c.plocal && kids.some(k => k.id === c.parent)).map(c => c.id)); // anak ber-induk di dalam grup: cukup induknya yang ditransform
    for (const c of kids) {
      if (!neutral && linked.has(c.id)) {
        const gop = G.p.op; if (gop.k.length || Math.abs(gop.v - 100) > 1e-6) { const f = evA(gop, 0) / 100; c.p.op.v *= f; c.p.op.k.forEach(q => { q.v *= f; }); }
      } else if (!neutral) {
        // terapkan transform grup ke tiap anak (disampel): posisi dihitung dari tengah scene grup
        const ts = new Set([0, c.dur]);
        const addK = (a, off) => (a.k || []).forEach(q => { const t = q.t + off; if (t > 0 && t < c.dur) ts.add(+t.toFixed(6)); });
        ['x', 'y', 'sx', 'sy', 'rot', 'op'].forEach(k => { addK(c.p[k], 0); addK(G.p[k], G.start - c.start); });
        const base = [...ts].sort((a, b) => a - b), all = new Set(base);
        if (!stat || ['x', 'y', 'sx', 'sy', 'rot', 'op'].some(k => c.p[k].k.length)) base.forEach((t, i) => { if (i + 1 < base.length) for (const f of [.25, .5, .75]) all.add(+(t + (base[i + 1] - t) * f).toFixed(6)); });
        const arr = [...all].sort((a, b) => a - b), out = { x: [], y: [], sx: [], sy: [], rot: [], op: [] };
        arr.forEach(t => {
          const gl = t + c.start - G.start, gsx = evA(G.p.sx, gl) / 100, gsy = evA(G.p.sy, gl) / 100, gr = evA(G.p.rot, gl) * Math.PI / 180;
          const dx = (evA(c.p.x, t) - G.bw / 2) * gsx, dy = (evA(c.p.y, t) - G.bh / 2) * gsy;
          out.x.push(evA(G.p.x, gl) + dx * Math.cos(gr) - dy * Math.sin(gr)); out.y.push(evA(G.p.y, gl) + dx * Math.sin(gr) + dy * Math.cos(gr));
          out.sx.push(evA(c.p.sx, t) * gsx); out.sy.push(evA(c.p.sy, t) * gsy); out.rot.push(evA(c.p.rot, t) + gr * 180 / Math.PI); out.op.push(evA(c.p.op, t) * evA(G.p.op, gl) / 100);
        });
        const LIN = [0, 0, 1, 1];
        for (const k in out) { const vs = out[k]; c.p[k] = (Math.max(...vs) - Math.min(...vs) < 1e-6) ? { v: vs[0], k: [] } : { v: vs[0], k: arr.map((t, i) => ({ t, v: vs[i], e: i + 1 < arr.length ? LIN : null })) }; }
        if (pw !== G.bw || ph !== G.bh) { /* ukuran kanvas induk berbeda: posisi sudah dalam koordinat induk lewat G.p */ }
      }
      if (G.fx.length) G.fx.forEach(e => { const cl = ML.clone(e); cl.id = ML.uid(); const sh = G.start - c.start; Object.values(cl.p || {}).forEach(a => (a.k || []).forEach(q => { q.t += sh; })); c.fx.push(cl); });
      if (G.blend && G.blend !== 'normal' && (!c.blend || c.blend === 'normal')) c.blend = G.blend;
      c.gid = G.gid || null;
    }
    proj.layers.splice(proj.layers.indexOf(G), 1); ST.sel = kids.length ? kids[kids.length - 1].id : null;
    renderBar(); changed(true);
    ML.toast(neutral ? 'Grup dibubarkan' : 'Grup dibubarkan. Posisi/skala/rotasi/opacity & efek grup diterapkan ke tiap layer.', 3500);
  }
  function dupTree(L, newGid, map) {
    const top = !map; map = map || new Map();
    const C = ML.duplicateLayer(proj, L); if (newGid !== undefined) C.gid = newGid; map.set(L.id, C.id);
    if (L.type === 'group') proj.layers.filter(k => k.gid === L.id && k !== C).forEach(k => dupTree(k, C.id, map));
    if (top) relink(map);
    return C;
  }
  function relink(map) { map.forEach(nid => { const c = proj.layers.find(l => l.id === nid); if (c && c.parent && map.has(c.parent)) c.parent = map.get(c.parent); }); }
  function dupMulti() {
    if (ST.pre) return askUnlock();
    const ls = multiLayers(); if (!ls.length) return; cp();
    const map = new Map(), made = ls.map(l => dupTree(l, undefined, map).id); relink(map); ST.multi = made; renderBar(); changed(true);
  }
  function delMulti() {
    if (ST.pre) return askUnlock();
    const ls = multiLayers().filter(l => !l.locked); if (!ls.length) { ML.toast('Pilih layer yang tidak terkunci'); return; }
    cp(); const rm = new Set(); ls.forEach(l => { rm.add(l.id); descIds(l.id).forEach(i => rm.add(i)); });
    rm.forEach(id => { const e = ML.media.els.get(id); if (e) e.pause(); });
    detachFrom(rm); proj.layers = proj.layers.filter(l => !rm.has(l.id)); ST.multi = []; ST.mm = false; ST.sel = null;
    renderBar(); P.t = clamp(P.t, 0, P.dur()); changed(true);
  }

  /* ================= seleksi / toolbar ================= */
  function select(id) {
    if (ST.mm) { if (id) toggleMulti(id); return; }
    ST.sel = id; ST.kf = null; buildLanes();
    if (ST.panel) { if (!id) PN.closePanel(); else { PN.renderTop(); PN.rebuild(); } }
    renderBar(); draw();
  }
  function renderBar() { if (ML.addPanel) ML.addPanel.close(); PN.renderTop(); PN.renderTools(); renderGM(); layoutPv(); }
  function toggleLock() { if (ST.pre) return askUnlock(); const L = sel(); if (!L) return; cp(); L.locked = !L.locked; if (L.locked && ST.panel) PN.closePanel(); buildLanes(); renderBar(); draw(); scheduleSave(); }
  function toggleHide() { const L = sel(); if (!L || !guard(L)) return; cp(); L.hidden = !L.hidden; P.syncMedia(false); buildLanes(); renderBar(); draw(); scheduleSave(); }
  function toggleMute() { const L = sel(); if (!L || !guard(L)) return; cp(); L.muted = !L.muted; ML.audio.setVolume(ML.media.el(L), L); renderBar(); scheduleSave(); }
  function trimStart() {
    const L = sel(); if (!L || !guard(L)) return; const d = P.t - L.start;
    if (d < 0.02 || L.dur - d < 0.05) { ML.toast('Geser playhead ke dalam layer untuk memangkas'); return; }
    cp(); L.start = P.t; L.dur -= d; if (isMedia(L)) L.trimIn += d; P.syncMedia(false); changed(true);
  }
  function trimEnd() {
    const L = sel(); if (!L || !guard(L)) return; const d = P.t - L.start;
    if (d < 0.05 || L.dur - d < 0.02) { ML.toast('Geser playhead ke dalam layer untuk memangkas'); return; }
    cp(); L.dur = d; P.syncMedia(false); changed(true);
  }
  function splitSel() {
    const L = sel(); if (!L || !guard(L)) return;
    if (P.t - L.start < 0.02 || L.start + L.dur - P.t < 0.02) { ML.toast('Geser playhead ke dalam layer untuk memotong'); return; }
    if (proj.layers.some(l => l.parent === L.id && l.plocal)) { ML.toast('Layer ini jadi induk layer lain, tidak bisa dipotong (gerakan anaknya akan putus)', 3500); return; }
    cp(); const B = ML.splitLayer(proj, L, P.t); if (B && L.type === 'group') splitKids(L, B, P.t); P.syncMedia(false); changed(true); ML.toast('Layer dipotong');
  }
  const zoneOf = (L, t) => t < L.start - 0.002 ? 'before' : t > L.start + L.dur + 0.002 ? 'after' : 'inside';
  /* geser layer beserta isi grupnya (anak grup memakai waktu timeline utama) */
  function shiftLayer(L, d) {
    if (!d) return; L.start += d;
    if (L.type === 'group') { const ids = descIds(L.id); proj.layers.forEach(k => { if (ids.has(k.id)) k.start += d; }); }
  }
  function moveToHead() {
    const L = sel(); if (!L || !guard(L)) return; const z = zoneOf(L, P.t); if (z === 'inside') return;
    cp(); shiftLayer(L, z === 'before' ? P.t - L.start : P.t - (L.start + L.dur)); P.syncMedia(false); changed(true); renderBar();
  }
  function extendToHead() {
    const L = sel(); if (!L || !guard(L)) return; const z = zoneOf(L, P.t); if (z === 'inside') return;
    if (z === 'after') {
      let nd = P.t - L.start; if (isMedia(L) && L.srcDur) nd = Math.min(nd, L.srcDur - L.trimIn);
      if (nd <= L.dur + 0.002) { ML.toast('Media sudah sampai ujung, tidak bisa dipanjangkan lagi'); return; }
      cp(); L.dur = nd;
    } else {
      let d = L.start - P.t; if (isMedia(L)) d = Math.min(d, L.trimIn || 0);
      if (d <= 0.002) { ML.toast('Media sudah dari awal, tidak bisa dipanjangkan ke kiri'); return; }
      cp(); L.start -= d; L.dur += d; if (isMedia(L)) L.trimIn -= d;
      const keep = a => a.k.forEach(k => { k.t += d; }); // keyframe tetap di waktu yang sama pada timeline
      Object.values(L.p).forEach(keep); L.fx.forEach(e => Object.values(e.p).forEach(keep));
    }
    P.syncMedia(false); changed(true); renderBar();
  }
  /* potong grup: isinya ikut dibagi, bagian sesudah titik potong pindah ke grup baru */
  function splitKids(A, B, t) {
    proj.layers.filter(k => k.gid === A.id).forEach(k => {
      if (k.start >= t - 0.02) k.gid = B.id;
      else if (k.start + k.dur > t + 0.02) { const K = ML.splitLayer(proj, k, t); if (!K) return; K.gid = B.id; if (k.type === 'group') splitKids(k, K, t); }
    });
  }
  function dupSel() { if (ST.pre) return askUnlock(); const L = sel(); if (!L) return; cp(); const C = dupTree(L); select(C.id); scheduleSave(); }
  function moveSel(d) {
    const L = sel(); if (!L || !guard(L)) return; const i = proj.layers.indexOf(L), j = i + d;
    if (j < 0 || j >= proj.layers.length) return; cp(); proj.layers.splice(i, 1); proj.layers.splice(j, 0, L); changed(true);
  }
  async function delSel() {
    const L = sel(); if (!L || !guard(L)) return;
    cp(); const e = ML.media.els.get(L.id); if (e) e.pause();
    const dead = descIds(L.id); dead.add(L.id); detachFrom(dead); proj.layers = proj.layers.filter(l => !dead.has(l.id)); ST.sel = null; PN.closePanel(); renderBar(); P.t = clamp(P.t, 0, P.dur()); changed(true);
  }

  /* ================= transport ================= */
  /* tombol play ditahan lalu digeser: ke atas-kiri = ulangi terus, ke atas-kanan = sekali. Lepas di tengah = batal. */
  P.loop = ML.lsGet('ml.loop') === '1'; bPlay.classList.toggle('loop', P.loop);
  { let lpT = 0, start = null, wheel = null, pick = null;
    const setLoop = v => { P.loop = v; ML.lsSet('ml.loop', v ? '1' : '0'); bPlay.classList.toggle('loop', v); ML.toast(v ? 'Putar: ulangi terus' : 'Putar: sekali', 1600); };
    const open = () => {
      if (wheel) return; clearTimeout(lpT); lpT = 0;
      const r = bPlay.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top;
      const chip = (v, icon, label, dx) => h('div', { class: 'pw-chip' + (P.loop === v ? ' cur' : ''), style: { left: clamp(cx + dx, 50, innerWidth - 50) + 'px', top: Math.max(8, cy - 82) + 'px' } }, h('i', { text: icon }), h('span', { text: label }));
      wheel = h('div', { class: 'pwheel' }, chip(true, '↻', 'Ulang-ulang', -70), chip(false, '→|', 'Sekali', 70));
      ML.$('#overlays').append(wheel);
      try { navigator.vibrate && navigator.vibrate(12); } catch (e) { /* abaikan */ }
    };
    const aim = e => {
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      pick = dy < -22 && Math.abs(dx) > 10 ? dx < 0 : null; // true = ulangi, false = sekali
      if (wheel) [...wheel.children].forEach((c, i) => c.classList.toggle('on', pick !== null && pick === (i === 0)));
    };
    const end = apply => {
      clearTimeout(lpT); lpT = 0; start = null;
      if (wheel) { wheel.remove(); wheel = null; if (apply && pick !== null) setLoop(pick); else if (apply) ML.toast('Tahan lalu geser ke kiri-atas atau kanan-atas', 1800); }
      pick = null;
    };
    bPlay.addEventListener('pointerdown', e => {
      end(false); start = { x: e.clientX, y: e.clientY };
      try { bPlay.setPointerCapture(e.pointerId); } catch (x) { /* abaikan */ }
      lpT = setTimeout(open, 350);
    });
    bPlay.addEventListener('pointermove', e => { if (!start) return; if (!wheel && e.clientY - start.y < -18) open(); aim(e); });
    bPlay.addEventListener('pointerup', e => {
      if (!start) return;
      aim(e); const tap = !wheel && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 24;
      end(true); if (tap) togglePlay();
    });
    bPlay.addEventListener('pointercancel', () => end(false));
    bPlay.addEventListener('contextmenu', e => e.preventDefault()); }
  function togglePlay() { if (P.playing) P.pause(); else if (!P.dur()) ML.toast('Tambahkan layer dulu'); else P.play(); }
  P.onstate = on => { bPlay.innerHTML = I(on ? 'pause' : 'play'); };
  P.onframe = t => { draw(t); flagUpd(); };
  function gotoMarker(dir) {
    const t = P.t, e = 0.5 / proj.fps, d = P.dur(), ms = proj.markers.map(m => m.t);
    P.seek(dir < 0 ? (ms.filter(m => m < t - e).pop() ?? 0) : (ms.find(m => m > t + e) ?? d));
  }
  function gotoKey(dir) {
    const L = sel(); if (!L) { ML.toast('Pilih layer dulu'); return; }
    const ts = new Set(), add = a => a && a.k && a.k.forEach(q => ts.add(+(L.start + q.t).toFixed(4)));
    for (const k in L.p) add(L.p[k]); (L.fx || []).forEach(e => { for (const k in e.p) add(e.p[k]); });
    const a = [...ts].sort((x, y) => x - y), t = P.t, e = 0.5 / proj.fps, n = dir < 0 ? a.filter(x => x < t - e).pop() : a.find(x => x > t + e);
    if (n === undefined) { ML.toast('Tidak ada keyframe lagi'); return; } P.seek(n);
  }
  function addMarker() {
    const t = P.t, i = proj.markers.findIndex(m => Math.abs(m.t - t) < 1 / proj.fps); cp();
    if (i >= 0) { proj.markers.splice(i, 1); ML.toast('Penanda dihapus'); }
    else { proj.markers.push({ id: ML.uid(), t, name: 'Penanda ' + (proj.markers.length + 1) }); proj.markers.sort((a, b) => a.t - b.t); ML.toast('Penanda ditambahkan'); }
    changed(true); flagUpd();
  }
  function markersSheet() {
    ML.sheet('Penanda', (body, close) => {
      const draw1 = () => {
        body.replaceChildren(...(proj.markers.length ? proj.markers.map(m => h('div', { class: 'mrow' },
          h('button', { class: 'row-btn', html: I('flag') + '<b>' + m.name.replace(/</g, '&lt;') + '</b><small>' + ML.fmt(m.t, proj.fps) + '</small>', onclick: () => { P.seek(m.t); close(); } }),
          h('button', { class: 'icon-btn dark', html: I('text'), onclick: async () => { const n = await ML.dialog({ title: 'Nama penanda', input: true, value: m.name, ok: 'Simpan' }); if (n) { cp(); m.name = n; scheduleSave(); draw1(); } } }),
          h('button', { class: 'icon-btn dark', html: I('trash'), onclick: () => { cp(); proj.markers.splice(proj.markers.indexOf(m), 1); changed(true); flagUpd(); draw1(); } })))
          : [h('p', { class: 'empty', text: 'Belum ada penanda. Ketuk ikon bendera di bar kontrol untuk menambah di posisi playhead.' })]));
      };
      draw1();
    });
  }

  /* ================= tambah layer ================= */
  /* ================= panel tambah layer ================= */
  const addApi = {
    root: edEl, tl, proj, desk: () => ST.desk,
    freehand: () => openDraw('freehand'), vector: () => openDraw('vector'),
    addText, addShape: addShapeDef, addAmShape, addK3, addAdjust, addPhoto3d, addCombo, sampleSheet, emptyGroup, insertProject, addItems,
    addGlb: () => addGlb(), addMap: () => addGlb(true), backdrop: () => addShape('rect', true), record: () => ML.recorder(addRecorded), goHome: () => exit()
  };
  function addSheet() {
    if (ST.pre) return askUnlock();
    if (ST.mm) multiMode(false);
    P.pause();
    ML.addPanel.open(addApi);
  }
  const nextName = base => { let n = 1; while (proj.layers.some(l => l.name === base + ' ' + n)) n++; return base + ' ' + n; };
  /** bentuk dari panel: bawaan (bisa diatur sudutnya) atau path -100..100 */
  function addShapeDef(def) {
    const L = ML.makeLayer(proj, 'shape', { name: nextName('Bentuk'), start: P.t });
    L.shape.kind = def.kind || 'path';
    if (!def.kind) L.shape.path = { d: def.d, bw: 100, bh: 100 };
    if (def.radius) L.shape.radius = Math.round(L.bw * def.radius);
    pushLayer(L);
  }
  function addAmShape(d) {
    const L = ML.makeLayer(proj, 'shape', { name: nextName(d.name), start: P.t });
    const p = {}; d.params.forEach(q => { p[q.id] = q.pt ? { x: q.def.x, y: q.def.y } : q.def; });
    L.shape.am = { id: d.key, p }; pushLayer(L);
  }
  function emptyGroup() {
    const G = ML.makeLayer({ w: vw(), h: vh() }, 'group', { name: nextName('Grup'), start: P.t, bw: vw(), bh: vh() });
    pushLayer(G); ML.toast('Grup kosong dibuat. Tekan “Buka” untuk mengisinya.', 2600);
  }
  /** item dari galeri / pustaka lagu / file -> layer */
  async function addItems(list, type, o = {}) {
    let n = 0;
    for (const item of list) {
      try {
        ML.toast(list.length > 1 ? 'Menambahkan ' + (n + 1) + '/' + list.length + '…' : 'Menambahkan ' + item.name, 1500);
        const f = await item.file(), it = await ML.media.importFile(proj, f, type === 'audio' ? 'audio' : item.kind);
        if (!document.body.contains(cv)) return;
        const L = ML.makeLayer(proj, it.kind, { name: (ML.rename ? ML.rename.stem(f.name) : f.name.replace(/\.[^.]+$/, '')), mediaId: it.id, start: P.t, dur: it.kind === 'image' ? (o.dur || +(ML.lsGet('ml.defdur') || 5)) : Math.max(0.1, it.dur), srcDur: it.dur });
        if (it.kind !== 'audio') [L.bw, L.bh] = ML.fitBox(it.w, it.h, { w: vw(), h: vh() });
        pushLayer(L); n++;
        if (item.key && item.key[0] !== 'w') { try { const r = JSON.parse(ML.lsGet('ml.recentmedia') || '[]'); ML.lsSet('ml.recentmedia', JSON.stringify([item.key, ...r.filter(k => k !== item.key)].slice(0, 30))); } catch (e) { /* abaikan */ } }
      } catch (e) { ML.toast(e.message || 'Gagal menambahkan media', 3500); }
    }
  }
  /** sisipkan isi proyek lain sebagai grup (Elemen / Template) */
  async function insertProject(pid) {
    try {
      const src = await ML.db.getProject(pid); if (!src || !src.layers.length) { ML.toast('Proyek itu masih kosong'); return; }
      ML.toast('Menyisipkan “' + src.name + '”…', 2000);
      const recs = await ML.db.mediaOf(pid), ids = new Map();
      src.layers.forEach(l => ids.set(l.id, ML.uid())); recs.forEach(m => ids.set(m.id, ML.uid()));
      let json = JSON.stringify(src.layers); ids.forEach((v, k) => { json = json.split('"' + k + '"').join('"' + v + '"'); });
      const layers = JSON.parse(json);
      for (const m of recs) { const rec = Object.assign({}, m, { id: ids.get(m.id), pid: proj.id }); delete rec.key; await ML.db.putMedia(rec); await ML.media.addRecord(rec); }
      if (!document.body.contains(cv)) return;
      const len = Math.max(0.05, ML.duration(src)), t0 = P.t, W = vw(), H = vh();
      cp();
      const G = ML.makeLayer({ w: W, h: H }, 'group', { name: src.name, start: t0, dur: len, bw: src.w, bh: src.h });
      G.gid = ST.grp || null; G.p.sx = ML.A(+(Math.min(W / src.w, H / src.h) * 100).toFixed(3)); G.p.sy = ML.A(G.p.sx.v);
      for (const l of layers) {
        l.start += t0; ML.ensureLayer(l);
        if (!l.gid) l.gid = l.type === 'audio' ? (ST.grp || null) : G.id; // audio tidak bisa di dalam grup
        proj.layers.push(l);
      }
      proj.layers.push(G); ST.sel = G.id; ST.kf = null;
      renderBar(); changed(true); ML.toast('“' + src.name + '” disisipkan sebagai grup');
    } catch (e) { ML.toast('Gagal menyisipkan: ' + e.message, 3500); }
  }

  /* ================= gambar freehand / vektor ================= */
  function openDraw(kind, edit) {
    if (ST.pre) return askUnlock();
    P.pause(); if (ST.panel) PN.closePanel(); if (ST.mm) multiMode(false); if (ST.sel) select(null);
    const D = { root: edEl, top, pv, box, cv, vw, vh, addDrawing, addVector: v => edit ? applyVector(edit.L, v) : addVector(v), onClose: () => { if (edit) { select(edit.L.id); } } };
    if (kind === 'freehand') ML.draw.freehand(D); else ML.draw.vector(D, edit);
  }
  async function addDrawing(r) {
    try {
      const name = nextName('Gambar'), f = new File([r.blob], name + '.png', { type: 'image/png' }), it = await ML.media.importFile(proj, f, 'image');
      const L = ML.makeLayer(proj, 'image', { name, mediaId: it.id, start: P.t, srcDur: it.dur });
      L.bw = r.w; L.bh = r.h; L.p.x = ML.A(r.x); L.p.y = ML.A(r.y);
      cp(); if (ST.grp) L.gid = ST.grp; proj.layers.push(L); ST.sel = L.id; ST.kf = null; renderBar(); changed(true);
    } catch (e) { ML.toast('Gambar gagal disimpan: ' + e.message, 3500); }
  }
  function applyShape(s, v, r) {
    s.kind = 'path'; s.path = { d: r.d, bw: 100, bh: 100 }; s.vec = { pts: r.pts, closed: r.closed }; delete s.am; delete s.amA;
    s.noFill = !v.filled; s.strokeW = v.width;
    if (v.filled) s.fill = v.color;
    if (v.width && !v.filled) s.strokeColor = v.color;
  }
  function addVector(v) {
    const r = ML.draw.toShape(v.pts, v.closed, Math.max(2, v.width));
    const L = ML.makeLayer(proj, 'shape', { name: nextName('Vektor'), start: P.t });
    applyShape(L.shape, v, r); L.shape.strokeColor = v.color; if (!v.filled) L.shape.fill = v.color;
    L.bw = r.w; L.bh = r.h; L.p.x = ML.A(r.cx); L.p.y = ML.A(r.cy);
    cp(); if (ST.grp) L.gid = ST.grp; proj.layers.push(L); ST.sel = L.id; ST.kf = null; renderBar(); changed(true);
  }
  /** matriks layer pada playhead: titik lokal (px, berpusat) -> komposisi */
  function layerMat(L) {
    const q = ML.geom(L, clamp(P.t, L.start, L.start + L.dur - 0.001)), c = Math.cos(q.rot), n = Math.sin(q.rot), kx = Math.tan(q.skx || 0), ky = Math.tan(q.sky || 0), m = midPt(q);
    return { a: (c - n * ky) * q.sx, b: (n + c * ky) * q.sx, c: (c * kx - n) * q.sy, d: (n * kx + c) * q.sy, e: m.x, f: m.y };
  }
  function editPoints() {
    const L = sel(); if (!L || !guard(L) || !L.shape || !L.shape.vec) return;
    ML.sizeAt(L, P.t);
    const M = layerMat(L), hw = L.bw / 200, hh = L.bh / 200, s = L.shape;
    const at = (x, y) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f], dir = (x, y) => [M.a * x + M.c * y, M.b * x + M.d * y];
    const pts = s.vec.pts.map(p => { const [x, y] = at(p.x * hw, p.y * hh), [ix, iy] = dir(p.ix * hw, p.iy * hh), [ox, oy] = dir(p.ox * hw, p.oy * hh); return { x, y, ix, iy, ox, oy }; });
    openDraw('vector', { L, M, pts, closed: s.vec.closed, filled: !s.noFill, width: s.strokeW || 0, color: s.noFill ? s.strokeColor : s.fill });
  }
  function applyVector(L, v) {
    const M = layerMat(L), det = M.a * M.d - M.b * M.c;
    if (Math.abs(det) < 1e-9) { ML.toast('Skala layer nol, titik tidak bisa disimpan'); return; }
    const inv = (x, y) => [(M.d * x - M.c * y) / det, (-M.b * x + M.a * y) / det];
    const local = v.pts.map(p => { const [x, y] = inv(p.x - M.e, p.y - M.f), [ix, iy] = inv(p.ix, p.iy), [ox, oy] = inv(p.ox, p.oy); return { x, y, ix, iy, ox, oy }; });
    const r = ML.draw.toShape(local, v.closed, Math.max(2, v.width));
    cp(); const s = L.shape, keepStroke = s.strokeColor;
    applyShape(s, v, r); if (v.filled) s.strokeColor = keepStroke;
    L.bw = r.w; L.bh = r.h; delete L.p.sw; delete L.p.sh;
    const dx = M.a * r.cx + M.c * r.cy, dy = M.b * r.cx + M.d * r.cy; // pusat kotak baru berpindah: posisi (dan semua keyframe-nya) ikut digeser
    for (const [k, off] of [['x', dx], ['y', dy]]) { const a = L.p[k]; a.v += off; a.k.forEach(q => { q.v += off; }); }
    renderBar(); changed(true);
  }

  /** Foto 3D (experimental): foto datar dijadikan relief 3D + kamera 3D bebas */
  async function addPhoto3d() {
    const files = await ML.pickFiles('image/*', false); const f = files && files[0]; if (!f) return;
    try {
      ML.toast('Mengimpor ' + f.name, 1500);
      const it = await ML.media.importFile(proj, f, 'image'); if (it.kind !== 'image') throw new Error('Pilih file foto');
      const L = ML.makeLayer(proj, 'image', { name: f.name.replace(/\.[^.]+$/, '') + ' (3D)', mediaId: it.id, start: P.t, dur: 5 });
      L.bw = proj.w; L.bh = proj.h; L.ph3 = { mode: 1 }; ML.ensureLayer(L);
      L.p.cam_z = ML.A(+ML.ph3FitZ(it.w / it.h, proj.w / proj.h, 50).toFixed(2));
      pushLayer(L);
      ML.toast('Foto 3D ditambahkan. Atur posisi foto & kamera di Move & Transform → 3D / Z (geser X, Y, Z, sudut kamera; ◆ untuk keyframe)', 4200);
    } catch (e) { ML.toast('Gagal impor foto 3D: ' + e.message, 3500); }
  }
  async function addGlb(isMap, isSet) {
    const r = await ML.pickFiles('', true); if (!r || !r.length) return; const f = r.find(x => /\.(glb|gltf|fbx|usdz)$/i.test(x.name)) || r[0];
    try {
      const buf = await ML.modelToGlb(f, r); ML.glbParse(buf); const S = Math.round(Math.min(proj.w, proj.h) * 0.6);
      const L = ML.makeLayer(proj, 'shape', { name: (isSet ? 'Set ' : '') + f.name.replace(/\.(glb|gltf)$/i, ''), start: isMap ? 0 : Math.max(0, P.t), dur: isMap ? Math.max(P.dur(), 5) : 5, bw: isMap ? proj.w : S, bh: isMap ? proj.h : S });
      L.glb = { name: f.name, b64: ML.glbB64(buf), map: !!isMap }; L.shape.noFill = true; L.shape.strokeW = 0; ML.ensureLayer(L);
      pushLayer(L); if (isMap) { proj.layers.splice(proj.layers.indexOf(L), 1); proj.layers.unshift(L); renderBar(); changed(true); }
      ML.toast(isSet ? 'Set map + model 3D ditambahkan (1 file, satu adegan, satu kamera). Atur kamera di Move & Transform → 3D / Z; tampil/sembunyi bagian ada di menu 3D' : isMap ? 'Map 3D ditambahkan di paling bawah. Atur kamera di Move & Transform → 3D / Z' : 'Model 3D ditambahkan. Atur rotasi & cahaya di Move & Transform → 3D / Z', 3200);
    } catch (e) { ML.toast('Gagal membuka .glb: ' + e.message, 3500); }
  }
  /** Model + Map 3D (experimental): pilih mode impor */
  function addCombo() {
    ML.sheet('Model + Map 3D (experimental)', (body, close) => body.append(
      h('p', { class: 'dlg-text', text: 'Pilih cara impor:' }),
      h('button', { class: 'row-btn', html: I('layers') + '<span>Set map + model 3D (test)</span>', onclick: () => { close(); addSet(); } }),
      h('p', { class: 'dlg-text', text: '1 file saja: map dan model sudah jadi satu di dalam file (.glb / .gltf). Dirender sebagai satu adegan.' }),
      h('button', { class: 'row-btn', html: I('film') + '<span>Map & model 3D pisah (beta)</span>', onclick: () => { close(); addSplit(); } }),
      h('p', { class: 'dlg-text', text: '2 file: satu file map dan satu file model terpisah. Model bisa digeser, diputar, diskala, dan diganti di dalam map.' })));
  }
  /** Mode 1: Set map + model (test) — 1 file, jadi satu adegan layar penuh */
  function addSet() { addGlb(true, true); }
  /** Mode 2: Map & model pisah (beta) — 2 file; model ditaruh di dalam adegan map (satu kamera, satu depth buffer) */
  function addSplit() {
    const pk = async () => { const r = await ML.pickFiles('', true); if (!r || !r.length) return null; const f = r.find(x => /\.(glb|gltf|fbx|usdz)$/i.test(x.name)) || r[0], buf = await ML.modelToGlb(f, r); ML.glbParse(buf); return { f, buf }; };
    const strip = n => n.replace(/\.(glb|gltf|fbx|usdz)$/i, '');
    let A = null, B = null;
    ML.sheet('Map & model 3D pisah (beta)', (body, close) => {
      const info = h('p', { class: 'dlg-text' }), go = h('button', { class: 'btn primary wide', text: 'Tambahkan ke proyek' });
      const draw = () => { info.textContent = 'Map: ' + (A ? A.f.name : 'belum dipilih') + '\nModel: ' + (B ? B.f.name : 'belum dipilih'); info.style.whiteSpace = 'pre-line'; go.disabled = !(A && B); go.style.opacity = A && B ? '1' : '.4'; };
      const pick = which => async () => {
        try { const x = await pk(); if (!x) return; if (which === 'a') A = x; else B = x; draw(); } catch (e) { ML.toast('Gagal membuka file: ' + e.message, 3500); }
      };
      go.onclick = () => {
        if (!A || !B) return;
        try {
          const L = ML.makeLayer(proj, 'shape', { name: strip(A.f.name) + ' + ' + strip(B.f.name), start: 0, dur: Math.max(P.dur(), 5), bw: proj.w, bh: proj.h });
          L.glb = { name: A.f.name, b64: ML.glbB64(A.buf), map: true, mod: { name: B.f.name, b64: ML.glbB64(B.buf), opt: {} } }; L.shape.noFill = true; L.shape.strokeW = 0; ML.ensureLayer(L); ML.glbFloor(L);
          close(); pushLayer(L); proj.layers.splice(proj.layers.indexOf(L), 1); proj.layers.unshift(L); renderBar(); changed(true);
          ML.toast('Map & model 3D ditambahkan. Atur posisi model di Move & Transform → 3D / Z', 4000);
        } catch (e) { ML.toast('Gagal: ' + e.message, 3500); }
      };
      body.append(info, h('button', { class: 'row-btn', html: I('film') + '<span>Pilih file MAP</span>', onclick: pick('a') }), h('button', { class: 'row-btn', html: I('layers') + '<span>Pilih file MODEL</span>', onclick: pick('b') }), go);
      draw();
    });
  }
  function addK3(kind) {
    const L = ML.makeLayer(proj, 'shape', { name: kind === 'null' ? 'Null' : 'Kamera', start: 0, dur: Math.max(P.dur(), 5), bw: 120, bh: 120 });
    L.k3 = kind; L.shape.noFill = true; L.shape.strokeW = 0; if (kind === 'camera') L.p.zoom = ML.A(100);
    pushLayer(L); ML.toast(kind === 'null' ? 'Null object dibuat. Sambungkan layer lain lewat Move & Transform → 3D' : 'Kamera dibuat. Aktifkan mode 3D di layer lain agar ikut kamera');
  }
  function pushLayer(L) { cp(); if (ST.grp) { L.gid = ST.grp; if (!L.p.x.k.length && Math.abs(L.p.x.v - proj.w / 2) < 1e-6) L.p.x.v = vw() / 2; if (!L.p.y.k.length && Math.abs(L.p.y.v - proj.h / 2) < 1e-6) L.p.y.v = vh() / 2; } proj.layers.push(L); ST.sel = L.id; ST.kf = null; renderBar(); changed(true); }
  /** media contoh (mode AM): foto dari folder am/samplemedia */
  const SAMPLES = ['alps1', 'balloons1', 'cat2', 'city2', 'coffee1', 'jam1', 'kitten1', 'lake1', 'path1', 'road1', 'shore2', 'tulips1'];
  function sampleSheet() {
    ML.sheet('Media contoh AM', (body, close) => body.append(h('div', { class: 'add-grid' }, SAMPLES.map(n => h('button', { class: 'add-btn', style: 'background:url(am/samplemedia_thumbs/' + n + '.webp) center/cover;min-height:84px', title: n, onclick: async () => {
      close();
      try {
        const r = await fetch('am/samplemedia/' + n + '.webp'); if (!r.ok) throw new Error('Folder am/ tidak ada (versi ML murni)');
        const f = new File([await r.blob()], n + '.webp', { type: 'image/webp' }), it = await ML.media.importFile(proj, f, 'image');
        const L = ML.makeLayer(proj, 'image', { name: n, mediaId: it.id, start: P.t, dur: 5, srcDur: it.dur });
        [L.bw, L.bh] = ML.fitBox(it.w, it.h, proj); pushLayer(L);
      } catch (e) { ML.toast(e.message, 3500); }
    } })))));
  }
  async function addRecorded(f) {
    try {
      const it = await ML.media.importFile(proj, f, 'audio');
      pushLayer(ML.makeLayer(proj, 'audio', { name: (ML.rename ? ML.rename.stem(f.name) : f.name.replace(/\.[^.]+$/, '')), mediaId: it.id, start: P.t, dur: Math.max(0.1, it.dur), srcDur: it.dur }));
    } catch (e) { ML.toast(e.message, 3500); }
  }
  /** pisahkan suara video jadi layer audio sendiri (file yang sama, tidak disalin); videonya dibisukan */
  let extracting = false;
  async function extractAudio(L) {
    if (!L || L.type !== 'video' || !guard(L) || extracting) return;
    const it = ML.media.items.get(L.mediaId); if (!it) { ML.toast('Media tidak ditemukan'); return; }
    const twin = proj.layers.find(a => a.type === 'audio' && a.mediaId === it.id && Math.abs(a.start - L.start) < 0.01 && Math.abs(a.trimIn - L.trimIn) < 0.01);
    if (twin) { ML.toast('Audio video ini sudah diekstrak'); return; }
    extracting = true;
    try {
      ML.toast('Mengambil audio…', 1500);
      if (!await ML.media.hasSound(it)) { ML.toast('Video ini tidak punya suara yang bisa diambil', 3000); return; }
      if (!document.body.contains(cv) || !proj.layers.includes(L)) return;
      cp();
      const N = ML.makeLayer(proj, 'audio', { name: 'Audio ' + L.name, mediaId: it.id, start: L.start, dur: L.dur, srcDur: L.srcDur || it.dur });
      N.start = L.start; N.dur = L.dur; N.trimIn = L.trimIn; N.volume = L.volume; if (L.gid) N.gid = L.gid;
      L.muted = true; const el = ML.media.els.get(L.id); if (el) ML.audio.setVolume(el, L);
      proj.layers.splice(proj.layers.indexOf(L), 0, N);
      ST.sel = N.id; ST.kf = null; renderBar(); changed(true);
      ML.toast('Audio dipisah jadi layer sendiri. Suara video dibisukan.', 3000);
    } finally { extracting = false; }
  }
  /** ubah suara layer audio terpilih jadi cewek (layer baru, layer asli dibisukan) */
  function voiceFemale(L) {
    const it = ML.media.items.get(L.mediaId); if (!it) { ML.toast('Media tidak ditemukan'); return; }
    ML.sheet('Ubah suara', (body, close) => {
      const st = h('div', { class: 'info', text: 'Pilih preset atau atur manual, lalu ubah. Layer baru dibuat di posisi yang sama, layer asli dibisukan.' });
      const go = h('button', { class: 'btn primary wide', text: 'Ubah suara' }), pk = ML.voice.picker(() => { }, 'oneesan');
      go.onclick = async () => {
        go.disabled = true; st.textContent = 'Mengubah suara… 0%';
        try {
          const buf = await ML.voice.decode(it.blob), x = ML.voice.mono(buf, L.trimIn || 0, (L.trimIn || 0) + L.dur);
          const y = await ML.voice.process(x, buf.sampleRate, pk.get(), p => { st.textContent = 'Mengubah suara… ' + Math.round(p * 100) + '%'; }), nm = L.name + ' (' + pk.label() + ')';
          const f = new File([ML.voice.wav(y, buf.sampleRate)], nm + '.wav', { type: 'audio/wav' }), m = await ML.media.importFile(proj, f, 'audio');
          cp(); L.muted = true; ML.audio.setVolume(ML.media.el(L), L);
          const N = ML.makeLayer(proj, 'audio', { name: nm, mediaId: m.id, start: L.start, dur: Math.max(0.1, m.dur), srcDur: m.dur }); N.volume = L.volume;
          proj.layers.push(N); ST.sel = N.id; renderBar(); changed(true); close(); ML.toast('Suara diubah. Layer asli dibisukan.', 3000);
        } catch (e) { st.textContent = 'Gagal: ' + e.message; go.disabled = false; }
      };
      body.append(st, pk.el, go);
    });
  }
  function addText() { const L = ML.makeLayer(proj, 'text', { name: 'Teks', start: P.t }); ML.textCanvas(L); pushLayer(L); PN.openPanel('edit'); }
  function addShape(kind, full) {
    const L = ML.makeLayer(proj, 'shape', { name: full ? 'Latar warna' : 'Bentuk', start: P.t });
    L.shape.kind = kind; if (full) { L.bw = proj.w; L.bh = proj.h; L.shape.fill = '#3b3f8f'; } pushLayer(L);
  }
  function addAdjust() {
    if (!rend.fx.ok) { ML.toast('WebGL tidak tersedia di perangkat ini'); return; }
    const L = ML.makeLayer(proj, 'shape', { name: 'Salin latar', start: P.t }); L.bw = proj.w; L.bh = proj.h; L.shape.fill = '#ffffff';
    L.fx.push(ML.makeEffect('copybg')); pushLayer(L); PN.openPanel('fx');
  }

  function refreshPanel() { PN.refresh(); }

  /* ================= pengaturan & ekspor ================= */
  /** ganti rasio / resolusi / fps proyek kapan saja (Undo tersedia) */
  function formatBlock(close) {
    const rp = String(proj.ratio || '').split(':').map(Number), shortNow = Math.min(proj.w, proj.h);
    const cur = { ratio: ML.RATIOS.includes(proj.ratio) ? proj.ratio : 'custom', cw: rp[0] || 16, ch: rp[1] || 9,
      res: Object.keys(ML.RES).find(k => ML.RES[k] === shortNow) || 'custom', cshort: shortNow, fps: ML.FPS.includes(proj.fps) ? proj.fps : 'custom', cfps: proj.fps };
    const ratioV = () => cur.ratio === 'custom' ? [Math.max(1, cur.cw), Math.max(1, cur.ch)] : cur.ratio.split(':').map(Number);
    const shortV = () => cur.res === 'custom' ? clamp(Math.round(cur.cshort) || 720, 120, 4320) : ML.RES[cur.res];
    const fpsV = () => cur.fps === 'custom' ? clamp(Math.round(cur.cfps) || 30, 1, 480) : cur.fps;
    const info = h('div', { class: 'info' }), warn = h('div', { class: 'warn' });
    const num = (v, min, max, on) => h('input', { class: 'txt num', type: 'number', min, max, value: v, oninput: e => { on(+e.target.value); upd(); } });
    const rC = h('div', { class: 'cust' }, num(cur.cw, 1, 99, v => { cur.cw = v; }), h('span', { text: ':' }), num(cur.ch, 1, 99, v => { cur.ch = v; }));
    const sC = h('div', { class: 'cust' }, num(cur.cshort, 120, 4320, v => { cur.cshort = v; }), h('span', { text: 'px (sisi pendek)' }));
    const fC = h('div', { class: 'cust' }, num(cur.cfps, 1, 480, v => { cur.cfps = v; }), h('span', { text: 'fps' }));
    const chips = (opts, get, set) => { const box = h('div', { class: 'chips sm' }); const dr = () => box.replaceChildren(...opts.map(([v, l]) => h('button', { class: 'chip' + (get() === v ? ' on' : ''), text: l, onclick: () => { set(v); dr(); vis(); } }))); dr(); return box; };
    function upd() {
      const [rw, rh] = ratioV(), [w, hh] = ML.calcSize(rw, rh, shortV()), fps = fpsV();
      info.textContent = 'Hasil: ' + w + ' × ' + hh + ' • ' + fps + ' fps';
      warn.textContent = (w !== proj.w || hh !== proj.h) ? 'Posisi & ukuran layer disesuaikan otomatis. Bisa dibatalkan dengan Undo.' : ((shortV() >= 2160 || fps >= 120) ? 'Resolusi/fps tinggi berat di HP.' : '');
    }
    function vis() { rC.hidden = cur.ratio !== 'custom'; sC.hidden = cur.res !== 'custom'; fC.hidden = cur.fps !== 'custom'; upd(); }
    const go = h('button', { class: 'btn primary wide', text: 'Terapkan format', onclick: () => {
      const [rw, rh] = ratioV(), [w, hh] = ML.calcSize(rw, rh, shortV()), fps = fpsV();
      if (w === proj.w && hh === proj.h && fps === proj.fps) { ML.toast('Tidak ada perubahan'); return; }
      P.pause(); cp(); ML.resizeProject(proj, w, hh); proj.fps = fps;
      proj.ratio = cur.ratio === 'custom' ? rw + ':' + rh : cur.ratio; proj.resLabel = cur.res === 'custom' ? shortV() + 'p' : cur.res;
      P.t = clamp(P.t, 0, P.dur()); close(); layoutPv(); buildLanes(); renderBar(); PN.rebuild(); draw(); scheduleSave();
      ML.toast('Format diubah: ' + w + '×' + hh + ' • ' + fps + ' fps', 3000);
    } });
    const out = h('div', {}, PN.sec('Rasio'), chips([...ML.RATIOS.map(r => [r, r]), ['custom', 'Kustom']], () => cur.ratio, v => { cur.ratio = v; }), rC,
      PN.sec('Resolusi'), chips([...Object.keys(ML.RES).map(r => [r, r]), ['custom', 'Kustom']], () => cur.res, v => { cur.res = v; }), sC,
      PN.sec('Frame rate'), chips([...ML.FPS.map(f => [f, f + ' fps']), ['custom', 'Kustom']], () => cur.fps, v => { cur.fps = v; }), fC, info, warn, go);
    vis(); return out;
  }
  function settingsSheet() {
    ML.sheet('Pengaturan proyek', (body, close) => {
      const bgBtn = PN.colorBtn(() => proj.bg === 'transparent' ? (proj._bgS || '#000000') : proj.bg, c => { proj.bg = c; proj._bgS = c; });
      body.append(PN.sec('Nama proyek'), h('input', { class: 'txt', type: 'text', value: proj.name, oninput: e => { nameIn.value = e.target.value; dirty = true; scheduleSave(); } }),
        PN.sec('Warna latar'), bgBtn, PN.toggleChips([[false, 'Warna'], [true, 'Transparan']], () => proj.bg === 'transparent', v => { cp(); if (v) { proj._bgS = proj.bg; proj.bg = 'transparent'; } else proj.bg = proj._bgS || '#000000'; draw(); scheduleSave(); }),
        PN.sec('Kualitas preview (makin rendah makin lancar)'), PN.toggleChips(ML.PREVIEW_Q.map(([v, l]) => [v, l]), () => ML.previewMax(), v => { ML.lsSet('ml.pv', v); layoutPv(); }),
        PN.sec('Kualitas preview audio (makin rendah makin stabil, suara tidak putus-putus)'), PN.toggleChips(ML.AUDIO_Q.map(([v, l]) => [v, l]), () => ML.audioQ(), v => { if (v === ML.audioQ()) return; ML.lsSet('ml.aq', v); ML.audio.reset(); ML.toast('Preview audio: ' + ML.AUDIO_Q.find(q => q[0] === v)[1] + ' (ekspor tetap kualitas penuh). Tekan putar lagi.', 3200); }),
        PN.sec('Warna tema'), PN.toggleChips([['pink', 'Pink'], ['green', 'Hijau']], () => ML.accentNow(), v => { ML.setAccent(v); buildLanes(); draw(); }),
        PN.sec('Tampilan editor'), PN.toggleChips([['mobile', 'Mobile'], ['desk', 'Desktop']], () => ML.uiMode(), v => ML.setUi(v)),
        PN.sec('Magnet ke tengah di preview'), PN.toggleChips([[true, 'Hidup'], [false, 'Mati']], () => ST.center, v => { ST.center = v; ML.lsSet('ml.center', v ? '1' : '0'); draw(); }),
        PN.sec('Garis tengah (+)'), PN.toggleChips([[true, 'Selalu tampil'], [false, 'Hanya saat digeser']], () => ST.centerShow, v => { ST.centerShow = v; ML.lsSet('ml.centershow', v ? '1' : '0'); draw(); }),
        PN.sec('Snap (magnet) ke playhead, penanda, dan tepi layer'), PN.toggleChips([[true, 'Hidup'], [false, 'Mati']], () => ST.snap, v => { ST.snap = v; ML.lsSet('ml.snap', v ? '1' : '0'); }),
        h('button', { class: 'row-btn', html: I('flag') + 'Daftar penanda', onclick: () => { close(); markersSheet(); } }),
        formatBlock(close), h('p', { class: 'dlg-text', text: 'Sekarang: ' + proj.w + ' × ' + proj.h + ' • ' + proj.fps + ' fps • rasio ' + proj.ratio + ' • durasi ' + ML.fmt(P.dur(), proj.fps) }));
    });
  }
  const EXP = { short: 0, fps: 0 };
  /** pilihan resolusi & fps untuk ekspor video (tidak mengubah proyek) */
  function exportOpts(close) {
    const info = h('div', { class: 'info' }), warn = h('div', { class: 'warn' });
    const dims = () => EXP.short ? ML.calcSize(proj.w, proj.h, EXP.short) : [proj.w & ~1, proj.h & ~1];
    const upd = () => { const [w, hh] = dims(), f = EXP.fps || proj.fps; info.textContent = 'Hasil: ' + w + ' × ' + hh + ' • ' + f + ' fps'; warn.textContent = (EXP.short >= 2160 || f >= 120 || w * hh * f > 2.5e8) ? 'Resolusi/fps tinggi: ekspor bisa lama dan berat di HP.' : (w > proj.w ? 'Di atas resolusi proyek: ukuran bertambah, detail media tidak.' : ''); };
    const chips = (opts, get, set) => { const box = h('div', { class: 'chips sm' }); const dr = () => box.replaceChildren(...opts.map(([v, l]) => h('button', { class: 'chip' + (get() === v ? ' on' : ''), text: l, onclick: () => { set(v); dr(); upd(); } }))); dr(); return box; };
    const go = h('button', { class: 'btn primary wide', html: I('video') + 'Ekspor video', onclick: () => { const [w, hh] = dims(); close(); exportVideo({ w, h: hh, fps: EXP.fps || proj.fps }); } });
    upd();
    return h('div', {}, PN.sec('Resolusi ekspor'), chips([[0, 'Sama proyek (' + Math.min(proj.w, proj.h) + 'p)'], [480, '480p'], [720, '720p'], [1080, '1080p'], [1440, '2K'], [2160, '4K']], () => EXP.short, v => { EXP.short = v; }),
      PN.sec('Frame rate ekspor'), chips([[0, 'Sama proyek (' + proj.fps + ')'], [24, '24'], [30, '30'], [60, '60'], [120, '120']], () => EXP.fps, v => { EXP.fps = v; }), info, warn, go);
  }
  function exportSheet() { ML.exportScreen({ proj, P, save, exportVideo, saveVideo, draw }); }
  async function exportVideo(o = {}) {
    if (!P.dur()) { ML.toast('Proyek masih kosong'); return; }
    P.pause();
    const r = await ML.prv.lookup(proj, o, 'exp') || await ML.prv.renderVideo(proj, o); // hasil Pre-Export yang masih cocok langsung disimpan
    if (r) await saveVideo(r, true);
    draw();
  }
  const saveVideo = (r, show) => ML.prv.save(proj, r, show);

  /* ================= keluar & siklus hidup ================= */
  async function exit() {
    ML.addPanel.close(); stopPre(true); P.pause(); P.onframe = null; P.onstate = null; clearTimeout(saveT); clearTimeout(chkT);
    window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey);
    try { await save(true); } catch (e) { /* abaikan */ }
    rend.dispose(); ML.media.dispose(); ML.editor = null; ML.onRootBack = ML.homeBack;
    ML.home.show();
  }
  function setUi() {
    const d = ML.uiMode() === 'desk'; ST.desk = d; edEl.classList.toggle('desk', d);
    ST.pvH = modeH(ST.pvMode);
    renderBar(); layoutPv(); buildLanes(); if (ST.panel) PN.rebuild();
  }
  /* pintasan keyboard (mode Desktop): Spasi = play/pause, Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z, Delete = hapus layer */
  const onKey = e => {
    if (!document.body.contains(tl)) { window.removeEventListener('keydown', onKey); return; }
    if (!ST.desk) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (document.querySelector('.backdrop.open,.ebrowser,.ml-guide')) return;
    const k = (e.key || '').toLowerCase(), ctl = e.ctrlKey || e.metaKey;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (ctl && k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (ctl && k === 'y') { e.preventDefault(); doRedo(); }
    else if (e.key === 'Delete' && sel()) { e.preventDefault(); delSel(); }
  };
  window.addEventListener('keydown', onKey);
  const onResize = () => { ST.pvH = Math.min(ST.pvH, innerHeight * 0.66); layoutPv(); buildLanes(); };
  window.addEventListener('resize', onResize);
  ML.onRootBack = () => { if (ML.addPanel.isOpen()) { ML.addPanel.close(); return true; } if (ST.panel) { PN.closePanel(); return true; } if (ST.mm) { multiMode(false); return true; } if (ST.sel) { select(null); return true; } if (ST.grp) { exitGroup(); return true; } return ML.confirmTap('Ketuk sekali lagi untuk keluar ke beranda', exit); };

  pv.append(preBar);
  const E = { proj, P, ST, snapCenter, endDrag, compW: () => vw(), midOf: (L, t) => midPt(ML.geom(L, t)), askUnlock, rend, box, top, tools, pframe, nameIn, sel, select, cp, changed, scheduleSave, guard, eps, buildLanes, draw, exit, settingsSheet, exportSheet,
    multiMode, selectAll, groupSel, groupMulti, openGroup, exitGroup, ungroupSel, dupSel, delSel, splitSel, trimStart, trimEnd, zoneOf, extendToHead, moveToHead, toggleLock, toggleMute, toggleHide, voiceFemale, extractAudio, moveSel, editPoints, renderBar, setUi, relayout: () => { layoutPv(); buildLanes(); } };
  const PN = ML.Panels(E);

  ST.pvH = modeH(ST.pvMode);
  updHist(); layoutPv(); buildLanes(); renderBar(); draw();
  return { E, exit, setUi, proj, state: ST, player: P, select, openPanel: PN.openPanel, panels: PN, addShape, addText };
};

