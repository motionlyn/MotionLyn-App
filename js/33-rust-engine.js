'use strict';
/* v0.5.7: pilihan engine JS / Rust (menu garis tiga). Mode Rust mencampur audio export lewat WASM; selebihnya tetap JS. */
ML.engineMode = () => ML.lsGet('ml.engine') === 'rust' && ML.RUST_B64 ? 'rust' : 'js';

ML.rustMix = async (layers, dec, SR, dur) => {
  if (!layers.length) return null;
  const bin = Uint8Array.from(atob(ML.RUST_B64), c => c.charCodeAt(0));
  const x = (await WebAssembly.instantiate(bin, {})).instance.exports;
  const N = Math.max(1, Math.ceil(dur * SR));
  const out = [x.alloc(N) >>> 0, x.alloc(N) >>> 0], tmp = x.alloc(N) >>> 0;
  for (const L of layers) {
    const buf = dec.get(L.mediaId), start = Math.round(Math.max(0, L.start) * SR), off = Math.round(Math.max(0, L.trimIn) * SR);
    const n = Math.min(Math.round(L.dur * SR), buf.length - off, N - start);
    if (n <= 0) continue;
    for (let ch = 0; ch < 2; ch++) {
      new Float32Array(x.memory.buffer, tmp, n).set(buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1)).subarray(off, off + n));
      x.mix(out[ch] + start * 4, tmp, n, L.volume / 100);
    }
  }
  const res = new AudioBuffer({ length: N, numberOfChannels: 2, sampleRate: SR });
  out.forEach((p, ch) => res.copyToChannel(new Float32Array(x.memory.buffer, p, N), ch));
  return res;
};

(function () {
  const guide = ML.guide;
  ML.guide = function () {
    guide.apply(this, arguments);
    const ov = document.querySelector('.ml-guide'); if (!ov) return;
    const h = ML.h, btns = [['js', 'JS'], ['rust', 'Rust']].map(([v, label]) => h('button', { text: label, onclick: () => {
      if (v === 'rust' && !ML.RUST_B64) { ML.toast('Engine Rust belum ada di build ini'); return; }
      ML.lsSet('ml.engine', v); ML.applyEngine(); paint();
    } }));
    const paint = () => btns.forEach((b, i) => { const on = ML.engineMode() === ['js', 'rust'][i]; b.style.cssText = 'padding:8px 22px;margin-right:8px;border-radius:10px;border:1px solid #ff3fb0;font-weight:700;' + (on ? 'background:#ff3fb0;color:#fff' : 'background:transparent;color:inherit'); });
    paint();
    const box = h('div', { style: 'margin:14px 0' }, h('h3', { text: 'Mode engine' }), h('div', {}, btns), h('div', { text: 'Rust: kurva animasi keyframe dan campuran audio export. Gambar, efek, video, dan encoder tetap JS/GPU.' }));
    ov.insertBefore(box, ov.children[3] || null);
  };
})();

/* v0.5.8: di mode Rust, kurva animasi (easing, bezier, gerakan mulus) juga dihitung WASM */
(function () {
  const js = { ease: Object.assign({}, ML.EASE), cubic: ML.cubic, hermite: ML.hermite };
  let X = null;
  ML.applyEngine = () => {
    Object.assign(ML.EASE, js.ease); ML.cubic = js.cubic; ML.hermite = js.hermite;
    if (!X || ML.engineMode() !== 'rust') return;
    ['Sine', 'Quad', 'Cubic', 'Quart', 'Quint', 'Expo', 'Circ', 'Back', 'Elastic', 'Bounce'].forEach((name, k) =>
      ['In', 'Out', 'InOut'].forEach((dir, v) => { ML.EASE[name + ' ' + dir] = t => X.ease(k, v, t); }));
    ML.cubic = (x1, y1, x2, y2) => u => X.bezier(x1, y1, x2, y2, u);
    ML.hermite = X.hermite;
  };
  if (ML.RUST_B64) WebAssembly.instantiate(Uint8Array.from(atob(ML.RUST_B64), c => c.charCodeAt(0)), {})
    .then(r => { X = r.instance.exports; ML.applyEngine(); })
    .catch(e => console.warn('Engine Rust gagal dimuat', e));
})();
