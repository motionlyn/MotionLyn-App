'use strict';
/* v0.5.28 Preview penuh, Pre-render, dan Pre-Export.
 * Pre-render: proyek dirender dulu jadi video ringan, sehingga preview mulus walau efeknya berat.
 * Pre-Export: hasil dengan setelan ekspor asli ditonton dulu; kalau sudah pas, disimpan tanpa render ulang.
 * Hasil render disimpan di memori dan hanya dipakai selama proyek + setelannya tidak berubah. */
(function () {
const h = ML.h, I = ML.icon;
const PRE_MAX = 960; // sisi terpanjang video pre-render
const cache = {}; // slot ('pre' | 'exp') -> { key, r }
let busy = false;

/** sidik jari proyek + setelan: berubah sedikit saja = render lama tidak dipakai lagi */
function keyOf(proj, o) {
  const s = JSON.stringify([Object.assign({}, proj, { thumb: null, name: null, updatedAt: 0, createdAt: 0, editSecs: 0, size: 0, dur: 0, markers: null, _bgS: null }), o.w, o.h, o.fps, !!o.alpha, !!o.audio, ML.fonts ? ML.fonts.gen : 0]);
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (Math.imul(a, 33) ^ c) | 0; b = (Math.imul(b, 31) + c) | 0; }
  return s.length + ':' + a + ':' + b;
}

/** render video dengan lembar progres; null bila dibatalkan / gagal */
async function renderVideo(proj, o, title) {
  if (busy) return null;
  if (!ML.duration(proj)) { ML.toast('Proyek masih kosong'); return null; }
  busy = true; ML.player.pause();
  const ctl = {}; let running = true;
  const fill = h('i'), txt = h('div', { class: 'dlg-text', text: 'Menyiapkan…' });
  const sh = ML.sheet(title || 'Mengekspor video', body => body.append(txt, h('div', { class: 'prog' }, fill),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost', text: 'Batal', onclick: () => ctl.cancel && ctl.cancel() }))), { onClose: () => { if (running && ctl.cancel) ctl.cancel(); } });
  ML.exportChecker = !o.alpha;
  try {
    const r = await (o.alpha ? ML.exportWebmAlpha : ML.exportVideo)(proj, { fps: o.fps || proj.fps, w: o.w, h: o.h, audio: o.audio }, (p, info) => { fill.style.width = (p * 100).toFixed(1) + '%'; txt.textContent = Math.round(p * 100) + '% • ' + (info || 'jangan tutup aplikasi'); }, ctl);
    if (!r) ML.toast('Render dibatalkan');
    return r || null;
  } catch (e) { ML.toast('Gagal render: ' + e.message, 4500); return null; }
  finally { running = false; busy = false; ML.exportChecker = false; sh.close(); ML.player.redraw(); }
}

const prv = ML.prv = {
  keyOf, renderVideo,
  preOpts(proj) {
    const k = Math.min(1, PRE_MAX / Math.max(proj.w, proj.h));
    return { w: Math.max(2, Math.round(proj.w * k) & ~1), h: Math.max(2, Math.round(proj.h * k) & ~1), fps: Math.min(60, proj.fps) };
  },
  cached(proj, o, slot) { const c = cache[slot]; return c && c.key === keyOf(proj, o) ? c.r : null; },
  /** pakai hasil yang masih cocok, kalau tidak ada baru render */
  async make(proj, o, slot, title) {
    const old = prv.cached(proj, o, slot); if (old) return old;
    delete cache[slot];
    const key = keyOf(proj, o), r = await renderVideo(proj, o, title);
    if (r) cache[slot] = { key, r };
    return r;
  },
  clear() { delete cache.pre; delete cache.exp; },

  /** layar preview penuh. A: { proj, result?: {blob}, info?, onSave?, onClose? }
   *  Tanpa result: preview langsung (bisa di-pre-render). Dengan result: memutar file hasil (Pre-Export). */
  full(A) {
    const proj = A.proj, P = ML.player;
    if (!ML.duration(proj)) { ML.toast('Proyek masih kosong'); return; }
    if (P.proj !== proj) P.init(proj);
    P.pause();
    const saved = { onframe: P.onframe, onstate: P.onstate, loop: P.loop };
    let vid = null, url = null, rend = null, closed = false, raf = 0, idleT = 0, drag = false;
    const dur = () => ML.duration(proj);
    const now = () => vid ? vid.currentTime || 0 : P.t;
    const playing = () => vid ? !vid.paused && !vid.ended : P.playing;

    const cv = h('canvas', { class: 'fpv-media' }), stage = h('div', { class: 'fpv-stage' });
    const bPlay = h('button', { class: 'icon-btn', title: 'Putar / jeda', 'aria-label': 'Putar / jeda', onclick: () => toggle() });
    const time = h('span', { class: 'fpv-time' });
    const seek = h('input', { class: 'fpv-seek', type: 'range', min: 0, max: 1000, step: 1, value: 0, 'aria-label': 'Posisi' });
    const bLoop = h('button', { class: 'chip', text: 'Ulang', onclick: () => { const on = !bLoop.classList.contains('on'); bLoop.classList.toggle('on', on); P.loop = on; if (vid) vid.loop = on; wake(); } });
    const bPre = A.result ? null : h('button', { class: 'chip fpv-pre', onclick: () => preToggle() });
    const bSave = A.onSave ? h('button', { class: 'btn primary', text: 'Simpan', onclick: () => A.onSave() }) : null;
    const top = h('div', { class: 'fpv-bar fpv-top' },
      h('button', { class: 'icon-btn', title: 'Tutup', 'aria-label': 'Tutup', html: I('x'), onclick: () => close() }),
      h('div', { class: 'fpv-title' }, h('b', { text: A.result ? 'Pre-Export' : 'Preview' }), A.info ? h('small', { text: A.info }) : null), bPre, bSave);
    const bottom = h('div', { class: 'fpv-bar fpv-bottom' }, seek, h('div', { class: 'fpv-ctl' }, bPlay, time, bLoop));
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
      if (!vid) { if (!rend) rend = new ML.Renderer(); rend.render(cv, proj, Math.min(t, Math.max(0, dur() - 0.001)), { maxSamples: 5, checker: proj.bg === 'transparent' }); }
      update();
    }
    function dropVideo() {
      if (!vid) return 0;
      const t = vid.currentTime || 0; vid.onplay = vid.onpause = vid.onended = vid.ontimeupdate = vid.onseeked = null; vid.pause(); vid.removeAttribute('src'); vid.load(); vid = null;
      URL.revokeObjectURL(url); url = null; return t;
    }
    function useLive() {
      const t = vid ? dropVideo() : P.t;
      sizeCanvas(); stage.replaceChildren(cv); P.seek(t); P.redraw(); label(); state();
    }
    function useVideo(blob, autoplay) {
      const t = now(); P.pause(); dropVideo();
      url = URL.createObjectURL(blob);
      vid = h('video', { class: 'fpv-media', playsinline: '', preload: 'auto' });
      vid.loop = bLoop.classList.contains('on');
      vid.onplay = vid.onpause = vid.onended = state; vid.ontimeupdate = vid.onseeked = update;
      vid.onloadedmetadata = () => { if (t > 0 && t < vid.duration - 0.1) vid.currentTime = t; if (autoplay) vid.play().catch(() => { }); state(); };
      vid.src = url; stage.replaceChildren(vid); label(); state();
    }
    function label() {
      if (!bPre) return;
      bPre.textContent = vid ? 'Pre-render ✓' : 'Pre-render'; bPre.classList.toggle('on', !!vid);
    }
    async function preToggle() {
      wake();
      if (vid) { useLive(); return; }
      P.pause(); const o = prv.preOpts(proj);
      const r = await prv.make(proj, o, 'pre', 'Pre-render preview');
      if (!r || closed) { if (!closed) { sizeCanvas(); P.seek(P.t); state(); } return; }
      useVideo(r.blob, true);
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
      if (!A.result) P.seek(t);
      if (P.onstate) P.onstate(false);
      if (A.onClose) A.onClose();
    }

    ML.$('#overlays').append(root); ML.pushBack(back); document.addEventListener('visibilitychange', onHide);
    P.onframe = drawLive; P.onstate = state;
    if (A.result) useVideo(A.result.blob, true);
    else { const r = prv.cached(proj, prv.preOpts(proj), 'pre'); if (r) useVideo(r.blob); else useLive(); }
    return { close };
  }
};
})();
