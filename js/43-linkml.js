'use strict';
/* v0.5.47: Link ML. Paket Proyek diunggah ke API mlproyek MochiLyn, penerima mengimpor lewat link
   https://www.hiurakyuu.web.id/#mlproyek/file/<nomor>/<kode>. Unduh tanpa kunci; kunci hanya dikirim saat unggah. */
ML.linkml = (() => {
  const h = ML.h;
  const HOST = 'https://uqruqyxcrrcbvxcnneoy.supabase.co';
  const API = HOST + '/functions/v1/mochilyn-api/v1/mlproyek';
  const SITE = 'https://www.hiurakyuu.web.id/#mlproyek/file/';
  // Kunci unggah bawaan hanya disamarkan (bukan diamankan).
  const DK = atob('MzkwMTFlMmFiZDUwMmM0ZDIwZTM3ODJlNjYzMDljOGJ5ZWtueWxpaGNvbQ==').split('').reverse().join('');
  const key = () => ML.lsGet('ml.mlpkey') || DK;
  const N = () => window.MotionLynNative;
  const mb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

  /** terima link situs, link unduh API, atau "nomor/kode" -> { id, kode } */
  function parse(s) {
    s = String(s || '').trim();
    const m = s.match(/mlproyek\/file\/(\d+)\/([A-Za-z0-9_-]{4,64})/i) || s.match(/^#?(?:mlproyek\/)?(?:file\/)?(\d+)\/([A-Za-z0-9_-]{6,64})$/i);
    return m ? { id: m[1], kode: m[2] } : null;
  }
  const errOf = (text, status) => {
    let j = null; try { j = JSON.parse(text); } catch (e) { /* bukan JSON */ }
    const c = j && (j.pesan || j.message || (typeof j.error === 'string' ? j.error : ''));
    if (status === 413 || c === 'terlalu_besar') return 'File terlalu besar untuk server.';
    if (status === 404 || c === 'tidak_ada') return 'Proyek tidak ditemukan (link salah atau sudah dihapus).';
    return c ? String(c).replace(/_/g, ' ') : 'Server menolak (HTTP ' + status + ')';
  };

  /* ---------- unduh & impor ---------- */
  async function download(ref, onProg, signal) {
    const url = API + '/file/' + ref.id + '/' + ref.kode;
    let r;
    try { r = await fetch(window.AndroidBridge ? '/mocnet/?u=' + encodeURIComponent(url) : url, { signal }); }
    catch (e) { if (e.name === 'AbortError') throw e; throw new Error('Tidak bisa terhubung. Cek internet.'); }
    if (!r.ok) throw new Error(errOf(await r.text().catch(() => ''), r.status));
    if (!r.body || !r.body.getReader) return r.blob();
    const rd = r.body.getReader(), parts = [], total = +r.headers.get('content-length') || 0; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProg(got, total); }
    return new Blob(parts);
  }
  const named = (blob, name) => new File([blob], name, { type: blob.type });
  /** kenali isi file apa pun formatnya: paket .ml / .mlproj, zip XML AM, atau XML */
  async function importData(blob) {
    const head = new Uint8Array(await blob.slice(0, 64).arrayBuffer()), txt = new TextDecoder().decode(head).replace(/^\uFEFF/, '').trim();
    if (head[0] === 0x50 && head[1] === 0x4B) {
      const z = await ML.zip.read(blob);
      if (z.names.includes('project.json')) return { id: await ML.importML(blob) };
      if (z.names.some(n => /\.xml$/i.test(n))) return { rep: await ML.importAMXML([named(blob, 'paket.zip')]) };
      throw new Error('Isi paket tidak dikenal: ' + z.names.slice(0, 4).join(', '));
    }
    if (txt.startsWith('<')) return { rep: await ML.importAMXML([named(blob, 'proyek.xml')]) };
    if (txt.startsWith('{')) { const t = await blob.slice(0, 2000).text(); if (/"ok"\s*:\s*false|"error"/.test(t)) throw new Error(errOf(t, 200)); }
    throw new Error('Format file tidak dikenal (' + mb(blob.size) + ', awal: ' + (txt.slice(0, 12).replace(/[^\x20-\x7e]/g, '·') || 'kosong') + ')');
  }
  async function run(ref) {
    const ctl = window.AbortController ? new AbortController() : null;
    const msg = h('p', { class: 'dlg-text', text: 'Mengunduh…' }); let stopped = false;
    const btn = h('button', { class: 'btn ghost', text: 'Batalkan', onclick: () => { stopped = true; if (ctl) ctl.abort(); sh.close(); } });
    const sh = ML.sheet('Link ML', b => b.append(msg, h('div', { class: 'btn-row' }, btn)), { lock: true });
    try {
      const blob = await download(ref, (n, total) => { msg.textContent = 'Mengunduh ' + mb(n) + (total ? ' / ' + mb(total) : ''); }, ctl && ctl.signal);
      if (stopped) return;
      msg.textContent = 'Mengimpor ' + mb(blob.size) + '…'; btn.remove();
      const out = await importData(blob);
      sh.close();
      if (out.id) { await ML.home.show(); ML.toast('Proyek diimpor'); ML.openEditor(out.id); return; }
      const rep = out.rep; if (ML.editVer() !== 'am') ML.setEditVer('am'); await ML.home.show(); ML.toast('Proyek “' + rep.name + '” diimpor (mode AM aktif)'); ML.openEditor(rep.id);
    } catch (e) {
      if (stopped) return;
      sh.close(); ML.dialog({ title: 'Gagal impor', text: e.message, ok: 'OK', cancel: null });
    }
  }
  async function openImport() {
    const v = await ML.dialog({ title: 'Link ML', text: 'Tempel link proyek, contoh: ' + SITE + '…', input: true, value: '', ok: 'Impor' });
    if (!v) return;
    const ref = parse(v); if (ref) return run(ref);
    if (ML.amLink && ML.amLink.isLink(v)) return ML.amLink.run(v);
    ML.toast('Link tidak dikenali. Harus berisi mlproyek/file/<nomor>/<kode>', 4000);
  }

  /* ---------- unggah ---------- */
  const ups = new Map();
  window.__mlUp = (id, pct) => { const f = ups.get(id); if (f) f(pct); };
  const b64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => rej(f.error); f.readAsDataURL(blob); });
  /** -> { status, text }; ctl.cancel() membatalkan */
  async function send(blob, name, onProg, ctl) {
    const n = N();
    if (n && n.netProjSend) {
      if (!n.netProjBegin()) throw new Error('Tidak bisa menyiapkan file unggahan');
      const STEP = 512 * 1024;
      for (let i = 0; i < blob.size; i += STEP) {
        if (ctl.stopped) throw new Error('batal');
        if (!n.netProjChunk(await b64(blob.slice(i, i + STEP)))) throw new Error('Memori penyimpanan HP tidak cukup');
        onProg('Menyiapkan', Math.round(Math.min(blob.size, i + STEP) / blob.size * 100));
      }
      const id = 'p' + Date.now().toString(36);
      return new Promise((res, rej) => {
        const prev = window.__mocNet; // balasan memakai jembatan yang sama dengan Downloader
        window.__mocNet = (rid, status, data) => {
          if (rid !== id) { if (prev) prev(rid, status, data); return; }
          window.__mocNet = prev; ups.delete(id);
          let text = ''; try { text = new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0))); } catch (e) { /* kosong */ }
          res({ status, text });
        };
        ups.set(id, p => onProg('Mengunggah', p));
        ctl.cancel = () => { ctl.stopped = true; n.netProjCancel(); rej(new Error('batal')); };
        n.netProjSend(id, name, key());
      });
    }
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest(), f = new FormData(); f.append('file', blob, name);
      x.open('POST', API); x.setRequestHeader('X-API-Key', key());
      x.upload.onprogress = e => { if (e.lengthComputable) onProg('Mengunggah', Math.round(e.loaded / e.total * 100)); };
      x.onload = () => res({ status: x.status, text: x.responseText });
      x.onerror = () => res({ status: 0, text: '' });
      x.onabort = () => rej(new Error('batal'));
      ctl.cancel = () => { ctl.stopped = true; x.abort(); };
      x.send(f);
    });
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* cara lama */ }
    const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = text; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* abaikan */ }
    t.remove(); return ok;
  }
  function done(link, name) {
    const inp = h('input', { class: 'txt', type: 'text', readonly: '', value: link, onclick: () => inp.select() });
    ML.sheet('Proyek diunggah', (b, close) => b.append(h('p', { class: 'dlg-text', text: '“' + name + '” sudah online. Penerima: beranda → Link ML → tempel link ini.' }), inp,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost', text: 'Tutup', onclick: close }), h('button', { class: 'btn primary', text: 'Salin link', onclick: async () => ML.toast(await copy(link) ? 'Link disalin' : 'Tahan link untuk menyalin') }))), { lock: true });
  }
  async function share(proj) {
    const msg = h('p', { class: 'dlg-text', text: 'Menyiapkan paket…' }), ctl = { stopped: false, cancel: null };
    const sh = ML.sheet('Mengunggah proyek', b => b.append(msg, h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost', text: 'Batalkan', onclick: () => { ctl.stopped = true; if (ctl.cancel) ctl.cancel(); sh.close(); ML.toast('Unggahan dibatalkan'); } }))), { lock: true });
    try {
      const blob = await ML.buildML(proj), name = (String(proj.name || 'proyek').replace(/[^A-Za-z0-9._ -]+/g, '_').trim().slice(0, 60) || 'proyek') + '.mlproj';
      if (ctl.stopped) return;
      const r = await send(blob, name, (what, p) => { msg.textContent = what + ' ' + mb(blob.size) + ' · ' + p + '%'; }, ctl);
      if (ctl.stopped) return;
      let j = null; try { j = JSON.parse(r.text); } catch (e) { /* bukan JSON */ }
      if (!(r.status > 0)) throw new Error('Tidak bisa terhubung ke server. Cek internet.');
      if (r.status >= 400 || !j || !j.ok) throw Object.assign(new Error(errOf(r.text, r.status)), { auth: r.status === 401 || r.status === 403 });
      const link = j.link && parse(j.link) ? j.link : SITE + j.id + '/' + j.kode;
      sh.close(); done(link, proj.name);
    } catch (e) {
      if (ctl.stopped) return;
      sh.close();
      if (e.auth) {
        const k = await ML.dialog({ title: 'Kunci API ditolak', text: e.message + '. Isi kunci baru (kosongkan untuk memakai kunci bawaan).', input: true, value: '', ok: 'Simpan' });
        if (k !== null) { ML.lsSet('ml.mlpkey', k.trim()); ML.toast('Kunci disimpan, coba unggah lagi'); }
        return;
      }
      ML.dialog({ title: 'Gagal mengunggah', text: e.message, ok: 'OK', cancel: null });
    }
  }
  /** Ekspor -> Paket Proyek */
  function packSheet(proj, saveFile) {
    ML.sheet('Paket Proyek', (b, close) => b.append(
      h('button', { class: 'row-btn', text: 'Unggah & buat link', onclick: () => { close(); share(proj); } }),
      h('button', { class: 'row-btn', text: 'Simpan file .ml ke HP', onclick: () => { close(); saveFile(); } }),
      h('p', { class: 'dlg-text', text: 'Proyek beserta medianya diunggah. Siapa pun yang punya link bisa mengunduhnya.' })));
  }
  return { parse, run, openImport, share, packSheet, importData };
})();
ML.share = { export: p => ML.linkml.share(p), import: () => ML.linkml.openImport() };
