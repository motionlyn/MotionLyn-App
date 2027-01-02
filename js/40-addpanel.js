'use strict';
/* v0.5.43: panel "Tambah layer" gaya Alight Motion (Bentuk, Media, Audio, Objek, Template)
   + pemilih foto/video & lagu yang bisa di-preview dulu sebelum ditambahkan. */
(function () {
const h = ML.h;
const svg = p => '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const IC = {
  shapes: '<rect x="3.5" y="3.5" width="6.5" height="6.5"/><path d="M17 3.5l3.8 6.5h-7.6z"/><circle cx="6.8" cy="17" r="3.4"/><path d="M17 20.8c-4.6-2.800000000000001-4.4-7-2-7 1.2 0 2 1.1 2 1.100000000000000s.8-1.1 2-1.1c2.4 0 2.6 4.2-2 7z"/>',
  media: '<rect x="6" y="3" width="15" height="14" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12"/><circle cx="11" cy="8" r="1.4"/><path d="M7 16l4-4 3 3 3-3 4 4"/>',
  music: '<path d="M9 17V5l11-2v11"/><circle cx="6" cy="17" r="3"/><circle cx="17" cy="14" r="3"/>',
  objek: '<path d="M8 3l5 9H3z"/><circle cx="15.500000000000000" cy="15.5" r="5.2"/><path d="M15 3.500000000000000h5.500000000000000v5H15z"/>',
  templ: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M10 9v12"/>',
  freehand: '<path d="M3 16c3-5 5-5 5.5-2.5S11 17 14 14"/><path d="M4 20.500000000000000h10"/><path d="M13.500000000000000 10.500000000000000L19 3l2.5 1.8-5.5 7.500000000000000-3 1z"/>',
  vector: '<path d="M12 3l6.500000000000000 8.500000000000000-3 6.500000000000000h-7l-3-6.500000000000000z"/><path d="M12 3v8"/><circle cx="12" cy="12.500000000000000" r="1.5"/><path d="M8 21h8"/>',
  textAa: '<path d="M2.500000000000000 19l5-13 5 13M4.500000000000000 14.500000000000000h6"/><path d="M15 7c1.5-1.300000000000000 5-1 5 1.5v5.500000000000000M20 10c-6 .2-6 4.500000000000000-2.500000000000000 4 1.5-.2 2.500000000000000-1.300000000000000 2.500000000000000-2.500000000000000"/>',
  camera: '<rect x="2.500000000000000" y="7" width="13.500000000000000" height="11" rx="2"/><path d="M16 11l5.500000000000000-3v9l-5.500000000000000-3"/>',
  nol: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M6 18L18 6"/>',
  egroup: '<path d="M5 5h14v14H5z" stroke-dasharray="2.5 3"/><circle cx="5" cy="5" r="1.500000000000000" fill="currentColor"/><circle cx="19" cy="5" r="1.5" fill="currentColor"/><circle cx="5" cy="19" r="1.5" fill="currentColor"/><circle cx="19" cy="19" r="1.5" fill="currentColor"/>',
  elem: '<path d="M9 3l5 9H4z"/><circle cx="15" cy="15" r="5.500000000000000"/>',
  folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M12 11v6M9 14h6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  multi: '<rect x="8" y="3" width="13" height="13" rx="2"/><path d="M16 21H5a2 2 0 0 1-2-2V8"/><path d="M11.500000000000000 9.500000000000000l2 2 4-4"/>',
  note: '<path d="M10 18V5c1 3 5 2.500000000000000 6 6"/><circle cx="7" cy="18" r="3"/>',
  album: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M11 15.500000000000000V8l4 1.500000000000000"/><circle cx="9.500000000000000" cy="15.500000000000000" r="1.500000000000000"/>',
  artist: '<circle cx="12" cy="9" r="4"/><path d="M5 20c1-4 4-6 7-6s6 2 7 6M8 9H6.500000000000000a5.500000000000000 5.500000000000000 0 0 1 11 0H16"/>'
};
const ic = n => IC[n] ? svg(IC[n]) : ML.icon(n);

/* ================= bentuk ================= */
const f1 = v => Math.round(v * 10) / 10;
const pol = (r, deg) => [f1(Math.cos(deg * Math.PI / 180) * r), f1(Math.sin(deg * Math.PI / 180) * r)];
const poly = pts => 'M' + pts.map(p => p[0] + ' ' + p[1]).join('L') + 'Z';
const ngon = (n, rot) => poly(Array.from({ length: n }, (_, i) => pol(100, rot + i * 360 / n)));
const starD = (n, inner) => poly(Array.from({ length: n * 2 }, (_, i) => pol(i % 2 ? inner : 100, -90 + i * 180 / n)));
const circ = (r, cw) => 'M' + (-r) + ' 0A' + r + ' ' + r + ' 0 1 ' + cw + ' ' + r + ' 0A' + r + ' ' + r + ' 0 1 ' + cw + ' ' + (-r) + ' 0Z';
const arcD = (r, ri, a, b) => {
  const p = pol(r, a), q = pol(r, b), s = pol(ri, b), t = pol(ri, a), big = b - a > 180 ? 1 : 0;
  return 'M' + p.join(' ') + 'A' + r + ' ' + r + ' 0 ' + big + ' 1 ' + q.join(' ') + 'L' + s.join(' ') + 'A' + ri + ' ' + ri + ' 0 ' + big + ' 0 ' + t.join(' ') + 'Z';
};
const flowerD = n => {
  let d = 'M' + pol(46, -90 - 180 / n).join(' ');
  for (let i = 0; i < n; i++) { const a = -90 + i * 360 / n; d += 'C' + pol(122, a - 24).join(' ') + ' ' + pol(122, a + 24).join(' ') + ' ' + pol(46, a + 180 / n).join(' '); }
  return d + 'Z';
};
const stampD = () => {
  const n = 7, s = 200 / n, r = 9;
  let d = 'M-100 -100';
  const side = (x, y, dx, dy) => { for (let i = 0; i < n; i++) { const c = (i + .5) * s, a = [x + dx * (c - r), y + dy * (c - r)], b = [x + dx * (c + r), y + dy * (c + r)]; d += 'L' + f1(a[0]) + ' ' + f1(a[1]) + 'A' + r + ' ' + r + ' 0 0 0 ' + f1(b[0]) + ' ' + f1(b[1]); } d += 'L' + (x + dx * 200) + ' ' + (y + dy * 200); };
  side(-100, -100, 1, 0); side(100, -100, 0, 1); side(100, 100, -1, 0); side(-100, 100, 0, -1);
  return d + 'Z';
};
/* koordinat -100..100; yang punya `kind` memakai bentuk bawaan (bisa diatur sudutnya) */
const SHAPES = [
  { id: 'circle', name: 'Lingkaran', kind: 'ellipse', d: circ(100, 1) },
  { id: 'round', name: 'Persegi bulat', kind: 'rect', radius: .18, d: 'M-64 -100L64 -100Q100 -100 100 -64L100 64Q100 100 64 100L-64 100Q-100 100 -100 64L-100 -64Q-100 -100 -64 -100Z' },
  { id: 'plus', name: 'Plus', d: poly([[-33, -100], [33, -100], [33, -33], [100, -33], [100, 33], [33, 33], [33, 100], [-33, 100], [-33, 33], [-100, 33], [-100, -33], [-33, -33]]) },
  { id: 'arc', name: 'Busur', d: arcD(100, 72, -45, 260) },
  { id: 'triangle', name: 'Segitiga', kind: 'triangle', d: 'M0 -100L100 100L-100 100Z' },
  { id: 'bubble', name: 'Balon kata', d: 'M-86 -96L86 -96Q100 -96 100 -82L100 40Q100 54 86 54L24 54L-36 100L-36 54L-86 54Q-100 54 -100 40L-100 -82Q-100 -96 -86 -96Z' },
  { id: 'drop', name: 'Tetesan', d: 'M0 -100C28 -58 74 -12 74 28C74 68 41 100 0 100C-41 100 -74 68 -74 28C-74 -12 -28 -58 0 -100Z' },
  { id: 'pie', name: 'Pie', d: 'M0 0L0 -100A100 100 0 1 1 -100 0Z' },
  { id: 'hexagon', name: 'Segi enam', d: ngon(6, -90) },
  { id: 'flower', name: 'Bunga', d: flowerD(5) },
  { id: 'arrow', name: 'Panah', d: poly([[-100, 72], [28, -56], [-22, -74], [-16, -100], [100, -100], [100, 16], [74, 22], [56, -28], [-72, 100]]) },
  { id: 'trapezoid', name: 'Trapesium', d: poly([[-60, -100], [60, -100], [100, 100], [-100, 100]]) },
  { id: 'crescent', name: 'Bulan sabit', d: 'M30 -100C-42 -94 -90 -52 -90 0C-90 52 -42 94 30 100C-6 76 -24 40 -24 0C-24 -40 -6 -76 30 -100Z' },
  { id: 'cloud', name: 'Awan', d: 'M-60 70C-84 70 -100 52 -100 30C-100 10 -86 -6 -66 -8C-68 -44 -40 -70 -6 -70C22 -70 44 -54 52 -30C80 -32 100 -8 100 20C100 48 82 70 56 70Z' },
  { id: 'square', name: 'Persegi', kind: 'rect', d: 'M-100 -100L100 -100L100 100L-100 100Z' },
  { id: 'star', name: 'Bintang', kind: 'star', d: starD(5, 42) },
  { id: 'line', name: 'Garis', d: poly([[-100, 92], [92, -100], [100, -92], [-92, 100]]) },
  { id: 'bar', name: 'Batang', d: poly([[-100, 72], [72, -100], [100, -72], [-72, 100]]) },
  { id: 'ell', name: 'Bentuk L', d: poly([[-100, -100], [-28, -100], [-28, 28], [100, 28], [100, 100], [-100, 100]]) },
  { id: 'stamp', name: 'Perangko', d: stampD() },
  { id: 'heart', name: 'Hati', d: 'M0 100C-60 56 -100 18 -100 -36C-100 -74 -72 -96 -46 -96C-24 -96 -7 -82 0 -64C7 -82 24 -96 46 -96C72 -96 100 -74 100 -36C100 18 60 56 0 100Z' },
  { id: 'pentagon', name: 'Segi lima', d: ngon(5, -90) },
  { id: 'octagon', name: 'Segi delapan', d: ngon(8, -67.5) },
  { id: 'diamond', name: 'Belah ketupat', d: poly([[0, -100], [100, 0], [0, 100], [-100, 0]]) },
  { id: 'ring', name: 'Cincin', d: circ(100, 1) + circ(66, 0) },
  { id: 'half', name: 'Setengah lingkaran', d: 'M-100 50A100 100 0 0 1 100 50Z' },
  { id: 'para', name: 'Jajar genjang', d: poly([[-52, -100], [100, -100], [52, 100], [-100, 100]]) },
  { id: 'rtri', name: 'Segitiga siku', d: poly([[-100, -100], [100, 100], [-100, 100]]) },
  { id: 'cross', name: 'Silang', d: poly([[-100, -64], [-64, -100], [0, -36], [64, -100], [100, -64], [36, 0], [100, 64], [64, 100], [0, 36], [-64, 100], [-100, 64], [-36, 0]]) },
  { id: 'bolt', name: 'Petir', d: poly([[12, -100], [-66, 16], [-8, 16], [-22, 100], [66, -22], [6, -22]]) },
  { id: 'burst', name: 'Ledakan', d: starD(14, 74) },
  { id: 'spark', name: 'Kilau', d: 'M0 -100Q10 -10 100 0Q10 10 0 100Q-10 10 -100 0Q-10 -10 0 -100Z' },
  { id: 'star6', name: 'Bintang 6', d: starD(6, 56) },
  { id: 'right', name: 'Panah kanan', d: poly([[-100, -34], [16, -34], [16, -86], [100, 0], [16, 86], [16, 34], [-100, 34]]) },
  { id: 'chevron', name: 'Chevron', d: poly([[-70, -100], [4, -100], [80, 0], [4, 100], [-70, 100], [6, 0]]) },
  { id: 'check', name: 'Centang', d: poly([[-100, 4], [-66, -30], [-34, 2], [66, -82], [100, -46], [-34, 76]]) },
  { id: 'capsule', name: 'Kapsul', d: 'M-48 -52L48 -52C77 -52 100 -29 100 0C100 29 77 52 48 52L-48 52C-77 52 -100 29 -100 0C-100 -29 -77 -52 -48 -52Z' },
  { id: 'frame', name: 'Bingkai', d: 'M-100 -100L100 -100L100 100L-100 100ZM-72 -72L-72 72L72 72L72 -72Z' },
  { id: 'shield', name: 'Perisai', d: 'M0 -100L86 -68L86 6C86 52 50 84 0 100C-50 84 -86 52 -86 6L-86 -68Z' }
];
ML.SHAPES = SHAPES;
const shapeSvg = d => '<svg viewBox="-110 -110 220 220"><path d="' + d + '" fill="currentColor"/></svg>';

/* ================= sumber media ================= */
/* metode galeri ada di jembatan "MotionLynNative" (kelas NativeSave), BUKAN "AndroidBridge". v0.5.43 salah pakai: galeri di HP selalu kosong. */
const NB = () => window.MotionLynNative;
const native = () => !!(NB() && NB().mediaList);
const waiting = {}; let permCbs = [], seq = 0;
window.__mlMedia = (id, data) => { const w = waiting[id]; if (w) { delete waiting[id]; w(data); } };
window.__mlMediaPerm = () => permCbs.forEach(f => { try { f(); } catch (e) { /* abaikan */ } });
const cache = { visual: null, audio: null };
const picked = { visual: [], audio: [] }; // file yang dipilih manual selama sesi ini
const recent = () => { try { return JSON.parse(ML.lsGet('ml.recentmedia') || '[]'); } catch (e) { return []; } };
const addRecent = it => { if (it.key[0] !== 'w') ML.lsSet('ml.recentmedia', JSON.stringify([it.key, ...recent().filter(k => k !== it.key)].slice(0, 30))); };
const mmss = s => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60); return ML.pad(m) + ':' + ML.pad(s % 60); };

