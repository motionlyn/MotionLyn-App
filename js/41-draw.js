'use strict';
/* v0.5.43: Gambar Freehand (jadi layer gambar) dan Gambar Vektor / Edit Titik (jadi layer bentuk) */
(function () {
const h = ML.h;
const COLORS = ['#ff4545', '#f7b440', '#ffe863', '#1fd61f', '#17e0e6', '#3b4cf5', '#dd3fdd', '#ffffff', '#c4c4c4', '#858585', '#474747', '#000000', '#5fb2dc', '#93cf98'];
const svg = p => '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const IC = {
  pencil: '<path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.500000000000000z"/><path d="M14.500000000000000 6l3 3"/>',
  brush: '<path d="M20 4c-5 2-8.500000000000000 5.500000000000000-10 9l1.500000000000000 1.500000000000000C15 13 18.500000000000000 9 20 4z"/><path d="M9.500000000000000 14c-2.500000000000000 0-3 2-3.500000000000000 3.500000000000000S4.500000000000000 20 3 20c4 1.500000000000000 8 0 8-4z"/>',
  lasso: '<path d="M7 16c-6-3-3-11 5-11s12 7 6 10-9-1-7-3 6 0 3 4-6 2-6 5"/>',
  eraser: '<path d="M4 15l9-9 7 7-6 6H8z"/><path d="M9 10l7 7M14 19h6"/>',
  drop: '<path d="M14 5l5 5M16.500000000000000 2.500000000000000a2.100000000000000 2.100000000000000 0 0 1 3 3L17 8l-1-1zM15 8l-9 9-2 3 3-2 9-9"/>',
  smooth: '<path d="M4 18C4 6 20 6 20 18"/><circle cx="4" cy="18" r="1.8" fill="currentColor"/><circle cx="20" cy="18" r="1.8" fill="currentColor"/><circle cx="12" cy="9" r="1.800000000000000" fill="currentColor"/>',
  corner: '<path d="M4 18L12 7l8 11"/><circle cx="4" cy="18" r="1.8" fill="currentColor"/><circle cx="20" cy="18" r="1.8" fill="currentColor"/><circle cx="12" cy="7" r="1.8" fill="currentColor"/>',
  closeP: '<path d="M12 4l8 14H4z"/>',
  openP: '<path d="M4 18L12 4l8 14"/>'
};
const ic = n => IC[n] ? svg(IC[n]) : ML.icon(n);
const col = () => ML.lsGet('ml.drawcolor') || '#ff4545';

/** kerangka layar gambar: kepala menutupi bar atas, kanvas di atas preview, alat di bawah preview */
function shell(D, title, onCancel) {
  const R = D.root.getBoundingClientRect(), P = D.pv.getBoundingClientRect(), T = D.top.getBoundingClientRect();
  const head = h('header', { class: 'dw-head', style: { height: Math.max(42, T.height) + 'px' } });
  const back = h('button', { class: 'icon-btn', html: ML.icon('back'), 'aria-label': 'Batal', onclick: () => onCancel() });
  const actions = h('div', { class: 'dw-actions' });
  head.append(back, h('b', { text: title }), actions);
  const cvs = h('canvas', { class: 'dw-cv', style: { left: (P.left - R.left) + 'px', top: (P.top - R.top) + 'px', width: P.width + 'px', height: P.height + 'px' } });
  const panel = h('div', { class: 'dw-panel', style: { left: (P.left - R.left) + 'px', width: P.width + 'px', top: (P.bottom - R.top) + 'px' } });
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cvs.width = Math.max(2, Math.round(P.width * dpr)); cvs.height = Math.max(2, Math.round(P.height * dpr));
  D.root.append(head, cvs, panel);
  const handler = () => { onCancel(); return true; }; // tetap di tumpukan sampai close(); jangan didaftarkan ulang
  ML.pushBack(handler);
  const map = () => { const b = D.box.getBoundingClientRect(), c = cvs.getBoundingClientRect(); return { k: b.width / D.vw(), ox: b.left - c.left, oy: b.top - c.top, b, c }; };
  const toComp = e => { const b = D.box.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width * D.vw(), y: (e.clientY - b.top) / b.height * D.vh() }; };
  return { head, actions, cvs, panel, dpr, map, toComp, handler, close() { ML.popBack(handler); head.remove(); cvs.remove(); panel.remove(); } };
}
const hbtn = (icon, label, fn) => h('button', { class: 'icon-btn', html: ic(icon), title: label, 'aria-label': label, onclick: fn });
function colorRow(get, set, extra) {
  const hex = h('button', { class: 'dw-hex', onclick: () => ML.colorPicker(get(), c => { set(c); draw(); }) });
  const grid = h('div', { class: 'dw-sw' });
  function draw() {
    const c = get(); hex.textContent = c.toUpperCase() + '  ＋'; hex.style.background = c;
    const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    hex.style.color = r * .3 + g * .59 + b * .11 > 150 ? '#111' : '#fff';
    grid.replaceChildren(...COLORS.map(x => h('button', { class: x === c.toLowerCase() ? 'on' : '', style: { background: x }, 'aria-label': 'Warna ' + x, onclick: () => { set(x); draw(); } })));
  }
  draw();
  return { el: h('div', { class: 'dw-color' }, h('div', { class: 'dw-colbox' }, hex, grid), extra || null), draw };
}

