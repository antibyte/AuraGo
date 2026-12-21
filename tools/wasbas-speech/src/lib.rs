//! WasBas speech engine: a plain C ABI around Phonon text to speech and, behind the `stt` feature, Graphon speech to
//! text. No wasm-bindgen and no JavaScript glue: all data crosses as (pointer, length) pairs in linear memory, and the
//! only import is `env.host_read`, through which `tts_load` streams the model weights.
//! Derived from the publisher's ptts-wasm binding (MIT OR Apache-2.0).

use std::cell::RefCell;
use std::sync::Once;

#[cfg(feature = "stt")]
mod stt;
mod tts;

/// ABI version of the exports; hosts refuse a module with another one.
pub const ABI_VERSION: u32 = 1;

thread_local! {
    static ERR: RefCell<String> = const { RefCell::new(String::new()) };
}

static HOOK: Once = Once::new();

pub(crate) fn set_err(msg: impl std::fmt::Display) {
    ERR.with(|e| *e.borrow_mut() = msg.to_string());
}

/// Installs the panic hook once. With panic = abort the hook stores the message before the trap, so the host can
/// still read it through `wb_last_error`.
pub(crate) fn install_panic_hook() {
    HOOK.call_once(|| std::panic::set_hook(Box::new(|info| set_err(format!("panic: {info}")))));
}

/// Entry of every export that can fail: hook installed, previous error cleared. A null or negative result with an
/// empty `wb_last_error` is then a normal end, one with a message is a failure.
pub(crate) fn enter() {
    install_panic_hook();
    ERR.with(|e| e.borrow_mut().clear());
}

#[unsafe(no_mangle)]
pub extern "C" fn wb_abi_version() -> u32 {
    ABI_VERSION
}

/// Allocates `len` bytes the host may fill; give them back with `wb_free(ptr, len)`.
#[unsafe(no_mangle)]
pub extern "C" fn wb_alloc(len: usize) -> *mut u8 {
    let mut v: Vec<u8> = Vec::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `ptr`/`len` must come from `wb_alloc(len)`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn wb_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        drop(unsafe { Vec::from_raw_parts(ptr, 0, len.max(1)) });
    }
}

/// Copies the last error message into `ptr[..cap]` and returns its full length in bytes (0: no error).
///
/// # Safety
/// `ptr` must be valid for `cap` bytes, or `cap` must be 0.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn wb_last_error(ptr: *mut u8, cap: usize) -> usize {
    ERR.with(|e| {
        let e = e.borrow();
        let n = e.len().min(cap);
        if n > 0 && !ptr.is_null() {
            unsafe { std::ptr::copy_nonoverlapping(e.as_ptr(), ptr, n) };
        }
        e.len()
    })
}

/// Takes back a buffer from `wb_alloc` as a Vec (zero copy); the host has filled all of it.
#[cfg(feature = "stt")]
pub(crate) unsafe fn take_buf(ptr: *mut u8, len: usize) -> Vec<u8> {
    unsafe { Vec::from_raw_parts(ptr, len, len.max(1)) }
}

pub(crate) unsafe fn view<'a>(ptr: *const u8, len: usize) -> &'a [u8] {
    if len == 0 { &[] } else { unsafe { std::slice::from_raw_parts(ptr, len) } }
}

/// Reads `n` little-endian f32 values at `ptr`, at any alignment. None when `4 * n` overflows.
pub(crate) unsafe fn read_f32s(ptr: *const u8, n: usize) -> Option<Vec<f32>> {
    let len = n.checked_mul(4)?;
    let bytes = unsafe { view(ptr, len) };
    Some(bytes.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

/// getrandom 0.3 "custom" backend: hash-map seeding only. The model never asks for randomness; its noise source is
/// seeded by the caller of `tts_start`.
#[cfg(getrandom_backend = "custom")]
#[unsafe(no_mangle)]
unsafe extern "Rust" fn __getrandom_v03_custom(dest: *mut u8, len: usize) -> Result<(), getrandom::Error> {
    let mut s: u64 = 0x9E37_79B9_7F4A_7C15 ^ (len as u64);
    for i in 0..len {
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        unsafe { *dest.add(i) = s as u8 };
    }
    Ok(())
}