async function fetchFile(url, name, mime) {
  const r = await fetch(url); if (!r.ok) throw new Error('File tidak bisa dibaca: ' + name);
  const b = await r.blob(); return new File([b], name, { type: mime || b.type });
}
const srcUrl = (k, id) => '/mocmedia/f/' + k + '/' + id;
function mapVisual(r) {
  const [id, k, name, folder, date, size, dur, w, hh, mime] = r, src = srcUrl(k, id);
  return { key: k + id, kind: k === 'v' ? 'video' : 'image', name: name || (k + id), folder: folder || 'Lainnya', date, size, dur: dur / 1000, w, h: hh, mime, src, thumb: '/mocmedia/t/' + k + '/' + id + '?s=256', file: () => fetchFile(src, name, mime) };
}
function mapAudio(r) {
  const [id, name, title, artist, album, dur, size, date, mime, folder] = r, src = srcUrl('a', id);
  return { key: 'a' + id, kind: 'audio', name: name || title || ('a' + id), title: title || name, artist: artist || '<unknown>', album: album || '<unknown>', folder: folder || 'Lainnya', date, size, dur: dur / 1000, mime, src, file: () => fetchFile(src, name || (title + '.mp3'), mime) };
}
/** null = belum ada izin */
async function load(type) {
  if (!native()) return picked[type].slice();
  if (!cache[type]) {
    if (!NB().mediaHas(type)) return null;
    const data = await new Promise(res => {
      const id = type + (++seq); waiting[id] = res; NB().mediaList(id, type);
      setTimeout(() => { if (waiting[id]) { delete waiting[id]; res({ error: 'waktu habis' }); } }, 30000);
    });
    if (data.error) throw new Error(data.error);
    cache[type] = data.items.map(type === 'audio' ? mapAudio : mapVisual).sort((a, b) => b.date - a.date);
  }
  return picked[type].concat(cache[type]);
}
/** pilih file manual (web, atau file di luar galeri); hasilnya masuk daftar dan bisa di-preview */
async function pickManual(type) {
  const files = await ML.pickFiles(type === 'audio' ? 'audio/*,video/*,.mp3,.m4a,.wav,.ogg,.opus,.flac,.aac' : 'image/*,video/*', true);
  const out = [];
  for (const f of files) {
    let kind = ML.kindOf(f);
    if (type === 'audio') kind = 'audio';
    const url = URL.createObjectURL(f), it = { key: 'w' + (++seq), kind: kind || 'image', name: f.name, title: f.name.replace(/\.[^.]+$/, ''), artist: '<unknown>', album: '<unknown>', folder: 'Dipilih', date: Date.now() / 1000, size: f.size, dur: 0, mime: f.type, src: url, thumb: kind === 'video' ? null : url, file: async () => f };
    if (it.kind !== 'image') it.dur = await new Promise(res => { const a = document.createElement(it.kind === 'video' ? 'video' : 'audio'); a.preload = 'metadata'; a.onloadedmetadata = () => res(isFinite(a.duration) ? a.duration : 0); a.onerror = () => res(0); setTimeout(() => res(0), 5000); a.src = url; });
    picked[type].unshift(it); out.push(it);
  }
  return out;
}
const thumbEl = it => {
  if (it.thumb) { const im = h('img', { loading: 'lazy', decoding: 'async', alt: '', src: it.thumb }); im.onerror = () => { im.replaceWith(h('i', { html: ic(it.kind === 'video' ? 'video' : 'image') })); }; return im; }
  const v = h('video', { preload: 'metadata', playsinline: '', src: it.src + '#t=0.1' }); v.muted = true; return v;
};
/** isi bertahap supaya galeri ribuan foto tidak membuat HP berat */
function lazyFill(box, list, make, horizontal, step = 48) {
  let n = 0;
  const more = () => { const part = list.slice(n, n + step); n += part.length; box.append(...part.map(make)); };
  box.onscroll = () => { if (n < list.length && (horizontal ? box.scrollLeft + box.clientWidth > box.scrollWidth - 300 : box.scrollTop + box.clientHeight > box.scrollHeight - 400)) more(); };
  more();
}
const needPerm = (type, again) => {
  const box = h('div', { class: 'addp-empty' },
    h('p', { text: type === 'audio' ? 'Izinkan akses audio supaya lagu di HP muncul di sini.' : 'Izinkan akses galeri supaya foto & video muncul di sini.' }),
    h('button', { class: 'btn primary', text: 'Izinkan', onclick: () => NB().mediaRequest(type) }));
  permCbs = [() => { if (NB().mediaHas(type)) { permCbs = []; cache[type] = null; again(); } }];
  return box;
};

