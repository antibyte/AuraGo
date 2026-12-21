//! Text to speech: Phonon q8 on the CPU, weights streamed through `env.host_read`.
//!
//! Part 0 holds the whole model (language model and Mimi). Part 1 holds only the Mimi decoder and the latent scale:
//! the decoding stage of the browser pipeline. Derived from the publisher's ptts-wasm binding (MIT OR Apache-2.0).
//! Line references point into ptts at tag v0.10.0 (commit c654722) and xn 0.2.16.

use std::cell::RefCell;
use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};

use ptts::flow_lm::{FlowLMState, NormalRng, StepInput};
use ptts::loader::{load_voice_emb_from_bytes, remap_key};
use ptts::mimi::{MimiConfig, MimiDecoder, MimiDecoderState};
use ptts::plan::{self, EosPolicy};
use ptts::preprocess::{Normalize, Rules};
use ptts::tok::Tok;
use ptts::transformer::{LayerAttentionState, StreamingMHAState, StreamingTransformerState};
use ptts::tts_model::{MAX_TOKENS_PER_CHUNK, TTSConfig, TTSModel, TTSState};
use xn::nn::{Path, VB};
use xn::quantized::Q80F32;
use xn::{Backend, BackendQ, CPU, Result, Tensor, TypedTensor, Unquantized};

use crate::{enter, read_f32s, set_err, view};

type Q = Q80F32;
/// The CPU backend of Q (xn quantized/mod.rs:414-415).
type Dev = <Q as BackendQ>::B;
type RawState<B> = StreamingTransformerState<f32, B>;

const MIMI_ONLY: &str = "this instance holds only the Mimi decoder (part 1)";
/// Level values per second: one per 20 ms.
const LEVELS_PER_SECOND: usize = 50;
/// Half width of the 3:2 resampler kernel in input samples, and its cutoff in cycles per input sample (7.2 kHz at
/// 24 kHz, below the 8 kHz Nyquist frequency of the 16 kHz copy).
const RS_HALF: usize = 24;
const RS_CUTOFF: f64 = 0.3;

// ---------------------------------------------------------------- streamed weights

#[link(wasm_import_module = "env")]
unsafe extern "C" {
    /// The host copies up to `len` bytes of the weights file from `offset` to `dst` and returns the count.
    fn host_read(offset: u32, dst: *mut u8, len: u32) -> u32;
}

/// The weights file as the host serves it; the GGUF loader keeps it until the model is built.
struct HostReader {
    pos: u64,
    len: u64,
}

impl Read for HostReader {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = (buf.len() as u64).min(self.len.saturating_sub(self.pos)) as usize;
        if n == 0 {
            return Ok(0);
        }
        let got = unsafe { host_read(self.pos as u32, buf.as_mut_ptr(), n as u32) } as usize;
        self.pos += got.min(n) as u64;
        Ok(got.min(n))
    }
}

impl Seek for HostReader {
    fn seek(&mut self, p: SeekFrom) -> std::io::Result<u64> {
        let next = match p {
            SeekFrom::Start(o) => o as i64,
            SeekFrom::End(o) => self.len as i64 + o,
            SeekFrom::Current(o) => self.pos as i64 + o,
        };
        if next < 0 {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "seek before the start"));
        }
        self.pos = next as u64;
        Ok(self.pos)
    }
}

// xn var_builder.rs:158: the marker trait the GGUF loader needs (Seek + Read).
impl xn::nn::var_builder::Reader for HostReader {}

// ---------------------------------------------------------------- configuration and text

/// config.json as the publisher's binding reads it (its Settings::parse), without the language.
fn parse_config(config_json: &[u8]) -> Result<(TTSConfig, HashMap<String, String>)> {
    let cfg: TTSConfig = serde_json::from_slice(config_json)
        .map_err(|e| xn::Error::msg(format!("cannot parse config.json: {e}")))?;
    if !cfg.voices.is_empty() {
        xn::bail!("this checkpoint has baked-in voices, which are not supported")
    }
    let mut conditions = HashMap::new();
    // ptts tts_model.rs:133: the first table voice gives the default conditions.
    if let Some(voice) = cfg.table_voices().into_iter().next() {
        conditions.extend(voice.conditions);
    }
    Ok((cfg, conditions))
}

