// WasBas Node harness (Part 0 §10): WasmGC check, runtime unit tests, CLI build, number
// cross-check against Go numfmt, every conformance case for every build profile (with
// chaos seeds for IDE-Run), and the JS line budget. No V8 flags.
// Run: npm run test:wasbas
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProbes, runProbes } from './wasbas/feature-probe.mjs';
import { loadRuntime, runModule, RUNTIME_DIR, RUNTIME_FILES } from './wasbas/node-host.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The gc_struct probe of feature-probes.json: struct.new and struct.get.
const GC_PROBE = '0061736d010000000109025f017f006000017f030201010a0d010b004107fb0000fb0200000b';
const LINE_BUDGET = 1100;
const CHAOS_SEEDS = [1, 2, 3];
const MAX_REPORTED_MISMATCHES = 20;
const BUDGET_FILES = [
  ...RUNTIME_FILES.map((name) => path.join(RUNTIME_DIR, name)),
  path.join(ROOT, 'scripts', 'test-wasbas.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'node-host.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-runtime-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-gl-canvas.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-qb-screen.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-media-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-devices-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-ai-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-gguf.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-tts-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-models-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-models-export-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-speech-export-unit.mjs'),
  path.join(RUNTIME_DIR, 'ai.js'),
  path.join(RUNTIME_DIR, 'ai-worker.js'),
  path.join(RUNTIME_DIR, 'mic.js'),
  path.join(RUNTIME_DIR, 'cam.js'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-editor-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-designer-adapters.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'feature-probe.mjs'),
  path.join(RUNTIME_DIR, 'screen-view.js'),
  path.join(RUNTIME_DIR, 'runner.js'),
  path.join(RUNTIME_DIR, 'gfx3d-scene.js'),
  path.join(RUNTIME_DIR, 'gfx3d.js'),
  path.join(RUNTIME_DIR, 'physics.js'),
  path.join(RUNTIME_DIR, 'gfx3d-render.js'),
  path.join(RUNTIME_DIR, 'gfx3d-assets.js'),
  path.join(RUNTIME_DIR, 'gfx3d-fx.js'),
  path.join(RUNTIME_DIR, 'effects.js'),
  path.join(RUNTIME_DIR, 'distortions.js'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-effects-browser.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-g3d-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-physics.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-studio.mjs'),
  ...['physics', 'physics2d', 'physics-tools', 'synth', 'synth-dsp', 'midi', 'mod', 'bfxr', 'speech', 'par', 'tts'].map(name => path.join(RUNTIME_DIR, name + '.js')),
];

function hexBytes(hex) {
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

function runTool(cmd, args, options) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, ...options });
  if (r.error) throw new Error(`${cmd}: ${r.error.message}`);
  return r;
}

function probeNames(results, ok) {
  return results.filter((r) => r.ok === ok).map((r) => r.name).join(', ') || '-';
}

// crossCheck compares every corpus entry with the JS formatter and parser, bit for bit.
function crossCheck(R, corpus, failures) {
  const f64 = new Float64Array(1);
  const u64 = new BigUint64Array(f64.buffer);
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  const bad = [];
  for (const [hex, text] of corpus.f64) {
    u64[0] = BigInt('0x' + hex);
    const got = R.formatDouble(f64[0]);
    if (got !== text) bad.push(`f64 ${hex}: Go ${JSON.stringify(text)}, JS ${JSON.stringify(got)}`);
  }
  for (const [hex, text] of corpus.f32) {
    u32[0] = parseInt(hex, 16);
    const got = R.formatSingle(f32[0]);
    if (got !== text) bad.push(`f32 ${hex}: Go ${JSON.stringify(text)}, JS ${JSON.stringify(got)}`);
  }
  for (const [input, hex] of corpus.val) {
    f64[0] = R.parseVal(input);
    const got = u64[0].toString(16).padStart(16, '0');
    if (got !== hex) bad.push(`val ${JSON.stringify(input)}: Go ${hex}, JS ${got}`);
  }
  const total = corpus.f64.length + corpus.f32.length + corpus.val.length;
  if (corpus.f64.length < 10000 || corpus.f32.length < 8000 || corpus.val.length < 2000) {
    failures.push(`number corpus too small: ${corpus.f64.length} f64, ${corpus.f32.length} f32, ${corpus.val.length} val`);
  }
  if (bad.length > 0) {
    failures.push(`number cross-check: ${bad.length} of ${total} values differ:\n  ` + bad.slice(0, MAX_REPORTED_MISMATCHES).join('\n  '));
  }
  return total;
}