/* ================= preview suara ================= */
const Pv = {
  a: null, key: null, url: null,
  stop() {
    if (this.a) { this.a.onended = this.a.onerror = this.a.ontimeupdate = this.a.onpause = this.a.onplay = null; this.a.pause(); this.a.removeAttribute('src'); this.a.load(); }
    if (this.url) URL.revokeObjectURL(this.url);
    this.a = this.url = this.key = null; this.paint();
  },
  paint() {
    const a = this.a, p = a && a.duration ? a.currentTime / a.duration : 0;
    document.querySelectorAll('[data-pv]').forEach(el => {
      const on = el.dataset.pv === this.key;
      el.classList.toggle('playing', on && !!a && !a.paused);
      el.style.setProperty('--p', (on ? Math.round(p * 360) : 0) + 'deg');
      const b = el.querySelector('.pv-ic'); if (b) { const want = on && a && !a.paused ? 'pause' : 'play'; if (b.dataset.s !== want) { b.dataset.s = want; b.innerHTML = ML.icon(want); } }
    });
  },
  async toggle(it) {
    if (this.key === it.key && this.a) { if (this.a.paused) this.a.play().catch(() => { }); else this.a.pause(); return; }
    this.stop(); this.key = it.key; this.paint();
    try {
      let src = it.src;
      if (src.startsWith('/mocmedia/')) { // dibaca utuh dulu: pemutaran & geser pasti lancar
        const b = await (await fetch(src)).blob(); if (this.key !== it.key) return;
        src = this.url = URL.createObjectURL(new Blob([b], { type: it.mime || 'audio/mpeg' }));
      }
      const a = this.a = new Audio(src);
      a.ontimeupdate = a.onplay = a.onpause = () => this.paint();
      a.onended = () => this.stop();
      a.onerror = () => { ML.toast('File ini tidak bisa diputar'); this.stop(); };
      await a.play();
    } catch (e) { if (this.key === it.key) { ML.toast('File ini tidak bisa diputar'); this.stop(); } }
  }
};
const playBtn = (it, cls) => { const b = h('button', { class: 'pv-btn ' + (cls || ''), 'aria-label': 'Putar ' + it.name, onclick: e => { e.stopPropagation(); Pv.toggle(it); } }, h('span', { class: 'pv-ic', html: ML.icon('play') })); b.dataset.pv = it.key; return b; };
const hue = s => { let n = 0; for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 360; return n; };
const art = it => { const a = hue(it.key + it.name); return 'linear-gradient(160deg,hsl(' + a + ',45%,62%),hsl(' + (a + 70) % 360 + ',45%,42%))'; };