/// The normalization of one generation: `lang` as ptts parses it (preprocess.rs:930-938) with Rules::DEFAULT
/// (preprocess.rs:876). "none" and "off" are refused, so text is always normalized.
fn normalize_for(lang: &str) -> Result<Normalize> {
    let normalize = lang.parse::<Normalize>()?.with_rules(Rules::DEFAULT);
    if normalize == Normalize::OFF {
        xn::bail!("unsupported language {lang:?}")
    }
    Ok(normalize)
}

fn plan_chunks(
    tokenizer: &dyn ptts::Tokenizer,
    text: &str,
    normalize: Normalize,
    cfg: &TTSConfig,
) -> Result<Vec<plan::Chunk>> {
    let frame_rate = cfg.mimi.frame_rate;
    // ptts plan.rs:183 and plan.rs:273
    let chunks = plan::chunks(tokenizer, text, normalize, MAX_TOKENS_PER_CHUNK, frame_rate)?;
    Ok(plan::fit_or_error(chunks, plan::MAX_FIT_TOKENS, tokenizer, frame_rate)?)
}

// ---------------------------------------------------------------- voices (unchanged from the probe)

fn raw_len<B: Backend>(state: &RawState<B>) -> usize {
    state
        .layer_states
        .iter()
        .find_map(|layer| match layer {
            LayerAttentionState::FlowLm(mha) => Some(mha.current_end),
            _ => None,
        })
        .unwrap_or(0)
}

fn voice_from_kv_cache<B: Backend>(
    tensors: &HashMap<String, TypedTensor<B>>,
    cfg: &TTSConfig,
) -> Result<RawState<B>> {
    let num_layers = cfg.flow_lm.num_layers;
    let mut layer_states = Vec::with_capacity(num_layers);
    for i in 0..num_layers {
        let cache_name = kv_cache_name(i);
        let cache = match tensors.get(&cache_name) {
            Some(TypedTensor::F32(t)) => t,
            _ => xn::bail!("expected f32 tensor: {cache_name}"),
        };
        let (two, batch, seq_len, num_heads, head_dim) = cache.dims5()?;
        if two != 2 {
            xn::bail!("{cache_name}: expected a first dim of size 2, got {two}");
        }
        let kv = |i: usize| -> Result<Tensor<f32, B>> {
            cache.narrow(0, i..i + 1)?.contiguous()?.reshape((batch, seq_len, num_heads, head_dim))
        };
        layer_states.push(LayerAttentionState::FlowLm(StreamingMHAState {
            k_cache: kv(0)?,
            v_cache: kv(1)?,
            current_end: seq_len,
            ring: None,
        }));
    }
    Ok(StreamingTransformerState { layer_states })
}

fn kv_cache_name(layer: usize) -> String {
    format!("transformer.layers.{layer}.self_attn/cache")
}

// ---------------------------------------------------------------- part 0: language model

struct LmChunk {
    tts_state: TTSState<Q>,
    prev_latent: Option<Tensor<f32, Dev>>,
    frame_budget: usize,
    eos: EosPolicy,
    step: usize,
    done: bool,
}

struct GenState {
    base: RawState<Dev>,
    chunks: std::vec::IntoIter<plan::Chunk>,
    current: Option<LmChunk>,
    rng: NormalRng,
}

struct Lm {
    model: TTSModel<Q>,
    /// Prompted voice states; a freed voice leaves None, so indices stay stable.
    voices: Vec<Option<RawState<Dev>>>,
    generation: Option<GenState>,
}

