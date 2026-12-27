// Profile offline gallery programs with the browser runner and its real Flip scheduler.
// Use separate runs for CPU sampling and timing. Run from the repository root.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { findChrome } from '../wasbas-manual/chrome.mjs';
import { REPO_ROOT, RUNTIME_DIR, RUNTIME_FILES, VENDOR_DIR } from './node-host.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.AURAGO_PLAYWRIGHT || '../../browser_automation_sidecar/node_modules/playwright-core');
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  baseline: { type: 'string' }, sample: { type: 'boolean' }, all: { type: 'boolean' },
  'baseline-runtime': { type: 'string' },
  'pulse-banks': { type: 'string' },
  frames: { type: 'string', default: '120' }, warmup: { type: 'string', default: '30' },
  runs: { type: 'string', default: '1' },
} });
const frames = Number(values.frames), warmup = Number(values.warmup), runs = Number(values.runs);
if (![frames, warmup, runs].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error('positive counts required');
const previousRuntime = values['baseline-runtime'] && path.resolve(values['baseline-runtime']);
if (previousRuntime && !values.baseline) throw new Error('--baseline-runtime requires --baseline');
const banks = values['pulse-banks'];
if (banks && (!['1', '8'].includes(banks) || warmup < 5)) throw new Error('use 1 or 8 banks with at least five warmup frames');
const gallery = path.join(REPO_ROOT, 'internal/wasbas/examples');
// Some demos present from a secondary module. Include QB vertical retrace waits.
function presents(id) {
  const dir = path.join(gallery, id);
  return existsSync(path.join(dir, 'main.bas')) && readdirSync(dir).some(f =>
    f.endsWith('.bas') && /^\s*(?:Flip\b|Wait\s+&H3DA\b)/im.test(readFileSync(path.join(dir, f), 'utf8')));
}
if (values.all && positionals.length) throw new Error('choose --all or explicit demo IDs');
const ids = values.all ? readdirSync(gallery).filter(presents).sort() : positionals.length ? positionals :
  ['qb-plasma', 'qb-julia', 'qb-inferno', 'qb-tunnel', 'voxelflight', 'pulse', 'aether'];
if (!ids.length) throw new Error('no graphical demos found');
for (const id of ids) {
  if (!/^[a-z0-9-]+$/.test(id) || !existsSync(path.join(gallery, id, 'main.bas'))) throw new Error('unknown demo ' + id);
}

// Runs inside an isolated Chrome page. Wrap the two Wasm entry points to
// include synchronous imports and exclude the runner's waits between slices.
async function play({ wasm, assets, warmup, frames, pulse, banks }) {
  const R = globalThis.WasBasRuntime;
  const screen = document.body.appendChild(document.createElement('div'));
  screen.id = screen.className = 'wb-screen';
  const canvas = () => document.body.appendChild(document.createElement('canvas'));
  const gfx = R.createGfxDevice(canvas(), 'auto'), qb = canvas();
  gfx.canvas.className = 'wb-canvas';
  qb.className = 'wb-qb';
  const gl = gfx.kind === 'webgl2' && gfx.device.context();
  const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gfx.kind;
  const toBuffer = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
  const now = () => performance.now();
  const channel = new MessageChannel();
  let tick, host, work = 0, last = null, resolve, reject;
  channel.port1.onmessage = () => { const fn = tick; tick = null; fn?.(); };
  const done = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  const samples = [], requested = new Set();
  let canRead = !globalThis.endSampling;
  let load = '', firstQbHash = '';
  if (pulse) {
    const text = gfx.device.text;
    gfx.device.text = function (x, y, label, ...args) {
      if (label.endsWith(' STRANDS')) load = label;
      return text.call(this, x, y, label, ...args);
    };
  }
  const create = R.createHost;
  R.createHost = options => {
    host = create(options);
    const flip = host.performers.flip;
    host.performers.flip = at => {
      flip(at);
      if (host.gfx.frames === 1 && host.qbScreen?.w) firstQbHash = host.qbScreen.hash;
      if (pulse && banks && (host.gfx.frames === 1 || banks === '8' && host.gfx.frames === 3)) {
        host.input.keyDown('KeyT');
        host.input.keyUp('KeyT');
      }
      if (host.gfx.frames === warmup) globalThis.beginSampling?.();
      if (host.gfx.frames > warmup && samples.length < frames) samples.push({ interval: at - last, work });
      work = 0;
      last = at;
      if (samples.length === frames && canRead) resolve();
      else if (host.gfx.frames === warmup + frames) {
        // CDP returns after compositing may have discarded the default WebGL
        // buffer. Read the next live presentation, outside both measurements.
        globalThis.endSampling().then(() => { canRead = true; }, reject);
      }
    };
    return host;
  };
  const runId = 'bench';
  const session = R.createRunnerSession({
    gfxDevice: gfx.device, guiCanvas: gfx.canvas, qbDevice: R.createQbDevice(qb), audioDevice: R.createAudioDevice(),
    view: R.createScreenView(screen),
    showCanvas: on => { gfx.canvas.hidden = !on; screen.hidden = on || !qb.hidden; },
    showQb: on => { qb.hidden = !on; screen.hidden = on || !gfx.canvas.hidden; },
    now, localSeconds: () => (Date.now() % 86400000) / 1000,
    frame(fn) { const i = requestAnimationFrame(fn); return () => cancelAnimationFrame(i); },
    wait(ms, fn) { const i = setTimeout(fn, ms); return () => clearTimeout(i); },
    tick(fn) { tick = fn; channel.port2.postMessage(0); return () => { tick = null; }; },
    post(msg) {
      if (msg.type === 'wb:exit') reject(new Error('early exit ' + JSON.stringify(msg)));
      // Answer the runner's permission handshake without opening local devices.
      if (msg.type === 'wb:device-request') {
        queueMicrotask(() => session.handle({ type: 'wb:device', runId, kind: msg.kind, state: 'unavailable' }));
        return;
      }
      if (msg.type !== 'wb:asset-request') return;
      requested.add(msg.path);
      if (!Object.hasOwn(assets, msg.path)) return reject(new Error('missing asset ' + msg.path));
      queueMicrotask(() => session.handle({ type: 'wb:asset', runId, reqId: msg.reqId,
        ok: true, error: null, bytes: toBuffer(assets[msg.path]) }));
    },
    async instantiate(bytes, imports) {
      const result = await WebAssembly.instantiate(bytes, imports);
      const exports = { ...(result.instance || result).exports };
      for (const key of ['wb_main', 'wb_resume']) {
        const run = exports[key];
        exports[key] = () => {
          const start = now();
          try { return run(); } finally { work += now() - start; }
        };
      }
      return { exports };
    },
  });
  const timer = setTimeout(() => reject(new Error('timeout after ' + samples.length + ' frames')), 90000);
  try {
    session.handle({ type: 'wb:run', runId, wasm: toBuffer(wasm), profile: 'release' }).catch(reject);
    await done;
    // Force readback only after the last interval. A timed HUD can change even on identical builds.
    const src = host.qbScreen?.w ? qb : gfx.canvas;
    const copy = document.createElement('canvas');
    copy.width = src.width;
    copy.height = src.height;
    const ctx = copy.getContext('2d');
    ctx.drawImage(src, 0, 0);
    const pixels = new Uint32Array(ctx.getImageData(0, 0, src.width, src.height).data.buffer);
    if (!pixels.some(x => x !== pixels[0])) throw new Error('blank frame');
    if (gl && gl.isContextLost()) throw new Error('WebGL context lost');
    if (pulse && banks && !load.includes('FIXED ' + banks + 'x')) throw new Error('unexpected PULSE load ' + load);
    return { renderer, device: src === qb ? 'QB' : gfx.kind, size: [src.width, src.height],
      fpsLimit: host.gfx.fps, assets: [...requested], load, firstQbHash, samples };
  } finally {
    clearTimeout(timer);
    session.handle({ type: 'wb:stop', runId });
    channel.port1.close();
    channel.port2.close();
  }
}

function hotspots(profile, map) {
  const names = new Map(map.funcs.map(f => [f.index, f.name]));
  const counts = new Map();
  for (const { callFrame: frame, hitCount } of profile.nodes) {
    if (!hitCount || frame.functionName === '(idle)') continue;
    const index = /^wasm-function\[(\d+)\]$/.exec(frame.functionName);
    const name = (index && names.get(Number(index[1]))) || frame.functionName || '(anonymous)';
    counts.set(name, (counts.get(name) || 0) + hitCount);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12);
}

async function measure(browser, { bytes, map, label }, assets, id) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    for (const file of ['wasbas-runner.css', 'wasbas-forms.css']) await page.addStyleTag({ path: path.join(REPO_ROOT, 'ui/css', file) });
    const runtime = label === 'baseline' && previousRuntime || RUNTIME_DIR;
    for (const file of [...RUNTIME_FILES, 'screen-view.js', 'runner.js']) await page.addScriptTag({ path: path.join(runtime, file) });
    const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes)).map(r => r.module);
    if (imports.includes('wb_par')) {
      // Supply the same offline worker scripts as an exported player.
      const files = ['core.js', ...(imports.includes('wb_data') ? ['data.js'] : []), 'par.js'];
      await page.evaluate(src => { WasBasRuntime.workerSources = src; }, files.map(f => readFileSync(path.join(runtime, f), 'utf8')));
    }
    const list = await page.evaluate(modules => WasBasRuntime.scriptsFor(modules, true), imports);
    for (const { dir, file } of list) {
      if (!/^[a-z0-9][a-z0-9.-]*\.js$/.test(file)) throw new Error('unexpected script ' + file);
      await page.addScriptTag({ path: path.join(dir === 'vendor' ? VENDOR_DIR : runtime, file) });
      await page.evaluate(k => WasBasRuntime.loadedScripts.add(k), dir + '/' + file);
    }
    const cdp = values.sample && await page.context().newCDPSession(page);
    let started, hot;
    if (cdp) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
      await page.exposeFunction('beginSampling', () => { started = cdp.send('Profiler.start'); });
      await page.exposeFunction('endSampling', async () => {
        await started;
        hot = hotspots((await cdp.send('Profiler.stop')).profile, map);
      });
    }
    const result = await page.evaluate(play, { wasm: bytes.toString('base64'), assets, warmup, frames, pulse: id === 'pulse', banks });
    if (cdp) result.hot = hot;
    if (errors.length) throw new Error(errors.join('\n'));
    const percentile = (key, p) => result.samples.map(r => r[key]).sort((a, b) => a - b)[Math.ceil(frames * p) - 1];
    result.fps = frames * 1000 / result.samples.reduce((sum, s) => sum + s.interval, 0);
    result.workMs = percentile('work', .5);
    result.p95Ms = percentile('interval', .95);
    return result;
  } finally {
    await page.close();
  }
}

