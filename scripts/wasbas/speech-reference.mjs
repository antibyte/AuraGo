// Speech engine references (spec section 11, "Real model, Node + wazero").
//   node scripts/wasbas/speech-reference.mjs          error smoke of the vendored modules (always, no model); with
//                                                     WASBAS_SPEECH_DIR set to a Phonon bundle folder (model/, voices/)
//                                                     the reference cases, compared with reference.json
//   node scripts/wasbas/speech-reference.mjs --write  the same, but (re)writes reference.json
// reference.json holds the SHA-256 of the little-endian float32 bytes of every sound, so a one-bit difference fails
// and no audio is committed; internal/wasbas/speech/reference_test.go recomputes the digests under wazero. Each case
// also checks that the two-half path (tts_step_latents + tts_decode) gives the bits of tts_steps, in one instance and
// across a part-0 and a part-1 instance.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'wasbas');
const REF = path.join(ROOT, 'internal', 'wasbas', 'testdata', 'speech', 'reference.json');
const WRITE = process.argv.includes('--write');
const TEMPERATURE = 0.3;
const SEED = 4242424242424242n;
const LDIM = 32;
const CASES = [
  {
    name: 'de',
    voice: 'voices/2A2fFf8SkDEJ8nzx.safetensors',
    lang: 'de',
    text: 'Guten Morgen. Heute bauen wir ein kleines Spiel in BASIC. Zuerst zeichnen wir einen Raumgleiter, dann lassen wir Sterne vorbeiziehen, und am Ende zählt der Bildschirm die Punkte. Wer zehn Sterne fängt, gewinnt die Runde.',
  },
  { name: 'en', voice: 'voices/NbpkqMVS3CJeq2j8.safetensors', lang: 'en', text: 'Hello there. Today we build a small game in BASIC.' },
];