/* ================= layar penuh ================= */
function overlay(cls, onBack) {
  const el = h('div', { class: 'mfull ' + cls });
  let closed = false;
  const close = () => { if (closed) return; closed = true; ML.popBack(back); el.remove(); };
  const back = () => { if (onBack && onBack()) return true; close(); return true; };
  ML.$('#overlays').append(el); ML.pushBack(back);
  return { el, close, back };
}

/** daftar folder; resolve nama folder atau null */
function folderList(items, cur) {
  return new Promise(res => {
    const map = new Map();
    items.forEach(it => { const f = map.get(it.folder) || { n: 0, it }; f.n++; map.set(it.folder, f); });
    let done = false; const fin = v => { if (done) return; done = true; ov.close(); res(v); };
    const ov = overlay('mfolders', () => { fin(null); return true; });
    const row = (name, val, n, it) => h('button', { class: 'mrow' + (cur === val ? ' on' : ''), onclick: () => fin(val) }, h('span', { class: 'mrow-th' }, it ? thumbEl(it) : h('i', { html: ic('folder') })), h('span', { class: 'mrow-t' }, h('b', { text: name }), h('small', { text: String(n) })));
    const list = h('div', { class: 'mfull-body' }, row('Semua', '', items.length, items[0]), [...map.entries()].sort((a, b) => b[1].n - a[1].n).map(([name, f]) => row(name, name, f.n, f.it)));
    ov.el.append(h('header', {}, h('button', { class: 'icon-btn', html: ML.icon('x'), 'aria-label': 'Tutup', onclick: () => fin(null) }), h('b', { text: 'Pilih folder' })), list);
  });
}

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // tanpa ikon play raksasa bawaan WebView
/** pemutar ringkas: ketuk untuk putar/jeda, garis waktu bisa digeser; tidak ada menu Download bawaan */
function videoPlayer(v, it) {
  const ico = h('span', { class: 'mpv-play', html: ML.icon('play') }), fill = h('b'), bar = h('div', { class: 'mpv-bar' }, h('i', {}, fill)), time = h('span');
  const box = h('div', { class: 'mpv', role: 'button', 'aria-label': 'Putar atau jeda' }, v, ico, h('div', { class: 'mpv-foot', onclick: e => e.stopPropagation() }, bar, time));
  const dur = () => isFinite(v.duration) && v.duration > 0 ? v.duration : it.dur || 0;
  const paint = () => { const d = dur(); fill.style.width = (d ? Math.min(100, v.currentTime / d * 100) : 0) + '%'; time.textContent = mmss(v.currentTime) + ' / ' + mmss(d); box.classList.toggle('playing', !v.paused); };
  v.addEventListener('loadedmetadata', () => { try { if (v.paused) v.currentTime = Math.min(0.1, dur() / 2); } catch (e) { /* abaikan */ } paint(); });
  ['timeupdate', 'play', 'pause', 'ended', 'seeked'].forEach(n => v.addEventListener(n, paint));
  box.onclick = () => { if (v.paused) { Pv.stop(); v.play().catch(() => ML.toast('Video ini tidak bisa diputar')); } else v.pause(); };
  const seek = e => { const r = bar.getBoundingClientRect(), d = dur(); if (d && r.width) { v.currentTime = ML.clamp((e.clientX - r.left) / r.width, 0, 1) * d; paint(); } };
  bar.addEventListener('pointerdown', e => { e.preventDefault(); bar.setPointerCapture(e.pointerId); seek(e); });
  bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) seek(e); });
  paint(); return box;
}