impl Lm {
    fn add_voice(&mut self, bytes: &[u8], cfg: &TTSConfig) -> Result<usize> {
        let tensors = xn::safetensors::load_from_buffer(bytes, &CPU)?;
        let raw = if tensors.contains_key(&kv_cache_name(0)) {
            voice_from_kv_cache(&tensors, cfg)?
        } else {
            // ptts loader.rs:238, with the checkpoint's speaker projection (tts_model.rs:344).
            let emb = load_voice_emb_from_bytes(bytes, cfg.embeddings_ext.as_deref(), self.model.speaker_proj(), &CPU)?;
            let frames = emb.dim(1usize)?;
            let mut state = self.model.init_flow_lm_state(1, frames)?; // tts_model.rs:349
            self.model.prompt_audio(&mut state, &emb)?; // tts_model.rs:432
            state.flow_lm_state.transformer_state
        };
        self.voices.push(Some(raw));
        Ok(self.voices.len() - 1)
    }

    fn free_voice(&mut self, index: usize) -> Result<()> {
        match self.voices.get_mut(index) {
            Some(slot) if slot.is_some() => {
                *slot = None;
                Ok(())
            }
            _ => xn::bail!("invalid voice index: {index}"),
        }
    }

    fn start(
        &mut self,
        voice: Option<usize>,
        text: &str,
        normalize: Normalize,
        temperature: f32,
        seed: u64,
        cfg: &TTSConfig,
    ) -> Result<usize> {
        self.generation = None;
        let rng = NormalRng::new(temperature, seed)?; // flow_lm.rs:32
        let unprompted;
        let voice = match voice {
            Some(i) => match self.voices.get(i) {
                Some(Some(voice)) => voice,
                _ => xn::bail!("invalid voice index: {i}"),
            },
            None => {
                // tts_model.rs:349, :419, :424
                let mut state = self.model.init_flow_lm_state(1, self.model.voice_prompt_len(0).max(1))?;
                self.model.prompt_no_voice(&mut state)?;
                unprompted = state.flow_lm_state.transformer_state;
                &unprompted
            }
        };
        let Some(tokenizer) = self.model.flow_lm.conditioner.tokenizer.as_deref() else {
            xn::bail!("this model was loaded without a tokenizer")
        };
        let chunks = plan_chunks(tokenizer, text, normalize, cfg)?;
        let voice_len = raw_len(voice);
        let seq_budget = chunks.iter().map(|c| voice_len + c.tokens.len() + c.frame_budget).max().unwrap_or(0);
        let base = voice.with_seq_budget(seq_budget)?;
        let count = chunks.len();
        self.generation = Some(GenState { base, chunks: chunks.into_iter(), current: None, rng });
        Ok(count)
    }

    /// Prompts the next chunk (tts_model.rs:373) and returns its frame budget, or None at the end.
    fn next_chunk(&mut self) -> Result<Option<usize>> {
        let Some(generation) = self.generation.as_mut() else { return Ok(None) };
        generation.current = None;
        let Some(chunk) = generation.chunks.next() else {
            self.generation = None;
            return Ok(None);
        };
        // flow_lm.rs:207
        let mut tts_state = TTSState { flow_lm_state: FlowLMState::new(generation.base.clone(), None) };
        self.model.prompt_text_and_bos(&mut tts_state, &chunk.tokens)?;
        generation.current = Some(LmChunk {
            tts_state,
            prev_latent: None,
            frame_budget: chunk.frame_budget,
            eos: EosPolicy::new(chunk.frames_after_eos), // plan.rs:68
            step: 0,
            done: false,
        });
        Ok(Some(chunk.frame_budget))
    }

