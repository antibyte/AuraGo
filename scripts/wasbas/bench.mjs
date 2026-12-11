// WasBas benchmark suite (P5 Part 0 section 9). Measured, not gated: no time or ratio fails it.
// It builds the programs of internal/wasbas/testdata/bench with wasbas-dev in the Release, IDE-Run and
// Debug profiles, runs them in this Node process through node-host.mjs (one warm-up, then the best of
// --runs), checks every printed checksum against the JS reference in scripts/wasbas/bench and prints a
// table. Run from the repo root: npm run bench:wasbas -- [options]
//   --kernel NAME[,NAME...]  only these programs (nbody, mandelbrot, spectralnorm, fannkuch, sieve,
//                            sievefn, strings, sprites, hello, suspend5)
//   --runs N                 timed runs after the warm-up (default 5)
//   --passes LIST            passed to wasbas-dev build (the flag exists from P5a task B3 on)
//   --json FILE              write the numbers as JSON
//   --go                     also run the Go compile benchmarks
//   --fill FILE              replace every [[MEASURED:<key>]] token in FILE (needs a full run and --go)
// Exit codes: 0 ok, 1 build, run or checksum failure, 2 usage.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, runModule } from './node-host.mjs';

const USAGE = 'usage: node scripts/wasbas/bench.mjs [--kernel NAME[,NAME…]] [--runs N] [--passes LIST] [--json FILE] [--go] [--fill FILE]';
// KERNELS are the rows of the table, in table order. PROGRAMS are the names --kernel accepts.
const KERNELS = ['nbody', 'mandelbrot', 'spectralnorm', 'fannkuch', 'sieve', 'sievefn', 'strings'];
const PROGRAMS = [...KERNELS, 'sprites', 'hello', 'suspend5'];
const PROFILES = ['release', 'ide', 'debug'];
const RUN_OPTS = { fuel: 1000000, maxYields: 1000000 };
const BENCH_DIR = path.join('internal', 'wasbas', 'testdata', 'bench');
const JS_DIR = path.join(REPO_ROOT, 'scripts', 'wasbas', 'bench');
const HELLO_TEXT = 'Hello, world!';
const SUSPENDS = 20000;
const GO_ARGS = ['test', './internal/wasbas/compiler', '-run', '^$', '-bench', '^(BenchmarkCheck10k|BenchmarkBuildRelease10k)$', '-benchtime', '5x', '-count', '1'];
const KERNEL_KEYS = ['js_ms', 'release_ms', 'ide_ms', 'release_ratio', 'debug_ratio', 'ide_overhead', 'release_bytes'];
// FILL_KEYS are the [[MEASURED:<key>]] keys of Part 0 section 9.
const FILL_KEYS = new Set([
  ...KERNELS.flatMap((k) => KERNEL_KEYS.map((f) => `${k}.${f}`)),
  'hello.release_bytes',
  'hello.ide_bytes',
  'sprites.release_ms_per_frame',
  'sprites.ide_ms_per_frame',
  'suspend5.ide_us',
  'suspend5.release_us',
  'go.check10k_ms',
  'go.build10k_release_ms',
  'env.node',
  'env.cpu',
  'env.commit',
  'env.date',
]);

class Usage extends Error {}
class Failure extends Error {}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const fixed = (x, digits) => (finite(x) ? x.toFixed(digits) : '-');
const ratio = (x) => (finite(x) ? `${x.toFixed(2)}x` : '-');
const round3 = (x) => (finite(x) ? Math.round(x * 1000) / 1000 : null);

// percent formats a fraction as a signed whole percent: 0.18 -> "+18%", -0.03 -> "-3%".
function percent(x) {
  if (!finite(x)) return '-';
  const p = Math.round(x * 100) || 0;
  return `${p >= 0 ? '+' : ''}${p}%`;
}