/** pemilih foto/video: preview besar di atas, galeri di bawah */
function visualPicker(A, items, opt = {}) {
  let folder = opt.folder || '', multi = false, sel = opt.item || null, dur = +(ML.lsGet('ml.defdur') || 5);
  const chosen = [];
  const ov = overlay('mpick');
  const title = h('button', { class: 'mpick-folder', onclick: async () => { const f = await folderList(items, folder); if (f === null) return; folder = f; const l = list(); sel = l[0] || null; grid(); preview(); } });
  const bMulti = h('button', { class: 'icon-btn', html: ic('multi'), title: 'Pilih banyak', 'aria-label': 'Pilih banyak', onclick: () => { multi = !multi; chosen.length = 0; if (multi && sel) chosen.push(sel); bMulti.classList.toggle('act', multi); marks(); } });
  const bAdd = h('button', { class: 'icon-btn mpick-add', html: ML.icon('plus'), title: 'Tambahkan', 'aria-label': 'Tambahkan', onclick: () => add() });
  const stage = h('div', { class: 'mpick-stage' }), info = h('div', { class: 'mpick-info' }), durBar = h('div', { class: 'mpick-dur' }), gridBox = h('div', { class: 'mpick-grid' });
  const closeAll = () => { const v = stage.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } ov.close(); };
  const list = () => folder ? items.filter(i => i.folder === folder) : items;
  function preview() {
    const old = stage.querySelector('video'); if (old) { old.pause(); old.removeAttribute('src'); old.load(); }
    info.textContent = sel ? sel.name : ''; bAdd.disabled = !sel;
    if (!sel) { stage.replaceChildren(h('p', { class: 'addp-empty', text: 'Belum ada media.' })); durBar.replaceChildren(); return; }
    if (sel.kind === 'video') {
      const it = sel, v = h('video', { playsinline: '', preload: 'auto', src: it.src, poster: BLANK, disablepictureinpicture: '' });
      let tried = false;
      v.onerror = async () => {
        if (tried || !it.src.startsWith('/mocmedia/') || it.size > 200e6) { info.textContent = it.name + ' · preview tidak bisa diputar (tetap bisa ditambahkan)'; return; }
        tried = true; try { const b = await (await fetch(it.src)).blob(); if (sel === it) v.src = URL.createObjectURL(new Blob([b], { type: it.mime || 'video/mp4' })); } catch (e) { /* biarkan */ }
      };
      stage.replaceChildren(videoPlayer(v, it));
      durBar.replaceChildren(h('span', { text: 'Video · durasi ' + mmss(it.dur) }));
    } else {
      stage.replaceChildren(h('img', { src: sel.src, alt: sel.name }));
      const val = h('b', { text: dur + ' dtk' });
      durBar.replaceChildren(h('span', { text: 'Lama tampil' }), h('input', { class: 'sld', type: 'range', min: .5, max: 30, step: .5, value: dur, oninput: e => { dur = +e.target.value; val.textContent = dur + ' dtk'; } }), val);
    }
  }
  function marks() {
    gridBox.querySelectorAll('.mcell').forEach(c => {
      const i = chosen.findIndex(x => x.key === c.dataset.k);
      c.classList.toggle('on', multi ? i >= 0 : !!sel && sel.key === c.dataset.k);
      c.querySelector('.mnum').textContent = multi && i >= 0 ? i + 1 : '';
    });
  }
  function cell(it) {
    const c = h('button', { class: 'mcell', title: it.name, onclick: () => {
      if (multi) { const i = chosen.findIndex(x => x.key === it.key); if (i >= 0) chosen.splice(i, 1); else chosen.push(it); }
      sel = it; preview(); marks();
    } }, thumbEl(it), it.kind === 'video' ? h('span', { class: 'mdur', text: mmss(it.dur) }) : null, h('span', { class: 'mnum' }));
    c.dataset.k = it.key;
    return c;
  }
  function grid() {
    title.innerHTML = ''; title.append(h('span', { text: folder || 'Semua' }), h('i', { html: ML.icon('chevd') }));
    gridBox.replaceChildren(); gridBox.scrollTop = 0;
    const l = list(); let shown = 0;
    lazyFill(gridBox, l, it => { const c = cell(it); if (++shown % 48 === 0) setTimeout(marks, 0); return c; });
    marks();
  }
  async function add() {
    const todo = multi && chosen.length ? chosen.slice() : sel ? [sel] : [];
    if (!todo.length) return;
    closeAll(); await A.addItems(todo, 'visual', { dur });
  }
  ov.el.append(h('header', {}, h('button', { class: 'icon-btn', html: ML.icon('x'), 'aria-label': 'Tutup', onclick: closeAll }), title, h('span', { class: 'grow' }),
    h('button', { class: 'icon-btn', html: ic('file'), title: 'Pilih dari file', 'aria-label': 'Pilih dari file', onclick: async () => { const got = await pickManual('visual'); if (!got.length) return; items = got.concat(items); folder = ''; sel = got[0]; grid(); preview(); } }), bMulti, bAdd),
    stage, info, durBar, gridBox);
  if (!sel) sel = list()[0] || null;
  grid(); preview();
}