const sha = (b) => createHash('sha256').update(b).digest('hex');
const f32sha = (a) => sha(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
const fail = (msg) => {
  console.error('speech reference: ' + msg);
  process.exit(1);
};
const assert = (ok, msg) => {
  if (!ok) fail(msg);
};

function concat(parts) {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// instantiate gives the ABI helpers of one module instance whose host_read serves `weights` (or nothing).
async function instantiate(wasm, weights) {
  let x = null;
  const env = {
    host_read(off, dst, len) {
      off >>>= 0;
      dst >>>= 0;
      len >>>= 0;
      if (!weights || off >= weights.length) return 0;
      const n = Math.min(len, weights.length - off);
      new Uint8Array(x.memory.buffer, dst, n).set(weights.subarray(off, off + n));
      return n;
    },
  };
  const { instance } = await WebAssembly.instantiate(wasm, { env });
  x = instance.exports;
  const put = (bytes) => {
    const p = x.wb_alloc(bytes.length) >>> 0;
    new Uint8Array(x.memory.buffer).set(bytes, p);
    return [p, bytes.length];
  };
  const free = (b) => x.wb_free(b[0], b[1]);
  const error = () => {
    const n = x.wb_last_error(0, 0) >>> 0;
    if (!n) return '';
    const b = put(new Uint8Array(n));
    x.wb_last_error(b[0], n);
    const text = Buffer.from(new Uint8Array(x.memory.buffer, b[0], n)).toString('utf8');
    free(b);
    return text;
  };
  const floats = (p, n) => new Float32Array(x.memory.buffer.slice(p, p + n * 4));
  return { x, put, free, error, floats };
}

function load(e, part, tok, cfg, weightsLen) {
  const t = e.put(tok);
  const c = e.put(cfg);
  const r = e.x.tts_load(part, weightsLen, t[0], t[1], c[0], c[1]);
  e.free(t);
  e.free(c);
  assert(r === 0, `tts_load part ${part}: ${e.error()}`);
}

function addVoice(e, bytes) {
  const b = e.put(bytes);
  const i = e.x.tts_add_voice(b[0], b[1]);
  e.free(b);
  assert(i >= 0, 'tts_add_voice: ' + e.error());
  return i;
}

// synth speaks one case on e. mode 'steps' uses tts_steps; 'halves' runs tts_step_latents on e and tts_decode on dec.
function synth(e, voice, c, mode, dec) {
  const text = e.put(Buffer.from(c.text, 'utf8'));
  const lang = e.put(Buffer.from(c.lang, 'utf8'));
  const n = e.x.tts_start(voice, text[0], text[1], lang[0], lang[1], TEMPERATURE, SEED);
  e.free(text);
  e.free(lang);
  assert(n >= 0, 'tts_start: ' + e.error());
  const pcm = [];
  const levels = [];
  let chunks = 0;
  for (;;) {
    const budget = e.x.tts_next_chunk();
    if (budget === -1) break;
    assert(budget >= 0, 'tts_next_chunk: ' + e.error());
    chunks++;
    if (mode === 'halves') assert(dec.x.tts_decode_begin() === 0, 'tts_decode_begin: ' + dec.error());
    for (;;) {
      if (mode === 'steps') {
        const p = e.x.tts_steps(2) >>> 0;
        if (!p) {
          assert(!e.error(), 'tts_steps: ' + e.error());
          break;
        }
        pcm.push(e.floats(p, e.x.tts_pcm_len() >>> 0));
        levels.push(e.floats(e.x.tts_levels() >>> 0, e.x.tts_levels_len() >>> 0));
      } else {
        const p = e.x.tts_step_latents(2) >>> 0;
        if (!p) {
          assert(!e.error(), 'tts_step_latents: ' + e.error());
          break;
        }
        const lat = e.floats(p, e.x.tts_latent_len() >>> 0);
        const b = dec.put(new Uint8Array(lat.buffer));
        const q = dec.x.tts_decode(b[0], lat.length / LDIM) >>> 0;
        dec.free(b);
        assert(q, 'tts_decode: ' + dec.error());
        pcm.push(dec.floats(q, dec.x.tts_pcm_len() >>> 0));
        levels.push(dec.floats(dec.x.tts_levels() >>> 0, dec.x.tts_levels_len() >>> 0));
      }
    }
  }
  return { pcm: concat(pcm), levels: concat(levels), chunks };
}

function resample16(e, pcm) {
  const want = Math.floor((pcm.length * 2) / 3);
  const b = e.put(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  const p = e.x.tts_resample16(b[0], pcm.length) >>> 0;
  e.free(b);
  assert(p || !want, 'tts_resample16: ' + e.error());
  return e.floats(p, want);
}

// smoke needs no model: both modules import only env.host_read, and garbage gives readable errors.
async function smoke(plain) {
  for (const name of ['wasbas-speech.wasm', 'wasbas-speech-relaxed.wasm']) {
    const mod = await WebAssembly.compile(readFileSync(path.join(VENDOR, name)));
    const imports = JSON.stringify(WebAssembly.Module.imports(mod));
    assert(imports === JSON.stringify([{ module: 'env', name: 'host_read', kind: 'function' }]), `${name} imports ${imports}`);
  }
  const e = await instantiate(plain, null);
  assert(e.x.wb_abi_version() === 1, 'ABI version ' + e.x.wb_abi_version());
  const t = e.put(Buffer.from('Hallo'));
  const l = e.put(Buffer.from('de'));
  assert(e.x.tts_start(-1, t[0], t[1], l[0], l[1], TEMPERATURE, SEED) === -1, 'tts_start without a model must fail');
  assert(e.error() === 'no model loaded', 'tts_start error: ' + e.error());
  const c = e.put(Buffer.from('{}'));
  assert(e.x.tts_load(0, 0, 0, 0, c[0], c[1]) === -1, 'tts_load with an empty config must fail');
  assert(/cannot parse config\.json/.test(e.error()), 'tts_load error: ' + e.error());
  console.log('speech smoke: ok (imports, ABI version, no model, bad config.json)');
}

const plain = readFileSync(path.join(VENDOR, 'wasbas-speech.wasm'));
await smoke(plain);
const dir = process.env.WASBAS_SPEECH_DIR;
if (!dir) {
  console.log('speech reference: skipped (set WASBAS_SPEECH_DIR to a Phonon bundle folder)');
  process.exit(0);
}
const weights = readFileSync(path.join(dir, 'model', 'model.q8.gguf'));
const tok = readFileSync(path.join(dir, 'model', 'tokenizer.json'));
const cfg = readFileSync(path.join(dir, 'model', 'config.json'));
const full = await instantiate(plain, weights);
load(full, 0, tok, cfg, weights.length);
const mimi = await instantiate(plain, weights);
load(mimi, 1, new Uint8Array(0), cfg, weights.length);
const voices = new Map();
const out = { engine: { file: 'wasbas-speech.wasm', sha256: sha(plain) }, model: { sha256: sha(weights) }, temperature: TEMPERATURE, seed: SEED.toString(), cases: [] };
for (const c of CASES) {
  if (!voices.has(c.voice)) voices.set(c.voice, addVoice(full, readFileSync(path.join(dir, c.voice))));
  const v = voices.get(c.voice);
  const a = synth(full, v, c, 'steps');
  const b = synth(full, v, c, 'halves', full);
  const d = synth(full, v, c, 'halves', mimi);
  for (const [what, r] of [['two halves in one instance', b], ['part 0 + part 1', d]]) {
    assert(f32sha(r.pcm) === f32sha(a.pcm) && f32sha(r.levels) === f32sha(a.levels), `${c.name}: ${what} differ from tts_steps`);
  }
  if (c.name === 'de') assert(a.chunks >= 2, 'case de has one chunk; lengthen its text so that chunk changes are covered');
  const pcm16 = resample16(full, a.pcm);
  out.cases.push({ ...c, chunks: a.chunks, samples: a.pcm.length, pcm_sha256: f32sha(a.pcm), levels: a.levels.length, levels_sha256: f32sha(a.levels), samples16: pcm16.length, pcm16_sha256: f32sha(pcm16) });
}
if (WRITE) {
  mkdirSync(path.dirname(REF), { recursive: true });
  writeFileSync(REF, JSON.stringify(out, null, 2) + '\n');
  console.log(`speech reference: wrote ${path.relative(ROOT, REF)} (${out.cases.map((c) => `${c.name} ${c.samples} samples, ${c.chunks} chunks`).join('; ')})`);
} else {
  const want = JSON.parse(readFileSync(REF, 'utf8'));
  assert(want.engine.sha256 === out.engine.sha256, 'reference.json was written for another engine build; rerun with --write');
  assert(want.model.sha256 === out.model.sha256, 'the model differs from the one reference.json was written with');
  assert(JSON.stringify(want.cases) === JSON.stringify(out.cases), 'the cases differ from reference.json');
  console.log(`speech reference: ${out.cases.map((c) => c.name).join(', ')} match reference.json; two halves and part 0 + part 1 equal tts_steps`);
}
