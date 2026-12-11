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
