'use strict';
/* API MochiLyn: Downloader (mochidown), AI HD (Real-ESRGAN) dan sisa jatah.
   Di APK permintaan dikirim lewat jembatan Android (MocNet.java) supaya tidak terhalang CORS; di web memakai fetch.
   Kunci API hanya dikirim ke server MochiLyn. Jangan dipakai untuk layanan lain. */
ML.moc = (() => {
  const h = ML.h;
  const BASE = 'https://uqruqyxcrrcbvxcnneoy.supabase.co/functions/v1/mochilyn-api/v1';
  const CDN = 'https://cdn.zass.in';
  // Kunci bawaan hanya disamarkan (bukan diamankan). Bisa diganti lewat tombol "Kunci API".
  const DK = atob('MzkwMzI2M2EwYTU5NmFiNWVhZTNjMGQ3Y2U4NzZhNTR5ZWtueWxpaGNvbQ==').split('').reverse().join('');
  const key = () => ML.lsGet('ml.mockey') || DK;
  const N = () => window.MotionLynNative;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const mb = n => !n ? '' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

  /* ---------- jaringan ---------- */
  const pend = new Map();
  let seq = 0;
  window.__mocNet = (id, status, b64) => {
    const f = pend.get(id); if (!f) return; pend.delete(id);
    let text = '';
    try { text = new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); } catch (e) { /* balasan kosong */ }
    f({ status, text });
  };
  const nativeCall = (ms, start) => new Promise((res, rej) => {
    const id = 'm' + Date.now().toString(36) + (seq++);
    const t = setTimeout(() => { pend.delete(id); rej(new Error('timeout')); }, ms);
    pend.set(id, v => { clearTimeout(t); res(v); });
    start(id);
  });
  async function http(method, url, auth, body) {
    if (N() && N().netRequest) return nativeCall(90000, id => N().netRequest(id, method, url, auth, body));
    const headers = {};
    if (auth) headers.Authorization = auth;
    if (body) headers['Content-Type'] = 'application/json';
    const r = await fetch(url, { method, headers, body: body || undefined });
    return { status: r.status, text: await r.text() };
  }

  const ERR = {
    key_salah: 'Kunci API salah atau sudah dihapus. Tekan "Kunci API" dan isi kunci baru.',
    api_ditutup: 'API sedang ditutup oleh Owner.', ditutup: 'Layanan ini sedang ditutup oleh Owner.',
    bot_mati: 'Server bot sedang offline. Coba lagi nanti.', antrean_penuh: 'Antrean penuh, coba lagi sebentar.',
    masih_ada_proses: 'Masih ada proses yang berjalan. Tunggu selesai dulu.', terlalu_banyak: 'Terlalu banyak proses berjalan. Tunggu salah satu selesai.',
    link_tidak_valid: 'Link tidak valid (harus diawali http:// atau https://).', link_tidak_aman: 'Link itu tidak diizinkan.',
    opsi_tidak_valid: 'Pilihan tidak valid atau ukuran gambar tidak terbaca.', model_belum_siap: 'Model itu belum siap di server. Coba model lain.',
    diblokir: 'Akun diblokir sementara.', tidak_ada: 'Pekerjaan tidak ditemukan.'
  };
  function errText(j, status) {
    const c = typeof j.error === 'string' ? j.error : '';
    const later = j.ulang_menit ? ' Coba lagi ± ' + j.ulang_menit + ' menit lagi.' : '';
    if (c === 'batas_api') return 'Jatah API 24 jam sudah habis.' + later;
    if (c === 'batas_harian') return 'Jatah harian layanan ini sudah habis.' + later;
    if (c === 'terlalu_besar') return 'Gambar terlalu besar' + (j.batas_kpx ? ' (maks ± ' + j.batas_kpx + ' ribu piksel).' : '.');
    return ERR[c] || j.pesan || j.message || (c ? 'Gagal: ' + c : 'Gagal (HTTP ' + status + ')');
  }
  async function api(method, path, body) {
    let r;
    try { r = await http(method, BASE + path, 'Bearer ' + key(), body ? JSON.stringify(body) : ''); }
    catch (e) { throw Object.assign(new Error('Tidak bisa terhubung ke server MochiLyn. Cek internet.'), { net: true }); }
    if (!(r.status > 0)) throw Object.assign(new Error('Tidak bisa terhubung ke server MochiLyn. Cek internet.'), { net: true });
    let j = null;
    try { j = JSON.parse(r.text); } catch (e) { /* bukan JSON */ }
    if (!j || typeof j !== 'object') throw Object.assign(new Error('Balasan server tidak terbaca (HTTP ' + r.status + ')'), { status: r.status, net: r.status >= 500 });
    if (r.status >= 400 || (j.error && !j.status)) throw Object.assign(new Error(errText(j, r.status)), { status: r.status, data: j });
    return j;
  }
  /* sebagian balasan bisa dibungkus {data:…} / {job:…} */
  const unwrap = j => (j && j.status == null && j.id == null && (j.data || j.job)) || j;

  /* ---------- sisa jatah ---------- */
  const findQuota = (o, d) => {
    if (!o || typeof o !== 'object' || d > 3) return null;
    if (o.batas != null || o.sisa != null || o.terpakai != null || o.limit != null || o.remaining != null) return o;
    for (const v of Object.values(o)) { const r = findQuota(v, d + 1); if (r) return r; }
    return null;
  };
  function quotaText(j) {
    const o = findQuota(j, 0);
    if (!o) return 'Jatah API: ' + JSON.stringify(j).slice(0, 140);
    const num = (a, b) => a != null ? +a : b != null ? +b : null;
    const limit = num(o.batas, o.limit), used = num(o.terpakai, o.used);
    let left = num(o.sisa, o.remaining);
    if (left == null && limit != null && used != null) left = Math.max(0, limit - used);
    let t = left != null ? 'Sisa jatah: ' + left + (limit != null ? ' dari ' + limit : '') + ' proses (per 24 jam)' : 'Terpakai: ' + used + (limit != null ? ' dari ' + limit : '');
    if (left === 0 && o.ulang_menit) t += ' · pulih ± ' + o.ulang_menit + ' menit';
    return t;
  }
  function quotaLine() {
    const el = h('button', { class: 'moc-quota', type: 'button', text: 'Memeriksa sisa jatah…' });
    const load = async () => {
      el.textContent = 'Memeriksa sisa jatah…';
      try { el.textContent = quotaText(await api('GET', '/usage')); }
      catch (e) { el.textContent = 'Sisa jatah tidak terbaca: ' + e.message; }
    };
    el.addEventListener('click', load); load();
    return { el, load };
  }
  async function askKey(after) {
    const v = await ML.dialog({ title: 'Kunci API MochiLyn', text: 'Tempel kunci dari MochiLyn > API REST. Kosongkan untuk memakai kunci bawaan. Disimpan di HP ini saja.', input: true, value: ML.lsGet('ml.mockey') || '' });
    if (v === null) return;
    if (v && !/^mochilynkey[A-Za-z0-9]{16,64}$/.test(v)) { ML.toast('Kunci harus diawali "mochilynkey"', 3000); return; }
    ML.lsSet('ml.mockey', v); after();
  }

  /* ---------- pantau pekerjaan ---------- */
  const jobGet = kind => { try { return JSON.parse(ML.lsGet('ml.mocjob.' + kind) || 'null'); } catch (e) { return null; } };
  const jobSet = (kind, v) => ML.lsSet('ml.mocjob.' + kind, v ? JSON.stringify(v) : 'null');
  async function follow(kind, id, alive, onProg) {
    let fail = 0;
    for (;;) {
      if (!alive()) return null;
      let j;
      try { j = unwrap(await api('GET', '/' + kind + '/' + encodeURIComponent(id))); fail = 0; }
      catch (e) {
        if (!e.net && e.status !== 429) throw Object.assign(e, { final: true });
        if (++fail > 10) throw e;
        await sleep(4000); continue;
      }
      if (!alive()) return null;
      const st = j.status, done = j.selesai === true || st === 'selesai';
      if (st === 'gagal' || st === 'batal') throw Object.assign(new Error(j.pesan || (st === 'batal' ? 'Dibatalkan.' : 'Proses gagal.')), { final: true });
      if (done) return j;
      onProg(j);
      await sleep(3500);
    }
  }
  const progText = j => j.status === 'jalan' ? (j.pesan || 'Memproses…') + (j.persen ? ' (' + Math.round(j.persen) + '%)' : '') : 'Menunggu giliran di server…' + (j.posisi ? ' antrean ke-' + j.posisi : '');

  /* kirim pekerjaan baru; kembalikan {id} atau hasil langsung */
  async function submit(kind, body) {
    const j = unwrap(await api('POST', '/' + kind, body));
    const id = j.id != null ? j.id : j.job_id;
    if (id == null && !(j.hasil && j.hasil.url)) throw new Error(errText(j, 200));
    return { id, job: j };
  }

  /* ---------- simpan hasil ---------- */
  async function saveUrl(url, name, mime) {
    if (N() && N().download) {
      const r = N().download(url, name);
      if (r !== 'ok') { ML.toast('Gagal mengunduh: ' + r, 4000); return false; }
      ML.toast('Mengunduh ke Download/MotionLynApp: ' + name, 3500); return true;
    }
    try {
      const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      ML.toast('Tersimpan: ' + await ML.saveBlob(blob, name, blob.type || mime || 'application/octet-stream'), 4000);
    } catch (e) { window.open(url, '_blank'); ML.toast('Dibuka di browser, unduh dari sana', 3000); }
    return true;
  }
  const extFrom = (url, fallback) => { const m = String(url).split('?')[0].match(/\.([A-Za-z0-9]{2,5})$/); return m ? m[1].toLowerCase() : fallback; };
  const copy = async t => { try { await navigator.clipboard.writeText(t); ML.toast('Link disalin'); } catch (e) { ML.dialog({ title: 'Salin link', input: true, value: t }); } };

  /* ---------- potongan UI ---------- */
  function seg(label, items, get, set) {
    const row = h('div', { class: 'chips sm' });
    const paint = () => row.replaceChildren(...items.map(([v, t]) => h('button', { class: 'chip' + (String(get()) === String(v) ? ' on' : ''), type: 'button', text: t, onclick: () => { set(v); paint(); } })));
    paint();
    return h('div', null, h('div', { class: 'lbl', style: { margin: '10px 0 0' }, text: label }), row);
  }
  const pref = (k, list, d) => { const v = ML.lsGet('ml.moc.' + k); return list.some(x => String(x) === v) ? v : String(d); };
  const setPref = (k, v) => ML.lsSet('ml.moc.' + k, v);

  /* ---------- DOWNLOADER ---------- */
  function down() {
    let closed = false, busy = false, run = 0;
    ML.sheet('Downloader', body => {
      const quota = quotaLine();
      const url = h('input', { class: 'txt', type: 'url', placeholder: 'Tempel link video / lagu (https://…)', value: ML.lsGet('ml.moc.url') || '' });
      let tipe = pref('tipe', ['video', 'audio'], 'video'), res = pref('h', [0, 2160, 1440, 1080, 720, 480, 360, 144], 720), fmt = pref('fmt', ['mp3', 'm4a', 'asli'], 'mp3');
      const opts = h('div');
      const paintOpts = () => opts.replaceChildren(tipe === 'video'
        ? seg('Kualitas', [[0, 'Terbaik'], [2160, '4K'], [1440, '1440p'], [1080, '1080p'], [720, '720p'], [480, '480p'], [360, '360p'], [144, '144p']], () => res, v => { res = String(v); setPref('h', v); })
        : seg('Format', [['mp3', 'MP3'], ['m4a', 'M4A'], ['asli', 'Asli']], () => fmt, v => { fmt = v; setPref('fmt', v); }));
      const typeSeg = seg('Jenis', [['video', 'Video'], ['audio', 'Audio']], () => tipe, v => { tipe = v; setPref('tipe', v); paintOpts(); });
      paintOpts();
      const go = h('button', { class: 'btn primary wide', text: 'Unduh' });
      const stop = h('button', { class: 'btn ghost wide', text: 'Batalkan', style: { display: 'none' } });
      const bar = h('progress', { class: 'moc-bar', max: 100, value: 0, style: { display: 'none' } });
      const status = h('div', { class: 'info' });
      const out = h('div');
      const setBusy = b => { busy = b; go.disabled = b; stop.style.display = b ? '' : 'none'; bar.style.display = b ? '' : 'none'; if (!b) bar.value = 0; };

      function showResult(j, job, auto) {
        const r = j.hasil || {};
        if (!r.url) { status.textContent = j.pesan || 'Selesai, tetapi server tidak memberi link hasil.'; return; }
        const audio = job.tipe === 'audio';
        const ext = extFrom(r.nama || r.url, r.format || (audio ? 'mp3' : 'mp4'));
        const title = String(r.judul || r.title || r.nama || j.judul || 'Media').replace(/^\[MochiLyn\]-/i, '').replace(/\.[A-Za-z0-9]{2,5}$/, '');
        const name = ML.exportFileName({ name: title }, ext, 'AIO');
        const save = () => saveUrl(r.url, name, audio ? 'audio/mpeg' : 'video/mp4');
        status.textContent = 'Selesai ✓';
        out.replaceChildren(h('div', { class: 'dl-card' },
          h('div', { style: { fontWeight: '700', wordBreak: 'break-word' }, text: title }),
          h('div', { class: 'info', style: { marginTop: '4px' }, text: [ext.toUpperCase(), mb(r.ukuran || r.size)].filter(Boolean).join(' · ') }),
          h('div', { class: 'btn-row left' },
            h('button', { class: 'btn soft', text: 'Simpan ke HP', onclick: save }),
            h('button', { class: 'btn ghost', text: 'Salin link', onclick: () => copy(r.url) }))));
        if (auto && N() && N().download) save();
      }

      async function watch(job, my) {
        const alive = () => !closed && my === run;
        setBusy(true);
        try {
          const j = await follow('mochidown', job.id, alive, p => { bar.value = p.persen || 0; status.textContent = progText(p); });
          if (!j) return;
          jobSet('mochidown', null); showResult(j, job, true); quota.load();
        } catch (e) {
          if (!alive()) return;
          if (e.final) jobSet('mochidown', null);
          status.textContent = '❌ ' + e.message + (e.final ? '' : ' Buka Downloader lagi untuk melanjutkan.');
        } finally { if (alive()) setBusy(false); }
      }

      go.onclick = async () => {
        if (busy) return;
        const u = (url.value.match(/https?:\/\/\S+/i) || [''])[0];
        if (!u) { ML.toast('Tempel link yang diawali https://', 3000); return; }
        ML.lsSet('ml.moc.url', u); url.value = u;
        const my = ++run, req = tipe === 'video' ? { url: u, tipe, h: +res } : { url: u, tipe, fmt };
        out.replaceChildren(); setBusy(true); stop.style.display = 'none'; status.textContent = 'Mengirim ke server…';
        let s;
        try { s = await submit('mochidown', req); }
        catch (e) { if (!closed && my === run) { status.textContent = '❌ ' + e.message; setBusy(false); } return; }
        const job = { id: s.id, tipe };
        if (s.id != null) jobSet('mochidown', job);
        if (closed || my !== run) return;
        quota.load();
        if (s.id == null) { showResult(s.job, job, true); setBusy(false); return; }
        watch(job, my);
      };
      stop.onclick = async () => {
        const job = jobGet('mochidown'); run++; setBusy(false); status.textContent = 'Dibatalkan.';
        if (!job) return;
        jobSet('mochidown', null);
        try { await api('DELETE', '/mochidown/' + encodeURIComponent(job.id)); } catch (e) { status.textContent = 'Berhenti dipantau. Server: ' + e.message; }
        quota.load();
      };

      body.append(quota.el, url, typeSeg, opts, go, stop, bar, status, out,
        h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost', text: 'Kunci API', onclick: () => askKey(quota.load) })));
      const old = jobGet('mochidown');
      if (old && old.id != null) { status.textContent = 'Melanjutkan proses sebelumnya…'; watch(old, ++run); }
    }, { onClose: () => { closed = true; } });
  }

  /* ---------- AI HD ---------- */
  const toBlob = (cv, type) => new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('Gambar tidak bisa diproses')), type, 0.95));
  function loadImage(file) {
    return new Promise((res, rej) => {
      const u = URL.createObjectURL(file), im = new Image();
      im.onload = () => res({ im, u });
      im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Gambar tidak bisa dibaca')); };
      im.src = u;
    });
  }
  /* kecilkan / ubah format bila perlu; server hanya menerima JPG, PNG, WebP */
  async function prepare(pic, maxPx) {
    const { file, im } = pic;
    let w = im.naturalWidth, ht = im.naturalHeight;
    const shrink = maxPx && w * ht > maxPx ? Math.sqrt(maxPx / (w * ht)) : 1;
    const ok = /^image\/(jpeg|png|webp)$/.test(file.type);
    if (ok && shrink === 1) return { blob: file, w, h: ht };
    w = Math.max(1, Math.floor(w * shrink)); ht = Math.max(1, Math.floor(ht * shrink));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = ht;
    cv.getContext('2d').drawImage(im, 0, 0, w, ht);
    return { blob: await toBlob(cv, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'), w, h: ht };
  }
  const b64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result.slice(fr.result.indexOf(',') + 1)); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
  async function upload(blob) {
    const type = blob.type || 'image/png', name = 'motionlyn-' + Date.now() + '.' + (type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png');
    let r;
    try {
      if (N() && N().netUpBegin) {
        N().netUpBegin();
        const CH = 768 * 1024;
        for (let o = 0; o < blob.size; o += CH) if (!N().netUpChunk(await b64(blob.slice(o, o + CH)))) throw new Error('besar');
        r = await nativeCall(300000, id => N().netUpSend(id, name, type));
      } else {
        const fd = new FormData(); fd.append('file', blob, name);
        const x = await fetch(CDN + '/upload', { method: 'POST', body: fd });
        r = { status: x.status, text: await x.text() };
      }
    } catch (e) { throw new Error('Gagal mengunggah gambar ke CDN. Cek internet' + (N() ? '.' : ' (versi web bisa terblokir CORS, pakai APK).')); }
    let j = null; try { j = JSON.parse(r.text); } catch (e) { /* bukan JSON */ }
    if (j && j.success !== false && typeof j.url === 'string' && j.url.indexOf(CDN + '/') === 0) return j.url;
    throw new Error('CDN menolak gambar (HTTP ' + r.status + ')');
  }
  /* di APK gambar hasil dialirkan lewat jembatan supaya bisa ditampilkan tanpa masalah CORS */
  const viewUrl = u => N() && N().netRequest ? '/mocnet/?u=' + encodeURIComponent(u) : u;

  function hd() {
    let closed = false, busy = false, run = 0, pic = null;
    ML.sheet('AI HD (perjelas gambar)', body => {
      const quota = quotaLine();
      let model = pref('model', ['cepat', 'hd'], 'cepat'), skala = pref('skala', [2, 4], 2), format = pref('format', ['png', 'jpg', 'webp'], 'png');
      const prev = h('img', { class: 'moc-img', alt: '', style: { display: 'none' } });
      const info = h('div', { class: 'info', text: 'Belum ada gambar.' });
      const pick = h('button', { class: 'btn soft wide', text: 'Pilih gambar' });
      const go = h('button', { class: 'btn primary wide', text: 'Perjelas (HD)', disabled: true });
      const stop = h('button', { class: 'btn ghost wide', text: 'Batalkan', style: { display: 'none' } });
      const bar = h('progress', { class: 'moc-bar', max: 100, value: 0, style: { display: 'none' } });
      const status = h('div', { class: 'info' });
      const out = h('div');
      const setBusy = b => { busy = b; go.disabled = b || !pic; pick.disabled = b; stop.style.display = b ? '' : 'none'; bar.style.display = b ? '' : 'none'; if (!b) bar.value = 0; };
      const paintInfo = () => {
        if (!pic) return;
        const w = pic.im.naturalWidth, ht = pic.im.naturalHeight;
        info.textContent = w + '×' + ht + ' · ' + mb(pic.file.size) + ' → hasil ' + w * skala + '×' + ht * skala;
      };

      pick.onclick = async () => {
        const f = (await ML.pickFiles('image/*', false))[0];
        if (!f || closed) return;
        try {
          const x = await loadImage(f);
          if (pic) URL.revokeObjectURL(pic.u);
          pic = { file: f, im: x.im, u: x.u };
          prev.src = x.u; prev.style.display = ''; out.replaceChildren(); status.textContent = ''; paintInfo(); setBusy(false);
        } catch (e) { ML.toast(e.message, 3000); }
      };

      function showResult(j) {
        const r = j.hasil || {};
        if (!r.url) { status.textContent = j.pesan || 'Selesai, tetapi server tidak memberi link hasil.'; return; }
        const ext = r.format || extFrom(r.url, format);
        const name = ML.exportFileName({ name: 'AI HD' }, ext, 'AIO');
        const img = h('img', { class: 'moc-img', alt: 'Hasil AI HD', src: viewUrl(r.url) });
        const asli = pic ? h('button', { class: 'btn ghost', text: 'Tahan: lihat asli' }) : null;
        if (asli) {
          const back = () => { img.src = viewUrl(r.url); };
          asli.addEventListener('pointerdown', () => { img.src = pic.u; });
          ['pointerup', 'pointerleave', 'pointercancel'].forEach(n => asli.addEventListener(n, back));
        }
        status.textContent = 'Selesai ✓';
        out.replaceChildren(img,
          h('div', { class: 'info', style: { marginTop: '4px' }, text: [r.w && r.h ? r.w + '×' + r.h : '', ext.toUpperCase(), mb(r.ukuran || r.size)].filter(Boolean).join(' · ') }),
          h('div', { class: 'btn-row left' },
            h('button', { class: 'btn soft', text: 'Simpan ke HP', onclick: () => saveUrl(r.url, name, ext === 'jpg' ? 'image/jpeg' : 'image/' + ext) }),
            asli,
            h('button', { class: 'btn ghost', text: 'Salin link', onclick: () => copy(r.url) })));
      }

      async function watch(id, my) {
        const alive = () => !closed && my === run;
        setBusy(true);
        try {
          const j = await follow('esrgan', id, alive, p => { bar.value = p.persen || 0; status.textContent = progText(p); });
          if (!j) return;
          jobSet('esrgan', null); showResult(j); quota.load();
        } catch (e) {
          if (!alive()) return;
          if (e.final) jobSet('esrgan', null);
          status.textContent = '❌ ' + e.message + (e.final ? '' : ' Buka AI HD lagi untuk melanjutkan.');
        } finally { if (alive()) setBusy(false); }
      }

      go.onclick = async () => {
        if (busy || !pic) return;
        const my = ++run, o = { model, skala: +skala, format };
        const alive = () => !closed && my === run;
        out.replaceChildren(); setBusy(true); stop.style.display = 'none';
        try {
          let maxPx = 0, s = null, note = '';
          for (let tries = 0; !s; tries++) {
            const p = await prepare(pic, maxPx);
            status.textContent = note + 'Mengunggah gambar…';
            const link = await upload(p.blob);
            if (!alive()) return;
            status.textContent = note + 'Mengirim ke server…';
            try { s = await submit('esrgan', { url: link, model: o.model, skala: o.skala, format: o.format, w: p.w, h: p.h }); }
            catch (e) {
              // batas piksel server: perkecil otomatis sekali lalu kirim ulang
              const lim = e.data && e.data.error === 'terlalu_besar' && +e.data.batas_kpx;
              if (!lim || tries) throw e;
              maxPx = lim * 1000;
              const f = Math.sqrt(maxPx / (pic.im.naturalWidth * pic.im.naturalHeight));
              note = 'Gambar diperkecil dulu ke ± ' + Math.floor(pic.im.naturalWidth * f) + '×' + Math.floor(pic.im.naturalHeight * f) + ' (batas server). ';
            }
          }
          if (s.id != null) jobSet('esrgan', { id: s.id });
          if (!alive()) return;
          quota.load();
          if (s.id == null) { showResult(s.job); setBusy(false); return; }
          watch(s.id, my);
        } catch (e) { if (alive()) { status.textContent = '❌ ' + e.message; setBusy(false); } }
      };
      stop.onclick = async () => {
        const job = jobGet('esrgan'); run++; setBusy(false); status.textContent = 'Dibatalkan.';
        if (!job) return;
        jobSet('esrgan', null);
        try { await api('DELETE', '/esrgan/' + encodeURIComponent(job.id)); } catch (e) { status.textContent = 'Berhenti dipantau. Server: ' + e.message; }
        quota.load();
      };

      body.append(quota.el, h('div', { class: 'info', style: { marginTop: '8px' }, text: 'Gambar diunggah ke cdn.zass.in (linknya bisa dibuka siapa pun yang punya), lalu diproses di server MochiLyn. Jangan pakai foto pribadi/rahasia.' }),
        pick, prev, info,
        seg('Model', [['cepat', 'Cepat'], ['hd', 'HD (lambat)']], () => model, v => { model = v; setPref('model', v); }),
        seg('Perbesar', [[2, '2×'], [4, '4×']], () => skala, v => { skala = String(v); setPref('skala', v); paintInfo(); }),
        seg('Format hasil', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']], () => format, v => { format = v; setPref('format', v); }),
        go, stop, bar, status, out,
        h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost', text: 'Kunci API', onclick: () => askKey(quota.load) })));
      const old = jobGet('esrgan');
      if (old && old.id != null) { status.textContent = 'Melanjutkan proses sebelumnya…'; watch(old.id, ++run); }
    }, { onClose: () => { closed = true; if (pic) URL.revokeObjectURL(pic.u); } });
  }

  function aiMenu() {
    ML.sheet('AI', (body, close) => body.append(
      h('button', { class: 'btn primary wide', text: 'AI HD (perjelas gambar)', onclick: () => { close(); hd(); } }),
      h('button', { class: 'btn soft wide', text: 'AI Chat', onclick: () => { close(); ML.aichat.open(); } })));
  }

  return { down, hd, aiMenu };
})();
