'use strict';
/* Preview penuh, Pre-render, dan Pre-Export (v0.5.28; hasil disimpan permanen sejak v0.5.30).
 * Pre-render: proyek dirender dulu jadi video ringan, sehingga preview mulus walau efeknya berat.
 * Pre-Export: hasil dengan setelan ekspor asli ditonton dulu; kalau sudah pas, disimpan tanpa render ulang.
 * Hasil render disimpan di perangkat (IndexedDB) dengan sidik jari isi proyek: tetap ada walau aplikasi ditutup,
 * tidak dipakai kalau layer diubah, dan muncul lagi kalau perubahannya di-undo. */
(function () {
const h = ML.h, I = ML.icon;
const PRE_MAX = 960; // sisi terpanjang video pre-render
const KEEP = 4;      // versi tersimpan per proyek per jenis (supaya undo masih menemukan hasil lama)
const MAX_BYTES = 1.5e9;
let busy = false;

/* ---------- sidik jari ---------- */
const stable = v => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) || 'null';
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  return '{' + Object.keys(v).filter(k => v[k] !== undefined && k[0] !== '_').sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
};
const hashOf = s => {
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (Math.imul(a, 33) ^ c) | 0; b = (Math.imul(b, 31) + c) | 0; }
  return s.length.toString(36) + '.' + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
};
/** isi proyek yang memengaruhi gambar/suara saja (nama, kunci, penanda, dll. tidak ikut) */
function content(proj) {
  const layers = proj.layers.map(L => {
    const o = JSON.parse(JSON.stringify(L));
    delete o.name; delete o.locked; delete o.tag;
    if (o.type === 'text') { delete o.bw; delete o.bh; } // diukur renderer dari isi teksnya
    for (const [k, d] of [['sw', 'bw'], ['sh', 'bh']]) { // ukuran ber-keyframe diisi ulang renderer tiap frame
      const a = o.p && o.p[k]; if (!a) continue;
      if (a.k && a.k.length) delete o[d]; else a.v = o[d];
    }
    if (o.shape && o.shape.am && o.shape.amA && o.shape.am.p) for (const id in o.shape.amA) delete o.shape.am.p[id];
    if (o.text && o.text.custom && ML.fonts) o.fontAda = ML.fonts.has(o.text.custom);
    return o;
  });
  return hashOf(stable([proj.w, proj.h, proj.fps, proj.bg, +(ML.lsGet('ml.asr') || 48000), layers]));
}
const optKey = o => [o.w, o.h, o.fps, o.alpha ? 1 : 0, o.audio ? 1 : 0].join('x');

