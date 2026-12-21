//! Speech to text around `graphon::transcriber` (compile probe; no model available here).

use std::cell::RefCell;

use graphon::checkpoint::{InMemory, Weights};
use graphon::transcriber::{Event, Session, SessionOptions, Transcriber};

use crate::{install_panic_hook, set_err, take_buf, view};

struct State {
    tr: Transcriber,
    session: Option<Session>,
    /// JSON array of the words of the last push/flush: [{"text":..,"start":..,"end":..}]
    json: Vec<u8>,
    inact: Vec<f32>,
}

thread_local! {
    static STT: RefCell<Option<State>> = const { RefCell::new(None) };
}

fn fail(e: impl std::fmt::Display) -> i32 {
    set_err(e);
    -1
}

fn esc(s: &str, out: &mut Vec<u8>) {
    out.push(b'"');
    for c in s.chars() {
        match c {
            '"' => out.extend_from_slice(b"\\\""),
            '\\' => out.extend_from_slice(b"\\\\"),
            c if (c as u32) < 0x20 => out.extend_from_slice(format!("\\u{:04x}", c as u32).as_bytes()),
            c => {
                let mut b = [0u8; 4];
                out.extend_from_slice(c.encode_utf8(&mut b).as_bytes());
            }
        }
    }
    out.push(b'"');
}

/// Takes ownership of `weights` and (if `enc_len > 0`) `enc`; borrows config and tokenizer.
/// `q8 != 0` quantizes float weights at load. Returns 0 or -1.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn stt_load(
    cfg_ptr: *const u8,
    cfg_len: usize,
    tok_ptr: *const u8,
    tok_len: usize,
    weights_ptr: *mut u8,
    weights_len: usize,
    enc_ptr: *mut u8,
    enc_len: usize,
    q8: i32,
) -> i32 {
    install_panic_hook();
    let (config, tokenizer) = unsafe { (view(cfg_ptr, cfg_len).to_vec(), view(tok_ptr, tok_len).to_vec()) };
    let weights = unsafe { take_buf(weights_ptr, weights_len) };
    let encoder = if enc_len > 0 { Some(unsafe { take_buf(enc_ptr, enc_len) }) } else { None };
    let files = InMemory { config, tokenizer, weights, encoder };
    let q = if q8 != 0 { Weights::Q8 } else { Weights::Float };
    match Transcriber::load_in_memory(files, q) {
        Ok(tr) => {
            STT.with(|s| *s.borrow_mut() = Some(State { tr, session: None, json: vec![], inact: vec![] }));
            0
        }
        Err(e) => fail(e),
    }
}

fn with<T>(f: impl FnOnce(&mut State) -> Result<T, String>) -> Result<T, String> {
    STT.with(|s| match s.borrow_mut().as_mut() {
        Some(st) => f(st),
        None => Err("no stt model loaded".into()),
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn stt_sample_rate() -> usize {
    with(|s| Ok(s.tr.info().sample_rate)).unwrap_or(0)
}

#[unsafe(no_mangle)]
pub extern "C" fn stt_delay_s() -> f64 {
    with(|s| Ok(s.tr.info().delay_s())).unwrap_or(0.0)
}

/// Starts a stream of audio at `sample_rate` Hz (any rate, resampled). Returns 0 or -1.
#[unsafe(no_mangle)]
pub extern "C" fn stt_session(sample_rate: usize) -> i32 {
    match with(|s| {
        let o = SessionOptions { sample_rate: Some(sample_rate), ..SessionOptions::default() };
        s.session = Some(s.tr.session(&o).map_err(|e| e.to_string())?);
        Ok(())
    }) {
        Ok(()) => 0,
        Err(e) => fail(e),
    }
}

fn collect(json: &mut Vec<u8>, n: &mut usize, ev: Event) {
    if let Event::Word { text, start_s, stop_s } = ev {
        json.push(if *n == 0 { b'[' } else { b',' });
        json.extend_from_slice(b"{\"text\":");
        esc(&text, json);
        json.extend_from_slice(format!(",\"start\":{start_s},\"end\":{stop_s}}}").as_bytes());
        *n += 1;
    }
}

fn run(flush: bool, pcm: &[f32]) -> i32 {
    match with(|s| {
        let State { session, json, inact, .. } = s;
        let Some(sess) = session.as_mut() else { return Err("no session".to_string()) };
        json.clear();
        let mut n = 0usize;
        let mut cb = |ev: Event| collect(json, &mut n, ev);
        if flush {
            sess.flush(&mut cb).map_err(|e| e.to_string())?;
        } else {
            sess.push(pcm, &mut cb).map_err(|e| e.to_string())?;
        }
        if n > 0 {
            json.push(b']');
        }
        *inact = sess.inactivity().iter().map(|&(_, p)| p).collect();
        Ok(n as i32)
    }) {
        Ok(n) => n,
        Err(e) => fail(e),
    }
}

/// Feeds `n` mono f32 samples; returns the number of finished words (see `stt_result_*`).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn stt_push(pcm_ptr: *const f32, n: usize) -> i32 {
    let pcm = if n == 0 { &[][..] } else { unsafe { std::slice::from_raw_parts(pcm_ptr, n) } };
    run(false, pcm)
}

#[unsafe(no_mangle)]
pub extern "C" fn stt_flush() -> i32 {
    run(true, &[])
}

#[unsafe(no_mangle)]
pub extern "C" fn stt_result_ptr() -> *const u8 {
    with(|s| Ok(s.json.as_ptr())).unwrap_or(std::ptr::null())
}

#[unsafe(no_mangle)]
pub extern "C" fn stt_result_len() -> usize {
    with(|s| Ok(s.json.len())).unwrap_or(0)
}

/// End-of-turn probabilities after the last step: pointer and count via `stt_inactivity_len`.
#[unsafe(no_mangle)]
pub extern "C" fn stt_inactivity_ptr() -> *const f32 {
    with(|s| Ok(s.inact.as_ptr())).unwrap_or(std::ptr::null())
}

#[unsafe(no_mangle)]
pub extern "C" fn stt_inactivity_len() -> usize {
    with(|s| Ok(s.inact.len())).unwrap_or(0)
}
