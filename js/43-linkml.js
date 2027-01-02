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
  /* ---------- layar "Unggahan selesai": kartu link, kartu QR, kartu QR + gambar proyek ---------- */
  const CW = 900, CH = 1200;
  const loadImg = src => new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  function rrect(c, x, y, w, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function backdrop(c, img, dim) {
    if (img) {
      const k = Math.max(CW / img.width, CH / img.height), w = img.width * k, hh = img.height * k;
      c.drawImage(img, (CW - w) / 2, (CH - hh) / 2, w, hh); c.fillStyle = 'rgba(0,0,0,' + dim + ')';
    } else { const g = c.createLinearGradient(0, 0, CW, CH); g.addColorStop(0, '#3a1d47'); g.addColorStop(1, '#a8407f'); c.fillStyle = g; }
    c.fillRect(0, 0, CW, CH);
  }
  const font = (c, px, bold) => { c.font = (bold ? '700 ' : '400 ') + px + 'px sans-serif'; };
  function fit(c, s, maxW) { if (c.measureText(s).width <= maxW) return s; while (s.length > 1 && c.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; }
  function wrap(c, s, maxW) { // link tidak punya spasi: potong per huruf, utamakan setelah "/"
    const out = [];
    while (s) {
      let n = s.length; while (n > 1 && c.measureText(s.slice(0, n)).width > maxW) n--;
      if (n < s.length) { const cut = s.lastIndexOf('/', n - 1) + 1; if (cut > n * 0.5) n = cut; }
      out.push(s.slice(0, n)); s = s.slice(n);
    }
    return out;
  }
  function cardLink(link, name, img) {
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const c = cv.getContext('2d');
    backdrop(c, img, 0.35); c.textAlign = 'center'; c.textBaseline = 'middle';
    font(c, 46); const lines = wrap(c, link, CW - 200), bh = 230 + lines.length * 62, y = (CH - bh) / 2;
    c.fillStyle = 'rgba(255,255,255,.94)'; rrect(c, 60, y, CW - 120, bh, 44); c.fill();
    c.fillStyle = '#1b1020'; font(c, 54, 1); c.fillText(fit(c, name, CW - 220), CW / 2, y + 80);
    c.fillStyle = '#1565c0'; font(c, 46); lines.forEach((s, i) => c.fillText(s, CW / 2, y + 175 + i * 62));
    c.fillStyle = '#fff'; font(c, 40, 1); c.fillText('MotionLyn · Link ML', CW / 2, CH - 70);
    return cv;
  }
  function cardQR(link, name, img) {
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const c = cv.getContext('2d');
    if (img === undefined) { const g = c.createLinearGradient(0, 0, CW, CH); g.addColorStop(0, '#0e7c86'); g.addColorStop(1, '#3ecf8e'); c.fillStyle = g; c.fillRect(0, 0, CW, CH); }
    else backdrop(c, img, 0.25);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#fff'; rrect(c, 110, 160, 680, 880, 48); c.fill();
    c.fillStyle = '#1b1020'; font(c, 52, 1); c.fillText(fit(c, name, 600), CW / 2, 250);
    ML.qr.draw(c, link, 180, 330, 540, '#111');
    c.fillStyle = '#c2188a'; font(c, 54, 1); c.fillText('MotionLyn', CW / 2, 940);
    c.fillStyle = '#6b5a70'; font(c, 32); c.fillText('Pindai untuk membuka link', CW / 2, 998);
    return cv;
  }
  const png = cv => new Promise((r, j) => cv.toBlob(b => b ? r(b) : j(new Error('gambar gagal dibuat')), 'image/png'));
  async function saveCard(cv, file) {
    try { ML.toast('Tersimpan: ' + await ML.saveBlob(await png(cv), file, 'image/png'), 4000); }
    catch (e) { ML.toast('Gagal menyimpan: ' + e.message, 4000); }
  }
  async function shareCard(cv, file, link) {
    try {
      const blob = await png(cv), n = N();
      if (n && n.shareImage) { const r = n.shareImage(await b64(blob), file, link); if (r !== 'ok') throw new Error(r); return; }
      const f = new File([blob], file, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], text: link }); return; }
      await saveCard(cv, file);
    } catch (e) { if (e.name !== 'AbortError') ML.toast('Gagal membagikan: ' + e.message, 4000); }
  }
  async function shareLink(link, name) {
    const text = 'Proyek MotionLyn “' + name + '”\n' + link, n = N();
    if (n && n.shareText && n.shareText(text) === 'ok') return;
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    ML.toast(await copy(link) ? 'Link disalin, tempel di aplikasi tujuan' : 'Tidak bisa membagikan di sini');
  }
  async function done(link, name, image) {
    name = String(name || 'Proyek');
    const img = await loadImg(image), file = (name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().slice(0, 40) || 'proyek');
    const a = cardLink(link, name, img), b = cardQR(link, name, undefined), c = cardQR(link, name, img);
    const act = (icon, label, fn) => h('button', { class: 'shr-btn', 'aria-label': label, onclick: fn }, h('span', { html: ML.icon(icon) }), h('small', { text: label }));
    const item = (cv, ...acts) => h('div', { class: 'shr-item' }, cv, h('div', { class: 'shr-acts' }, ...acts));
    const pic = (cv, tag) => [act('download', 'Simpan', () => saveCard(cv, 'MotionLynQR-' + file + tag + '.png')), act('share', 'Bagikan', () => shareCard(cv, 'MotionLynQR-' + file + tag + '.png', link))];
    const dots = [0, 1, 2].map(i => h('i', { class: i ? '' : 'on' }));
    const row = h('div', { class: 'shr-row', onscroll: () => {
      const max = row.scrollWidth - row.clientWidth, k = max > 0 ? Math.round(row.scrollLeft / max * 2) : 0;
      dots.forEach((d, i) => d.classList.toggle('on', i === k));
    } },
      item(a, act('copy', 'Salin link', async () => ML.toast(await copy(link) ? 'Link disalin' : 'Gagal menyalin link')), act('share', 'Bagikan', () => shareLink(link, name))),
      item(b, ...pic(b, '')), item(c, ...pic(c, '-BG')));
    const back = () => { close(); return true; };
    const close = () => { ML.popBack(back); page.remove(); };
    const page = h('div', { class: 'shr' },
      h('div', { class: 'shr-head' }, h('h2', { text: 'Unggahan selesai' }), h('p', { text: 'Gunakan tautan ini untuk mengimpor proyek lewat Link ML.' })),
      row, h('div', { class: 'shr-dots' }, ...dots), h('div', { class: 'shr-foot' }, h('button', { class: 'shr-close', text: 'TUTUP', onclick: close })));
    ML.$('#overlays').append(page);
    ML.pushBack(back);
  }
  async function share(proj, shot) {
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
      let image = proj.thumb;
      if (shot) { try { image = (await shot()).toDataURL('image/jpeg', 0.9); } catch (e) { /* pakai gambar kecil proyek */ } }
      sh.close(); await done(link, proj.name, image);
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
  function packSheet(proj, saveFile, shot) {
    ML.sheet('Paket Proyek', (b, close) => b.append(
      h('button', { class: 'row-btn', text: 'Unggah & buat link', onclick: () => { close(); share(proj, shot); } }),
      h('button', { class: 'row-btn', text: 'Simpan file .ml ke HP', onclick: () => { close(); saveFile(); } }),
      h('p', { class: 'dlg-text', text: 'Proyek beserta medianya diunggah. Siapa pun yang punya link bisa mengunduhnya.' })));
  }
  return { parse, run, openImport, share, packSheet, importData, done };
})();
ML.share = { export: p => ML.linkml.share(p), import: () => ML.linkml.openImport() };