/* ================= freehand ================= */
function freehand(D) {
  const W = D.vw(), H = D.vh(), f = Math.min(1, 2048 / Math.max(W, H));
  const mk = () => { const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(W * f)); c.height = Math.max(2, Math.round(H * f)); return c; };
  const layer = mk(), live = mk(), lx = layer.getContext('2d'), vx = live.getContext('2d');
  const strokes = []; let curS = null, pid = null, tool = 'pencil', color = col(), picking = false;
  let size = +(ML.lsGet('ml.drawsize') || Math.round(Math.min(W, H) / 60));
  const S = shell(D, 'Gambar', () => cancel()), ov = S.cvs.getContext('2d');

  function path(g, pts) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) { g.lineTo(pts[0][0] + .01, pts[0][1]); return; }
    for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    const z = pts[pts.length - 1]; g.lineTo(z[0], z[1]);
  }
  function paintStroke(g, s) {
    g.save(); g.setTransform(f, 0, 0, f, 0, 0); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = s.color;
    if (s.tool === 'fill') { path(g, s.pts); g.closePath(); g.fill(); }
    else if (s.tool === 'brush') { for (const [wk, a] of [[1.5, .14], [1.05, .28], [.62, .9]]) { g.globalAlpha = a; g.lineWidth = s.size * wk; path(g, s.pts); g.stroke(); } }
    else { if (s.tool === 'eraser') g.globalCompositeOperation = 'destination-out'; g.lineWidth = s.size; path(g, s.pts); g.stroke(); }
    g.restore();
  }
  function rebuild() { lx.clearRect(0, 0, layer.width, layer.height); strokes.forEach(s => paintStroke(lx, s)); show(); }
  let raf = 0;
  function show() {
    const m = S.map(), d = S.dpr;
    ov.setTransform(1, 0, 0, 1, 0, 0); ov.clearRect(0, 0, S.cvs.width, S.cvs.height);
    const x = m.ox * d, y = m.oy * d, w = W * m.k * d, hh = H * m.k * d;
    vx.clearRect(0, 0, live.width, live.height);
    if (curS && curS.tool === 'eraser') { vx.drawImage(layer, 0, 0); paintStroke(vx, curS); ov.drawImage(live, x, y, w, hh); return; }
    ov.drawImage(layer, x, y, w, hh);
    if (curS) { paintStroke(vx, curS); ov.drawImage(live, x, y, w, hh); }
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; show(); }); };

  S.cvs.addEventListener('pointerdown', e => {
    e.preventDefault();
    const p = S.toComp(e);
    if (picking) {
      picking = false; bPick.classList.remove('act');
      try { const c = D.cv, x = c.getContext('2d').getImageData(Math.floor(p.x / W * c.width), Math.floor(p.y / H * c.height), 1, 1).data; color = '#' + [0, 1, 2].map(i => x[i].toString(16).padStart(2, '0')).join(''); cr.draw(); if (tool === 'eraser') setTool('pencil'); } catch (err) { ML.toast('Warna tidak bisa diambil'); }
      return;
    }
    if (pid !== null) return;
    pid = e.pointerId; S.cvs.setPointerCapture(pid);
    curS = { tool, color, size, pts: [[p.x, p.y]] }; queue();
  });
  S.cvs.addEventListener('pointermove', e => {
    if (e.pointerId !== pid || !curS) return;
    const p = S.toComp(e), z = curS.pts[curS.pts.length - 1];
    if (Math.hypot(p.x - z[0], p.y - z[1]) * S.map().k < 1.5) return;
    curS.pts.push([p.x, p.y]); queue();
  });
  const up = e => { if (e.pointerId !== pid) return; pid = null; if (!curS) return; strokes.push(curS); paintStroke(lx, curS); curS = null; bUndo.disabled = false; show(); };
  S.cvs.addEventListener('pointerup', up); S.cvs.addEventListener('pointercancel', up);

  const bUndo = hbtn('undo', 'Urungkan coretan', () => { strokes.pop(); bUndo.disabled = !strokes.length; rebuild(); });
  bUndo.disabled = true;
  S.actions.append(bUndo, hbtn('check', 'Selesai', () => done()));

  const val = h('b', { class: 'dw-val', text: String(size) }), dot = h('i', { class: 'dw-dot' });
  const dotUpd = () => { const d = ML.clamp(size * S.map().k, 3, 26); dot.style.width = dot.style.height = d + 'px'; };
  const range = h('input', { class: 'sld', type: 'range', min: 1, max: Math.round(Math.min(W, H) / 5), value: size, oninput: e => { size = +e.target.value; val.textContent = size; ML.lsSet('ml.drawsize', size); dotUpd(); } });
  const bPick = hbtn('drop', 'Ambil warna dari preview', () => { picking = !picking; bPick.classList.toggle('act', picking); if (picking) ML.toast('Ketuk preview untuk mengambil warna'); });
  const cr = colorRow(() => color, c => { color = c; ML.lsSet('ml.drawcolor', c); if (tool === 'eraser') setTool('pencil'); }, bPick);
  const tools = [['pencil', 'Pensil'], ['brush', 'Kuas halus'], ['lasso', 'Isi bebas'], ['eraser', 'Penghapus']].map(([k, l]) => hbtn(k, l, () => setTool(k === 'lasso' ? 'fill' : k)));
  function setTool(t) { tool = t; ['pencil', 'brush', 'fill', 'eraser'].forEach((k, i) => tools[i].classList.toggle('act', k === t)); }
  setTool('pencil');
  S.panel.append(h('div', { class: 'dw-body' }, h('div', { class: 'dw-main' }, h('div', { class: 'dw-size' }, h('span', { class: 'dw-dotbox' }, dot), range, val), cr.el), h('div', { class: 'dw-tools' }, tools)));
  dotUpd(); show();

  let closed = false, asking = false;
  function close() { if (closed) return; closed = true; cancelAnimationFrame(raf); S.close(); }
  async function cancel() {
    if (closed || asking) return;
    if (strokes.length) {
      asking = true; const ok = await ML.dialog({ title: 'Buang gambar?', text: 'Coretan yang belum disimpan akan hilang.', ok: 'Buang', danger: true }); asking = false;
      if (!ok) return;
    }
    close();
  }
  async function done() {
    const d = lx.getImageData(0, 0, layer.width, layer.height).data, w = layer.width, hh = layer.height;
    let x0 = w, y0 = hh, x1 = -1, y1 = -1;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) { close(); return; }
    const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    c.getContext('2d').drawImage(layer, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    close();
    await D.addDrawing({ blob, x: (x0 + c.width / 2) / f, y: (y0 + c.height / 2) / f, w: c.width / f, h: c.height / f });
  }
}

