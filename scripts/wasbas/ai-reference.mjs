// Opt-in real-model reference check for needle3 (plan S2-T12), whistle and mirage (plan S3-T11). Not part of `npm run test:wasbas`.
// Runs the real Cactus engine as WebAssembly in Node, through ai-worker.js createEngine, under `node --permission`:
// read-only access to the vendor folder, the worker file, the test data folder and the models folder; no network,
// no child processes. `--write` additionally lets the child write internal/wasbas/testdata/ai/reference.json (it
// stores the anchor vectors on the first run).
// Needs WASBAS_AI_MODELS=<folder with needle3.cact>. Without it the script prints a skip line and exits 0.
// whistle.cact, mirage.cact and en5.wav (a local clip, never in the repository) in the same folder add the speech and
// vision checks; a missing one prints a skip line.
// Run: WASBAS_AI_MODELS=<folder> npm run test:wasbas-ai [-- --write]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(HERE), '..', '..');
const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'wasbas');
const WORKER = path.join(ROOT, 'ui', 'js', 'wasbas', 'runtime', 'ai-worker.js');
const DATA = path.join(ROOT, 'internal', 'wasbas', 'testdata', 'ai');
const REFERENCE = path.join(DATA, 'reference.json');
const WRITE = process.argv.includes('--write');

// The six set-1 anchors of the probe (plan H24), verbatim.
const ANCHORS = [
  'Notes about cooking: recipes, food, kitchen, baking, ingredients.',
  'Notes about space: astronomy, planets, stars, rockets, telescopes.',
  'Notes about sport: football, running, training, matches, fitness.',
  'Notes about music: songs, instruments, concerts, bands, singing.',
  'Notes about programming: code, software, bugs, computers.',
  'Notes about travel: holidays, flights, hotels, trips.',
];

// The K7 `Open` tool, as in internal/wasbas/testdata/sema/ai_tool_json.json.
const OPEN_TOOLS = JSON.stringify([{
  name: 'Open',
  description: 'Opens a door or a box. Also: \u00f6ffne, aufmachen.',
  parameters: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
  triggers: ['\\b(open)', '(^|[^A-Za-z0-9_])((\u00f6|\u00d6)ffne)'],
}]);

// The A+ tool set of probe-quality/m2.mjs (set A with the extra descriptions and triggers).
const obj = (props, req) => ({ type: 'object', properties: props, required: req });
const PLUS_TOOLS = JSON.stringify([
  { name: 'go', description: 'Move the player in a compass or vertical direction. Also: walk, run, head, climb up, descend, geh, gehe, lauf, steige hinauf (up/oben), hinunter (down/unten). Norden=north, Sueden=south, Osten=east, Westen=west.', parameters: obj({ direction: { type: 'string', enum: ['north', 'south', 'east', 'west', 'up', 'down'] } }, ['direction']), triggers: ['\\b(go|walk|run|head|climb|descend|ascend|move)\\b', '\\b(geh|gehe|lauf|laufe|steig|steige|gehst)\\b'] },
  { name: 'take', description: 'Pick up an item. Also: grab, get, pick up, nimm, schnapp dir, hebe auf, nehmen.', parameters: obj({ item: { type: 'string' } }, ['item']), triggers: ['\\b(take|grab|pick up|get)\\b', '\\b(nimm|schnapp|heb|hebe|nehm)'] },
  { name: 'use', description: 'Use an item, optionally on a target such as a door or a person. Also: unlock, open with, benutze, verwende, schliess auf.', parameters: obj({ item: { type: 'string' }, target: { type: 'string' } }, ['item']), triggers: ['\\b(use|unlock|benutze|verwende|benutz)'] },
  { name: 'look', description: 'Look around or examine a thing. Also: look at, inspect, examine, schau, sieh dich um, untersuche, betrachte.', parameters: obj({ target: { type: 'string' } }, []), triggers: ['\\b(look|examine|inspect)\\b', '\\b(schau|sieh|untersuche|betrachte|guck)'] },
  { name: 'talk', description: 'Talk to a person or creature. Also: speak with, chat, ask, sprich, rede, frage.', parameters: obj({ person: { type: 'string' } }, ['person']), triggers: ['\\b(talk|speak|chat|ask)\\b', '\\b(sprich|rede|spreche|frag|unterhalte)'] },
]);

// An invalid trigger pattern aborts cactus_init: the engine must restart and keep working.
const BAD_TOOLS = JSON.stringify([{ name: 'x', description: 'x', parameters: obj({}, []), triggers: ['\\b(open'] }]);