// grouped formats a whole number with ',' as the thousands separator.
function grouped(n) {
  return finite(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '-';
}

function parseArgs(argv) {
  const o = { programs: PROGRAMS.slice(), runs: 5, passes: '', json: '', go: false, fill: '', help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    const value = () => {
      if (eq > 0) return arg.slice(eq + 1);
      if (i + 1 >= argv.length) throw new Usage(`${flag} needs a value`);
      i++;
      return argv[i];
    };
    switch (flag) {
      case '-h':
      case '--help':
        o.help = true;
        break;
      case '--kernel': {
        const names = value().split(',').map((s) => s.trim()).filter((s) => s !== '');
        const unknown = names.filter((n) => !PROGRAMS.includes(n));
        if (names.length === 0 || unknown.length > 0) {
          throw new Usage(`--kernel: unknown kernel ${JSON.stringify(unknown.join(','))} (valid: ${PROGRAMS.join(', ')})`);
        }
        o.programs = PROGRAMS.filter((n) => names.includes(n));
        break;
      }
      case '--runs': {
        const text = value();
        if (!/^\d+$/.test(text) || Number(text) < 1) throw new Usage(`--runs: want a whole number of at least 1, got ${JSON.stringify(text)}`);
        o.runs = Number(text);
        break;
      }
      case '--passes':
        o.passes = value().trim();
        break;
      case '--json':
        o.json = value();
        break;
      case '--fill':
        o.fill = value();
        break;
      case '--go':
        if (eq > 0) throw new Usage('--go takes no value');
        o.go = true;
        break;
      default:
        throw new Usage(`unknown argument ${JSON.stringify(arg)}`);
    }
  }
  if (o.fill && (o.programs.length !== PROGRAMS.length || !o.go)) throw new Usage('--fill needs a full run (no --kernel subset) and --go');
  if (o.fill && !existsSync(o.fill)) throw new Usage(`--fill: ${o.fill} does not exist`);
  return o;
}

function tool(cmd, args, options) {
  const r = spawnSync(cmd, args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 << 20, ...options });
  if (r.error) throw new Failure(`${cmd}: ${r.error.message}`);
  return r;
}