/* ================= vektor ================= */
const bez = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
const segs = (pts, closed) => { const out = []; for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i], pts[i + 1]]); if (closed && pts.length > 2) out.push([pts[pts.length - 1], pts[0]]); return out; };
const ctrl = (a, b) => [a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy];
function bounds(pts, closed) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  pts.forEach(p => add(p.x, p.y));
  segs(pts, closed).forEach(([a, b]) => { const [c1x, c1y, c2x, c2y] = ctrl(a, b); for (let i = 1; i < 24; i++) { const t = i / 24; add(bez(a.x, c1x, c2x, b.x, t), bez(a.y, c1y, c2y, b.y, t)); } });
  return { x0, y0, x1, y1 };
}
/** titik (koordinat bebas) -> bentuk: d memakai -100..100, plus ukuran & titik tengah kotaknya */
function toShape(pts, closed, minSize) {
  const b = bounds(pts, closed), w = Math.max(minSize, b.x1 - b.x0), hh = Math.max(minSize, b.y1 - b.y0), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const kx = 200 / w, ky = 200 / hh, n = v => Math.round(v * 100) / 100;
  const norm = pts.map(p => ({ x: n((p.x - cx) * kx), y: n((p.y - cy) * ky), ix: n(p.ix * kx), iy: n(p.iy * ky), ox: n(p.ox * kx), oy: n(p.oy * ky) }));
  let d = 'M' + norm[0].x + ' ' + norm[0].y;
  segs(norm, closed).forEach(([a, z]) => { const [c1x, c1y, c2x, c2y] = ctrl(a, z); d += a.ox || a.oy || z.ix || z.iy ? 'C' + n(c1x) + ' ' + n(c1y) + ' ' + n(c2x) + ' ' + n(c2y) + ' ' + z.x + ' ' + z.y : 'L' + z.x + ' ' + z.y; });
  if (closed && norm.length > 2) d += 'Z';
  return { d, pts: norm, closed: closed && norm.length > 2, w, h: hh, cx, cy };
}

