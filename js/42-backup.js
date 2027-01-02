'use strict';
/* v0.5.44: salinan proyek di penyimpanan HP (/storage/emulated/0/MotionLyn/Proyek, lihat ProjectStore.java).
 * Data utama tetap IndexedDB. Setiap simpan disalin ke folder itu; bila IndexedDB kosong/terhapus, proyek dipulihkan.
 * Hanya di APK; di web tidak ada jembatannya sehingga modul ini diam. */
ML.backup = (() => {
  const N = window.MotionLynNative;
  if (!N || !N.storeOk) return { active: false, needsPermission: () => false, idle: () => Promise.resolve() };
  const CH = 786432;
  const db = { put: ML.db.putProject, putMedia: ML.db.putMedia, del: ML.db.delProject };
  const ok = () => { try { return !!N.storeOk(); } catch (e) { return false; } };
  const deleted = () => { try { return JSON.parse(ML.lsGet('ml.bkdel') || '[]'); } catch (e) { return []; } };
  let chain = Promise.resolve(), warned = false, was = false, syncing = false;
  const queue = fn => (chain = chain.then(fn).catch(e => console.warn('cadangan proyek:', e)));
  const timers = new Map();

  async function writeMedia(m) {
    if (!m.blob) return true;
    const size = m.blob.size;
    if (N.storeSize(m.pid, m.id) === size) return true;
    if (!N.storeBegin(m.pid, m.id)) return false;
    for (let o = 0; o < size; o += CH) {
      const b = new Uint8Array(await m.blob.slice(o, o + CH).arrayBuffer());
      let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      if (!N.storeChunk(btoa(s))) return false;
      await new Promise(r => setTimeout(r, 0)); // beri napas ke UI
    }
    return N.storeEnd(m.pid, m.id, size);
  }
  async function mirror(pid) {
    if (!ok()) return;
    const p = await ML.db.getProject(pid); if (!p) return;
    const recs = await ML.db.mediaOf(pid), meta = [];
    let full = true;
    for (const m of recs) {
      if (!await writeMedia(m)) { full = false; continue; }
      const o = Object.assign({}, m); delete o.blob; delete o.url; delete o.img; delete o.key; delete o.peaks; delete o.peaksLv; delete o.thumb;
      meta.push(o);
    }
    const a = N.storeText(pid, 'media.json', JSON.stringify(meta)), b = N.storeText(pid, 'project.json', JSON.stringify(p));
    if ((!full || !a || !b) && !warned) { warned = true; ML.toast('Salinan proyek ke penyimpanan HP gagal sebagian. Cek sisa ruang HP.', 4500); }
  }
  const schedule = (pid, ms) => {
    clearTimeout(timers.get(pid));
    timers.set(pid, setTimeout(() => { timers.delete(pid); queue(() => mirror(pid)); }, ms));
  };
  const flush = () => timers.forEach((t, pid) => { clearTimeout(t); timers.delete(pid); queue(() => mirror(pid)); });

  ML.db.putProject = async p => { await db.put(p); if (ok()) schedule(p.id, 2500); };
  ML.db.putMedia = async rec => { await db.putMedia(rec); if (ok()) schedule(rec.pid, 4000); };
  ML.db.delProject = async id => {
    await db.del(id);
    clearTimeout(timers.get(id)); timers.delete(id);
    ML.lsSet('ml.bkdel', JSON.stringify([id, ...deleted()].slice(0, 200))); // jangan dipulihkan lagi
    queue(() => { N.storeDelete(id); });
  };

  const json = async url => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('tidak terbaca: ' + url); return r.json(); };
  /** pulihkan proyek yang ada di folder HP tetapi tidak ada lagi di aplikasi */
  async function restore() {
    const ids = JSON.parse(N.storeList() || '[]'), have = new Set((await ML.db.allProjects()).map(p => p.id)), dead = new Set(deleted());
    const todo = ids.filter(id => !have.has(id) && !dead.has(id));
    if (!todo.length) return 0;
    ML.toast('Memulihkan ' + todo.length + ' proyek dari penyimpanan HP…', 4000);
    let n = 0;
    for (const id of todo) {
      try {
        const base = '/mlstore/' + id + '/', p = await json(base + 'project.json'), meta = await json(base + 'media.json');
        if (!p || p.id !== id || !Array.isArray(p.layers)) continue;
        for (const m of meta) {
          const r = await fetch(base + 'media/' + m.id, { cache: 'no-store' }); if (!r.ok) continue;
          await db.putMedia(Object.assign({}, m, { pid: id, blob: new Blob([await r.blob()], { type: m.mime || '' }) }));
        }
        await db.put(p); n++;
      } catch (e) { console.warn('pulihkan gagal', id, e); }
    }
    return n;
  }
  /** salin proyek yang belum tersalin atau lebih baru daripada salinannya */
  async function syncAll() {
    for (const p of await ML.db.allProjects()) if (N.storeStamp(p.id) < (p.updatedAt || 0)) await mirror(p.id);
  }
  function start() {
    if (syncing) return; syncing = true; was = true;
    queue(async () => {
      try {
        const n = await restore();
        if (n) ML.toast(n + ' proyek dipulihkan', 3000);
        if (!ML.editor && ML.$('.home')) await ML.home.show(); // segarkan daftar + hilangkan ajakan izin
        await syncAll();
      } finally { syncing = false; }
    });
  }
  /* dipanggil Android setelah izin diubah / aplikasi dibuka kembali */
  window.__mlStore = () => {
    if (ok()) { if (!was) start(); }
    else was = false;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* abaikan */ }
  if (ok()) setTimeout(start, 300);
  else setTimeout(() => { if (!ML.editor && ML.$('.home') && !ML.$('.bkwarn')) ML.home.show(); }, 600); // beranda mungkin tergambar sebelum modul ini dimuat

  return {
    active: true,
    needsPermission: () => !ok(),
    request: () => N.storeRequest(),
    idle: () => { flush(); return chain; }
  };
})();