/** pustaka lagu: kategori → daftar, tiap lagu bisa diputar dulu */
function audioBrowser(A, items) {
  const stack = [{ t: 'home' }];
  const ov = overlay('maudio', () => { if (stack.length > 1) { stack.pop(); draw(); return true; } Pv.stop(); return false; });
  const title = h('b'), nav = h('button', { class: 'icon-btn', onclick: () => ov.back() }), body = h('div', { class: 'mfull-body' });
  const close = () => { Pv.stop(); ov.close(); };
  const song = it => h('div', { class: 'msong' }, h('span', { class: 'msong-art', style: { background: art(it) } }, playBtn(it)),
    h('span', { class: 'mrow-t' }, h('b', { text: it.title }), h('small', { text: it.artist }), h('small', { text: mmss(it.dur) })),
    h('button', { class: 'icon-btn', html: ML.icon('plus'), 'aria-label': 'Tambahkan ' + it.name, onclick: async () => { close(); await A.addItems([it], 'audio'); } }));
  const group = field => { const m = new Map(); items.forEach(i => { if (!m.has(i[field])) m.set(i[field], []); m.get(i[field]).push(i); }); return m; };
  function draw() {
    const top = stack[stack.length - 1];
    nav.innerHTML = ML.icon(stack.length > 1 ? 'back' : 'x'); nav.setAttribute('aria-label', stack.length > 1 ? 'Kembali' : 'Tutup');
    body.replaceChildren(); body.scrollTop = 0; body.onscroll = null;
    if (top.t === 'home') {
      title.textContent = 'Audio';
      const cat = (icon, name, n, fn) => h('button', { class: 'mrow cat', onclick: fn }, h('span', { class: 'mrow-th', html: ic(icon) }), h('span', { class: 'mrow-t' }, h('b', { text: name }), n === '' ? null : h('small', { text: String(n) })), h('span', { class: 'chev', text: '›' }));
      const go = (t, extra) => () => { stack.push(Object.assign({ t }, extra)); draw(); };
      body.append(cat('music', 'Lagu', items.length, go('songs', { list: items, name: 'Lagu' })), cat('album', 'Album', group('album').size, go('group', { field: 'album', name: 'Album' })),
        cat('artist', 'Artis', group('artist').size, go('group', { field: 'artist', name: 'Artis' })), cat('folder', 'Folder', group('folder').size, go('group', { field: 'folder', name: 'Folder' })),
        cat('file', 'Pilih dari file', '', async () => { const got = await pickManual('audio'); if (!got.length) return; items = got.concat(items); stack.push({ t: 'songs', list: got, name: 'Dipilih' }); draw(); }));
    } else if (top.t === 'group') {
      title.textContent = top.name;
      for (const [name, l] of [...group(top.field).entries()].sort((a, b) => a[0].localeCompare(b[0]))) body.append(h('button', { class: 'mrow cat', onclick: () => { stack.push({ t: 'songs', list: l, name }); draw(); } }, h('span', { class: 'mrow-th', html: ic(top.field === 'artist' ? 'artist' : top.field === 'folder' ? 'folder' : 'album') }), h('span', { class: 'mrow-t' }, h('b', { text: name }), h('small', { text: String(l.length) })), h('span', { class: 'chev', text: '›' })));
    } else {
      title.textContent = top.name;
      if (!top.list.length) body.append(h('p', { class: 'addp-empty', text: 'Tidak ada lagu.' }));
      let n = 0; lazyFill(body, top.list, it => { if (++n % 40 === 0) setTimeout(() => Pv.paint(), 0); return song(it); }, false, 40);
      Pv.paint();
    }
  }
  ov.el.append(h('header', {}, nav, title), body);
  draw();
}

/* ================= panel ================= */
let cur = null;
const TABS = [['bentuk', 'Bentuk', 'shapes'], ['media', 'Media', 'media'], ['audio', 'Audio', 'music'], ['objek', 'Objek / Elemen', 'objek'], ['template', 'Template', 'templ']];

