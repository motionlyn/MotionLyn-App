'use strict';
/* v0.5.48: pembuat kode QR kecil tanpa pustaka (mode byte, koreksi galat M, versi 1-10 = sampai 213 bita). */
ML.qr = (() => {
  // per versi: [bita koreksi per blok, jumlah blok A, bita data per blok A, jumlah blok B] (blok B = A + 1 bita)
  const T = [null, [10, 1, 16, 0], [16, 1, 28, 0], [26, 1, 44, 0], [18, 2, 32, 0], [24, 2, 43, 0], [16, 4, 27, 0], [18, 4, 31, 0], [22, 2, 38, 2], [22, 3, 36, 2], [26, 4, 43, 1]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; }
  const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
  function ecBytes(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) { const g = new Array(gen.length + 1).fill(0); gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= mul(c, EXP[i]); }); gen = g; }
    const r = new Array(n).fill(0);
    for (const d of data) { const f = d ^ r.shift(); r.push(0); for (let j = 0; j < n; j++) r[j] ^= mul(gen[j + 1], f); }
    return r;
  }
  function codewords(bytes, v) {
    const [ecN, na, da, nb] = T[v], total = na * da + nb * (da + 1), bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, total * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0; data.length < total; p++) data.push(p % 2 ? 0x11 : 0xEC);
    const blocks = [];
    for (let i = 0, o = 0; i < na + nb; i++) { const len = i < na ? da : da + 1, d = data.slice(o, o + len); o += len; blocks.push({ d, e: ecBytes(d, ecN) }); }
    const out = [];
    for (let i = 0; i <= da; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
    for (let i = 0; i < ecN; i++) for (const b of blocks) out.push(b.e[i]);
    return out;
  }
  const MASK = [(r, c) => (r + c) % 2, (r, c) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
    (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];
  const bch = (data, poly, deg) => { let r = data << deg; const top = x => 31 - Math.clz32(x); while (r && top(r) >= deg) r ^= poly << (top(r) - deg); return (data << deg) | r; };
  function penalty(m, n) {
    let p = 0, dark = 0;
    const line = get => {
      let run = 1;
      for (let i = 1; i <= n; i++) {
        if (i < n && get(i) === get(i - 1)) { run++; continue; }
        if (run >= 5) p += run - 2; run = 1;
      }
      let s = ''; for (let i = 0; i < n; i++) s += get(i);
      s = '0000' + s + '0000';
      for (let i = s.indexOf('1011101'); i >= 0; i = s.indexOf('1011101', i + 1)) {
        if (s.slice(i - 4, i) === '0000') p += 40;
        if (s.slice(i + 7, i + 11) === '0000') p += 40;
      }
    };
    for (let i = 0; i < n; i++) { line(j => m[i][j]); line(j => m[j][i]); }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      dark += m[r][c];
      if (r < n - 1 && c < n - 1 && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
    }
    return p + Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
  }
  /** teks -> { size, get(x, y) } atau null bila terlalu panjang */
  function make(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let v = 1;
    while (v <= 10) { const [, na, da, nb] = T[v]; if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= (na * da + nb * (da + 1)) * 8) break; v++; }
    if (v > 10) return null;
    const n = 17 + v * 4, m = [], fixed = [];
    for (let i = 0; i < n; i++) { m.push(new Array(n).fill(0)); fixed.push(new Array(n).fill(false)); }
    const set = (r, c, val) => { m[r][c] = val ? 1 : 0; fixed[r][c] = true; };
    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
        const y = r0 + r, x = c0 + c; if (y < 0 || x < 0 || y >= n || x >= n) continue;
        const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(y, x, d !== 2 && d !== 4);
      }
    };
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const al = ALIGN[v], last = al[al.length - 1];
    for (const r of al) for (const c of al) {
      if ((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) continue;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }
    const format = mask => {
      const f = bch(mask, 0x537, 10) ^ 0x5412; // koreksi M = bit 00
      for (let i = 0; i < 15; i++) {
        const b = (f >> i) & 1;
        if (i < 6) set(i, 8, b); else if (i < 8) set(i + 1, 8, b); else set(n - 15 + i, 8, b);
        if (i < 8) set(8, n - 1 - i, b); else if (i === 8) set(8, 7, b); else set(8, 14 - i, b);
      }
      set(n - 8, 8, 1);
    };
    format(0); // cadangkan tempatnya dulu
    if (v >= 7) { const vi = bch(v, 0x1F25, 12); for (let i = 0; i < 18; i++) { const b = (vi >> i) & 1, a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); } }
    const cw = codewords(bytes, v);
    let k = 0, up = true;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let i = 0; i < n; i++) {
        const r = up ? n - 1 - i : i;
        for (const c of [right, right - 1]) {
          if (fixed[r][c]) continue;
          m[r][c] = k < cw.length * 8 ? (cw[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++;
        }
      }
      up = !up;
    }
    const flip = mask => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!fixed[r][c] && MASK[mask](r, c) === 0) m[r][c] ^= 1; };
    let best = 0, score = Infinity;
    for (let mask = 0; mask < 8; mask++) { flip(mask); format(mask); const s = penalty(m, n); if (s < score) { score = s; best = mask; } flip(mask); }
    flip(best); format(best);
    return { size: n, version: v, get: (x, y) => m[y][x] };
  }
  /** gambar di kanvas: kotak sisi `side` di (x, y), tanpa margin (pemanggil menyediakan latar putih) */
  function draw(ctx, text, x, y, side, color) {
    const q = make(text); if (!q) return false;
    const u = side / q.size; ctx.fillStyle = color || '#111';
    for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.get(c, r)) {
      const x0 = Math.round(x + c * u), y0 = Math.round(y + r * u);
      ctx.fillRect(x0, y0, Math.round(x + (c + 1) * u) - x0, Math.round(y + (r + 1) * u) - y0);
    }
    return true;
  }
  return { make, draw };
})();
