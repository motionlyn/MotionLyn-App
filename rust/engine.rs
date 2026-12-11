// Engine MotionLyn (Rust -> WebAssembly): pencampur audio untuk export.

/// pinjam n angka f32 (berisi nol); dibebaskan otomatis saat instance WASM dibuang
#[no_mangle]
pub extern "C" fn alloc(n: usize) -> *mut f32 {
    let mut v = vec![0f32; n];
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// tambahkan src * gain ke out sepanjang n sampel
#[no_mangle]
pub unsafe extern "C" fn mix(out: *mut f32, src: *const f32, n: usize, gain: f32) {
    let o = std::slice::from_raw_parts_mut(out, n);
    let s = std::slice::from_raw_parts(src, n);
    for (a, b) in o.iter_mut().zip(s) {
        *a += *b * gain;
    }
}

// ---------- engine kurva animasi ----------

fn base(k: u32, t: f64) -> f64 {
    use std::f64::consts::PI;
    match k {
        0 => 1.0 - (t * PI / 2.0).cos(),
        1 => t * t,
        2 => t.powi(3),
        3 => t.powi(4),
        4 => t.powi(5),
        5 => if t != 0.0 { 2f64.powf(10.0 * t - 10.0) } else { 0.0 },
        6 => 1.0 - (1.0 - t * t).sqrt(),
        7 => 2.70158 * t.powi(3) - 1.70158 * t * t,
        8 => if t == 0.0 || t == 1.0 { t } else { -(2f64.powf(10.0 * t - 10.0)) * ((t * 10.0 - 10.75) * (2.0 * PI / 3.0)).sin() },
        _ => {
            let (t, n, d) = (1.0 - t, 7.5625, 2.75);
            let (s, add) = if t < 1.0 / d { (0.0, 0.0) } else if t < 2.0 / d { (1.5, 0.75) } else if t < 2.5 / d { (2.25, 0.9375) } else { (2.625, 0.984375) };
            let u = t - s / d;
            1.0 - (n * u * u + add)
        }
    }
}

/// k = Sine..Bounce (0..9), v = 0 In, 1 Out, 2 InOut
#[no_mangle]
pub extern "C" fn ease(k: u32, v: u32, t: f64) -> f64 {
    match v {
        0 => base(k, t),
        1 => 1.0 - base(k, 1.0 - t),
        _ => if t < 0.5 { base(k, t * 2.0) / 2.0 } else { 1.0 - base(k, 2.0 - t * 2.0) / 2.0 },
    }
}

#[no_mangle]
pub extern "C" fn bezier(x1: f64, y1: f64, x2: f64, y2: f64, u: f64) -> f64 {
    if u <= 0.0 { return 0.0; }
    if u >= 1.0 { return 1.0; }
    let at = |p1: f64, p2: f64, s: f64| {
        let c = 3.0 * p1;
        let b = 3.0 * (p2 - p1) - c;
        (((1.0 - c - b) * s + b) * s + c) * s
    };
    let (mut lo, mut hi) = (0.0f64, 1.0f64);
    for _ in 0..40 {
        let mid = (lo + hi) / 2.0;
        if at(x1, x2, mid) < u { lo = mid; } else { hi = mid; }
    }
    at(y1, y2, (lo + hi) / 2.0)
}

/// gerakan mulus antar keyframe (mode AM)
#[no_mangle]
pub extern "C" fn hermite(a: f64, b: f64, m0: f64, m1: f64, h: f64, u: f64) -> f64 {
    let (u2, u3) = (u * u, u * u * u);
    (2.0 * u3 - 3.0 * u2 + 1.0) * a + (u3 - 2.0 * u2 + u) * h * m0 + (-2.0 * u3 + 3.0 * u2) * b + (u3 - u2) * h * m1
}