// buildCli builds the dev CLI like scripts/test-wasbas.mjs does.
function buildCli(tmp) {
  const exe = path.join(tmp, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
  const r = tool('go', ['build', '-o', exe, './cmd/wasbas-dev'], { stdio: 'inherit' });
  if (r.status !== 0) throw new Failure('go build ./cmd/wasbas-dev failed');
  return exe;
}

// build compiles one program for one profile and returns the compiled module and the wasm size.
function build(ctx, name, profile) {
  const out = path.join(ctx.tmp, `${name}.${profile}.wasm`);
  const args = ['build', '--profile', profile, '-o', out];
  if (ctx.passes) args.push('--passes', ctx.passes);
  args.push(path.join(BENCH_DIR, `${name}.bas`));
  const r = tool(ctx.exe, args);
  if (r.status !== 0) throw new Failure(`${name} (${profile}): wasbas-dev build exited ${r.status}:\n${(r.stderr || '').trim()}`);
  const bytes = readFileSync(out);
  return { module: new WebAssembly.Module(bytes), bytes: bytes.length };
}

async function reference(name) {
  let mod;
  try {
    mod = await import(pathToFileURL(path.join(JS_DIR, `${name}.js`)).href);
  } catch (err) {
    throw new Failure(`${name}: cannot load the JS reference: ${err && err.message ? err.message : String(err)}`);
  }
  if (typeof mod.run !== 'function') throw new Failure(`${name}: the JS reference exports no run()`);
  return mod;
}

// timed calls fn once to warm up and then runs more times. Every result must pass check, which returns
// '' or what is wrong. It returns the best time of the timed calls in ms and the last result.
async function timed(label, runs, fn, check) {
  let best = Infinity;
  let last;
  for (let i = 0; i <= runs; i++) {
    const t0 = performance.now();
    let v = fn();
    if (v instanceof Promise) v = await v;
    const ms = performance.now() - t0;
    const problem = check(v);
    if (problem) throw new Failure(`${label}: ${problem}`);
    if (i > 0) best = Math.min(best, ms);
    last = v;
  }
  return { ms: best, last };
}

// expectRun checks a runModule result: stop done, the printed line equal to want, and the frame count.
function expectRun(want, frames) {
  return (r) => {
    if (r.stop !== 'done') {
      const e = r.error ? ` (runtime error ${r.error.number})` : '';
      return `stopped with ${r.stop}${e}${r.detail ? ': ' + r.detail : ''}`;
    }
    const got = r.stdout.trim();
    if (got !== want) return `printed ${JSON.stringify(got)}, the JS reference gives ${JSON.stringify(want)}`;
    if (frames !== undefined && r.frames !== frames) return `ran ${r.frames} frames, want ${frames}`;
    return '';
  };
}

async function measureKernel(ctx, name) {
  const mods = {};
  for (const profile of PROFILES) mods[profile] = build(ctx, name, profile);
  const ref = await reference(name);
  let want = null;
  const js = await timed(`${name} (js)`, ctx.runs, () => ref.run(), (v) => {
    const text = String(v);
    if (want === null) want = text;
    return text === want ? '' : `the JS reference gave ${want}, then ${text}`;
  });
  const row = { checksum: want, js_ms: js.ms };
  for (const profile of PROFILES) {
    const w = await timed(`${name} (${profile})`, ctx.runs, () => runModule(mods[profile].module, RUN_OPTS), expectRun(want));
    row[`${profile}_ms`] = w.ms;
  }
  for (const profile of PROFILES) row[`${profile}_bytes`] = mods[profile].bytes;
  return row;
}

// constValue reads "Const NAME = <digits>" from a program text.
function constValue(src, name) {
  const m = new RegExp(`^Const ${name} = (\\d+)`, 'm').exec(src);
  if (!m) throw new Failure(`sprites.bas has no line "Const ${name} = <number>"`);
  return Number(m[1]);
}

async function measureSprites(ctx) {
  const src = readFileSync(path.join(REPO_ROOT, BENCH_DIR, 'sprites.bas'), 'utf8');
  const sprites = constValue(src, 'SPRITES');
  const frames = constValue(src, 'FRAMES');
  const mods = {};
  for (const profile of PROFILES) mods[profile] = build(ctx, 'sprites', profile);
  const want = String((await reference('sprites')).run());
  const out = { sprites, frames };
  const opts = { ...RUN_OPTS, maxFrames: frames + 1 };
  for (const profile of PROFILES) {
    const w = await timed(`sprites (${profile})`, ctx.runs, () => runModule(mods[profile].module, opts), expectRun(want, frames));
    out[`${profile}_ms_per_frame`] = w.ms / frames;
  }
  return out;
}

async function measureHello(ctx) {
  const out = {};
  for (const profile of PROFILES) {
    const b = build(ctx, 'hello', profile);
    await timed(`hello (${profile})`, 0, () => runModule(b.module, RUN_OPTS), expectRun(HELLO_TEXT));
    out[`${profile}_bytes`] = b.bytes;
  }
  return out;
}

// measureSuspend times suspend5 and divides by the yields of the run: microseconds per suspend+resume.
async function measureSuspend(ctx) {
  const out = { yields: 0, ide_us: NaN, release_us: NaN };
  for (const profile of ['release', 'ide']) {
    const label = `suspend5 (${profile})`;
    const b = build(ctx, 'suspend5', profile);
    const w = await timed(label, ctx.runs, () => runModule(b.module, RUN_OPTS), expectRun(String(SUSPENDS)));
    if (w.last.yields < SUSPENDS) throw new Failure(`${label}: ${w.last.yields} yields, want at least ${SUSPENDS}`);
    if (profile === 'release') out.yields = w.last.yields;
    out[`${profile}_us`] = (w.ms * 1000) / w.last.yields;
  }
  return out;
}

function goBench() {
  const r = tool('go', GO_ARGS);
  if (r.status !== 0) throw new Failure(`go test -bench exited ${r.status}:\n${r.stdout}${r.stderr}`);
  const ms = (name) => {
    const m = new RegExp(`^${name}(?:-\\d+)?\\s+\\d+\\s+([\\d.]+) ns/op`, 'm').exec(r.stdout);
    return m ? Number(m[1]) / 1e6 : NaN;
  };
  const out = { check10k_ms: ms('BenchmarkCheck10k'), build10k_release_ms: ms('BenchmarkBuildRelease10k') };
  if (!finite(out.check10k_ms) || !finite(out.build10k_release_ms)) throw new Failure(`go benchmarks: no ns/op in the output:\n${r.stdout}`);
  return out;
}

function environment() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' });
  const cpus = os.cpus();
  return {
    iso: now.toISOString(),
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    commit: git.status === 0 ? git.stdout.trim() : '',
    node: process.version,
    v8: process.versions.v8,
    cpu: cpus.length > 0 ? cpus[0].model.trim() : '',
  };
}