function lineDiff(want, got) {
  const a = want.split('\n');
  const b = got.split('\n');
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length) && out.length < 12; i++) {
    if (a[i] !== b[i]) {
      const w = a[i] === undefined ? '(missing)' : JSON.stringify(a[i]);
      const g = b[i] === undefined ? '(missing)' : JSON.stringify(b[i]);
      out.push(`    line ${i + 1}: want ${w}, got ${g}`);
    }
  }
  return out.join('\n');
}

function errorText(e) {
  return e ? `${e.number}@${e.line}` : 'none';
}

// compareRun checks one run against the case expectations and the interpreter reference.
function compareRun(c, r) {
  const problems = [];
  if (r.detail) problems.push(`${r.stop}: ${r.detail}`);
  const e = c.expect;
  if (r.stop !== e.stop) problems.push(`stop: want ${e.stop}, got ${r.stop}`);
  if (r.exitCode !== e.exit_code) problems.push(`exit code: want ${e.exit_code}, got ${r.exitCode}`);
  if (r.stdout !== e.stdout) problems.push('stdout differs from .out:\n' + lineDiff(e.stdout, r.stdout));
  if (errorText(e.error) !== errorText(r.error)) problems.push(`error: want ${errorText(e.error)}, got ${errorText(r.error)}`);
  if (e.screen !== null && e.screen !== undefined && r.screen !== e.screen) {
    problems.push('screen differs from .screen:\n' + lineDiff(e.screen, r.screen));
  }
  if (typeof e.pix === 'string' && r.pix !== e.pix) problems.push(`pix: want ${e.pix}, got ${r.pix || '""'}`);
  const i = c.interp;
  if (i) {
    if (r.stdout !== i.stdout) problems.push('stdout differs from interp:\n' + lineDiff(i.stdout, r.stdout));
    if (errorText(i.error) !== errorText(r.error)) problems.push(`error: interp ${errorText(i.error)}, wasm ${errorText(r.error)}`);
    if (r.exitCode !== i.exit_code) problems.push(`exit code: interp ${i.exit_code}, wasm ${r.exitCode}`);
    if (r.pix !== (i.pix ?? '')) problems.push(`pix: interp ${i.pix || '""'}, wasm ${r.pix || '""'}`);
  }
  return problems;
}

async function runSuite(suiteDir, failures) {
  const manifest = JSON.parse(readFileSync(path.join(suiteDir, 'manifest.json'), 'utf8'));
  let runs = 0;
  for (const c of manifest.cases) {
    const builds = Object.entries(c.builds);
    if (builds.length === 0) failures.push(`${c.name}: no builds`);
    for (const [profile, b] of builds) {
      const label = `${c.name} (${profile})`;
      const bytes = readFileSync(path.join(suiteDir, b.wasm));
      const debugMap = JSON.parse(readFileSync(path.join(suiteDir, b.map), 'utf8'));
      if (!WebAssembly.validate(bytes)) {
        failures.push(`${label}: WebAssembly.validate rejected the module`);
        continue;
      }
      const module = await WebAssembly.compile(bytes);
      const base = { stdin: c.stdin, keys: c.keys, fuel: manifest.fuel, debugMap };
      if (c.ai) base.aiScript = JSON.parse(c.ai);
      if (c.assets) {
        base.assets = Object.fromEntries(Object.entries(c.assets).map(([p, b64]) => [p, new Uint8Array(Buffer.from(b64, 'base64'))]));
      }
      if (c.endless) {
        const r = await runModule(module, { ...base, stopAfterYields: 3 });
        runs++;
        if (r.stop !== 'stopped' || r.yields < 3) {
          failures.push(`${label}: endless run ended with ${r.stop} after ${r.yields} yields${r.detail ? ': ' + r.detail : ''}`);
        }
        continue;
      }
      const seeds = profile === 'ide' ? [null, ...CHAOS_SEEDS] : [null];
      for (const seed of seeds) {
        const r = await runModule(module, { ...base, chaosSeed: seed });
        runs++;
        const problems = compareRun(c, r);
        if (problems.length > 0) {
          failures.push(`${label}${seed === null ? '' : ' chaos ' + seed}:\n  ${problems.join('\n  ')}`);
        }
      }
    }
  }
  return { cases: manifest.cases.length, runs };
}

