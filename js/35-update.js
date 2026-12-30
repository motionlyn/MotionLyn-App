'use strict';
/* Cek update (khusus APK): setiap aplikasi dibuka, bandingkan versi terpasang dengan rilis terbaru di GitHub Releases.
   Bila offline / GitHub tidak bisa dihubungi, diam saja (aplikasi tetap bisa dipakai).
   Rilis dikenali dari tag "vX.Y.Z..." yang punya file .apk (rilis beta/prerelease ikut dihitung). */
(function () {
  if (!ML.isApp) return; // versi web selalu terbaru
  const API = 'https://api.github.com/repos/motionlyn/MotionLyn-App/releases?per_page=10';
  const AWAY_MS = 30000; // kembali ke aplikasi setelah ditinggal selama ini dianggap "masuk" lagi (bukan sekadar memilih file)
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

  async function check() {
    if (busy) return;
    busy = true;
    try {
      const u = await latest();
      if (!u || num(u.tag) <= num(ML.VERSION)) return;
      const ok = await ML.dialog({
        title: 'Update tersedia',
        text: 'MotionLyn ' + u.tag.replace(/^v/, '').replace('-', ' ') + ' sudah keluar (kamu pakai ' + ML.VERSION + ', varian ' + VARIANT + '). Yang diunduh: ' + u.name + '. Ketuk Update, tunggu unduhan selesai, lalu buka file APK-nya untuk memasang. Proyek kamu tetap ada.',
        ok: 'Update', cancel: 'Nanti'
      });
      if (ok) location.href = u.url; // tautan luar: MainActivity membukanya di browser HP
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
