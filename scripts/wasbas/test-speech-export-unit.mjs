// Unit tests of the speech exports (speech P3): wasbas-export.js runtime() and application() with and without
// wb_tts, and wasbas-speech.js collect(), budget() and the source of an exported page. The real engine files and the
// notice under ui/js/vendor/wasbas are read from disk; tiny stand-ins (a 96-byte model, two voices) take the place
// of the Phonon files. fetch is a fake; nothing touches a network.
// Run: node scripts/wasbas/test-speech-export-unit.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const UI = path.join(ROOT, 'ui');
globalThis.window = globalThis;
if (typeof Uint8Array.prototype.toBase64 !== 'function') {
  // toBase64 of wasbas-models.js falls back to FileReader, which Node lacks.
  globalThis.FileReader = class {
    readAsDataURL(blob) {
      blob.arrayBuffer().then(buf => {
        this.result = 'data:application/octet-stream;base64,' + Buffer.from(buf).toString('base64');
        this.onload();
      }, err => {
        this.error = err;
        this.onerror();
      });
    }
  };
}
for (const file of ['wasbas-models.js', 'wasbas-speech.js', 'wasbas-export.js']) {
  const filename = path.join(UI, 'js', 'desktop', 'apps', 'wasbas', file);
  vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
}
const IDE = globalThis.WasBasIDE;
IDE.supportsSIMD = () => true; // wasbas-run.js is not loaded here
const S = IDE.speechExport;
const { runtime, application } = IDE.exportUtil;

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fill = (size, seed) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + seed) & 255);
const MODEL = {
  'model.q8.gguf': fill(96, 1),
  'tokenizer.json': new TextEncoder().encode('{"t":1}'),
  'config.json': new TextEncoder().encode('{"c":2}'),
};
const VOICES = { zoey: fill(40, 3), max: fill(41, 4) };
const info = {
  ready: true,
  files: Object.fromEntries(Object.entries(MODEL).map(([name, b]) => [name, { size: b.length, sha256: sha(b) }])),
  voices: [
    { id: 'zoey', name: 'Zoey', language: 'en', size: 40, sha256: sha(VOICES.zoey), bundled: true },
    { id: 'max', name: 'Max', language: 'de', size: 41, sha256: sha(VOICES.max), bundled: false },
  ],
};
const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; " +
  "frame-src about:; connect-src data: blob:; media-src data: blob:; img-src data: blob:; base-uri 'none'; form-action 'none'";
const PLAIN = ['wb_console.print'];
const TTS = ['wb_console.print', 'wb_tts.sound'];
const SCALAR = { wasm_b64: 'AGFzbQEAAAA=', imports: TTS };
const signal = new AbortController().signal;
const t = (key, vars = {}) => key + (Object.keys(vars).length ? JSON.stringify(vars) : '');
const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const readUI = rel => readFileSync(path.join(UI, ...rel.split('/')), 'utf8');

const fetched = [];
globalThis.fetch = async url => {
  fetched.push(url);
  const u = new URL(url, 'http://aurago.test');
  if (u.pathname === '/api/wasbas/speech/file') {
    const bytes = u.searchParams.has('name') ? MODEL[u.searchParams.get('name')] : VOICES[u.searchParams.get('voice')];
    return bytes ? new Response(bytes.slice()) : new Response('', { status: 404 });
  }
  try {
    return new Response(readFileSync(path.join(UI, ...u.pathname.split('/').filter(Boolean))));
  } catch {
    return new Response('', { status: 404 });
  }
};

const payloadOf = html => JSON.parse(html.split('<script type="application/json" id="package">')[1].split('</script>')[0]);
const cspOf = html => html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
const elementsOf = html => [...html.matchAll(/<script type="application\/octet-stream" id="([^"]+)">([^<]*)<\/script>/g)]
  .map(m => [m[1], m[2]]);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('an export without wb_tts fetches, builds and embeds nothing new', async () => {
  for (const native of [false, true]) {
    fetched.length = 0;
    const r = await runtime(PLAIN, signal, native, t);
    assert.deepEqual([...fetched].sort(), [
      '/css/wasbas-runner.css', '/css/wasbas-standalone.css',
      ...['core', 'console', 'gfx2d', 'gfx-webgl', 'input', 'audio', 'qb-screen', 'storage', 'screen-view', 'runner']
        .map(n => '/js/wasbas/runtime/' + n + '.js'),
      '/js/desktop/apps/wasbas/wasbas-devices.js', '/js/desktop/apps/wasbas/wasbas-run.js', '/js/wasbas/standalone.js',
    ].sort());
    assert.equal(r.speech, null);
    assert.equal(r.ai, false);
    assert.equal(r.licenses, '');
    assert.ok(r.doc.includes('content="' + POLICY + '"'));
    assert.ok(!r.doc.includes('worker-src') && !r.doc.includes('ttsWorkerSource'));
    const data = { scalar: { wasm_b64: 'AGFzbQEAAAA=', imports: PLAIN }, simd: null, assets: {}, ...(native ? { native: true } : {}) };
    const html = await application('App', 'en', data, r, t, esc).text();
    assert.equal(cspOf(html), POLICY);
    assert.equal(elementsOf(html).length, 0);
    assert.ok(!html.includes('wb-speech-') && !html.includes('speechExport.boot') && !html.includes('wasbas.speech.'));
    assert.ok(html.includes('<script>' + readUI('js/wasbas/standalone.js') + '\n</script>'), 'player text unchanged');
    assert.deepEqual(Object.keys(payloadOf(html)).sort(),
      ['assets', 'document', 'labels', 'licenses', 'scalar', 'simd', 'storage', 'transport', ...(native ? ['native'] : [])].sort());
  }
});