const DEMO_DIR = path.join(ROOT, 'internal', 'wasbas', 'examples');
const DEMO_PROFILES = ['debug', 'ide', 'release'];

// readGoldenText reads a golden file with CRLF normalized to LF (Windows checkouts).
function readGoldenText(file) {
  return readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

// sameJSON compares two parsed JSON values: numbers and strings with ===, arrays
// element by element, objects by their key sets and values (Part 0 section 7.8).
function sameJSON(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameJSON(v, b[i]));
  }
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return sameJSON(ka, kb) && ka.every((k) => sameJSON(a[k], b[k]));
  }
  return a === b;
}

// logDiff names the first differences between two command logs.
function logDiff(want, got) {
  const out = [];
  if (want.frames !== got.frames) out.push(`    frames: want ${want.frames}, got ${got.frames}`);
  const wc = want.counts || {};
  const gc = got.counts || {};
  for (const name of [...new Set([...Object.keys(wc), ...Object.keys(gc)])].sort()) {
    if (wc[name] !== gc[name]) out.push(`    counts[${name}]: want ${wc[name]}, got ${gc[name]}`);
  }
  const wl = want.last || [];
  const gl = got.last || [];
  for (let i = 0; i < Math.max(wl.length, gl.length); i++) {
    if (!sameJSON(wl[i], gl[i])) {
      out.push(`    last[${i}]: want ${JSON.stringify(wl[i])}, got ${JSON.stringify(gl[i])}`);
      break;
    }
  }
  return out.slice(0, 12).join('\n');
}

// runDemos builds every gallery demo for each profile with wasbas-dev and checks
// the wasm run against the Go goldens (Part 0 section 9.4). A demo with frames
// must stop with frame_limit and match expect.log as well.
async function runDemos(exe, tmp, failures) {
  const ids = readdirSync(DEMO_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(DEMO_DIR, d.name, 'main.bas')))
    .map((d) => d.name)
    .sort();
  if (ids.length === 0) failures.push(`no demos in ${path.relative(ROOT, DEMO_DIR)}`);
  let runs = 0;
  for (const id of ids) {
    const dir = path.join(DEMO_DIR, id);
    if (!existsSync(path.join(dir, 'expect.out'))) {
      failures.push(`demo ${id}: expect.out is missing`);
      continue;
    }
    const wantOut = readGoldenText(path.join(dir, 'expect.out'));
    const screenFile = path.join(dir, 'expect.screen');
    const wantScreen = existsSync(screenFile) ? readGoldenText(screenFile) : null;
    const inputFile = path.join(dir, 'expect.json');
    const input = existsSync(inputFile) ? JSON.parse(readFileSync(inputFile, 'utf8')) : {};
    const frames = input.frames > 0 ? input.frames : 0;
    const logFile = path.join(dir, 'expect.log');
    if (frames > 0 && !existsSync(logFile)) {
      failures.push(`demo ${id}: expect.log is missing`);
      continue;
    }
    const wantLog = frames > 0 ? JSON.parse(readFileSync(logFile, 'utf8')) : null;
    const wantStop = frames > 0 ? 'frame_limit' : 'done';
    // A 3D demo's assets/ folder is its headless asset store (P6-15, §10.1).
    const assetDir = path.join(dir, 'assets');
    const assets = existsSync(assetDir)
      ? Object.fromEntries(readdirSync(assetDir).sort().map((name) => [`assets/${name}`, new Uint8Array(readFileSync(path.join(assetDir, name)))]))
      : null;
    for (const profile of DEMO_PROFILES) {
      const label = `demo ${id} (${profile})`;
      const wasmFile = path.join(tmp, `${id}-${profile}.wasm`);
      const mapFile = path.join(tmp, `${id}-${profile}.map.json`);
      const built = runTool(exe, ['build', '--profile', profile, '-o', wasmFile, '--map', mapFile, path.join('internal', 'wasbas', 'examples', id)]);
      if (built.status !== 0) {
        failures.push(`${label}: wasbas-dev build exited ${built.status}:\n${built.stderr}`);
        continue;
      }
      const debugMap = JSON.parse(readFileSync(mapFile, 'utf8'));
      const r = await runModule(readFileSync(wasmFile), {
        stdin: input.stdin || [],
        keys: input.keys || '',
        keyEvents: input.key_events || [],
        maxFrames: frames,
        recordCommands: frames > 0,
        debugMap,
        assets,
      });
      runs++;
      const problems = [];
      if (r.detail) problems.push(`${r.stop}: ${r.detail}`);
      if (r.stop !== wantStop) problems.push(`stop: want ${wantStop}, got ${r.stop}`);
      if (r.exitCode !== 0) problems.push(`exit code: want 0, got ${r.exitCode}`);
      if (r.stdout !== wantOut) problems.push('stdout differs from expect.out:\n' + lineDiff(wantOut, r.stdout));
      if (wantScreen !== null && r.screen !== wantScreen) problems.push('screen differs from expect.screen:\n' + lineDiff(wantScreen, r.screen));
      if (wantLog !== null) {
        const gotLog = { frames: r.frames, counts: r.commands ? r.commands.counts : undefined, last: r.commands ? r.commands.last : undefined };
        if (!sameJSON(wantLog, gotLog)) problems.push('command log differs from expect.log:\n' + logDiff(wantLog, gotLog));
      }
      if (problems.length > 0) failures.push(`${label}:\n  ${problems.join('\n  ')}`);
    }
  }
  return { demos: ids.length, runs };
}