/* ---------- penyimpanan ---------- */
const mem = new Map(); // dipakai bila IndexedDB tidak bisa / penuh
let dbp;
const open = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open('motionlyn-renders', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('renders', { keyPath: 'key' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
}));
const tx = async (mode, fn) => {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction('renders', mode); let out;
    const q = fn(t.objectStore('renders')); if (q) q.onsuccess = () => { out = q.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
};
const store = {
  async get(key) { if (mem.has(key)) return mem.get(key); try { return await tx('readonly', s => s.get(key)); } catch (e) { return null; } },
  async all() { let a = []; try { a = await tx('readonly', s => s.getAll()) || []; } catch (e) { /* memori saja */ } return a.concat([...mem.values()]); },
  async del(key) { mem.delete(key); try { await tx('readwrite', s => s.delete(key)); } catch (e) { /* abaikan */ } },
  async put(rec) {
    try { await tx('readwrite', s => s.put(rec)); mem.delete(rec.key); }
    catch (e) { // penyimpanan penuh: buang hasil render lain lalu coba sekali lagi
      try { await tx('readwrite', s => s.clear()); await tx('readwrite', s => s.put(rec)); }
      catch (e2) { mem.set(rec.key, rec); ML.toast('Penyimpanan penuh: hasil render hanya bertahan sampai aplikasi ditutup', 4000); }
    }
    await store.trim(rec);
  },
  /** sisakan beberapa versi terakhir per proyek + jenis, dan batasi total ukuran */
  async trim(keep) {
    const all = (await store.all()).sort((a, b) => b.at - a.at), n = {}; let total = 0;
    for (const r of all) {
      const g = r.pid + '|' + r.slot; n[g] = (n[g] || 0) + 1; total += r.size;
      if (r.key !== keep.key && (n[g] > KEEP || total > MAX_BYTES)) { total -= r.size; await store.del(r.key); }
    }
  },
  async drop(pid) { for (const r of await store.all()) if (r.pid === pid) await store.del(r.key); }
};
{ const del = ML.db.delProject; ML.db.delProject = async id => { await del(id); await store.drop(id); }; } // proyek dihapus = hasil rendernya ikut

/** render video dengan lembar progres; null bila dibatalkan / gagal */
async function renderVideo(proj, o, title) {
  if (busy) return null;
  if (!ML.duration(proj)) { ML.toast('Proyek masih kosong'); return null; }
  busy = true; ML.player.pause();
  const ctl = {}; let running = true;
  const fill = h('i'), txt = h('div', { class: 'dlg-text', text: 'Menyiapkan…' });
  const sh = ML.sheet(title || 'Mengekspor video', body => body.append(txt, h('div', { class: 'prog' }, fill),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost', text: 'Batalkan', onclick: () => ctl.cancel && ctl.cancel() }))), { lock: true, onClose: () => { if (running && ctl.cancel) ctl.cancel(); } });
  ML.exportChecker = !o.alpha;
  const ext = ML.player.ext; ML.player.ext = null; // ekspor tidak boleh digerakkan video pre-render
  try {
    const r = await (o.alpha ? ML.exportWebmAlpha : ML.exportVideo)(proj, { fps: o.fps || proj.fps, w: o.w, h: o.h, audio: o.audio }, (p, info) => { fill.style.width = (p * 100).toFixed(1) + '%'; txt.textContent = Math.round(p * 100) + '% • ' + (info || 'jangan tutup aplikasi'); }, ctl);
    if (!r) ML.toast('Render dibatalkan');
    return r || null;
  } catch (e) { ML.toast('Gagal render: ' + e.message, 4500); return null; }
  finally { running = false; busy = false; ML.exportChecker = false; ML.player.ext = ext; sh.close(); ML.player.redraw(); }
}

const mbText = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e5 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
const infoOf = r => r.w + '×' + r.h + ' • ' + r.fps + ' fps • ' + mbText(r.size) + (r.alpha ? ' • transparan' : '') + (r.ver !== ML.VERSION ? ' • dari versi ' + r.ver : '');

const prv = ML.prv = {
  renderVideo,
  preOpts(proj) {
    const k = Math.min(1, PRE_MAX / Math.max(proj.w, proj.h));
    return { w: Math.max(2, Math.round(proj.w * k) & ~1), h: Math.max(2, Math.round(proj.h * k) & ~1), fps: Math.min(60, proj.fps) };
  },
  keyOf: (proj, o, slot) => [proj.id, slot, content(proj), optKey(o)].join('|'),
  /** hasil tersimpan yang masih cocok dengan isi proyek + setelan, atau null */
  async lookup(proj, o, slot) {
    const r = await store.get(prv.keyOf(proj, o, slot)); if (!r) return null;
    r.at = Date.now(); if (!mem.has(r.key)) { try { await tx('readwrite', s => s.put(r)); } catch (e) { /* abaikan */ } }
    return r;
  },
  /** semua hasil tersimpan untuk isi proyek saat ini (setelan apa pun) */
  async saved(proj, slot) {
    const head = [proj.id, slot, content(proj)].join('|') + '|';
    return (await store.all()).filter(r => r.key.startsWith(head)).sort((a, b) => b.at - a.at);
  },
  /** pakai hasil yang tersimpan, kalau tidak ada (atau force) baru render lalu simpan */
  async make(proj, o, slot, title, force) {
    if (!force) { const old = await prv.lookup(proj, o, slot); if (old) return old; }
    const key = prv.keyOf(proj, o, slot), r = await renderVideo(proj, o, title);
    if (!r) return null;
    const rec = { key, pid: proj.id, slot, blob: r.blob, ext: r.ext, mime: r.mime, note: r.note || '', w: o.w, h: o.h, fps: o.fps || proj.fps, alpha: !!o.alpha, audio: !!o.audio, ver: ML.VERSION, at: Date.now(), size: r.blob.size };
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* abaikan */ }
    await store.put(rec);
    return rec;
  },
  /** show: setelah tersimpan, tampilkan pratinjau hasilnya */
  async save(proj, r, show) {
    let loc = null, err = '';
    try {
      ML.toast('Menyimpan video…'); loc = await ML.saveBlob(r.blob, ML.exportFileName(proj, r.ext), r.mime);
      ML.toast('Video tersimpan: ' + loc + (r.note ? ' — ' + r.note : ''), r.note ? 7000 : 5000);
    } catch (e) { err = e.message; ML.toast('Gagal menyimpan: ' + e.message, 4500); }
    if (show) prv.result(r.blob, loc ? 'Tersimpan: ' + loc + (r.note ? ' — ' + r.note : '') : 'Gagal menyimpan: ' + err, loc ? null : () => prv.save(proj, r, false));
  },
  /** pratinjau hasil ekspor (video / gambar / GIF) */
  result(blob, info, retry) {
    const url = URL.createObjectURL(blob), isVid = /^video/.test(blob.type);
    const el = isVid ? h('video', { class: 'res-media', src: url, controls: '', playsinline: '', autoplay: '', loop: '' }) : h('img', { class: 'res-media', src: url, alt: 'Hasil ekspor' });
    ML.sheet('Hasil ekspor', (body, close) => {
      body.append(el, h('p', { class: 'dlg-text res-info', text: info + ' • ' + mbText(blob.size) }),
        h('div', { class: 'btn-row' }, retry ? h('button', { class: 'btn ghost', text: 'Simpan lagi', onclick: () => { close(); retry(); } }) : null, h('button', { class: 'btn primary res-ok', text: 'Selesai', onclick: close })));
    }, { onClose: () => { if (isVid) { el.pause(); el.removeAttribute('src'); el.load(); } setTimeout(() => URL.revokeObjectURL(url), 400); } });
  },
  /** hasil tersimpan masih cocok dengan isi proyek? */
  valid: (proj, r) => prv.keyOf(proj, { w: r.w, h: r.h, fps: r.fps, alpha: r.alpha, audio: r.audio }, r.slot) === r.key,
  /** lembar setelan Pre-Export. cb: { run(opsi), use(hasilTersimpan), alive?() } */
  async expSheet(proj, cb) {
    let st; try { st = JSON.parse(ML.lsGet('ml.pe') || '{}'); } catch (e) { st = {}; }
    st = Object.assign({ short: 0, fps: 0, alpha: 0 }, st);
    const list = await prv.saved(proj, 'exp'); if (cb.alive && !cb.alive()) return;
    const opts = () => { const [w, hh] = st.short ? ML.calcSize(proj.w, proj.h, st.short) : [proj.w & ~1, proj.h & ~1]; return { w, h: hh, fps: st.fps || proj.fps, alpha: !!st.alpha, audio: st.alpha === 1 }; };
    ML.sheet('Pre-Export', (body, shut) => {
      const go = h('button', { class: 'btn primary wide fpv-go' });
      const upd = () => { const k = prv.keyOf(proj, opts(), 'exp'); go.textContent = list.some(r => r.key === k) ? 'Tonton (sudah ada)' : 'Buat Pre-Export'; };
      const sel = (items, k) => h('select', { class: 'sel wide', onchange: e => { st[k] = +e.target.value; ML.lsSet('ml.pe', JSON.stringify(st)); upd(); } }, ...items.map(([v, l]) => h('option', { value: v, text: l, selected: st[k] === v })));
      go.onclick = () => { const o = opts(); shut(); cb.run(o); };
      upd();
      body.append(h('p', { class: 'dlg-text', text: 'Render dengan kualitas ekspor, tonton dulu, lalu Simpan tanpa render ulang. Hasilnya tetap tersimpan selama layer tidak diubah.' }),
        sel([[0, 'Resolusi: sama proyek (' + Math.min(proj.w, proj.h) + 'p)'], [480, '480p'], [720, '720p (HD)'], [1080, '1080p (FHD)'], [1440, '1440p (2K)'], [2160, '2160p (4K)']], 'short'),
        sel([[0, 'Frame rate: sama proyek (' + proj.fps + ' fps)'], [24, '24 fps'], [30, '30 fps'], [60, '60 fps'], [120, '120 fps']], 'fps'),
        sel([[0, 'Latar video: sesuai proyek (MP4)'], [1, 'Transparan WebM (+ audio)'], [2, 'Transparan WebM (tanpa audio)']], 'alpha'), go);
      if (list.length) body.append(h('p', { class: 'dlg-text', text: 'Tersimpan (ketuk untuk menonton):' }),
        ...list.map(r => h('button', { class: 'row-btn fpv-saved', html: I('video') + '<span></span>', onclick: () => { shut(); cb.use(r); } })));
      body.querySelectorAll('.fpv-saved span').forEach((e, i) => { e.textContent = infoOf(list[i]); });
    });
  },

  /** layar preview penuh. A: { proj, use?: hasil render yang sedang dipakai, onClose?(hasil pilihan atau null) } */
  full(A) {
    const proj = A.proj, P = ML.player;
    if (!ML.duration(proj)) { ML.toast('Proyek masih kosong'); return; }
    if (P.proj !== proj) P.init(proj);
    P.pause();
    const saved = { onframe: P.onframe, onstate: P.onstate, loop: P.loop };
    P.ext = null;
    let picked = A.use || null; // hasil yang sengaja dipakai pengguna: diteruskan ke editor
    let vid = null, url = null, rec = null, rend = null, closed = false, raf = 0, idleT = 0, drag = false, working = false;
    const dur = () => ML.duration(proj);
    const now = () => vid ? vid.currentTime || 0 : P.t;
    const playing = () => vid ? !vid.paused && !vid.ended : P.playing;

    const cv = h('canvas', { class: 'fpv-media' }), stage = h('div', { class: 'fpv-stage' });
    const bPlay = h('button', { class: 'icon-btn', title: 'Putar / jeda', 'aria-label': 'Putar / jeda', onclick: () => toggle() });
    const time = h('span', { class: 'fpv-time' });
    const seek = h('input', { class: 'fpv-seek', type: 'range', min: 0, max: 1000, step: 1, value: 0, 'aria-label': 'Posisi' });
    const bLoop = h('button', { class: 'chip', text: 'Ulang', onclick: () => { const on = !bLoop.classList.contains('on'); bLoop.classList.toggle('on', on); P.loop = on; if (vid) vid.loop = on; wake(); } });
    const bPre = h('button', { class: 'chip fpv-pre', text: 'Pre-render', onclick: () => preToggle() });
    const bExp = h('button', { class: 'chip fpv-exp', text: 'Pre-Export', onclick: () => expSheet() });
    const bAgain = h('button', { class: 'chip fpv-again', text: 'Render ulang', hidden: true, onclick: () => again() });
    const bSave = h('button', { class: 'btn primary fpv-save', text: 'Simpan', hidden: true, onclick: () => { if (rec) prv.save(proj, rec); } });
    const title = h('b'), sub = h('small', { class: 'fpv-info' });
    const top = h('div', { class: 'fpv-bar fpv-top' },
      h('button', { class: 'icon-btn', title: 'Tutup', 'aria-label': 'Tutup', html: I('x'), onclick: () => close() }),
      h('div', { class: 'fpv-title' }, title), bPre, bExp);
    const extra = h('div', { class: 'fpv-extra', hidden: true }, bAgain, bSave);
    const bottom = h('div', { class: 'fpv-bar fpv-bottom' }, sub, seek, h('div', { class: 'fpv-ctl' }, bPlay, time, bLoop), extra);
    const root = h('div', { class: 'fpv' }, stage, top, bottom);

    function wake() {
      root.classList.remove('idle'); clearTimeout(idleT);
      if (playing()) idleT = setTimeout(() => { if (playing() && !drag) root.classList.add('idle'); }, 2500);
    }
    function update() {
      const d = dur(), t = Math.min(now(), d); // file hasil bisa sedikit lebih panjang dari proyek
      if (!drag) seek.value = d ? Math.round(Math.min(1, t / d) * 1000) : 0;
      time.textContent = ML.fmt(t, proj.fps) + ' / ' + ML.fmt(d, proj.fps);
    }
    function state() {
      bPlay.innerHTML = I(playing() ? 'pause' : 'play'); update(); wake();
      cancelAnimationFrame(raf);
      if (vid && playing()) { const step = () => { if (closed || !vid) return; update(); if (playing()) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); }
    }
    function toggle() {
      if (vid) { if (playing()) vid.pause(); else { if (vid.ended || vid.currentTime >= vid.duration - 0.05) vid.currentTime = 0; vid.play().catch(() => { }); } }
      else if (P.playing) P.pause(); else P.play();
    }
    function sizeCanvas() {
      const k = Math.min(1, ML.previewMax() / Math.max(proj.w, proj.h));
      cv.width = Math.max(2, Math.round(proj.w * k)); cv.height = Math.max(2, Math.round(proj.h * k));
    }
    function drawLive(t) {
      if (ML.exporting || closed) return;
      if (!vid) { if (!rend) rend = new ML.Renderer(); rend.render(cv, proj, Math.min(t, Math.max(0, dur() - 0.001)), { maxSamples: ML.previewSamples(), checker: proj.bg === 'transparent', draft: P.playing }); }
      update();
    }
    function dropVideo() {
      if (!vid) return 0;
      const t = vid.currentTime || 0; vid.onplay = vid.onpause = vid.onended = vid.ontimeupdate = vid.onseeked = null; vid.pause(); vid.removeAttribute('src'); vid.load(); vid = null; rec = null;
      URL.revokeObjectURL(url); url = null; return t;
    }
    function useLive() {
      const t = vid ? dropVideo() : P.t;
      sizeCanvas(); stage.replaceChildren(cv); P.seek(t); P.redraw(); label(); state();
    }
    function useVideo(r, autoplay) {
      const t = now(); P.pause(); dropVideo(); rec = r;
      url = URL.createObjectURL(r.blob);
      vid = h('video', { class: 'fpv-media', playsinline: '', preload: 'auto' });
      vid.loop = bLoop.classList.contains('on');
      vid.onplay = vid.onpause = vid.onended = state; vid.ontimeupdate = vid.onseeked = update;
      vid.onloadedmetadata = () => { if (t > 0 && t < vid.duration - 0.1) vid.currentTime = t; if (autoplay) vid.play().catch(() => { }); state(); };
      vid.src = url; stage.replaceChildren(vid); label(); state();
    }
    /** judul + chip; ✓ = ada hasil tersimpan untuk isi proyek saat ini */
    async function label() {
      const slot = rec ? rec.slot : null;
      title.textContent = slot === 'exp' ? 'Pre-Export' : slot === 'pre' ? 'Pre-render' : 'Preview';
      sub.textContent = rec ? infoOf(rec) : '';
      bPre.classList.toggle('on', slot === 'pre'); bExp.classList.toggle('on', slot === 'exp');
      extra.hidden = !rec; bAgain.hidden = !rec; bSave.hidden = slot !== 'exp';
      const [pre, exp] = await Promise.all([prv.saved(proj, 'pre'), prv.saved(proj, 'exp')]);
      if (closed) return;
      bPre.textContent = pre.length ? 'Pre-render ✓' : 'Pre-render'; bExp.textContent = exp.length ? 'Pre-Export ✓' : 'Pre-Export';
    }
    async function run(o, slot, force, name) {
      if (working) return; working = true;
      try {
        P.pause(); if (vid) vid.pause();
        const r = await prv.make(proj, o, slot, name, force);
        if (closed) return;
        if (r) { picked = r; useVideo(r, true); } else if (!vid) { sizeCanvas(); P.seek(P.t); state(); }
      } finally { working = false; }
    }
    function preToggle() {
      wake();
      if (rec && rec.slot === 'pre') { picked = null; useLive(); return; }
      run(prv.preOpts(proj), 'pre', false, 'Pre-render preview');
    }
    function again() {
      if (!rec) return;
      const r = rec; run({ w: r.w, h: r.h, fps: r.fps, alpha: r.alpha, audio: r.audio }, r.slot, true, r.slot === 'exp' ? 'Pre-Export' : 'Pre-render preview');
    }
    function expSheet() {
      wake(); if (working) return;
      P.pause(); if (vid) vid.pause();
      prv.expSheet(proj, { alive: () => !closed, run: o => run(o, 'exp', false, 'Pre-Export'), use: r => { picked = r; useVideo(r, true); } });
    }

    seek.addEventListener('input', () => {
      drag = true; const t = seek.value / 1000 * dur();
      if (vid) vid.currentTime = Math.min(t, (vid.duration || t) - 0.001); else { if (P.playing) P.pause(); P.seek(t); }
      time.textContent = ML.fmt(t, proj.fps) + ' / ' + ML.fmt(dur(), proj.fps); wake();
    });
    seek.addEventListener('change', () => { drag = false; wake(); });
    stage.addEventListener('click', () => { if (root.classList.contains('idle')) wake(); else toggle(); });

    const back = () => { close(); return true; };
    const onHide = () => { if (document.hidden && vid) vid.pause(); };
    function close() {
      if (closed) return; closed = true;
      const t = dropVideo() || P.t;
      P.pause(); cancelAnimationFrame(raf); clearTimeout(idleT);
      if (rend) rend.dispose();
      P.onframe = saved.onframe; P.onstate = saved.onstate; P.loop = saved.loop;
      ML.popBack(back); document.removeEventListener('visibilitychange', onHide); root.remove();
      P.seek(t);
      if (P.onstate) P.onstate(false);
      if (A.onClose) A.onClose(picked);
    }

    ML.$('#overlays').append(root); ML.pushBack(back); document.addEventListener('visibilitychange', onHide);
    P.onframe = drawLive; P.onstate = state;
    useLive();
    if (A.use) useVideo(A.use);
    else prv.lookup(proj, prv.preOpts(proj), 'pre').then(r => { if (r && !closed && !vid && !working && !P.playing) useVideo(r); });
    return { close };
  }
};
})();