    /// One language-model step of the current chunk: the next latent [1, 1, ldim] (flow_lm.rs:416), or None at the
    /// end of the chunk. The probe's Engine::step without the decode.
    fn step_latent(&mut self) -> Result<Option<Tensor<f32, Dev>>> {
        let Self { model, generation, .. } = self;
        let Some(GenState { current, rng, .. }) = generation.as_mut() else { return Ok(None) };
        let Some(chunk) = current.as_mut() else { return Ok(None) };
        if chunk.done || chunk.step >= chunk.frame_budget {
            *current = None;
            return Ok(None);
        }
        let input = match &chunk.prev_latent {
            None => StepInput::Bos { batch: 1 },
            Some(t) => StepInput::Latent(t),
        };
        let (latent, eos_logit) = model.generate_step_parts(&mut chunk.tts_state, input, rng)?; // tts_model.rs:453
        chunk.step += 1;
        if chunk.eos.should_stop(model.eos_from_logit(&eos_logit.to_vec()?)) {
            // plan.rs:77, tts_model.rs:482
            chunk.done = true;
        }
        chunk.prev_latent = Some(latent.clone());
        Ok(Some(latent))
    }
}

// ---------------------------------------------------------------- part 1: Mimi only

/// The Mimi decoder with its latent scale, loaded without the language model.
struct OwnMimi {
    mimi: MimiDecoder<Unquantized<f32, Dev>>,
    out_weight: Tensor<f32, Dev>,
    out_bias: Option<Tensor<f32, Dev>>,
    emb_std: Tensor<f32, Dev>,
    emb_mean: Tensor<f32, Dev>,
}

impl OwnMimi {
    fn load(root: &Path<Dev>, cfg: &TTSConfig) -> Result<Self> {
        // As TTSConfig::mimi_with_gelu (tts_model.rs:103-105), which is pub(crate); default_gelu is pub (:98).
        let mimi_cfg = MimiConfig { gelu: Some(cfg.mimi.gelu.unwrap_or_else(|| cfg.default_gelu())), ..cfg.mimi.clone() };
        // As TTSModel::load (tts_model.rs:254); MimiDecoder::load is pub (mimi.rs:202).
        let mimi: MimiDecoder<Unquantized<f32, Dev>> = MimiDecoder::load(&root.pp("mimi"), &mimi_cfg)?;
        // As DummyQuantizer::load (dummy_quantizer.rs:11-17) under MimiDecoder::load (mimi.rs:221-225): the
        // quantizer field is pub(crate) (mimi.rs:73), so the output projection is loaded here.
        let proj = root.pp("mimi").pp("quantizer").pp("output_proj");
        let (out_dim, dim) = (mimi_cfg.quantizer_output_dimension, mimi_cfg.quantizer_dimension);
        let out_weight = proj.tensor("weight", (out_dim, dim, 1))?;
        let out_bias = if proj.contains("bias") { Some(proj.tensor("bias", (out_dim,))?) } else { None };
        // As TTSModel::move_mimi_to (tts_model.rs:301-303).
        let ldim = cfg.flow_lm.ldim;
        let emb_std = root.tensor("flow_lm.emb_std", (ldim,))?;
        let emb_mean = root.tensor("flow_lm.emb_mean", (ldim,))?;
        Ok(Self { mimi, out_weight, out_bias, emb_std, emb_mean })
    }

    /// TTSModel::decode_latent (tts_model.rs:513-530) with DummyQuantizer::forward (dummy_quantizer.rs:21-23)
    /// inlined. The model's T is f32, so the `.to()` of tts_model.rs:527 is the identity and left out.
    fn decode(&self, latent: &Tensor<f32, Dev>, state: &mut MimiDecoderState<f32, Dev>) -> Result<Tensor<f32, Dev>> {
        let denorm = latent.broadcast_mul(&self.emb_std)?.broadcast_add(&self.emb_mean)?;
        let transposed = denorm.transpose(1, 2)?.contiguous()?;
        let quantized = transposed.conv1d(&self.out_weight, self.out_bias.as_ref(), 1, 0, 1, 1)?; // xn ops.rs:600
        self.mimi.decode_from_latent_step(&quantized, state) // mimi.rs:280
    }
}

// ---------------------------------------------------------------- loaded instance

struct DecodeState {
    mimi_state: MimiDecoderState<f32, Dev>,
    fade: plan::FadeIn,
}