// The physics drop stage (P6 Part 0 §8.1, exit 3; change request D4). DROP_PROGRAM drops DROP_BOXES boxes on a static
// floor in the real Node runtime (three and Rapier) and steps 1/60 s per frame. It runs twice in this process. Both
// runs must settle, the floor must see at least one contact start per box, the fastest impact must reach
// DROP_MIN_IMPACT mm/s (so a world that never moves fails), and stdout and the command logs must be identical.
const DROP_PROGRAM = path.join('scripts', 'wasbas', 'testdata', 'g3d-drop.bas');
const DROP_FRAMES = 600;
const DROP_BOXES = 20;
const DROP_MIN_IMPACT = 2000;

async function runDropStage(exe, tmp, failures) {
  const mixed = path.join(tmp, 'physics-worlds.wasm');
  const program = path.join('scripts', 'wasbas', 'testdata', 'physics-worlds.bas');
  const release = runTool(exe, ['build', '--profile', 'release', '-o', mixed, program]);
  if (release.status !== 0) failures.push('mixed physics: ' + release.stderr);
  else {
    const run = await runModule(readFileSync(mixed), { g3dModel: false, maxFrames: 300 });
    if (run.stop !== 'done' || run.frames !== 270 || run.stdout !== 'independent\n2D settled\n3D settled\nrays\nsprite\nimage and model\nkinematic\ndetached\nfreed\n') {
      failures.push('mixed physics: ' + JSON.stringify([run.stop, run.frames, run.stdout, run.detail, run.error]));
    } else console.log('wasbas: independent 2D and 3D worlds, frame helpers, ray hits and cleanup OK');
  }

  const wasmFile = path.join(tmp, 'g3d-drop.wasm');
  const built = runTool(exe, ['build', '--profile', 'ide', '-o', wasmFile, DROP_PROGRAM]);
  if (built.status !== 0) {
    failures.push(`physics drop: wasbas-dev build exited ${built.status}:\n${built.stderr}`);
    return;
  }
  const module = await WebAssembly.compile(readFileSync(wasmFile));
  const runs = [];
  for (let i = 0; i < 2; i++) runs.push(await runModule(module, { g3dModel: false, recordCommands: true, maxFrames: DROP_FRAMES }));
  const [first, second] = runs;
  const problems = [];
  runs.forEach((r, i) => {
    if (r.stop !== 'done' || r.detail || r.error) problems.push(`run ${i + 1}: stop ${r.stop}, error ${errorText(r.error)}${r.detail ? ': ' + r.detail : ''}`);
  });
  const settled = first.stdout.match(/^settled (\d+)$/m);
  const floorHits = Number((first.stdout.match(/^floor hits (\d+)$/m) || [])[1]);
  const fastest = Number((first.stdout.match(/^fastest (\d+)$/m) || [])[1]);
  if (!settled) problems.push('the boxes never settled:\n' + first.stdout);
  if (!(floorHits >= DROP_BOXES)) problems.push(`floor hits: want at least ${DROP_BOXES}, got ${floorHits}`);
  if (!(fastest >= DROP_MIN_IMPACT)) problems.push(`fastest impact: want at least ${DROP_MIN_IMPACT} mm/s, got ${fastest}`);
  if (second.stdout !== first.stdout) problems.push('stdout differs between the two runs:\n' + lineDiff(first.stdout, second.stdout));
  const log = (r) => ({ frames: r.frames, counts: r.commands.counts, last: r.commands.last });
  if (!sameJSON(log(first), log(second))) problems.push('command log differs between the two runs:\n' + logDiff(log(first), log(second)));
  if (problems.length > 0) {
    failures.push(`physics drop (${DROP_PROGRAM}):\n  ${problems.join('\n  ')}`);
    return;
  }
  console.log(`wasbas: physics drop settled at frame ${settled[1]}, both runs identical`);
}