if (!process.env.WASBAS_AI_CHILD) {
  const models = process.env.WASBAS_AI_MODELS;
  if (!models || !fs.existsSync(path.join(models, 'needle3.cact'))) {
    console.log('wasbas-ai: skipped');
    process.exit(0);
  }
  const modelsDir = path.resolve(models);
  const args = [
    '--permission',
    `--allow-fs-read=${HERE}`,
    `--allow-fs-read=${VENDOR}`,
    `--allow-fs-read=${WORKER}`,
    `--allow-fs-read=${DATA}`,
    `--allow-fs-read=${modelsDir}`,
  ];
  if (WRITE) args.push(`--allow-fs-write=${REFERENCE}`);
  args.push(HERE, ...process.argv.slice(2));
  const r = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, WASBAS_AI_CHILD: '1', WASBAS_AI_MODELS: modelsDir },
  });
  if (r.error) {
    console.log('wasbas-ai: cannot start the permission child: ' + r.error.message);
    process.exit(1);
  }
  process.exit(r.status === null ? 1 : r.status);
}

// ---- child (runs under --permission) ----
const require = createRequire(HERE);
const createCactus = require(path.join(VENDOR, 'cactus.js'));
const mod = { exports: {} };
vm.runInThisContext('(function (module) {' + fs.readFileSync(WORKER, 'utf8') + '\n})', { filename: WORKER })(mod);
const { createEngine, canonical } = mod.exports;
const reference = JSON.parse(fs.readFileSync(REFERENCE, 'utf8'));

const cosine = (a, b) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / Math.sqrt(na * nb);
};
const toB64 = (f32) => Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength).toString('base64');
const fromB64 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
// A 16-bit mono 16 kHz WAV as Float32 samples (sample / 32768), as R.wav16k does.
const wavToF32 = (file) => {
  const b = fs.readFileSync(file);
  let at = 12, data = null, fmt = null;
  while (at + 8 <= b.length) {
    const id = b.toString('latin1', at, at + 4), sz = b.readUInt32LE(at + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bits: b.readUInt16LE(at + 22) };
    if (id === 'data') data = b.subarray(at + 8, at + 8 + sz);
    at += 8 + sz + (sz & 1);
  }
  if (!fmt || !data || fmt.bits !== 16 || fmt.ch !== 1 || fmt.rate !== 16000) throw new Error('unexpected wav format ' + JSON.stringify(fmt));
  const out = new Float32Array(data.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = data.readInt16LE(i * 2) / 32768;
  return out;
};
// The synthetic picture of the probe (plan V9): 256x256, a red box, otherwise (x, y, (x+y)>>1).
const synthImage = () => {
  const w = 256, h = 256, rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    if (x >= 64 && x < 192 && y >= 96 && y < 160) { rgb[i] = 255; rgb[i + 1] = 0; rgb[i + 2] = 0; }
    else { rgb[i] = x; rgb[i + 1] = y; rgb[i + 2] = (x + y) >> 1; }
  }
  return { rgb, w, h };
};
// First differing position of two strings, with a little context.
const firstDiff = (a, b) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return 'first difference at ' + i + ': got ' + JSON.stringify(a.slice(Math.max(0, i - 20), i + 40)) + ' want ' + JSON.stringify(b.slice(Math.max(0, i - 20), i + 40));
};
const calls = (text) => (JSON.parse(text).function_calls || []).map((c) => c.name);