function open(A) {
  if (cur) { cur.close(); return null; }
  cache.visual = cache.audio = null; // foto/lagu baru ikut muncul
  let tab = ML.lsGet('ml.addtab') || 'bentuk'; if (!TABS.some(t => t[0] === tab)) tab = 'bentuk';
  let folder = '', token = 0;
  const body = h('div', { class: 'addp-body' });
  const tabBtns = TABS.map(([k, l, icon]) => h('button', { class: 'addp-tab', html: ic(icon) + '<span>' + l + '</span>', onclick: () => { tab = k; ML.lsSet('ml.addtab', k); Pv.stop(); draw(); } }));
  const sideBtn = (icon, label, fn) => h('button', { class: 'addp-sbtn', 'aria-label': label || 'Tutup', html: ic(icon) + (label ? '<span>' + label + '</span>' : ''), onclick: fn });
  const el = h('div', { class: 'addp' },
    h('div', { class: 'addp-main' }, h('div', { class: 'addp-tabs' }, tabBtns), body),
    h('div', { class: 'addp-side' },
      sideBtn('freehand', 'Gambar Freehand', () => { close(); A.freehand(); }),
      sideBtn('vector', 'Gambar Vektor', () => { close(); A.vector(); }),
      sideBtn('textAa', 'Teks', () => { close(); A.addText(); }),
      sideBtn('x', '', () => close())));
  const cell = () => { // baris thumbnail mengisi tinggi panel (2 baris, 3 bila panel tinggi)
    const free = el.clientHeight - 63, rows = free >= 250 ? 3 : 2;
    el.style.setProperty('--rows', rows); el.style.setProperty('--cell', Math.max(56, Math.floor((free - (rows - 1) * 3) / rows)) + 'px');
  };
  const size = () => {
    if (A.desk()) { el.style.height = ''; cell(); return; }
    const free = A.root.clientHeight - (A.tl.offsetTop + 26);
    el.style.height = Math.round(ML.clamp(free, 268, Math.min(340, A.root.clientHeight * .6))) + 'px';
    cell();
  };
  let closed = false;
  function close() {
    if (closed) return; closed = true; cur = null; token++; permCbs = [];
    Pv.stop(); ML.popBack(back); window.removeEventListener('resize', size); el.remove();
  }
  const back = () => { close(); return true; };

  const tile = (icon, label, fn, cls) => h('button', { class: 'addp-tile ' + (cls || ''), onclick: fn }, h('i', { html: ic(icon) }), h('span', { text: label }));
  const panes = {
    bentuk() {
      const per = window.innerWidth >= 340 ? 21 : 18, pages = [];
      for (let i = 0; i < SHAPES.length; i += per) pages.push(SHAPES.slice(i, i + per));
      const amList = ML.editVer() === 'am' && ML.AM_SHAPES ? Object.values(ML.AM_SHAPES) : [];
      const dots = h('div', { class: 'addp-dots' });
      const pager = h('div', { class: 'addp-pages' }, pages.map(p => h('div', { class: 'addp-page' + (per === 18 ? ' six' : '') }, p.map(s => h('button', { class: 'shape-btn', title: s.name, 'aria-label': s.name, html: shapeSvg(s.d), onclick: () => { close(); A.addShape(s); } })))));
      if (amList.length) pager.append(h('div', { class: 'addp-page am' }, amList.map(d => h('button', { class: 'shape-btn txt', text: d.name, onclick: () => { close(); A.addAmShape(d); } }))));
      const n = pager.children.length;
      const paint = () => { const i = Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth)); dots.replaceChildren(...Array.from({ length: n }, (_, k) => h('i', { class: k === i ? 'on' : '' }))); };
      pager.onscroll = paint; paint();
      return [pager, dots];
    },
    media() {
      const row = h('div', { class: 'addp-row' }), grid = h('div', { class: 'addp-grid' }), my = token;
      const fill = items => {
        const l = folder ? items.filter(i => i.folder === folder) : items;
        grid.replaceChildren(); grid.scrollLeft = 0;
        if (!l.length) grid.append(h('p', { class: 'addp-empty', text: native() ? 'Belum ada foto atau video.' : 'Ketuk “Pilih file” untuk menambahkan foto atau video.' }));
        lazyFill(grid, l, it => h('button', { class: 'mcell', title: it.name, onclick: () => visualPicker(A2, items, { item: it, folder }) }, thumbEl(it), it.kind === 'video' ? h('span', { class: 'mdur', text: mmss(it.dur) }) : null), true, 40);
      };
      let all = [];
      const folderBtn = h('button', { class: 'addp-tile folder', onclick: async () => { const f = await folderList(all, folder); if (f === null) return; folder = f; folderBtn.firstChild.textContent = f || 'Semua'; fill(all); } }, h('span', { text: folder || 'Semua' }), h('i', { html: ML.icon('chevd') }));
      const cols = h('div', { class: 'addp-col' }, tile('grid', 'Lihat Semua', () => visualPicker(A2, all, { folder })), folderBtn,
        tile('file', 'Pilih file', async () => { const got = await pickManual('visual'); if (!got.length) return; all = (await load('visual')) || got; visualPicker(A2, all, { item: got[0] }); fill(all); }, 'small'));
      row.append(cols, grid);
      grid.append(h('p', { class: 'addp-empty', text: 'Memuat galeri…' }));
      load('visual').then(items => {
        if (my !== token) return;
        if (items === null) { grid.replaceChildren(needPerm('visual', () => draw())); return; }
        all = items; fill(items);
      }).catch(e => { if (my === token) grid.replaceChildren(h('p', { class: 'addp-empty', text: 'Galeri gagal dibaca: ' + e.message })); });
      return [row];
    },
    audio() {
      const row = h('div', { class: 'addp-row' }), grid = h('div', { class: 'addp-grid audio' }), my = token;
      let all = [];
      const cols = h('div', { class: 'addp-col' }, tile('grid', 'Lihat Semua', () => { Pv.stop(); audioBrowser(A2, all); }),
        tile('mic', 'Rekam', () => { Pv.stop(); close(); A.record(); }),
        tile('file', 'Pilih file', async () => { const got = await pickManual('audio'); if (!got.length) return; all = (await load('audio')) || got; fill(all); }, 'small'));
      const fill = items => {
        const rec = recent(), used = items.filter(i => rec.includes(i.key)).sort((a, b) => rec.indexOf(a.key) - rec.indexOf(b.key));
        const l = used.concat(items.filter(i => !rec.includes(i.key)));
        grid.replaceChildren(); grid.scrollLeft = 0;
        if (!l.length) grid.append(h('p', { class: 'addp-empty', text: native() ? 'Belum ada lagu di HP.' : 'Ketuk “Pilih file” untuk menambahkan lagu.' }));
        let n = 0;
        lazyFill(grid, l, it => {
          if (++n % 24 === 0) setTimeout(() => Pv.paint(), 0);
          const c = h('div', { class: 'acard', style: { background: art(it) }, onclick: () => Pv.toggle(it) },
            h('b', { text: it.title }), h('small', { text: mmss(it.dur) }), h('span', { class: 'wave' }),
            rec.includes(it.key) ? h('i', { class: 'used', html: ic('clock') }) : null, playBtn(it, 'mini'),
            h('button', { class: 'aadd', html: ML.icon('plus'), 'aria-label': 'Tambahkan ' + it.name, onclick: async e => { e.stopPropagation(); close(); await A.addItems([it], 'audio'); } }));
          c.dataset.pv = it.key;
          return c;
        }, true, 24);
        Pv.paint();
      };
      row.append(cols, grid);
      grid.append(h('p', { class: 'addp-empty', text: 'Memuat lagu…' }));
      load('audio').then(items => {
        if (my !== token) return;
        if (items === null) { grid.replaceChildren(needPerm('audio', () => draw())); return; }
        all = items; fill(items);
      }).catch(e => { if (my === token) grid.replaceChildren(h('p', { class: 'addp-empty', text: 'Lagu gagal dibaca: ' + e.message })); });
      return [row];
    },
    objek() {
      const o = (icon, label, fn) => h('button', { class: 'obj-btn', onclick: () => { close(); fn(); } }, h('i', { html: ic(icon) }), h('span', { text: label }));
      return [h('div', { class: 'addp-obj' },
        o('camera', 'Kamera', () => A.addK3('camera')), o('nol', 'Nol', () => A.addK3('null')), o('egroup', 'Grup Kosong', A.emptyGroup), o('elem', 'Elemen / Proyek', () => projectList(A2)),
        o('fill', 'Latar warna', A.backdrop), o('copy', 'Salin latar', A.addAdjust), o('image', 'Foto 3D', A.addPhoto3d), o('cube', 'Model 3D', A.addGlb), o('layers', 'Map 3D', A.addMap), o('layers', 'Model + Map', A.addCombo),
        ML.editVer() === 'am' ? o('image', 'Media contoh AM', A.sampleSheet) : null)];
    },
    template() {
      const grid = h('div', { class: 'addp-grid tpl' }), my = token;
      const cols = h('div', { class: 'addp-col' }, tile('grid', 'Lihat Semua', () => projectList(A2)), tile('import', 'Temukan lebih banyak Templat', () => findMore(A2)));
      grid.append(h('p', { class: 'addp-empty', text: 'Memuat proyek…' }));
      otherProjects(A).then(list => {
        if (my !== token) return;
        grid.replaceChildren();
        if (!list.length) grid.append(h('p', { class: 'addp-empty', text: 'Belum ada proyek lain. Proyek lain bisa disisipkan di sini sebagai grup.' }));
        lazyFill(grid, list, p => h('button', { class: 'tcell', onclick: () => useProject(A2, p) }, p.thumb ? h('img', { src: p.thumb, alt: '', loading: 'lazy' }) : h('i', { html: ic('templ') }), h('span', { text: p.name })), true, 24);
      });
      return [h('div', { class: 'addp-row' }, cols, grid)];
    }
  };
  function draw() {
    token++; permCbs = [];
    tabBtns.forEach((b, i) => b.classList.toggle('on', TABS[i][0] === tab));
    body.replaceChildren(...panes[tab]());
  }
  const A2 = Object.assign({}, A, { addItems: async (list, type, o) => { close(); await A.addItems(list, type, o); }, closePanel: close });
  A.root.append(el);
  size(); window.addEventListener('resize', size); ML.pushBack(back);
  draw();
  cur = { close };
  return cur;
}