function report(res) {
  const names = KERNELS.filter((k) => res.kernels[k]);
  if (names.length > 0) {
    const rows = [['kernel', 'js ms', 'release ms', 'rel/js', 'ide ms', 'ide/rel', 'debug ms', 'dbg/rel', 'release B']];
    for (const k of names) {
      const r = res.kernels[k];
      rows.push([k, fixed(r.js_ms, 1), fixed(r.release_ms, 1), ratio(r.release_ms / r.js_ms), fixed(r.ide_ms, 1), percent(r.ide_ms / r.release_ms - 1), fixed(r.debug_ms, 1), ratio(r.debug_ms / r.release_ms), grouped(r.release_bytes)]);
    }
    const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
    for (const row of rows) console.log(row.map((cell, c) => (c === 0 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]))).join('  '));
  }
  const h = res.hello;
  if (h) console.log(`hello: release ${grouped(h.release_bytes)} B, ide ${grouped(h.ide_bytes)} B, debug ${grouped(h.debug_bytes)} B`);
  const u = res.suspend5;
  if (u) console.log(`suspend5: ide ${fixed(u.ide_us, 1)} us, release ${fixed(u.release_us, 1)} us per suspend+resume`);
  const s = res.sprites;
  if (s) console.log(`sprites: release ${fixed(s.release_ms_per_frame, 2)} ms, ide ${fixed(s.ide_ms_per_frame, 2)} ms, debug ${fixed(s.debug_ms_per_frame, 2)} ms per frame (${s.sprites} sprites, ${s.frames} frames)`);
  const g = res.go;
  if (g) console.log(`go: check10k ${fixed(g.check10k_ms, 1)} ms, build10k release ${fixed(g.build10k_release_ms, 1)} ms`);
}

function jsonDoc(opts, res, env) {
  const doc = { version: 1, date: env.iso, commit: env.commit, node: env.node, v8: env.v8, cpu: env.cpu, passes: opts.passes, runs: opts.runs, kernels: {} };
  for (const k of KERNELS) {
    const r = res.kernels[k];
    if (!r) continue;
    doc.kernels[k] = {
      checksum: r.checksum,
      js_ms: round3(r.js_ms),
      release_ms: round3(r.release_ms),
      ide_ms: round3(r.ide_ms),
      debug_ms: round3(r.debug_ms),
      release_bytes: r.release_bytes,
      ide_bytes: r.ide_bytes,
      debug_bytes: r.debug_bytes,
    };
  }
  const s = res.sprites;
  if (s) {
    doc.sprites = {
      sprites: s.sprites,
      frames: s.frames,
      release_ms_per_frame: round3(s.release_ms_per_frame),
      ide_ms_per_frame: round3(s.ide_ms_per_frame),
      debug_ms_per_frame: round3(s.debug_ms_per_frame),
    };
  }
  if (res.hello) doc.hello = { release_bytes: res.hello.release_bytes, ide_bytes: res.hello.ide_bytes, debug_bytes: res.hello.debug_bytes };
  const u = res.suspend5;
  if (u) doc.suspend5 = { yields: u.yields, ide_us: round3(u.ide_us), release_us: round3(u.release_us) };
  if (res.go) doc.go = { check10k_ms: round3(res.go.check10k_ms), build10k_release_ms: round3(res.go.build10k_release_ms) };
  return doc;
}