let failed = 0;
let ran = 0;
const report = (name, ok, ms, detail) => {
  ran++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${Math.round(ms)} ms)${detail ? ' ' + detail : ''}`);
};
const check = async (name, fn) => {
  const t0 = performance.now();
  try {
    const r = await fn();
    report(name, r === true || (r && r.ok), performance.now() - t0, r && r.detail);
  } catch (e) {
    report(name, false, performance.now() - t0, 'threw ' + JSON.stringify({ text: e && e.text, restarted: e && e.restarted, message: e && e.message }));
  }
};

const t0 = performance.now();
const engine = await createEngine(createCactus, fs.readFileSync(path.join(VENDOR, 'cactus.wasm')));
await engine.load('needle3', new Uint8Array(fs.readFileSync(path.join(process.env.WASBAS_AI_MODELS, 'needle3.cact'))));
const hasWhistle = fs.existsSync(path.join(process.env.WASBAS_AI_MODELS, 'whistle.cact'));
const hasMirage = fs.existsSync(path.join(process.env.WASBAS_AI_MODELS, 'mirage.cact'));
const hasClip = fs.existsSync(path.join(process.env.WASBAS_AI_MODELS, 'en5.wav'));
if (hasWhistle) await engine.load('whistle', new Uint8Array(fs.readFileSync(path.join(process.env.WASBAS_AI_MODELS, 'whistle.cact'))));
else console.log('wasbas-ai: skip speech check: whistle.cact missing');
if (hasMirage) await engine.load('mirage', new Uint8Array(fs.readFileSync(path.join(process.env.WASBAS_AI_MODELS, 'mirage.cact'))));
else console.log('wasbas-ai: skip vision checks: mirage.cact missing');
if (hasWhistle && !hasClip) console.log('wasbas-ai: skip speech check: en5.wav missing');
console.log(`engine ready (${Math.round(performance.now() - t0)} ms)`);

const q1 = reference.q1;
const runQ1 = async () => engine.complete(q1.system, q1.tools, q1.text);

await check('Q1 canonical output equals the probe', async () => {
  const out = await runQ1();
  return { ok: out === q1.canonical && out === canonical(out), detail: out === q1.canonical ? '' : out.slice(0, 200) };
});

await check('anchors: six vectors, cosine >= 0.99999', async () => {
  const vecs = [];
  for (const a of ANCHORS) vecs.push(await engine.embed(a));
  if (WRITE) {
    reference.anchors = ANCHORS.map((text, i) => ({ text, dim: vecs[i].length, b64: toB64(vecs[i]) }));
    fs.writeFileSync(REFERENCE, JSON.stringify(reference, null, 2) + '\n');
    return { ok: true, detail: 'stored ' + vecs.length + ' vectors (dim ' + vecs[0].length + ')' };
  }
  if (!Array.isArray(reference.anchors) || reference.anchors.length !== ANCHORS.length) {
    return { ok: false, detail: 'no stored vectors: run with --write once' };
  }
  let min = 1;
  for (let i = 0; i < ANCHORS.length; i++) {
    const ref = reference.anchors[i];
    if (ref.text !== ANCHORS[i]) return { ok: false, detail: 'anchor text ' + i + ' differs' };
    const stored = fromB64(ref.b64);
    if (stored.length !== vecs[i].length) return { ok: false, detail: 'dimension differs at ' + i };
    min = Math.min(min, cosine(vecs[i], stored));
  }
  return { ok: min >= 0.99999, detail: 'min cosine ' + min.toFixed(8) };
});

await check('trigger: "\u00d6ffne die T\u00fcr" calls Open', async () => {
  const out = await engine.complete('', OPEN_TOOLS, '\u00d6ffne die T\u00fcr');
  return { ok: calls(out).includes('Open'), detail: calls(out).join(',') };
});

await check('lantern: "pick up the rusty lantern" calls take', async () => {
  const out = await engine.complete('', PLUS_TOOLS, 'pick up the rusty lantern');
  return { ok: calls(out)[0] === 'take', detail: calls(out).join(',') };
});

await check('restart: invalid trigger restarts the engine, Q1 is canonical again', async () => {
  let err = null;
  try { await engine.complete('', BAD_TOOLS, 'hello'); } catch (e) { err = e; }
  if (!err || err.restarted !== true) return { ok: false, detail: 'no restart: ' + JSON.stringify(err && { restarted: err.restarted, text: err.text }) };
  const out = await runQ1();
  return { ok: out === q1.canonical };
});

if (hasWhistle && hasClip) {
  await check('speech: en5 canonical equals the probe', async () => {
    const out = await engine.transcribe(wavToF32(path.join(process.env.WASBAS_AI_MODELS, 'en5.wav')), null, null);
    return { ok: out === reference.en5.canonical && out === canonical(out), detail: out === reference.en5.canonical ? '' : firstDiff(out, reference.en5.canonical) };
  });
}
if (hasMirage) {
  const img = synthImage();
  await check('vision: synthetic picture canonical equals the probe', async () => {
    const out = await engine.describe(img.rgb, img.w, img.h, reference.synth.options, null);
    return { ok: out === reference.synth.canonical && out === canonical(out), detail: out === reference.synth.canonical ? '' : firstDiff(out, reference.synth.canonical) };
  });
  // Informational (J15): is {"sections":["scene"]} accepted? Printed, never failing, not counted.
  try {
    const out = await engine.describe(img.rgb, img.w, img.h, '{"sections":["scene"]}', null);
    console.log('info sections ["scene"]: accepted ' + out.slice(0, 300));
  } catch (e) {
    console.log('info sections ["scene"]: rejected ' + JSON.stringify({ text: e && e.text, restarted: e && e.restarted, message: e && e.message }));
  }
}
if (hasWhistle || hasMirage) {
  await check('Q1 is still canonical after the speech and vision calls', async () => {
    const out = await runQ1();
    return { ok: out === q1.canonical, detail: out === q1.canonical ? '' : firstDiff(out, q1.canonical) };
  });
}

engine.close();
console.log(failed ? `wasbas-ai: ${failed} check(s) FAILED` : `wasbas-ai: all ${ran} checks passed`);
process.exit(failed ? 1 : 0);
