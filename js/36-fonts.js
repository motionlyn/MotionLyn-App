'use strict';
/* v0.5.27 Font sendiri: impor .ttf/.otf, disimpan di perangkat (dipakai semua proyek), dan ganti "font hilang" dari preset AM.
 * Layer teks menyimpan t.custom = nama font (nama file tanpa ekstensi); t.font tetap dipakai sebagai cadangan selama fontnya belum ada. */
(function () {
const DB = 'motionlyn-fonts', ST = 'fonts';
const reg = new Map(); // nama (huruf kecil) -> { name, file, face }
const idb = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'name' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (mode, fn) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(ST, mode); let out; const q = fn(t.objectStore(ST)); if (q) q.onsuccess = () => { out = q.result; }; t.oncomplete = () => { d.close(); res(out); }; t.onerror = t.onabort = () => { d.close(); rej(t.error); }; }); };

const EXT = /\.(ttf|otf|woff2?)$/i;
const famOf = file => String(file || '').replace(/^.*[\\/]/, '').replace(EXT, '').replace(/["\\]/g, '').trim();
const isFontData = buf => { const u = new Uint8Array(buf.slice(0, 4)), s = String.fromCharCode(...u); return (u[0] === 0 && u[1] === 1 && u[2] === 0 && u[3] === 0) || /^(OTTO|true|wOFF|wOF2)$/.test(s); };
/* tebal / miring dibaca dari nama file supaya browser tidak menebalkan / memiringkan dua kali */
const descOf = n => ({ weight: /black|heavy/i.test(n) ? '900' : /(extra|ultra)[ _-]?bold/i.test(n) ? '800' : /(semi|demi)[ _-]?bold/i.test(n) ? '600' : /bold/i.test(n) ? '700' : 'normal', style: /italic|oblique/i.test(n) ? 'italic' : 'normal' });

const F = ML.fonts = {
  gen: 0,
  EXT, famOf,
  has: n => !!n && reg.has(String(n).toLowerCase()),
  /** nama untuk dipakai di ctx.font */
  css: n => '"' + reg.get(String(n).toLowerCase()).name + '"',
  fileOf: n => { const r = reg.get(String(n).toLowerCase()); return r ? r.file : n + '.ttf'; },
  list: () => [...reg.values()].sort((a, b) => a.name.localeCompare(b.name)),

  async register(name, file, data) {
    const face = new FontFace(name, data, descOf(name));
    await face.load();
    const old = reg.get(name.toLowerCase()); if (old) document.fonts.delete(old.face);
    document.fonts.add(face); reg.set(name.toLowerCase(), { name, file, face }); F.gen++;
  },
  /** File/Blob font -> didaftarkan + disimpan. Mengembalikan nama fontnya. */
  async add(file, asName) {
    const data = await file.arrayBuffer(), fname = file.name || (asName + '.ttf'), name = asName || famOf(fname);
    if (!name || !isFontData(data)) throw new Error('“' + fname + '” bukan file font (.ttf / .otf)');
    try { await F.register(name, fname, data); } catch (e) { throw new Error('Font “' + fname + '” rusak atau tidak didukung'); }
    try { await tx('readwrite', s => s.put({ name, file: fname, data })); } catch (e) { if (ML.toast) ML.toast('Font hanya bertahan sampai aplikasi ditutup (penyimpanan tidak tersedia)', 3500); }
    return name;
  },
  async remove(name) {
    const r = reg.get(String(name).toLowerCase()); if (!r) return;
    document.fonts.delete(r.face); reg.delete(r.name.toLowerCase()); F.gen++;
    try { await tx('readwrite', s => s.delete(r.name)); } catch (e) { /* abaikan */ }
  },
  /** pemilih file -> daftar nama font yang berhasil dipasang */
  async pick() {
    const files = await ML.pickFiles('', true), out = [], bad = [];
    for (const f of files) { try { out.push(await F.add(f)); } catch (e) { bad.push(e.message); } }
    if (bad.length) ML.toast(bad[0] + (bad.length > 1 ? ' (+' + (bad.length - 1) + ' file lain)' : ''), 4000);
    else if (out.length) ML.toast(out.length > 1 ? out.length + ' font dipasang' : 'Font “' + out[0] + '” dipasang', 2500);
    return out;
  },

  /** nama font hilang -> layer teks yang memakainya */
  missing(proj) {
    const m = new Map();
    for (const L of proj.layers) if (L.type === 'text' && L.text && L.text.custom && !F.has(L.text.custom)) { if (!m.has(L.text.custom)) m.set(L.text.custom, []); m.get(L.text.custom).push(L); }
    return m;
  },
  used: proj => proj.layers.some(L => L.type === 'text' && L.text && L.text.custom),
  /** pasang font `to` (nama font terpasang, atau {generic:'serif'}) ke layer */
  assign(layers, to) {
    for (const L of layers) {
      const t = L.text;
      if (typeof to === 'string') t.custom = to;
      else { delete t.custom; delete t.amFont; t.font = to.generic; }
    }
  },

  /** lembar "Font": ganti font hilang, impor, hapus */
  sheet(E) {
    const h = ML.h, proj = E.proj, GEN = [['sans-serif', 'Sans'], ['serif', 'Serif'], ['monospace', 'Mono'], ['cursive', 'Tulis'], ['fantasy', 'Dekor']];
    ML.sheet('Font', body => {
      const done = () => { E.changed(true); if (E.ST.panel) ML.editor.panels.rebuild(); E.renderBar(); draw(); };
      const apply = (layers, to) => { E.cp(); F.assign(layers, to); done(); };
      const draw = () => {
        const miss = F.missing(proj), have = F.list(), kids = [];
        if (miss.size) {
          kids.push(h('p', { class: 'dlg-text', text: 'Font berikut dipakai proyek ini tetapi belum ada di aplikasi. Sementara dipakai font pengganti.' }));
          for (const [name, ls] of miss) kids.push(h('div', { class: 'font-miss' },
            h('div', { class: 'minfo' }, h('b', { text: name }), h('small', { text: ls.length + ' layer teks' })),
            h('div', { class: 'btn-row left' }, h('button', { class: 'btn primary', text: 'Impor file font', onclick: async () => { const got = await F.pick(); if (!got.length) return; const same = got.find(n => n.toLowerCase() === name.toLowerCase()); if (!same) apply(ls, got[0]); else done(); } })),
            h('small', { class: 'font-or', text: 'atau ganti dengan:' }),
            h('div', { class: 'chips sm' }, have.map(f => h('button', { class: 'chip', text: f.name, onclick: () => apply(ls, f.name) })), GEN.map(([v, l]) => h('button', { class: 'chip', text: l, onclick: () => apply(ls, { generic: v }) })))));
        } else kids.push(h('p', { class: 'dlg-text', text: 'Tidak ada font yang hilang di proyek ini.' }));
        kids.push(h('button', { class: 'btn soft wide', text: 'Impor font (.ttf / .otf)', onclick: async () => { if ((await F.pick()).length) done(); } }));
        if (have.length) {
          kids.push(h('p', { class: 'dlg-text', text: 'Font terpasang (pilih di layer teks → Edit Teks → Font):' }));
          for (const f of have) kids.push(h('div', { class: 'font-row' }, h('span', { text: f.name, style: 'font-family:"' + f.name + '"' }),
            h('button', { class: 'icon-btn', title: 'Hapus font', html: ML.icon('trash'), onclick: () => ML.confirmTap('Ketuk sekali lagi untuk menghapus font “' + f.name + '”', async () => { await F.remove(f.name); done(); }) })));
        }
        body.replaceChildren(...kids);
      };
      draw();
    });
  }
};

/* muat font tersimpan saat aplikasi dibuka */
F.ready = (async () => {
  try {
    const all = await tx('readonly', s => s.getAll());
    for (const r of all || []) { try { await F.register(r.name, r.file, r.data); } catch (e) { /* font rusak: lewati */ } }
  } catch (e) { /* penyimpanan tidak tersedia */ }
})();
})();