// fillValues maps every FILL_KEYS key that has a measured value to its text (Part 0 section 9 formats).
function fillValues(res, env) {
  const v = new Map();
  const put = (key, text) => {
    if (text !== '-' && text !== '') v.set(key, text);
  };
  for (const k of KERNELS) {
    const r = res.kernels[k];
    if (!r) continue;
    put(`${k}.js_ms`, fixed(r.js_ms, 1));
    put(`${k}.release_ms`, fixed(r.release_ms, 1));
    put(`${k}.ide_ms`, fixed(r.ide_ms, 1));
    put(`${k}.release_ratio`, ratio(r.release_ms / r.js_ms));
    put(`${k}.debug_ratio`, ratio(r.debug_ms / r.release_ms));
    put(`${k}.ide_overhead`, percent(r.ide_ms / r.release_ms - 1));
    put(`${k}.release_bytes`, grouped(r.release_bytes));
  }
  if (res.hello) {
    put('hello.release_bytes', grouped(res.hello.release_bytes));
    put('hello.ide_bytes', grouped(res.hello.ide_bytes));
  }
  if (res.sprites) {
    put('sprites.release_ms_per_frame', fixed(res.sprites.release_ms_per_frame, 2));
    put('sprites.ide_ms_per_frame', fixed(res.sprites.ide_ms_per_frame, 2));
  }
  if (res.suspend5) {
    put('suspend5.ide_us', fixed(res.suspend5.ide_us, 1));
    put('suspend5.release_us', fixed(res.suspend5.release_us, 1));
  }
  if (res.go) {
    put('go.check10k_ms', fixed(res.go.check10k_ms, 1));
    put('go.build10k_release_ms', fixed(res.go.build10k_release_ms, 1));
  }
  put('env.node', env.node);
  put('env.cpu', env.cpu);
  put('env.commit', env.commit);
  put('env.date', env.date);
  return v;
}

// fillFile replaces every token in file, or nothing when a key is unknown or has no value.
function fillFile(file, values) {
  const text = readFileSync(file, 'utf8');
  const unknown = new Set();
  const missing = new Set();
  let count = 0;
  for (const m of text.matchAll(/\[\[MEASURED:([^\]]*)\]\]/g)) {
    count++;
    if (!FILL_KEYS.has(m[1])) unknown.add(m[1]);
    else if (!values.has(m[1])) missing.add(m[1]);
  }
  const problems = [...[...unknown].map((k) => `unknown key ${k}`), ...[...missing].map((k) => `no value for ${k}`)];
  if (problems.length === 0 && count > 0) {
    writeFileSync(file, text.replace(/\[\[MEASURED:([^\]]*)\]\]/g, (_, key) => values.get(key)));
  }
  return { count, problems };
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (!(err instanceof Usage)) throw err;
    console.error(`bench: ${err.message}`);
    console.error(USAGE);
    process.exit(2);
  }
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  console.log(`wasbas bench: node ${process.version} (V8 ${process.versions.v8}), runs ${opts.runs}, passes ${opts.passes || '(profile defaults)'}`);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-bench-'));
  const failures = [];
  const note = (err) => failures.push(err instanceof Failure ? err.message : err && err.stack ? err.stack : String(err));
  const res = { kernels: {}, sprites: null, hello: null, suspend5: null, go: null };
  try {
    const ctx = { exe: buildCli(tmp), tmp, passes: opts.passes, runs: opts.runs };
    for (const name of opts.programs) {
      console.error(`bench: ${name}`);
      try {
        if (name === 'sprites') res.sprites = await measureSprites(ctx);
        else if (name === 'hello') res.hello = await measureHello(ctx);
        else if (name === 'suspend5') res.suspend5 = await measureSuspend(ctx);
        else res.kernels[name] = await measureKernel(ctx, name);
      } catch (err) {
        note(err);
      }
    }
    if (opts.go) {
      console.error('bench: go benchmarks');
      try {
        res.go = goBench();
      } catch (err) {
        note(err);
      }
    }
  } catch (err) {
    note(err);
  }
  report(res);
  if (failures.length > 0) {
    for (const f of failures) console.error(`FAIL ${f}`);
    console.error(`bench: ${failures.length} failure(s); build output kept in ${tmp}`);
    process.exit(1);
  }
  rmSync(tmp, { recursive: true, force: true });
  const env = environment();
  if (opts.json) {
    const file = path.resolve(opts.json);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(jsonDoc(opts, res, env), null, 2) + '\n');
    console.log(`bench: wrote ${file}`);
  }
  if (opts.fill) {
    const file = path.resolve(opts.fill);
    const r = fillFile(file, fillValues(res, env));
    if (r.problems.length > 0) {
      for (const p of r.problems) console.error(`FAIL --fill: ${p}`);
      console.error(`bench: ${file} is unchanged`);
      process.exit(1);
    }
    console.log(`bench: filled ${r.count} token(s) in ${file}`);
  }
  console.log('wasbas bench: OK');
}

await main();
