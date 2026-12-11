'use strict';
/* v0.5.9: umpan balik sentuh langsung (aksi tombol tidak ditunda) dan animasi masuk panel/menu alat */
(function () {
  const SEL = 'button,[role="button"],.chip,.card,.pcard,.fx-card';
  let el = null, at = 0;
  const up = () => { const e = el; if (!e) return; el = null; setTimeout(() => e.classList.remove('ml-press'), Math.max(0, 130 - (performance.now() - at))); };
  document.addEventListener('pointerdown', ev => { up(); const b = ev.target.closest && ev.target.closest(SEL); if (!b || b.disabled) return; el = b; at = performance.now(); b.classList.add('ml-press'); }, { capture: true, passive: true });
  ['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, up, { capture: true, passive: true }));

  let view = ''; // panel dibangun ulang tiap ada perubahan: animasikan hanya saat tampilannya benar-benar berganti
  new MutationObserver(list => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      const p = n.matches('.panel,.tools') ? n : n.firstElementChild && n.firstElementChild.matches('.panel,.tools') ? n.firstElementChild : null;
      if (!p) continue;
      const head = p.querySelector('.panel-head'), key = p.classList.contains('panel') ? 'panel:' + (head ? head.textContent : '') : 'tools';
      if (key !== view) { view = key; p.classList.add('ml-in'); }
    }
  }).observe(document.body, { childList: true, subtree: true });
})();
