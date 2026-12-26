'use strict';
/* 3D ringan (2.5D): posisi Z + kamera perspektif + Null object (parent) */
(function () {
const g0 = ML.geom, ml0 = ML.makeLayer, el0 = ML.ensureLayer;
ML.makeLayer = (...a) => { const L = ml0(...a); L.p.z = ML.A(0); L.p.rx3 = ML.A(0); L.p.ry3 = ML.A(0); return L; };
ML.ensureLayer = L => { el0(L); if (L.ph3 && ML.ph3Defaults) ML.ph3Defaults(L); if (!L.p.z) L.p.z = ML.A(0); if (!L.p.rx3) L.p.rx3 = ML.A(0); if (!L.p.ry3) L.p.ry3 = ML.A(0); if (L.k3 === 'camera' && !L.p.zoom) L.p.zoom = ML.A(100); if (L.glb) { const D = { rx: 0, ry: 0, rz: 0, ms: 100, spin: 0, la: 40, amb: 35, rf: 50, ff: 40, fy: 0, fd: 2, li: 100, le: 45, lw: 0, rim: 40, spc: 100, ex: 0 }; for (const k in D) if (!L.p[k]) L.p[k] = ML.A(D[k]); if (L.glb.map) { const D2 = { cx: 0, cy: 0, cz: 2.5, yaw: 0, pitch: 0, fov: 50 }; for (const k in D2) if (!L.p[k]) L.p[k] = ML.A(D2[k]); if (L.glb.mod) { const D3 = { m_x: 0, m_y: 0, m_z: 0, m_rx: 0, m_ry: 0, m_rz: 0, m_ms: 12, m_spin: 0 }; for (const k in D3) if (!L.p[k]) L.p[k] = ML.A(D3[k]); } } } };
/* ---- induk (parent) ----
 * Mode bawaan MotionLyn: anak mengikuti PERUBAHAN induk sejak awal induk.
 * Mode L.plocal (dari impor Alight Motion): x/y/skala/putar anak bersifat LOKAL terhadap induk, persis seperti AM:
 *   dunia = posisiInduk + putarInduk * skalaInduk * lokal. plocal.div = faktor ukuran induk (lihat SCALE_K di 25-am-xml). */
const DEEP = 16;
const findPar = L => { const P = ML.player && ML.player.proj, R = ML.renderProj, f = q => q && q.layers.find(x => x.id === L.parent); return L.parent ? f(P) || f(R) || null : null; };
/** terapkan induk ke geometri g milik L; ev(layer, waktu) = geometri induk */
function link(g, L, par, t, ev) {
  const a = ev(par, t);
  if (L.plocal) {
    const d = L.plocal.div || 1, psx = a.sx / d, psy = a.sy / d, c = Math.cos(a.rot), sn = Math.sin(a.rot), lx = g.x * psx, ly = g.y * psy;
    g.x = a.x + lx * c - ly * sn; g.y = a.y + lx * sn + ly * c; g.rot += a.rot; g.sx *= psx; g.sy *= psy; g.z += a.z || 0;
    return;
  }
  const b = ev(par, par.start), dr = a.rot - b.rot, c = Math.cos(dr), sn = Math.sin(dr);
  const rx = b.sx ? a.sx / b.sx : 1, ry = b.sy ? a.sy / b.sy : 1, dx = (g.x - b.x) * rx, dy = (g.y - b.y) * ry;
  g.x = a.x + dx * c - dy * sn; g.y = a.y + dx * sn + dy * c; g.rot += dr; g.sx *= rx; g.sy *= ry; g.op *= a.op; g.z += (a.z || 0) - (b.z || 0);
}
/** geometri 2D (tanpa proyeksi kamera) termasuk rantai induk */
function flat(L, t, dp) {
  const g = g0(L, t); g.z = L.p.z ? ML.evalAnim(L.p.z, t - L.start) : 0;
  const par = (dp || 0) < DEEP ? findPar(L) : null;
  if (par) link(g, L, par, t, (q, tt) => flat(q, tt, (dp || 0) + 1));
  return g;
}
/** bagian linear induk pada waktu t: perpindahan dunia = putar(rot) * skala(sx,sy) * perpindahan lokal. null bila tanpa induk */
ML.parentLin = (L, t) => {
  const par = findPar(L); if (!par) return null;
  const a = flat(par, t, 1);
  if (L.plocal) { const d = L.plocal.div || 1; return { rot: a.rot, sx: a.sx / d, sy: a.sy / d }; }
  const b = flat(par, par.start, 1); return { rot: a.rot - b.rot, sx: b.sx ? a.sx / b.sx : 1, sy: b.sy ? a.sy / b.sy : 1 };
};
/** ubah geseran di layar (satuan komposisi) menjadi geseran nilai X/Y layer */
ML.parentDelta = (L, t, dx, dy) => {
  const m = ML.parentLin(L, t); if (!m) return { x: dx, y: dy };
  const c = Math.cos(m.rot), sn = Math.sin(m.rot);
  return { x: (dx * c + dy * sn) / (m.sx || 1), y: (-dx * sn + dy * c) / (m.sy || 1) };
};
/** Ubah sampel padat menjadi keyframe seperlunya: base = waktu dasar (lokal), fn(t) -> [nilai per kanal], names = kunci L.p */
ML.fitCurves = (L, base, fn, names, tols) => {
  const cache = new Map(), at = t => { const k = +t.toFixed(6); let v = cache.get(k); if (!v) { v = fn(k); cache.set(k, v); } return v; };
  const LIN = [0, 0, 1, 1];
  names.forEach((nm, c) => {
    const keys = new Set(base), g = t => at(t)[c];
    const refine = (a, b, d) => {
      const va = g(a), vb = g(b); let bad = false;
      for (const f of [0.25, 0.5, 0.75]) if (Math.abs(g(a + (b - a) * f) - (va + (vb - va) * f)) > tols[c]) { bad = true; break; }
      if (bad && d < 9 && b - a > 1e-4) { const m = +((a + b) / 2).toFixed(6); keys.add(m); refine(a, m, d + 1); refine(m, b, d + 1); }
    };
    base.forEach((t, i) => { if (i + 1 < base.length) refine(t, base[i + 1], 0); });
    const all = [...keys].sort((x, y) => x - y), vs = all.map(g);
    if (Math.max(...vs) - Math.min(...vs) < 1e-6) { L.p[nm] = { v: vs[0], k: [] }; return; }
    L.p[nm] = { v: vs[0], k: all.map((t, i) => ({ t, v: vs[i], e: i + 1 < all.length ? LIN : null })) };
  });
};
/** lepaskan layer dari induknya tanpa mengubah tampilannya: gerakan induk ditulis menjadi keyframe layer (dipakai saat induk dihapus / diganti) */
ML.detach = L => {
  if (!L.parent) return;
  if (!findPar(L)) { L.parent = null; delete L.plocal; return; }
  const ts = new Set([0, +L.dur.toFixed(5)]), seen = new Set();
  for (let q = L; q && !seen.has(q.id); q = findPar(q)) {
    seen.add(q.id);
    ['x', 'y', 'sx', 'sy', 'rot', 'op'].forEach(k => ((q.p[k] || {}).k || []).forEach(f => { const t = f.t + q.start - L.start; if (t > 0 && t < L.dur) ts.add(+t.toFixed(5)); }));
  }
  const world = t => { const g = flat(L, L.start + t, 0); return [g.x, g.y, g.sx * 100, g.sy * 100, g.rot * 180 / Math.PI, g.op * 100]; };
  const tmp = { p: {} };
  ML.fitCurves(tmp, [...ts].sort((a, b) => a - b), world, ['x', 'y', 'sx', 'sy', 'rot', 'op'], [0.3, 0.3, 0.1, 0.1, 0.1, 0.2]);
  Object.assign(L.p, tmp.p); L.parent = null; delete L.plocal;
};
ML.geom = function G(L, t, dp) {
  dp = dp || 0; const g = g0(L, t), P = ML.player && ML.player.proj; g.z = L.p.z ? ML.evalAnim(L.p.z, t - L.start) : 0;
  g.rx3 = L.p.rx3 ? ML.evalAnim(L.p.rx3, t - L.start) * Math.PI / 180 : 0; g.ry3 = L.p.ry3 ? ML.evalAnim(L.p.ry3, t - L.start) * Math.PI / 180 : 0;
  const par = dp < DEEP ? findPar(L) : null;
  if (par) link(g, L, par, t, (q, tt) => G(q, tt, dp + 1));
  if (!P) return g;
  if ((L.d3 || g.z || g.rx3 || g.ry3) && !L.k3) {
    const cam = P.layers.find(x => x.k3 === 'camera' && !x.hidden && t >= x.start && t < x.start + x.dur);
    const cg = cam ? G(cam, t, 1) : null, zoom = cam ? Math.max(.05, ML.evalAnim(cam.p.zoom, t - cam.start) / 100) : 1, f = P.w * zoom;
    const den = f + g.z - (cg ? cg.z : 0);
    if (den < 1) { g.op = 0; return g; }
    const k = f / den; let px = g.x - (cg ? cg.x : P.w / 2), py = g.y - (cg ? cg.y : P.h / 2);
    if (cg && cg.rot) { const c = Math.cos(-cg.rot), sn = Math.sin(-cg.rot), qx = px * c - py * sn; py = px * sn + py * c; px = qx; g.rot -= cg.rot; }
    g.x = P.w / 2 + px * k; g.y = P.h / 2 + py * k; g.sx *= k; g.sy *= k;
  }
  return g;
};
})();