// Compare the native Wasm engine with the pre-optimization interpreter.
// Check every element, including the scalar tail and untouched endpoints.
async function runOptimizerCases(exe, tmp, failures) {
  const cases = {
    divmod: `Sub Quotients(x As Integer)
${[3, -7, 10, -37, 65535, 1073741825, -2147483647].map(d =>
    ` Print x \\ (${d}), x Mod (${d})`).join('\n')}
End Sub
${['-2147483647 - 1', -2147483647, -2147483646, -1073741825, -65535, -38, -37, -36, -1,
    0, 1, 6, 7, 8, 65535, 1073741825, 2147483646, 2147483647].map(x => 'Quotients ' + x).join('\n')}
`,
    integerStorage: `Dim a(2047), b(2047), c(2047), d(2047), e(2047) As Integer
Dim i As Integer
For i = 0 To 2047
 a(i) = i Mod 256
 b(i) = (i Mod 256) - 128
 c(i) = 65535
 d(i) = -32768
 e(i) = 1
Next
d(255) = 32767
e(2047) = 65536
For i = 0 To 2047 Step 255
 Print a(i), b(i), c(i), d(i), e(i)
Next
Print a(2047), b(2047), c(2047), d(2047), e(2047)
`,
    dynamicBulk: `Sub CopyRange(n As Integer)
 Dim a(n), b(n) As Integer
 Dim i, r As Integer
 For r = 5 To 17
  For i = 3 To n
   a(i) = 42
  Next
 Next
 Print r, i
 For r = 9 To 37
  For i = 2 To n
   b(i) = a(i)
  Next
 Next
 Print r, i
 For i = 0 To n
  Print b(i)
 Next
End Sub
CopyRange -1
CopyRange 0
CopyRange 2
CopyRange 35
`,
    dynamicUpdate: `Sub UpdateValues(n As Integer)
 Dim a(n), b(n), c(n) As Integer
 Dim i, r As Integer
 For i = 0 To n
  a(i) = i - 42
  b(i) = 3 * i
  c(i) = i + 2
 Next
 For r = 5 To 17
  For i = 2 To n
   a(i) = b(i) - (c(i) - a(i) * 3)
  Next
 Next
 Print r, i
 For i = 0 To n
  Print a(i)
 Next
End Sub
${[-1, 0, 1, 2, 8, 16, 17, 18, 33, 99].map(n => 'UpdateValues ' + n).join('\n')}
`,
    square: `Dim a(84) As Single
Dim i, r As Integer
For i = 0 To 84
 a(i) = CSng((i - 42) * 0.035)
Next
For r = 1 To 128
 For i = 1 To 83
  a(i) = a(i) * a(i) - CSng(1.95)
 Next
Next
Print i, r
For i = 1 To 83
 a(i) = a(i) + CSng(0.25)
Next
For i = 1 To 83
 a(i) = a(i) * a(i)
Next
For i = 0 To 84
 Print a(i)
Next
`,
    bulk: `Dim a(8210), b(8210) As Integer
Dim i As Integer
For i = 3 To 8209
 a(i) = 37
Next
For i = 3 To 8209
 b(i) = a(i)
Next
Print b(2), b(3), b(8209), b(8210), i
`,
    adjacent: `Dim a(45) As Integer
Dim i As Integer
For i = 0 To 45
 a(i) = i
Next
For i = 2 To 44
 a(i) = a(i) * 3
Next
For i = 2 To 44
 a(i) = a(i) - 7
Next
For i = 0 To 45
 Print a(i)
Next
`,
    dependent: `Dim a(49) As Integer
Dim r, i As Integer
For r = 1 To 20
 For i = 1 To 49
  a(i) = a(i - 1) + r
 Next
Next
Print a(49)
`,
    signed: `Dim i As Integer
Dim x As Long
For i = -29 To 29
 x = i
 Print i \\ 8, i Mod 8, i * 16, i \\ -1, i \\ 7
 Print x \\ 4, x Mod 4, x * 32, x \\ -1, x \\ 3
Next
`,
    strings: `Dim i As Integer
For i = 1 To 35
 Print InStr(i, "Ä🙂 λ", "λ"), InStr(i, "Ä🙂 λ", "🙂"), InStr(i, "Ä🙂 λ", "")
Next
`,
    qb: `'$DIALECT: QB
FOR i% = 1 TO 32
 s$ = "abc"
 MID$(s$, 2) = "X"
 PRINT s$; "abc"
NEXT
`,
    bounds: 'Dim a(64) As Integer\nDim i As Integer\nFor i = 0 To 65\n a(i) = 1\nNext\n',
    checked: `Option Checked On
Dim a(32) As Integer
Dim r, i As Integer
a(16) = 1073741824
For r = 1 To 20
 For i = 0 To 32
  a(i) = a(i) * 2
 Next
Next
`,
    special: `Dim a(66) As Double
Dim i, r As Integer
Dim z As Double = 0
a(0) = -z
a(1) = z / z
a(2) = 1.0 / z
a(66) = -z
For r = 1 To 17
 For i = 0 To 66
  a(i) = a(i) * 1.25
 Next
Next
Print 1.0 / a(0), a(1), a(2), 1.0 / a(66)
`,
    short: 'Dim a(7) As Integer\nDim i As Integer\n' + Array.from({ length: 6 }, (_, n) =>
      `For i = 1 To ${n}\n a(i) = a(i) + 1\nNext\nPrint i, a(1), a(5)\n`).join(''),
    pgo: 'Function Mix(x As Integer) As Integer\n' + ' x = (x + 1) Mod 97\n'.repeat(13) +
      ' Return x\nEnd Function\nDim i, n As Integer\nFor i = 0 To 65\n n = Mix(i) + Mix(n)\nNext\nPrint n\n',
  };
  for (const [type, expr] of [['Integer', 'a(i) * 2 - 1'], ['Single', 'a(i) * CSng(1.013) + CSng(0.13)'], ['Double', 'a(i) * 1.013 - 0.13']]) {
    const update = {
      Integer: 'a(i) * b(i) + c(i)',
      Single: 'b(i) - a(i) * a(i)',
      Double: 'a(i) + b(i) * c(i)',
    }[type];
    cases['inputs' + type] = `Dim a(84), b(84), c(84) As ${type}
Dim i, r As Integer
For i = 0 To 84
 a(i) = i Mod 2
 b(i) = i Mod 3
 c(i) = i - 20
Next
For r = 1 To 17
 For i = 1 To 83
  a(i) = ${update}
 Next
Next
Print i, r
For i = 0 To 84
 Print a(i)
Next
`;
    cases[type] = `Dim a(84) As ${type}
Dim i, r As Integer
For i = 0 To 84
 a(i) = i
Next
For r = 1 To 17
 For i = 1 To 83
  a(i) = ${expr}
 Next
Next
Print i, r
For i = 0 To 84
 Print a(i)
Next
`;
  }
  let runs = 0;
  for (const [name, src] of Object.entries(cases)) {
    const file = path.join(tmp, name + '.bas');
    const module = path.join(tmp, name + '.wasm');
    const map = module + '.json';
    const pgo = path.join(tmp, 'calls.json');
    writeFileSync(file, src);
    const oracle = runTool(exe, ['run', '--level', '0', '--json', ...(name === 'pgo' ? ['--pgo-out', pgo] : []), file]);
    if (oracle.status !== (['bounds', 'checked'].includes(name) ? 4 : 0)) {
      failures.push('optimizer ' + name + ' reference failed: ' + oracle.stderr);
      continue;
    }
    const expect = JSON.parse(oracle.stdout);
    for (const flags of [[], ['--passes', 'default,-simd'], ['--passes', 'default,-arrayloops,-literals,-peephole,-range']]) {
      if (name === 'pgo' && !flags.length) flags.push('--pgo', pgo);
      const build = runTool(exe, ['build', '--profile', 'release', '-o', module, '--map', map, ...flags, file]);
      if (build.status !== 0) {
        failures.push('optimizer ' + name + ' build failed: ' + build.stderr);
        continue;
      }
      const actual = await runModule(readFileSync(module), { debugMap: JSON.parse(readFileSync(map, 'utf8')) });
      for (const problem of compareRun({ expect }, actual)) failures.push('optimizer ' + name + ' ' + flags.join(' ') + ': ' + problem);
      runs++;
    }
  }
  console.log('wasbas: ' + runs + ' optimized, scalar and reference builds compared with L0');
  return runs;
}