struct Loaded {
    cfg: TTSConfig,
    lm: Option<Lm>,
    own: Option<OwnMimi>,
    dec: Option<DecodeState>,
    ldim: usize,
    sample_rate: usize,
    frame_len: usize,
    /// Results of the last call; the host reads them through the returned pointers until the next call.
    pcm: Vec<f32>,
    levels: Vec<f32>,
    latents: Vec<f32>,
}

impl Loaded {
    fn lm(&mut self) -> Result<&mut Lm> {
        match self.lm.as_mut() {
            Some(lm) => Ok(lm),
            None => xn::bail!("{MIMI_ONLY}"),
        }
    }

    /// New Mimi state and fade-in for a chunk (tts_model.rs:537-540, plan.rs:127).
    fn decode_begin(&mut self) -> Result<()> {
        let mimi_state = match (&self.lm, &self.own) {
            (Some(lm), _) => lm.model.init_mimi_state(1)?,
            (None, Some(own)) => own.mimi.init_state(1, 0)?, // mimi.rs:260, as init_mimi_state does
            (None, None) => xn::bail!("no model loaded"),
        };
        self.dec = Some(DecodeState { mimi_state, fade: plan::FadeIn::new(self.sample_rate) });
        Ok(())
    }

    /// Decodes one latent [1, 1, ldim] into one frame of PCM with the chunk's fade-in (probe tts.rs:192-195).
    fn decode_frame(&mut self, latent: &Tensor<f32, Dev>) -> Result<Vec<f32>> {
        let Self { lm, own, dec, .. } = self;
        let Some(dec) = dec.as_mut() else { xn::bail!("no chunk to decode: call tts_next_chunk or tts_decode_begin") };
        let pcm = match (lm.as_ref(), own.as_ref()) {
            (Some(lm), _) => lm.model.decode_latent(latent, &mut dec.mimi_state)?, // tts_model.rs:513
            (None, Some(own)) => own.decode(latent, &mut dec.mimi_state)?,
            (None, None) => xn::bail!("no model loaded"),
        };
        let pcm = pcm.narrow(0, ..1)?.contiguous()?;
        let mut pcm = pcm.reshape(pcm.elem_count())?.to_vec()?;
        dec.fade.apply(&mut pcm); // plan.rs:137
        Ok(pcm)
    }

    fn steps(&mut self, n: u32) -> Result<()> {
        self.pcm.clear();
        for _ in 0..n {
            let Some(latent) = self.lm()?.step_latent()? else { break };
            let frame = self.decode_frame(&latent)?;
            self.pcm.extend_from_slice(&frame);
        }
        self.levels = levels(&self.pcm, self.sample_rate / LEVELS_PER_SECOND);
        Ok(())
    }

    fn step_latents(&mut self, n: u32) -> Result<()> {
        self.latents.clear();
        let ldim = self.ldim;
        for _ in 0..n {
            let Some(latent) = self.lm()?.step_latent()? else { break };
            let v = latent.to_vec()?; // xn tensor.rs:129
            if v.len() != ldim {
                xn::bail!("a latent has {} values, want {ldim}", v.len())
            }
            self.latents.extend_from_slice(&v);
        }
        Ok(())
    }

    fn decode(&mut self, flat: &[f32]) -> Result<()> {
        self.pcm.clear();
        let ldim = self.ldim;
        for frame in flat.chunks_exact(ldim) {
            let latent = Tensor::from_vec(frame.to_vec(), (1, 1, ldim), &CPU)?; // xn tensor.rs:302
            let pcm = self.decode_frame(&latent)?;
            self.pcm.extend_from_slice(&pcm);
        }
        self.levels = levels(&self.pcm, self.sample_rate / LEVELS_PER_SECOND);
        Ok(())
    }

    fn drop_generation(&mut self) {
        if let Some(lm) = self.lm.as_mut() {
            lm.generation = None;
        }
        self.dec = None;
        self.pcm.clear();
        self.levels.clear();
        self.latents.clear();
    }
}

