'use strict';
/* Cek update (khusus APK): setiap aplikasi dibuka, bandingkan versi terpasang dengan rilis terbaru di GitHub Releases.
   Bila offline / GitHub tidak bisa dihubungi, diam saja (aplikasi tetap bisa dipakai).
   Rilis dikenali dari tag "vX.Y.Z..." yang punya file .apk (rilis beta/prerelease ikut dihitung).
   Unduh & pasang dilakukan di dalam aplikasi (Updater.java); bila gagal bisa diunduh lewat browser. */
(function () {
  if (!ML.isApp) return; // versi web selalu terbaru
  const API = 'https://api.github.com/repos/motionlyn/MotionLyn-App/releases?per_page=10';
  const AWAY_MS = 30000; // kembali ke aplikasi setelah ditinggal selama ini dianggap "masuk" lagi (bukan sekadar memilih file)
  const h = ML.h;
  const num = v => { const m = String(v).match(/(\d+)\.(\d+)\.(\d+)/); return m ? m[1] * 1e6 + m[2] * 1e3 + +m[3] : 0; };
  let busy = false, hiddenAt = 0;
  // Varian APK terpasang: universal / 64bit / 32bit / lollipop (APK lama belum punya label -> universal)
  const VARIANT = (() => { try { return String(window.MotionLynNative.variant() || 'universal'); } catch (e) { return 'universal'; } })();
  function pick(assets) {
    const apks = (assets || []).filter(a => /\.apk$/i.test(a.name));
    const by = v => apks.find(a => a.name.toLowerCase().endsWith('-' + v + '.apk'));
    return by(VARIANT) || by('universal') || apks[0];
  }

  async function latest() {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(API, { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) return null;
      let best = null;
      for (const rel of await r.json()) {
        const apk = !rel.draft && pick(rel.assets);
        if (apk && (!best || num(rel.tag_name) > num(best.tag))) best = { tag: rel.tag_name, url: apk.browser_download_url, name: apk.name };
      }
      return best;
    } finally { clearTimeout(to); }
  }

  /** unduh + pasang di dalam aplikasi; selesai (resolve) saat jendelanya ditutup */
  function inApp(u, label) {
    const N = window.MotionLynNative;
    return new Promise(done => {
      ML.sheet('Update ' + label, (body, close) => {
        const st = h('div', { class: 'info' });
        const bar = h('progress', { class: 'moc-bar', max: 100, value: 0 });
        const install = h('button', { class: 'btn primary wide', text: 'Pasang sekarang', style: { display: 'none' }, onclick: () => doInstall() });
        const retry = h('button', { class: 'btn primary wide', text: 'Coba unduh lagi', style: { display: 'none' }, onclick: () => start() });
        const web = h('button', { class: 'btn soft wide', text: 'Unduh lewat browser', style: { display: 'none' }, onclick: () => { location.href = u.url; } });
        const cancel = h('button', { class: 'btn ghost wide', text: 'Batalkan', onclick: () => close() });
        const show = (el, on) => { el.style.display = on ? '' : 'none'; };
        let ready = false;
        function doInstall() {
          const r = N.updateInstall();
          if (r === 'permission') st.textContent = 'Aktifkan "Izinkan dari sumber ini" untuk MotionLyn, lalu tekan tombol kembali.';
          else if (r === 'ok') st.textContent = 'Ketuk "Pasang/Update" di jendela Android. Proyek kamu tetap ada.';
          else fail(r);
        }
        function fail(msg) {
          st.textContent = 'Gagal: ' + msg;
          show(bar, false); show(retry, !ready); show(install, ready); show(web, true); cancel.textContent = 'Tutup';
        }
        function start() {
          ready = false; bar.value = 0; st.textContent = 'Mengunduh… 0%';
          show(bar, true); show(retry, false); show(install, false); show(web, false); cancel.textContent = 'Batalkan';
          const r = N.updateDownload(u.url);
          if (r !== 'ok') fail(r);
        }
        window.__mlUpdate = (state, value) => {
          if (state === 'progress') { bar.value = +value; st.textContent = 'Mengunduh… ' + value + '%'; }
          else if (state === 'done') { ready = true; show(bar, false); show(install, true); cancel.textContent = 'Tutup'; st.textContent = 'Unduhan selesai.'; doInstall(); }
          else if (state === 'error') fail(value);
        };
        body.append(h('p', { class: 'dlg-text', text: u.name }), bar, st, install, retry, web, cancel);
        start();
      }, { lock: true, cls: 'dlg', onClose: () => { window.__mlUpdate = null; N.updateCancel(); done(); } });
    });
  }

  async function check() {
    if (busy) return;
    busy = true;
    try {
      const u = await latest();
      if (!u || num(u.tag) <= num(ML.VERSION)) return;
      const N = window.MotionLynNative, direct = !!(N && N.updateDownload);
      const label = u.tag.replace(/^v/, '').replace('-', ' ');
      const ok = await ML.dialog({
        title: 'Update tersedia',
        text: 'MotionLyn ' + label + ' sudah keluar (kamu pakai ' + ML.VERSION + ', varian ' + VARIANT + '). ' +
          (direct ? 'Ketuk Update: diunduh dan dipasang langsung dari aplikasi.' : 'Ketuk Update, tunggu unduhan selesai, lalu buka file APK-nya.') + ' Proyek kamu tetap ada.',
        ok: 'Update', cancel: 'Nanti'
      });
      if (!ok) return;
      if (direct) await inApp(u, label);
      else location.href = u.url; // tautan luar: MainActivity membukanya di browser HP
    } catch (e) { /* offline / gagal: coba lagi saat aplikasi dibuka berikutnya */ }
    finally { busy = false; }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) check();
  });
  ML.checkUpdate = check;
  setTimeout(check, 1500);
})();
