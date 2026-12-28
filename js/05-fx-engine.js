'use strict';
/* Efek berbasis WebGL: tiap efek = 1 fragment shader. Efek ditumpuk berurutan (ping-pong FBO),
   semua parameter bisa di-keyframe karena nilainya dievaluasi per frame lalu dikirim sebagai uniform. */
(function () {
const NUM = (k, l, min, max, def, step = 1, unit = '') => ({ k, l, min, max, def, step, unit });
const SEL = (k, l, opts, def = 0) => ({ k, l, type: 'sel', opts, def });

ML.FXDEF = {
  tiles: {
    name: 'Ubin (Tiles)', icon: 'grid',
    params: [NUM('count', 'Jumlah ubin', 1, 12, 2, 0.01), NUM('ox', 'Geser X', -100, 100, 0, 1, '%'), NUM('oy', 'Geser Y', -100, 100, 0, 1, '%'), SEL('mirror', 'Tepi cermin', ['Mati', 'Hidup'])],
    frag: `void main(){
      vec2 p=(ml_lp()-.5)*u_count+.5+vec2(u_ox,u_oy)*.01;
      vec2 q=u_mirror>.5?1.-abs(1.-mod(p,2.)):fract(p);
      gl_FragColor=texture2D(u_tex,q);}`
  },
  oscillate: {
    name: 'Ombang-ambing (Oscillate)', icon: 'curve',
    params: [NUM('amp', 'Jarak', 0, 100, 10, 0.1, '%'), NUM('freq', 'Frekuensi (Hz)', 0, 10, 1, 0.01), NUM('angle', 'Arah', -180, 180, 0, 1, '°'), NUM('phase', 'Fase', -360, 360, 0, 1, '°'), NUM('scale', 'Denyut skala', -100, 100, 0, 1, '%')],
    frag: `void main(){
      float a=radians(u_angle), s=sin(6.2831853*u_freq*u_time+radians(u_phase));
      vec2 off=vec2(cos(a),sin(a))*u_amp*.01*s; off.y*=u_res.x/u_res.y;
      float sc=max(.01,1.+u_scale*.01*s);
      gl_FragColor=S((vUV-.5)/sc+.5-off);}`
  },
  swing: {
    name: 'Ayun (Swing)', icon: 'adjust',
    params: [NUM('amp', 'Sudut ayun', 0, 180, 20, 0.1, '°'), NUM('freq', 'Frekuensi (Hz)', 0, 10, 1, 0.01), NUM('px', 'Poros X', -50, 150, 50, 1, '%'), NUM('py', 'Poros Y', -50, 150, 50, 1, '%'), NUM('phase', 'Fase', -360, 360, 0, 1, '°')],
    frag: `void main(){
      float ang=radians(u_amp)*sin(6.2831853*u_freq*u_time+radians(u_phase));
      vec2 c=vec2(u_px,u_py)*.01; vec2 p=(vUV-c)*u_res;
      float cs=cos(ang), sn=sin(ang);
      p=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y);
      gl_FragColor=S(p/u_res+c);}`
  },
  drawprog: {
    name: 'Gambar Bertahap (Drawing Progress)', icon: 'fx', special: true, // hanya berlaku pada garis tepi bentuk (dibaca renderer)
    pmap: [{ id: 'start', kind: 'n', g: 'start' }, { id: 'end', kind: 'n', g: 'end' }],
    params: [NUM('start', 'Mulai', 0, 100, 0, 0.1, '%'), NUM('end', 'Akhir', 0, 100, 100, 0.1, '%')]
  },
  motionblur: {
    name: 'Buram Gerak (Motion Blur)', icon: 'fx', special: true,
    params: [NUM('shutter', 'Rana (shutter)', 0, 720, 360, 1, '°'), NUM('samples', 'Sampel', 2, 32, 8, 1)]
  },
  mirror: {
    name: 'Cermin (Mirror)', icon: 'layers',
    params: [NUM('cx', 'Titik X', 0, 100, 50, 0.1, '%'), NUM('cy', 'Titik Y', 0, 100, 50, 0.1, '%'), NUM('angle', 'Sudut', -180, 180, 0, 1, '°'), SEL('side', 'Sisi', ['Kiri/atas disalin', 'Kanan/bawah disalin'])],
    frag: `void main(){
      vec2 c=vec2(u_cx,u_cy)*.01; float a=radians(u_angle); vec2 n=vec2(cos(a),sin(a));
      vec2 p=(vUV-c)*u_res; float d=dot(p,n);
      if(u_side<.5){ if(d<0.) p-=2.*d*n; } else { if(d>0.) p-=2.*d*n; }
      gl_FragColor=S(p/u_res+c);}`
  },
  lumakey: {
    name: 'Luma Key', icon: 'adjust',
    params: [NUM('th', 'Ambang', 0, 100, 50, 0.1, '%'), NUM('soft', 'Kehalusan', 0, 50, 5, 0.1, '%'), SEL('mode', 'Hapus', ['Bagian gelap', 'Bagian terang'])],
    frag: `void main(){
      vec4 c=texture2D(u_tex,vUV);
      vec3 rgb=c.a>0.?c.rgb/c.a:vec3(0.);
      float l=dot(rgb,vec3(.299,.587,.114));
      float so=max(u_soft*.01,.0001), th=u_th*.01;
      float k=smoothstep(th-so,th+so,l); if(u_mode>.5) k=1.-k;
      gl_FragColor=c*k;}`
  },
  copybg: {
    name: 'Salin Latar Belakang', icon: 'copy', needsBg: true,
    params: [NUM('amt', 'Jumlah', 0, 100, 100, 1, '%')],
    frag: `void main(){
      vec4 s=texture2D(u_tex,vUV); vec4 b=texture2D(u_bg,vUV);
      gl_FragColor=b*(s.a*u_amt*.01);}`
  },
  wave: {
    name: 'Lengkungan Gelombang (Wave Warp)', icon: 'curve',
    params: [NUM('amp', 'Tinggi gelombang', 0, 30, 3, 0.1, '%'), NUM('wl', 'Panjang gelombang', 2, 100, 25, 0.1, '%'), NUM('angle', 'Arah', -180, 180, 0, 1, '°'), NUM('speed', 'Kecepatan (Hz)', -5, 5, 0.5, 0.01), NUM('phase', 'Fase', -360, 360, 0, 1, '°')],
    frag: `void main(){
      float a=radians(u_angle); vec2 d=vec2(cos(a),sin(a)); vec2 pp=vec2(-d.y,d.x);
      vec2 p=(vUV-.5)*u_res; float wl=max(u_wl*.01*u_res.x,1.);
      float w=dot(p,d)/wl*6.2831853+6.2831853*u_speed*u_time+radians(u_phase);
      float disp=u_amp*.01*u_res.x*sin(w);
      gl_FragColor=S(vUV+pp*disp/u_res);}`
  }
};
ML.FX_ORDER = ['tiles', 'oscillate', 'swing', 'motionblur', 'mirror', 'lumakey', 'copybg', 'wave', 'drawprog'];

const XI = {};
ML.xmlImage = src => { let o = XI[src]; if (!o) { o = XI[src] = { img: new Image(), ok: false }; o.img.onload = () => { o.ok = true; }; o.img.src = 'effects/' + src; } return o.ok ? o.img : null; };

ML.makeEffect = type => {
  const d = ML.FXDEF[type], e = { id: ML.uid(), type, on: true, p: {} };
  d.params.forEach(p => e.p[p.k] = ML.A(p.def));
  return e;
};

const VERT = `attribute vec2 a; uniform float u_flip; uniform vec2 u_vpad; varying vec2 vUV;
void main(){ vUV=vec2(a.x*.5+.5,.5-a.y*.5)*(1.+2.*u_vpad)-u_vpad; gl_Position=vec4(a.x,a.y*u_flip,0.,1.); }`;
const HEAD = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUV; uniform sampler2D u_tex; uniform sampler2D u_bg; uniform vec2 u_res; uniform float u_time; uniform vec4 u_A; uniform vec2 u_T; uniform vec2 u_Lz;
uniform float u_ls; uniform float u_mlgap; uniform vec4 u_mlGA; uniform vec2 u_mlGT; uniform vec2 u_mlGZ;
vec2 ml_mir(vec2 x){ return 1.-abs(mod(x,2.)-1.); }
/* sambungan pola ubin (lihat tileWrap di renderer): titik di luar layar diganti titik kembarannya di dalam pola ubin */
vec2 ml_back(vec2 r,float det){ // petak -> uv layar (kebalikan petak = M*uv + o)
  float s=u_mlGZ.x; if(u_mlGZ.y<.5) r.x-=s*step(1.,mod(r.y,2.)); else r.y-=s*step(1.,mod(r.x,2.));
  vec2 d=r-u_mlGT; return vec2(u_mlGA.w*d.x-u_mlGA.z*d.y,-u_mlGA.y*d.x+u_mlGA.x*d.y)/det; }
/* titik layer (0..1) untuk efek ubin: di ruang-layer petaknya ikut layer, selain itu sama dengan layar */
vec2 ml_lp(){ if(u_ls<.5) return vUV; vec2 d=vUV*u_res-u_T; float det=u_A.x*u_A.w-u_A.z*u_A.y; if(abs(det)<1e-9) return vUV;
  return vec2(u_A.w*d.x-u_A.z*d.y,-u_A.y*d.x+u_A.x*d.y)/det/max(u_Lz,vec2(1.))+.5; }
/* bingkai lebih (u_pad): uv 0..1 tetap berarti layar; isi di luar layar disimpan di pinggir kanvas */
uniform vec2 u_pad;
/* u_mledge: efek sesudah Lift (salin latar): bacaan di luar layar memakai piksel tepi, supaya salinan latar yang digeser tidak menyisakan
   celah yang memperlihatkan gambar asli di bawahnya (pinggiran seperti kaca pecah) */
uniform float u_mledge;
vec4 ml_t(sampler2D s, vec2 uv){ if(u_mledge>.5){ vec2 h=.5/u_res; uv=clamp(uv,-u_pad+h,1.+u_pad-h); } return texture2D(s,(uv+u_pad)/(1.+2.*u_pad)); }
bool ml_out(vec2 uv){ if(u_mledge>.5) return false; return uv.x<-u_pad.x||uv.y<-u_pad.y||uv.x>1.+u_pad.x||uv.y>1.+u_pad.y; }
float ml_cover(vec2 v){ if(u_mlgap>.5||u_mledge>.5) return 1.; return u_pad.x+u_pad.y>0.&&!ml_out(v)?1.:0.; }
vec2 ml_gap(vec2 v){ if(!ml_out(v)) return v; // di dalam layar/bingkai lebih: isinya asli, tidak perlu disambung
  vec4 m=u_mlGA; float det=m.x*m.w-m.z*m.y; if(abs(det)<1e-9) return v;
  vec2 t=vec2(m.x*v.x+m.z*v.y,m.y*v.x+m.w*v.y)+u_mlGT, c=vec2(m.x+m.z,m.y+m.w)*.5+u_mlGT;
  float s=u_mlGZ.x, ax=u_mlGZ.y;
  if(ax<.5) t.x+=s*step(1.,mod(t.y,2.)); else t.y+=s*step(1.,mod(t.x,2.));
  float per=2.; vec2 a,b,r;
  if(u_mlgap<1.5){ per=1.; a=c+mod(t-c+.5,1.)-.5; b=a+mix(vec2(1.),vec2(-1.),step(c,a)); r=a; }
  else { a=c+mod(t-c+1.,2.)-1.; b=c+mod(-t-c+1.,2.)-1.; r=mix(a,b,step(abs(b-c),abs(a-c)-.0001)); }
  vec2 q=ml_back(r,det), h=.5/u_res;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.){ // petak miring / besar: coba titik kembaran lain yang ada di layar
    vec2 a2=a+mix(vec2(per),vec2(-per),step(c,a)), b2=b+mix(vec2(per),vec2(-per),step(c,b));
    for(int i=0;i<16;i++){ float ix=mod(float(i),4.), iy=floor(float(i)*.25);
      vec2 q2=ml_back(vec2(ix<.5?a.x:ix<1.5?b.x:ix<2.5?a2.x:b2.x, iy<.5?a.y:iy<1.5?b.y:iy<2.5?a2.y:b2.y),det);
      if(q2.x>=0.&&q2.x<=1.&&q2.y>=0.&&q2.y<=1.) return clamp(q2,h,1.-h); } }
  return clamp(ml_mir(q),h,1.-h); }
vec4 S(vec2 uv){ if(u_mlgap>.5) uv=ml_gap(uv); if(ml_out(uv)) return vec4(0.); return ml_t(u_tex,uv); }
`;

const IDENT4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/* header vertex shader untuk efek XML yang membawa vertex shader sendiri (vertShaderInit = quad layar penuh) */
const VHEAD = `precision highp float; attribute vec2 a; uniform float u_flip; varying vec2 vUV; uniform vec2 u_res; uniform float u_time; uniform vec4 u_A; uniform vec2 u_T; uniform vec2 u_Lz; uniform float u_pass; uniform float u_ls; uniform vec2 u_vpad; uniform mat4 u_orient;
void vertShaderInit(){ vUV=vec2(a.x*.5+.5,.5-a.y*.5)*(1.+2.*u_vpad)-u_vpad; gl_Position=vec4(a.x,a.y*u_flip,0.,1.); }
`;
ML.FXDEF.__copy = { name: 'copy', params: [], frag: 'void main(){ gl_FragColor=texture2D(u_tex,vUV); }' };

ML.FX = class {
  constructor() {
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = 2;
    const gl = this.gl = this.cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    this.ok = !!gl; this.progs = {}; this.w = this.h = 0;
    if (!gl) return;
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.src = this.tex(); this.bg = this.tex();
    this.blank = this.tex(); gl.bindTexture(gl.TEXTURE_2D, this.blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.fb = [null, null].map(() => { const t = this.tex(); return { t, f: gl.createFramebuffer() }; });
  }
  /** buffer perantara efek multi-pass (ukuran = layar / downsample), disimpan per jenis efek */
  bufsFor(type, d, w, h) {
    const gl = this.gl, st = this.bufStore || (this.bufStore = {});
    let o = st[type]; if (o && o.w === w && o.h === h) return o.m;
    if (o) Object.values(o.m).forEach(b => { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); });
    const m = {}; d.bufs.forEach(b => {
      const bw = Math.max(1, Math.ceil(w / b.ds)), bh = Math.max(1, Math.ceil(h / b.ds)), t = this.tex(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      m[b.id] = { t, f, w: bw, h: bh };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); st[type] = { w, h, m }; return m;
  }
  /** tekstur gambar bawaan efek (resource/*.webp); sebelum selesai dimuat dipakai tekstur kosong */
  imgTex(src) {
    const gl = this.gl, c = this.itex || (this.itex = {}); let o = c[src];
    const im = ML.xmlImage(src);
    if (o && (o.real || !im)) return o;
    if (!o) o = c[src] = { t: this.tex(), w: 1, h: 1, real: false };
    gl.bindTexture(gl.TEXTURE_2D, o.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (im) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); o.w = im.naturalWidth; o.h = im.naturalHeight; o.real = true; }
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return o;
  }
  dispose() { if (this.ok) { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); this.ok = false; } }
  tex() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  resize(w, h) {
    if (!this.ok || (w === this.w && h === this.h)) return;
    const gl = this.gl; this.w = this.cv.width = w; this.h = this.cv.height = h;
    this.fb.forEach(o => {
      gl.bindTexture(gl.TEXTURE_2D, o.t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, o.f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** program per efek (dan per grup shader untuk efek XML yang punya grup) */
  prog(type, gid) {
    const d = ML.FXDEF[type]; if (!d) return null;
    const grp = d.groups && gid != null ? d.groups[gid] : null, key = grp ? type + '|' + gid : type;
    if (this.progs[key] !== undefined) return this.progs[key];
    const gl = this.gl, fsrc = grp ? grp.frag : d.frag, vsrc = grp ? grp.vert : d.vert;
    if (!fsrc) return (this.progs[key] = null);
    const uni = d.params.map(p => 'uniform float u_' + p.k + ';').join('\n');
    const mk = (t, src) => { const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.error(key, gl.getShaderInfoLog(sh)); return null; } return sh; };
    const vs = mk(gl.VERTEX_SHADER, vsrc ? VHEAD + uni + '\n' + vsrc : VERT), fs = mk(gl.FRAGMENT_SHADER, HEAD + uni + '\n' + fsrc.replace(/\btexture2D\s*\(/g, 'ml_t('));
    if (!vs || !fs) return (this.progs[key] = null);
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(key, gl.getProgramInfoLog(p)); return (this.progs[key] = null); }
    const loc = {}, ex = ['u_pass', 'u_orient', 'u_V', 'u_ls'];
    (d.bufs || []).forEach(b => ex.push('u_b_' + b.id, 'u_bs_' + b.id)); (d.imgs || []).forEach(b => ex.push('u_i_' + b.id, 'u_is_' + b.id));
    ['u_pad', 'u_vpad', 'u_mledge', 'u_tex', 'u_bg', 'u_res', 'u_time', 'u_flip', 'u_A', 'u_T', 'u_Lz', 'u_mlgap', 'u_mlGA', 'u_mlGT', 'u_mlGZ'].concat(ex, d.params.map(q => 'u_' + q.k)).forEach(n => loc[n] = gl.getUniformLocation(p, n));
    return (this.progs[key] = { p, loc });
  }
  /** tekstur antara untuk iterasi / tahap bertingkat; dipakai per kedalaman rekursi sub-efek */
  midFor(depth, k, w, h) {
    const gl = this.gl, pool = this.mid || (this.mid = {}), key = depth * 2 + k; let o = pool[key];
    if (!o) o = pool[key] = { t: this.tex(), f: gl.createFramebuffer(), w: 0, h: 0 };
    if (o.w !== w || o.h !== h) {
      gl.bindTexture(gl.TEXTURE_2D, o.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, o.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); o.w = w; o.h = h;
    }
    return o;
  }
  /** jalankan satu efek: tahap grup shader x iterasi; keluaran ke out = {f, w, h, flip} */
  exec(type, vals, inTex, out, time, geo, w, h, depth, groups) {
    const d = ML.FXDEF[type];
    if (groups === undefined && d.scriptGroups && ML.xmlGroups) groups = ML.xmlGroups(type, vals, time);
    let stages = groups ? groups.filter(g => !d.groups || d.groups[g]) : [d.defGroup == null ? null : d.defGroup];
    if (groups && !stages.length) stages = [];
    const it = d.iter && vals[d.iter] != null ? Math.max(1, Math.min(8, Math.round(vals[d.iter]))) : 1, steps = [];
    for (let i = 0; i < it; i++) stages.forEach(g => steps.push(g));
    if (!steps.length) { this.step('__copy', null, {}, inTex, out, time, geo, w, h, depth); return; }
    let cur = inTex;
    steps.forEach((g, j) => {
      const last = j === steps.length - 1, m = last ? null : this.midFor(depth, j % 2, w, h);
      this.step(type, g, vals, cur, last ? out : { f: m.f, w, h, flip: -1 }, time, geo, w, h, depth);
      if (m) cur = m.t;
    });
  }
  step(type, gid, vals, inTex, out, time, geo, w, h, depth) {
    const gl = this.gl, d = ML.FXDEF[type], pr = this.prog(type, gid); if (!pr) return;
    const seq = d.passes || [null], bufs = d.bufs && d.bufs.length ? this.bufsFor(type, d, w, h) : null;
    seq.forEach((pe, k) => {
      const toOut = !pe || !pe.target || k === seq.length - 1, B = !toOut && bufs ? bufs[pe.target] : null;
      if (pe && pe.effect && !toOut) { /* pass memanggil efek lain (mis. Gaussian Blur) */
        const sk = ML.XML_ID && ML.XML_ID[pe.effect], sd = sk && ML.FXDEF[sk];
        if (sd && B && depth < 3) {
          const sv = {}; sd.params.forEach(q => { sv[q.k] = q.k in vals ? vals[q.k] : q.def; });
          this.exec(sk, sv, pe.src && bufs[pe.src] ? bufs[pe.src].t : inTex, { f: B.f, w: B.w, h: B.h, flip: -1 }, time, geo, w, h, depth + 1);
        } else if (B) { gl.bindFramebuffer(gl.FRAMEBUFFER, B.f); gl.viewport(0, 0, B.w, B.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        return;
      }
      const vw = B ? B.w : out.w, vh = B ? B.h : out.h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, B ? B.f : out.f); gl.viewport(0, 0, vw, vh);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(pr.p);
      const G = geo || { A: [1, 0, 0, 1], T: [w / 2, h / 2], Z: [w, h] };
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, inTex); gl.uniform1i(pr.loc.u_tex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bg); gl.uniform1i(pr.loc.u_bg, 1);
      let u = 2;
      (d.bufs || []).forEach(b => {
        const o = bufs[b.id], l = pr.loc['u_b_' + b.id];
        gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, o === B ? this.blank : o.t); /* tujuan render tidak boleh sekaligus dibaca */
        if (l) gl.uniform1i(l, u); const ls = pr.loc['u_bs_' + b.id]; if (ls) gl.uniform2f(ls, o.w * (G.pad ? 1 - 2 * G.pad[0] / w : 1), o.h * (G.pad ? 1 - 2 * G.pad[1] / h : 1)); u++;
      });
      (d.imgs || []).forEach(b => {
        const l = pr.loc['u_i_' + b.id], t = this.imgTex(b.src); gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t.t);
        if (l) gl.uniform1i(l, u); const ls = pr.loc['u_is_' + b.id]; if (ls) gl.uniform2f(ls, t.w, t.h); u++;
      });
      gl.uniform1f(pr.loc.u_pass, k); gl.uniform1f(pr.loc.u_ls, geo && geo.lsOn && !depth ? 1 : 0);
      /* kanvas berbingkai lebih: efek tetap "melihat" layar aslinya (u_res, u_T), bingkainya hanya tambahan isi */
      const pad = G.pad, rw = pad ? w - 2 * pad[0] : w, rh = pad ? h - 2 * pad[1] : h;
      const tp = pad && !(G.lsOn && !depth); // sumber ruang-layer tidak berbingkai: bacaannya jangan digeser
      if (pr.loc.u_pad) gl.uniform2f(pr.loc.u_pad, tp ? pad[0] / rw : 0, tp ? pad[1] / rh : 0);
      if (pr.loc.u_vpad) gl.uniform2f(pr.loc.u_vpad, pad ? pad[0] / rw : 0, pad ? pad[1] / rh : 0);
      gl.uniform2f(pr.loc.u_res, rw, rh); gl.uniform1f(pr.loc.u_time, time); gl.uniform1f(pr.loc.u_flip, B ? -1 : out.flip);
      gl.uniform4f(pr.loc.u_A, G.A[0], G.A[1], G.A[2], G.A[3]); gl.uniform2f(pr.loc.u_T, G.T[0] - (pad ? pad[0] : 0), G.T[1] - (pad ? pad[1] : 0)); gl.uniform2f(pr.loc.u_Lz, G.Z[0], G.Z[1]);
      if (pr.loc.u_mledge) gl.uniform1f(pr.loc.u_mledge, G.edge && !(G.lsOn && !depth) ? 1 : 0);
      const F = G.gap; gl.uniform1f(pr.loc.u_mlgap, F ? F.mode : 0);
      if (F) { gl.uniform4f(pr.loc.u_mlGA, F.M[0], F.M[1], F.M[2], F.M[3]); gl.uniform2f(pr.loc.u_mlGT, F.o[0], F.o[1]); gl.uniform2f(pr.loc.u_mlGZ, F.sh, F.ax); }
      if (pr.loc.u_orient) gl.uniformMatrix4fv(pr.loc.u_orient, false, G.O || IDENT4);
      if (pr.loc.u_V) { const V = G.V || [0, 0, 0, 0]; gl.uniform4f(pr.loc.u_V, V[0], V[1], V[2], V[3]); }
      for (const kk in vals) { const l = pr.loc['u_' + kk]; if (l) gl.uniform1f(l, vals[kk]); }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
  }
  /** passes: [{type, vals:{k:number}, groups?}]; hasil digambar ke this.cv (ukuran sama dengan src) */
  run(srcCanvas, bgCanvas, passes, time, geo) {
    const gl = this.gl, w = Math.max(1, srcCanvas.width), h = Math.max(1, srcCanvas.height);
    passes = passes.filter(p => ML.FXDEF[p.type] && (ML.FXDEF[p.type].frag || ML.FXDEF[p.type].groups) && this.prog(p.type, ML.FXDEF[p.type].defGroup));
    this.resize(w, h);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
    if (passes.some(p => ML.FXDEF[p.type].needsBg) && bgCanvas) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bg);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bgCanvas);
    }
    gl.viewport(0, 0, w, h); gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    let cur = this.src, lsGeo = null;
    { /* sumber ruang-layer (Tiles): dipakai bila efek pertama memintanya dan renderer menyediakan kanvasnya */
      const d0 = passes[0] && ML.FXDEF[passes[0].type];
      if (d0 && geo && geo.ls && geo.ls.width > 1) { // renderer hanya mengisi geo.ls untuk efek yang memintanya
        if (!this.lsTex) this.lsTex = this.tex();
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.lsTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, geo.ls);
        cur = this.lsTex; lsGeo = Object.assign({}, geo, { T: geo.lsT || geo.T, lsOn: true });
      }
    }
    if (!passes.length) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return this.cv; }
    let lifted = false; // sudah lewat efek salin latar (Lift / CC HD)
    passes.forEach((ps, i) => {
      const last = i === passes.length - 1, tgt = last ? null : this.fb[i % 2];
      let pg = (i === 0 && lsGeo) || geo;
      if (lifted) pg = Object.assign({ A: [1, 0, 0, 1], T: [w / 2, h / 2], Z: [w, h] }, pg, { edge: true });
      const d = ML.FXDEF[ps.type]; if (ps.type === 'cchd' || /^lift/.test(d.stem || '')) lifted = true;
      if (ps.gap && !(pg && pg.lsOn)) pg = Object.assign({ A: [1, 0, 0, 1], T: [w / 2, h / 2], Z: [w, h] }, pg, { gap: ps.gap });
      this.exec(ps.type, ps.vals, cur, tgt ? { f: tgt.f, w, h, flip: -1 } : { f: null, w, h, flip: 1 }, time, pg, w, h, 0, ps.groups);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      if (tgt) cur = tgt.t;
    });
    return this.cv;
  }
};
})();