fn load(part: u32, weights_len: u32, tok: &[u8], cfg_json: &[u8]) -> Result<Loaded> {
    let (cfg, conditions) = parse_config(cfg_json)?;
    if part > 1 {
        xn::bail!("part must be 0 (whole model) or 1 (Mimi only)")
    }
    if weights_len == 0 {
        xn::bail!("the weights are empty")
    }
    let ldim = cfg.flow_lm.ldim;
    if ldim == 0 {
        xn::bail!("config.json gives a latent width of 0")
    }
    // xn var_builder.rs:235-246: the GGUF header is read now, every tensor when the model asks for it.
    let vb = VB::load_gguf_with_key_map(HostReader { pos: 0, len: u64::from(weights_len) }, CPU, remap_key)?;
    let root: Path<_> = vb.root();
    let (lm, own, sample_rate) = if part == 0 {
        let tokenizer: Box<dyn ptts::Tokenizer + Send + Sync> = Box::new(Tok::from_bytes(tok)?); // tok.rs:21
        let model = TTSModel::<Q>::load(&root, tokenizer, &cfg, &conditions)?; // tts_model.rs:247
        let rate = model.sample_rate(); // tts_model.rs:338
        (Some(Lm { model, voices: Vec::new(), generation: None }), None, rate)
    } else {
        let own = OwnMimi::load(&root, &cfg)?;
        let rate = own.mimi.sample_rate; // mimi.rs:74
        (None, Some(own), rate)
    };
    let frame_len = (sample_rate as f64 / cfg.mimi.frame_rate).round() as usize;
    Ok(Loaded { cfg, lm, own, dec: None, ldim, sample_rate, frame_len, pcm: Vec::new(), levels: Vec::new(), latents: Vec::new() })
}

// ---------------------------------------------------------------- levels and 16 kHz copy (own code)

/// One level per block of `block` samples: the RMS in dBFS, -50 dB mapped to 0 and -10 dB to 1, clamped.
fn levels(pcm: &[f32], block: usize) -> Vec<f32> {
    pcm.chunks(block.max(1))
        .map(|b| {
            let power = b.iter().map(|&x| f64::from(x) * f64::from(x)).sum::<f64>() / b.len() as f64;
            let db = 10.0 * power.max(1e-12).log10();
            ((db + 50.0) / 40.0).clamp(0.0, 1.0) as f32
        })
        .collect()
}

/// 24 kHz to 16 kHz: output sample k sits at input position 1.5 k. Even k uses the integer-phase kernel, odd k the
/// half-sample one; samples outside the input count as 0. Output length floor(2n/3).
fn resample16(input: &[f32]) -> Vec<f32> {
    let (even, odd) = resample_taps();
    let at = |j: isize| -> f64 {
        if j < 0 || j as usize >= input.len() { 0.0 } else { f64::from(input[j as usize]) }
    };
    let half = RS_HALF as isize;
    (0..input.len() * 2 / 3)
        .map(|k| {
            let acc: f64 = if k % 2 == 0 {
                let c = (3 * k / 2) as isize;
                even.iter().enumerate().map(|(i, h)| h * at(c - half + i as isize)).sum()
            } else {
                let m = ((3 * k - 1) / 2) as isize;
                odd.iter().enumerate().map(|(i, h)| h * at(m - half + 1 + i as isize)).sum()
            };
            acc as f32
        })
        .collect()
}

/// Blackman-windowed sinc taps of both phases, each normalized to a sum of 1.
fn resample_taps() -> (Vec<f64>, Vec<f64>) {
    use std::f64::consts::PI;
    let half = RS_HALF as f64;
    let tap = |t: f64| -> f64 {
        let x = 2.0 * RS_CUTOFF * t;
        let sinc = if x == 0.0 { 1.0 } else { (PI * x).sin() / (PI * x) };
        let window = 0.42 + 0.5 * (PI * t / half).cos() + 0.08 * (2.0 * PI * t / half).cos();
        2.0 * RS_CUTOFF * sinc * window
    };
    let normalized = |v: Vec<f64>| -> Vec<f64> {
        let sum: f64 = v.iter().sum();
        v.into_iter().map(|h| h / sum).collect()
    };
    let even = normalized((0..=2 * RS_HALF).map(|i| tap(i as f64 - half)).collect());
    let odd = normalized((0..2 * RS_HALF).map(|i| tap(i as f64 - half + 0.5)).collect());
    (even, odd)
}

