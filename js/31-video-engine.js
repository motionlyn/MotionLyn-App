'use strict';
/* v0.5.6: engine preview video. Suara video di-decode dulu lalu diputar lewat Web Audio (seperti layer audio, tidak ikut putus saat gambar melompat).
   Elemen <video> hanya untuk gambar: disiapkan sebelum klip mulai, maksimal MAXV bergerak bersamaan, yang jauh dilepas. */
(function () {
const MAXV = 4, BUDGET = 220e6, AHEAD = 1.2;
const bufs = new Map(), voices = new Map();
let used = 0, tail = Promise.resolve(), gen = 0;
const load = it => {
  if (bufs.has(it.id)) return;
  bufs.set(it.id, null);
  const g = gen;
  if ((it.size || 0) > 150e6) return; // file sangat besar: tetap pakai suara elemen video
  tail = tail.then(async () => {
    if (g !== gen) return;
    const b = await new OfflineAudioContext(2, 1, 32000).decodeAudioData(await it.blob.arrayBuffer());
    const n = b.length * b.numberOfChannels * 4;
    if (g === gen && used + n <= BUDGET) { used += n; bufs.set(it.id, b); }
  }).catch(() => { /* tanpa trek suara / gagal decode: pakai cara lama */ });
};
const stop = id => { const v = voices.get(id); if (!v) return; try { v.src.stop(); v.src.disconnect(); v.gain.disconnect(); } catch (e) { /* abaikan */ } voices.delete(id); };
const stopAll = () => [...voices.keys()].forEach(stop);
const sound = (L, buf, t) => {
  const c = ML.audio.ctx; if (!c) return;
  const vol = L.muted ? 0 : L.volume / 100, pos = L.trimIn + (t - L.start);
  let v = voices.get(L.id);
  if (v && (v.buf !== buf || Math.abs(v.off + (c.currentTime - v.at) - pos) > 0.15)) { stop(L.id); v = null; }
  if (v) { v.gain.gain.value = vol; return; }
  const wait = Math.max(0, L.start - t), off = L.trimIn + Math.max(0, t - L.start), len = L.start + L.dur - Math.max(t, L.start);
  if (len <= 0 || off >= buf.duration) return;
  const src = c.createBufferSource(), gain = c.createGain();
  src.buffer = buf; gain.gain.value = vol; src.connect(gain); gain.connect(ML.audio.master);
  src.start(c.currentTime + wait, off, len);
  voices.set(L.id, { src, gain, buf, off, at: c.currentTime + wait });
};
const release = (id, el) => { try { el.pause(); if (el._gain) el._gain.disconnect(); el.removeAttribute('src'); el.load(); } catch (e) { /* abaikan */ } ML.media.els.delete(id); };

const P = ML.player, oldSync = P.syncMedia, oldPause = P.pauseAll, oldDispose = ML.media.dispose;
P.syncMedia = function (playing) {
  if (ML.exporting) { stopAll(); ML.media.els.forEach(e => { e.muted = false; e.playbackRate = 1; }); return oldSync.call(this, playing); }
  const t = this.t, all = this.proj.layers, vids = all.filter(L => L.type === 'video');
  oldSync.call({ t, proj: { layers: all.filter(L => L.type === 'audio') } }, playing);
  const on = L => !L.hidden && t >= L.start && t < L.start + L.dur;
  const moving = new Set(vids.filter(on).slice(-MAXV).map(L => L.id)), ids = new Set(vids.map(L => L.id));
  voices.forEach((v, id) => { if (!ids.has(id)) stop(id); });
  for (const L of vids) {
    const it = ML.media.items.get(L.mediaId); if (!it) continue;
    load(it);
    const inR = on(L), ahead = L.start - t, near = !L.hidden && ahead > 0 && ahead < AHEAD;
    let el = ML.media.els.get(L.id);
    if (!inR && !near) {
      stop(L.id);
      if (el) { if (!el.paused) el.pause(); if (ahead > 4 || t > L.start + L.dur + 4) release(L.id, el); }
      continue;
    }
    el = ML.media.el(L); if (!el) continue;
    const buf = bufs.get(L.mediaId);
    el.muted = !!buf; if (!buf) ML.audio.setVolume(el, L);
    if (playing && buf && (inR || ahead < 0.2)) sound(L, buf, t); else stop(L.id);
    const target = L.trimIn + Math.max(0, t - L.start), d = el.currentTime - target;
    if (!inR || !playing) { if (!el.paused) el.pause(); if (!el.seeking && Math.abs(d) > 0.03) el.currentTime = target; continue; }
    if (buf && !moving.has(L.id)) { if (!el.paused) el.pause(); continue; } // tumpukan banyak: lapisan bawah diam, suara tetap jalan
    if (el.paused) { if (Math.abs(d) > 0.12) el.currentTime = target; el.play().catch(() => {}); }
    else if (Math.abs(d) > 0.8) { if (!el.seeking) el.currentTime = target; }
    else if (buf) el.playbackRate = Math.abs(d) > 0.06 ? ML.clamp(1 - d * 0.5, 0.85, 1.15) : 1; // kejar pelan tanpa melompat
  }
};
P.pauseAll = function () { stopAll(); return oldPause.call(this); };
ML.media.dispose = function () { stopAll(); gen++; bufs.clear(); used = 0; return oldDispose.call(this); };
})();