/** edit = null (bentuk baru) atau { pts (komposisi), closed, fill, filled, width, stroke } */
function vector(D, edit) {
  const W = D.vw(), H = D.vh();
  const pts = edit ? edit.pts.map(p => Object.assign({}, p)) : [];
  let closed = edit ? edit.closed : false, filled = edit ? edit.filled : true, width = edit ? edit.width : 0, color = edit ? edit.color : col();
  let sel = pts.length ? pts.length - 1 : -1, drag = null, changed = false;
  const cursor = { x: W / 2, y: H / 2 };
  const hist = [];
  const save = () => { hist.push(JSON.stringify({ pts, closed, sel })); if (hist.length > 60) hist.shift(); changed = true; };
  const S = shell(D, edit ? 'Edit Titik' : 'Gambar Vektor', () => cancel()), g = S.cvs.getContext('2d');

  const near = (e, x, y) => { const m = S.map(), c = m.c; return Math.hypot(e.clientX - c.left - m.ox - x * m.k, e.clientY - c.top - m.oy - y * m.k); };
  function addPoint(x, y) { save(); pts.push({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 }); sel = pts.length - 1; }

  S.cvs.addEventListener('pointerdown', e => {
    e.preventDefault(); if (drag) return;
    S.cvs.setPointerCapture(e.pointerId);
    const p = S.toComp(e), s = pts[sel];
    if (s) for (const [kx, ky, ox, oy] of [['ox', 'oy', 'ix', 'iy'], ['ix', 'iy', 'ox', 'oy']]) {
      if ((s[kx] || s[ky]) && near(e, s.x + s[kx], s.y + s[ky]) < 18) { save(); drag = { id: e.pointerId, type: 'handle', s, kx, ky, ox, oy }; return; }
    }
    let hit = -1, best = 20; pts.forEach((q, i) => { const d = near(e, q.x, q.y); if (d < best) { best = d; hit = i; } });
    if (hit === 0 && !closed && pts.length > 2 && sel === pts.length - 1) { save(); closed = true; sel = 0; drag = { id: e.pointerId, type: 'point', i: 0, from: p, moved: false }; draw(); return; }
    if (hit >= 0) { save(); sel = hit; drag = { id: e.pointerId, type: 'point', i: hit, from: p, orig: { x: pts[hit].x, y: pts[hit].y } }; draw(); return; }
    if (closed) { sel = -1; draw(); return; }
    addPoint(p.x, p.y); drag = { id: e.pointerId, type: 'new', s: pts[sel] }; draw();
  });
  S.cvs.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = S.toComp(e);
    if (drag.type === 'new') { const s = drag.s, dx = p.x - s.x, dy = p.y - s.y; if (Math.hypot(dx, dy) * S.map().k > 9) { s.ox = dx; s.oy = dy; s.ix = -dx; s.iy = -dy; } }
    else if (drag.type === 'handle') { const s = drag.s; s[drag.kx] = p.x - s.x; s[drag.ky] = p.y - s.y; s[drag.ox] = -s[drag.kx]; s[drag.oy] = -s[drag.ky]; }
    else if (drag.orig) { pts[drag.i].x = drag.orig.x + p.x - drag.from.x; pts[drag.i].y = drag.orig.y + p.y - drag.from.y; }
    draw();
  });
  const up = e => { if (drag && e.pointerId === drag.id) { drag = null; draw(); } };
  S.cvs.addEventListener('pointerup', up); S.cvs.addEventListener('pointercancel', up);

  function draw() {
    const m = S.map(), d = S.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S.cvs.width, S.cvs.height);
    g.setTransform(m.k * d, 0, 0, m.k * d, m.ox * d, m.oy * d);
    const px = 1 / m.k;
    if (pts.length > 1) {
      g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
      segs(pts, closed).forEach(([a, b]) => { const [c1x, c1y, c2x, c2y] = ctrl(a, b); g.bezierCurveTo(c1x, c1y, c2x, c2y, b.x, b.y); });
      if (closed) g.closePath();
      g.lineJoin = g.lineCap = 'round';
      if (filled) { g.fillStyle = color; g.globalAlpha = .85; g.fill(); g.globalAlpha = 1; }
      const sw = width || (filled ? 0 : 8);
      if (sw) { g.strokeStyle = color; g.lineWidth = sw; g.stroke(); }
      g.strokeStyle = '#ffffff'; g.lineWidth = 1.2 * px; g.setLineDash([5 * px, 4 * px]); g.stroke(); g.setLineDash([]);
    }
    const dot = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r * px, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 1.5 * px; g.strokeStyle = '#11131c'; g.stroke(); };
    const s = pts[sel];
    if (s && (s.ox || s.oy || s.ix || s.iy)) {
      g.beginPath(); g.moveTo(s.x + s.ix, s.y + s.iy); g.lineTo(s.x, s.y); g.lineTo(s.x + s.ox, s.y + s.oy); g.strokeStyle = '#ffd54a'; g.lineWidth = 1.5 * px; g.stroke();
      dot(s.x + s.ix, s.y + s.iy, 5, '#ffd54a'); dot(s.x + s.ox, s.y + s.oy, 5, '#ffd54a');
    }
    const accent = ML.accentColor();
    pts.forEach((p, i) => dot(p.x, p.y, i === sel ? 8 : 6, i === sel ? accent : '#ffffff'));
    if (padUsed) { g.strokeStyle = accent; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(cursor.x - 12 * px, cursor.y); g.lineTo(cursor.x + 12 * px, cursor.y); g.moveTo(cursor.x, cursor.y - 12 * px); g.lineTo(cursor.x, cursor.y + 12 * px); g.stroke(); }
  }

  /* bantalan: geser untuk mengarahkan kursor tanpa tertutup jari, ketuk untuk meletakkan titik */
  let padUsed = false, pd = null;
  const pad = h('div', { class: 'dw-pad' }, h('p', { text: 'Ketuk preview untuk menaruh titik (tarik untuk melengkungkan). Atau geser di sini untuk mengarahkan titik berikutnya, lalu ketuk di sini untuk meletakkannya.' }));
  pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); pd = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false }; });
  pad.addEventListener('pointermove', e => {
    if (!pd || e.pointerId !== pd.id) return;
    if (Math.hypot(e.clientX - pd.sx, e.clientY - pd.sy) > 6) pd.moved = true;
    if (!pd.moved) return;
    const k = S.map().k;
    cursor.x = ML.clamp(cursor.x + (e.clientX - pd.x) / k, 0, W); cursor.y = ML.clamp(cursor.y + (e.clientY - pd.y) / k, 0, H);
    pd.x = e.clientX; pd.y = e.clientY; padUsed = true; draw();
  });
  pad.addEventListener('pointerup', e => {
    if (!pd || e.pointerId !== pd.id) return;
    if (!pd.moved) {
      if (closed) ML.toast('Bentuk sudah tertutup. Buka dulu untuk menambah titik.');
      else if (!padUsed) { padUsed = true; ML.toast('Geser dulu untuk mengarahkan, lalu ketuk'); }
      else addPoint(cursor.x, cursor.y);
      draw();
    }
    pd = null;
  });
  pad.addEventListener('pointercancel', () => { pd = null; });

  const bUndo = hbtn('undo', 'Urungkan', () => { const s = hist.pop(); if (!s) return; const o = JSON.parse(s); pts.splice(0, pts.length, ...o.pts); closed = o.closed; sel = o.sel; draw(); });
  const bCurve = hbtn('smooth', 'Lengkung / sudut', () => {
    const s = pts[sel]; if (!s) { ML.toast('Ketuk titik dulu'); return; }
    save();
    if (s.ox || s.oy || s.ix || s.iy) s.ix = s.iy = s.ox = s.oy = 0;
    else {
      const n = pts.length, a = pts[(sel - 1 + n) % n], b = pts[(sel + 1) % n];
      let dx = (b.x - a.x) / 6, dy = (b.y - a.y) / 6; if (!dx && !dy) dx = Math.min(W, H) / 12;
      s.ox = dx; s.oy = dy; s.ix = -dx; s.iy = -dy;
    }
    draw();
  });
  const bClose = hbtn('closeP', 'Tutup / buka bentuk', () => { if (pts.length < 3) { ML.toast('Butuh minimal 3 titik'); return; } save(); closed = !closed; draw(); });
  const bDel = hbtn('trash', 'Hapus titik', () => { if (!pts[sel]) { ML.toast('Ketuk titik dulu'); return; } save(); pts.splice(sel, 1); if (pts.length < 3) closed = false; sel = Math.min(sel, pts.length - 1); draw(); });
  S.actions.append(bUndo, hbtn('check', 'Selesai', () => done()));
  const wv = h('b', { class: 'dw-val', text: String(width) });
  const range = h('input', { class: 'sld', type: 'range', min: 0, max: Math.round(Math.min(W, H) / 12), value: width, oninput: e => { width = +e.target.value; wv.textContent = width; changed = true; draw(); } });
  const fillBtn = h('button', { class: 'chip' + (filled ? ' on' : ''), text: 'Isi', onclick: () => { filled = !filled; changed = true; fillBtn.classList.toggle('on', filled); draw(); } });
  const cbtn = h('button', { class: 'dw-cbtn', 'aria-label': 'Warna', style: { background: color }, onclick: () => ML.colorPicker(color, c => { color = c; changed = true; cbtn.style.background = c; ML.lsSet('ml.drawcolor', c); draw(); }) });
  S.panel.append(h('div', { class: 'dw-body' }, h('div', { class: 'dw-tools left' }, bCurve, bClose, bDel, hbtn('plus', 'Taruh titik di kursor', () => { if (closed) return; if (!padUsed) { padUsed = true; draw(); ML.toast('Geser di kotak untuk mengarahkan'); return; } addPoint(cursor.x, cursor.y); draw(); })),
    h('div', { class: 'dw-main' }, pad, h('div', { class: 'dw-size' }, cbtn, fillBtn, h('span', { class: 'dw-lbl', text: 'Garis' }), range, wv))));
  draw();

  let isClosed = false, asking = false;
  function close() { if (isClosed) return; isClosed = true; S.close(); if (D.onClose) D.onClose(); }
  async function cancel() {
    if (isClosed || asking) return;
    if (changed && pts.length) {
      asking = true; const ok = await ML.dialog({ title: 'Buang perubahan?', text: 'Titik yang belum disimpan akan hilang.', ok: 'Buang', danger: true }); asking = false;
      if (!ok) return;
    }
    close();
  }
  function done() {
    if (pts.length < 2) { close(); if (edit) ML.toast('Bentuk butuh minimal 2 titik'); return; }
    const sw = width || (filled ? 0 : 8);
    close();
    D.addVector({ pts, closed, filled, color, width: sw });
  }
}

ML.draw = { freehand, vector, toShape };
})();