async function runAll(tmp, failures) {
  const exe = path.join(tmp, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
  const build = runTool('go', ['build', '-o', exe, './cmd/wasbas-dev'], { stdio: 'inherit' });
  if (build.status !== 0) throw new Error('go build ./cmd/wasbas-dev failed');
  const R = loadRuntime();
  const corpusPath = path.join(tmp, 'numcorpus.json');
  const corpusRun = runTool(exe, ['numcorpus', '--out', corpusPath]);
  if (corpusRun.status !== 0) throw new Error('wasbas-dev numcorpus failed:\n' + corpusRun.stderr);
  const values = crossCheck(R, JSON.parse(readFileSync(corpusPath, 'utf8')), failures);
  const suiteDir = path.join(tmp, 'suite');
  const suiteRun = runTool(exe, ['build-suite', '--out', suiteDir]);
  process.stdout.write(suiteRun.stdout);
  if (suiteRun.status !== 0) {
    failures.push(`wasbas-dev build-suite exited ${suiteRun.status}:\n${suiteRun.stderr}`);
    if (suiteRun.status !== 3) return { values, cases: 0, runs: 0, demos: 0 };
  }
  const { cases, runs } = await runSuite(suiteDir, failures);
  const optimized = await runOptimizerCases(exe, tmp, failures);
  const demo = await runDemos(exe, tmp, failures);
  await runDropStage(exe, tmp, failures);
  return { values, cases, runs: runs + demo.runs + optimized, demos: demo.demos };
}

function checkLineBudget(failures) {
  for (const file of BUDGET_FILES) {
    const lines = readFileSync(file, 'utf8').split('\n').length;
    if (lines >= LINE_BUDGET) failures.push(`${path.relative(ROOT, file)}: ${lines} lines, budget is < ${LINE_BUDGET}`);
  }
}

async function main() {
  if (!WebAssembly.validate(hexBytes(GC_PROBE))) {
    console.error('wasbas: this Node lacks WasmGC (need Node >= 22)');
    process.exit(1);
  }
  // P6 (P6 Part 0 §4.1): the vendor bundles must equal a rebuild from the pinned packages, byte for byte.
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-wasbas-vendor.mjs'), '--check'], { cwd: ROOT, stdio: 'inherit' }).status !== 0) {
    console.error('wasbas: vendor check failed; run npm run build:wasbas-vendor');
    process.exit(1);
  }
  const probes = runProbes(loadProbes());
  console.log(`wasbas: node ${process.version} (V8 ${process.versions.v8}) probes yes: ${probeNames(probes, true)}; no: ${probeNames(probes, false)}`);
  const unit = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-runtime-unit.mjs')], { cwd: ROOT, stdio: 'inherit' });
  if (unit.status !== 0) {
    console.error('wasbas: runtime unit tests failed');
    process.exit(1);
  }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-media-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: media unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-designer-adapters.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: designer adapter tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-devices-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: devices unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-ai-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: ai unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-tts-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: tts unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-models-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: models unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-models-export-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: models export unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-speech-export-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: speech export unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: runner unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-physics.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: physics tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-g3d-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: g3d unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-studio.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: studio tests failed'); process.exit(1); }
  const editorUnit = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-editor-unit.mjs')], { cwd: ROOT, stdio: 'inherit' });
  if (editorUnit.status !== 0) {
    console.error('wasbas: editor unit tests failed');
    process.exit(1);
  }
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-'));
  const failures = [];
  let summary = { values: 0, cases: 0, runs: 0, demos: 0 };
  try {
    summary = await runAll(tmp, failures);
  } catch (err) {
    failures.push(err && err.stack ? err.stack : String(err));
  }
  checkLineBudget(failures);
  if (failures.length > 0) {
    for (const f of failures) console.error('FAIL ' + f);
    console.error(`wasbas: ${failures.length} failure(s); build output kept in ${tmp}`);
    process.exit(1);
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log(`wasbas: number cross-check ${summary.values} values OK`);
  console.log(`wasbas: ${summary.cases} cases, ${summary.runs} runs, ${summary.demos} demos OK`);
}

await main();