// ---------------------------------------------------------------- ABI

thread_local! {
    static MODEL: RefCell<Option<Loaded>> = const { RefCell::new(None) };
    static PCM16: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
}

fn with<T>(f: impl FnOnce(&mut Loaded) -> Result<T>) -> Result<T> {
    MODEL.with(|m| match m.borrow_mut().as_mut() {
        Some(l) => f(l),
        None => xn::bail!("no model loaded"),
    })
}

fn fail(e: impl std::fmt::Display) -> i32 {
    set_err(e);
    -1
}

fn ptr_or_null(v: &[f32]) -> *const f32 {
    if v.is_empty() { std::ptr::null() } else { v.as_ptr() }
}

/// Runs a generation call; on an error the generation is dropped and the result is null with the error set.
fn guarded(f: impl FnOnce(&mut Loaded) -> Result<*const f32>) -> *const f32 {
    match with(f) {
        Ok(p) => p,
        Err(e) => {
            set_err(e);
            let _ = with(|l| {
                l.drop_generation();
                Ok(())
            });
            std::ptr::null()
        }
    }
}

/// Loads part 0 (whole model) or 1 (Mimi only); the weights come through `env.host_read`. Returns 0 or -1.
///
/// # Safety
/// The pointers must be valid for their lengths.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_load(
    part: u32,
    weights_len: u32,
    tok_ptr: *const u8,
    tok_len: usize,
    cfg_ptr: *const u8,
    cfg_len: usize,
) -> i32 {
    enter();
    let (tok, cfg) = unsafe { (view(tok_ptr, tok_len), view(cfg_ptr, cfg_len)) };
    MODEL.with(|m| *m.borrow_mut() = None);
    match load(part, weights_len, tok, cfg) {
        Ok(l) => {
            MODEL.with(|m| *m.borrow_mut() = Some(l));
            0
        }
        Err(e) => fail(e),
    }
}

/// Prompts a voice; returns its index (>= 0) or -1.
///
/// # Safety
/// `ptr` must be valid for `len` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_add_voice(ptr: *const u8, len: usize) -> i32 {
    enter();
    let bytes = unsafe { view(ptr, len) };
    match with(|l| {
        let Loaded { lm, cfg, .. } = l;
        let Some(lm) = lm.as_mut() else { xn::bail!("{MIMI_ONLY}") };
        lm.add_voice(bytes, cfg)
    }) {
        Ok(i) => i as i32,
        Err(e) => fail(e),
    }
}

/// Drops the state of a prompted voice; the index is not reused. Returns 0 or -1.
#[unsafe(no_mangle)]
pub extern "C" fn tts_free_voice(index: i32) -> i32 {
    enter();
    if index < 0 {
        return fail("invalid voice index");
    }
    match with(|l| l.lm()?.free_voice(index as usize)) {
        Ok(()) => 0,
        Err(e) => fail(e),
    }
}

/// Normalizes, splits and tokenizes; returns the chunk count or -1. `voice < 0` means no voice prompt.
///
/// # Safety
/// The pointers must be valid for their lengths.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_start(
    voice: i32,
    text_ptr: *const u8,
    text_len: usize,
    lang_ptr: *const u8,
    lang_len: usize,
    temperature: f32,
    seed: u64,
) -> i32 {
    enter();
    let (text, lang) = unsafe { (view(text_ptr, text_len), view(lang_ptr, lang_len)) };
    let (Ok(text), Ok(lang)) = (std::str::from_utf8(text), std::str::from_utf8(lang)) else {
        return fail("text or language is not UTF-8");
    };
    let voice = if voice < 0 { None } else { Some(voice as usize) };
    match with(|l| {
        let normalize = normalize_for(lang)?;
        l.dec = None;
        let Loaded { lm, cfg, .. } = l;
        let Some(lm) = lm.as_mut() else { xn::bail!("{MIMI_ONLY}") };
        lm.start(voice, text, normalize, temperature, seed, cfg)
    }) {
        Ok(n) => n as i32,
        Err(e) => fail(e),
    }
}