test('with wb_tts the runtime carries the worker, the page side, both engines and the notice', async () => {
  fetched.length = 0;
  const r = await runtime(TTS, signal, false, t);
  for (const url of ['/js/wasbas/runtime/tts.js', '/js/wasbas/runtime/tts-worker.js', '/js/desktop/apps/wasbas/wasbas-speech.js',
    '/js/desktop/apps/wasbas/wasbas-models.js', '/js/vendor/wasbas/wasbas-speech.wasm',
    '/js/vendor/wasbas/wasbas-speech-relaxed.wasm', '/js/vendor/wasbas/wasbas-speech-LICENSES.txt']) {
    assert.ok(fetched.includes(url), url);
  }
  assert.ok(r.doc.includes('worker-src blob:') && r.doc.includes('WasBasRuntime.ttsWorkerSource = '));
  assert.equal(r.ai, true);
  assert.ok(r.licenses.includes('## Phonon model and voices'));
  for (const name of ['wasbas-speech.wasm', 'wasbas-speech-relaxed.wasm']) {
    const disk = readFileSync(path.join(UI, 'js', 'vendor', 'wasbas', name));
    assert.equal(r.speech.elements['wb-speech-' + name], disk.toString('base64'));
  }
});

test('a single HTML export embeds every file and its page source hands them to the runner', async () => {
  const r = await runtime(TTS, signal, false, t);
  const speech = await S.collect(info, ['zoey', 'max'], { backend: false, signal, t });
  assert.deepEqual(speech.payload, {
    mode: 'embed',
    files: ['model.q8.gguf', 'tokenizer.json', 'config.json'].map(name => ({ name, ...info.files[name] })),
    voices: info.voices.map(({ id, name, language, size, sha256 }) => ({ id, name, language, size, sha256 })),
  });
  Object.assign(r.speech.elements, speech.elements);
  const html = await application('App', 'en', { scalar: SCALAR, simd: null, assets: {}, speech: speech.payload }, r, t, esc).text();
  assert.ok(cspOf(html).includes('worker-src blob:'));
  const payload = payloadOf(html);
  assert.deepEqual(payload.speech, speech.payload);
  assert.ok(payload.licenses.includes('## Phonon model and voices'));
  assert.ok(html.includes('WasBasIDE.speechExport.boot(document, '));
  assert.ok(html.includes('(ai || !!data.speech || window.WasBasIDE.createLLM)'));
  const els = new Map(elementsOf(html));
  assert.deepEqual([...els.keys()], ['wb-speech-wasbas-speech.wasm', 'wb-speech-wasbas-speech-relaxed.wasm',
    'wb-speech-voice-zoey', 'wb-speech-voice-max', 'wb-speech-model.q8.gguf', 'wb-speech-tokenizer.json', 'wb-speech-config.json']);
  // The page side reads each element once, empties it, and posts voices, engine and model.
  const nodes = Object.fromEntries([...els].map(([id, text]) => [id, { textContent: text }]));
  const page = { getElementById: id => nodes[id] || null };
  const posts = [];
  const source = IDE.createSpeechSource({ payload: payload.speech, page });
  await source.start('r1', msg => posts.push(msg));
  assert.deepEqual(posts.filter(m => m.type !== 'wb:tts-progress').map(m => m.type), ['wb:tts-voices', 'wb:tts-engine', 'wb:tts-model']);
  const voices = posts.find(m => m.type === 'wb:tts-voices');
  assert.deepEqual(voices.voices, [{ name: 'Zoey', language: 'en' }, { name: 'Max', language: 'de' }]);
  assert.deepEqual(new Uint8Array(voices.files[0]), VOICES.zoey);
  assert.deepEqual(new Uint8Array(posts.find(m => m.type === 'wb:tts-model').weights), MODEL['model.q8.gguf']);
  const engine = posts.find(m => m.type === 'wb:tts-engine');
  assert.equal(engine.wasm.byteLength, IDE.speechUtil.SPEECH.files[IDE.speechUtil.engineName()].size);
  const used = ['wb-speech-voice-zoey', 'wb-speech-voice-max', 'wb-speech-model.q8.gguf', 'wb-speech-' + IDE.speechUtil.engineName()];
  assert.ok(used.every(id => nodes[id].textContent === ''), 'read elements are emptied');
  // A second run takes copies of the master copy.
  posts.length = 0;
  await source.start('r2', msg => posts.push(msg));
  assert.ok(posts.some(m => m.type === 'wb:tts-model' && !m.error && m.weights.byteLength === 96));
});

test('budgets and backend collect', async () => {
  const data = 74553568 + 277749 + 4674 + 10 * 256136;
  assert.equal(S.budget('native', [], true, 0, data).blocked, false);
  assert.equal(S.budget('native', ['needle3'], true, 0, data).blocked, true);
  assert.equal(S.budget('html', ['needle3'], true, 0, data).max, 0);
  assert.equal(S.budget('backend', [], true, 0, data).blocked, false);
  fetched.length = 0;
  const speech = await S.collect(info, ['max'], { backend: true, signal, t });
  assert.equal(speech.payload.mode, 'host');
  assert.deepEqual(speech.payload.voices.map(v => v.id), ['max']);
  assert.deepEqual(speech.elements, {});
  assert.equal(fetched.length, 0);
});

test('collect refuses a file whose bytes differ from the pin', async () => {
  const bad = structuredClone(info);
  bad.voices[0].sha256 = sha(fill(40, 9));
  await assert.rejects(S.collect(bad, ['zoey'], { backend: false, signal, t }));
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    console.log('FAIL ' + name);
    console.log(err && err.stack || err);
  }
}
if (failed) {
  console.log(failed + ' speech export unit test(s) failed');
  process.exit(1);
}
console.log('speech export unit tests passed (' + tests.length + ')');