const tmp = mkdtempSync(path.join(tmpdir(), 'wb-gallery-'));
const cli = path.join(tmp, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
function build(dir, exe, label) {
  const out = path.join(tmp, 'demo.wasm'), map = path.join(tmp, 'demo.map');
  execFileSync(exe, ['build', '--profile', 'release', '--map', map, '-o', out, dir], { cwd: REPO_ROOT });
  return { bytes: readFileSync(out), map: JSON.parse(readFileSync(map)), label };
}

let browser;
try {
  execFileSync('go', ['build', '-o', cli, './cmd/wasbas-dev'], { cwd: REPO_ROOT });
  browser = await chromium.launch({ executablePath: findChrome(), headless: true, chromiumSandbox: true });
  const empty = await browser.newPage();
  const idleFps = await empty.evaluate(async () => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const start = await frame();
    for (let i = 0; i < 29; i++) await frame();
    return 30000 / (await frame() - start);
  });
  await empty.close();
  console.error('Empty page', idleFps.toFixed(1), 'fps');
  const results = [], failures = [];
  async function benchmark(id) {
    const dir = path.join(gallery, id), folder = path.join(dir, 'assets'), assets = {};
    if (existsSync(folder)) {
      for (const file of readdirSync(folder)) assets['assets/' + file] = readFileSync(path.join(folder, file)).toString('base64');
    }
    const variants = [build(dir, cli, 'current')];
    if (values.baseline) {
      const previous = build(dir, path.resolve(values.baseline), 'baseline');
      if (!previousRuntime && previous.bytes.equals(variants[0].bytes)) variants[0].label = 'identical';
      else variants.unshift(previous);
    }
    for (let i = 0; i < runs; i++) {
      for (const v of i % 2 ? variants.toReversed() : variants) {
        const r = await measure(browser, v, assets, id);
        results.push({ id, run: i + 1, label: v.label, bytes: v.bytes.length, ...r });
        console.error(id, i + 1, v.label, r.device, r.fps.toFixed(1), 'fps, p95', r.p95Ms.toFixed(2),
          'ms, work', r.workMs.toFixed(2), 'ms', r.hot ? JSON.stringify(r.hot) : '');
      }
    }
  }
  for (const id of ids) {
    try { await benchmark(id); }
    catch (e) {
      console.error(id, e.message);
      failures.push(id);
      process.exitCode = 1;
    }
  }
  console.log(JSON.stringify({ chrome: browser.version(), idleFps, frames, warmup, runs, results, failures }));
} finally {
  await browser?.close();
  rmSync(tmp, { recursive: true, force: true });
}