/// Prompts the next chunk and resets the in-instance decoder; returns the frame budget, -1 at the end, -2 on error.
#[unsafe(no_mangle)]
pub extern "C" fn tts_next_chunk() -> i32 {
    enter();
    match with(|l| {
        let budget = l.lm()?.next_chunk()?;
        if budget.is_some() {
            l.decode_begin()?;
        }
        Ok(budget)
    }) {
        Ok(Some(b)) => b as i32,
        Ok(None) => -1,
        Err(e) => {
            set_err(e);
            let _ = with(|l| {
                l.drop_generation();
                Ok(())
            });
            -2
        }
    }
}

/// Up to `n` frames of PCM (language-model step and decode in this instance); null at the end of the chunk.
#[unsafe(no_mangle)]
pub extern "C" fn tts_steps(n: u32) -> *const f32 {
    enter();
    guarded(|l| {
        l.steps(n.max(1))?;
        Ok(ptr_or_null(&l.pcm))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_pcm_len() -> usize {
    with(|l| Ok(l.pcm.len())).unwrap_or(0)
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_levels() -> *const f32 {
    with(|l| Ok(ptr_or_null(&l.levels))).unwrap_or(std::ptr::null())
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_levels_len() -> usize {
    with(|l| Ok(l.levels.len())).unwrap_or(0)
}

/// Up to `n` latents (ldim floats each) of the language-model half; null at the end of the chunk.
#[unsafe(no_mangle)]
pub extern "C" fn tts_step_latents(n: u32) -> *const f32 {
    enter();
    guarded(|l| {
        l.step_latents(n.max(1))?;
        Ok(ptr_or_null(&l.latents))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_latent_len() -> usize {
    with(|l| Ok(l.latents.len())).unwrap_or(0)
}

/// New Mimi state and fade-in for the next chunk of the decoder half. Returns 0 or -1.
#[unsafe(no_mangle)]
pub extern "C" fn tts_decode_begin() -> i32 {
    enter();
    match with(|l| l.decode_begin()) {
        Ok(()) => 0,
        Err(e) => fail(e),
    }
}

/// Decodes `frames` latents (ldim little-endian f32 each) at `ptr`; returns the PCM, null with an error on failure.
///
/// # Safety
/// `ptr` must be valid for `frames * ldim * 4` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_decode(ptr: *const u8, frames: u32) -> *const f32 {
    enter();
    guarded(|l| {
        let Some(n) = (frames as usize).checked_mul(l.ldim) else { xn::bail!("too many frames") };
        let Some(flat) = (unsafe { read_f32s(ptr, n) }) else { xn::bail!("too many frames") };
        l.decode(&flat)?;
        Ok(ptr_or_null(&l.pcm))
    })
}

/// 16 kHz copy of `n` samples at `ptr` (24 kHz); floor(2n/3) samples, valid until the next call. Needs no model.
///
/// # Safety
/// `ptr` must be valid for `n * 4` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_resample16(ptr: *const u8, n: usize) -> *const f32 {
    enter();
    let Some(input) = (unsafe { read_f32s(ptr, n) }) else {
        set_err("too many samples");
        return std::ptr::null();
    };
    PCM16.with(|cell| {
        let mut out = cell.borrow_mut();
        *out = resample16(&input);
        ptr_or_null(&out)
    })
}

/// Drops the generation in progress.
#[unsafe(no_mangle)]
pub extern "C" fn tts_stop() {
    let _ = with(|l| {
        l.drop_generation();
        Ok(())
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_sample_rate() -> usize {
    with(|l| Ok(l.sample_rate)).unwrap_or(0)
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_frame_len() -> usize {
    with(|l| Ok(l.frame_len)).unwrap_or(0)
}