const otherProjects = async A => (await ML.db.allProjects()).filter(p => p.id !== A.proj.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
async function useProject(A, p) {
  const ok = await ML.dialog({ title: 'Sisipkan proyek?', text: 'Isi “' + p.name + '” ditambahkan ke proyek ini sebagai satu grup, mulai dari playhead.', ok: 'Sisipkan' });
  if (!ok) return;
  A.closePanel(); await A.insertProject(p.id);
}
async function projectList(A) {
  const list = await otherProjects(A);
  ML.sheet('Elemen / Proyek', (body, close) => {
    if (!list.length) { body.append(h('p', { class: 'dlg-text', text: 'Belum ada proyek lain untuk disisipkan.' })); return; }
    body.append(...list.map(p => h('button', { class: 'mrow', onclick: () => { close(); useProject(A, p); } }, h('span', { class: 'mrow-th' }, p.thumb ? h('img', { src: p.thumb, alt: '' }) : h('i', { html: ic('templ') })), h('span', { class: 'mrow-t' }, h('b', { text: p.name }), h('small', { text: (p.w || '') + '×' + (p.h || '') + ' · ' + mmss(p.dur) })))));
  });
}
function findMore(A) {
  ML.sheet('Temukan lebih banyak Templat', (body, close) => body.append(
    h('p', { class: 'dlg-text', text: 'Preset / templat diimpor dari beranda (XML atau link Alight Motion, file .ml, Google Drive). Setelah diimpor, ia muncul di tab Template dan bisa disisipkan ke proyek mana pun.' }),
    h('button', { class: 'btn primary wide', text: 'Simpan & buka beranda', onclick: () => { close(); A.closePanel(); A.goHome(); } })));
}

ML.addPanel = { open, close: () => { if (cur) cur.close(); }, isOpen: () => !!cur, stopPreview: () => Pv.stop() };
})();
