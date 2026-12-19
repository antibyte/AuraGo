// Run the existing gallery scenarios with and without offline call profiles.
// An optional previous CLI consumes exactly the same profiles as this build.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { REPO_ROOT, runModule } from './node-host.mjs';

const { values, positionals } = parseArgs({
  options: { baseline: { type: 'string' }, runs: { type: 'string', default: '31' } },
  allowPositionals: true,
});
const rounds = Number(values.runs);
if (!Number.isSafeInteger(rounds) || rounds < 3 || !(rounds % 2)) throw new Error('--runs needs an odd integer of at least 3');
const warmups = 7;
const gallery = path.join(REPO_ROOT, 'internal/wasbas/examples');
const ids = readdirSync(gallery).filter(id => existsSync(path.join(gallery, id, 'main.bas'))).sort();
assert.ok(ids.length, 'empty gallery');
for (const id of positionals) assert.ok(ids.includes(id), 'unknown gallery demo ' + id);
const baseline = values.baseline && path.resolve(values.baseline);
const work = mkdtempSync(path.join(tmpdir(), 'wasbas-pgo-'));
const cli = path.join(work, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
const text = file => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const run = (exe, args) => execFileSync(exe, args, { cwd: REPO_ROOT, stdio: ['ignore', 'ignore', 'inherit'] });

function compileVariants(dir, scenario) {
  const profile = path.join(work, 'calls.json');
  const wasm = path.join(work, 'demo.wasm');
  const inputs = existsSync(scenario) ? ['--pgo-scenario', scenario] : [];
  // The unoptimized interpreter executes more steps than the L1 demo tests.
  run(cli, ['run', '--level', '0', '--pgo-out', profile, '--json', '--max-steps', '800000000',
    '--timeout-ms', '60000', ...inputs, dir]);
  const variants = [];
  function build(label, exe, guided) {
    run(exe, ['build', '--profile', 'release', '-o', wasm, ...(guided ? ['--pgo', profile] : []), dir]);
    const bytes = readFileSync(wasm);
    const same = variants.find(v => v.bytes.equals(bytes));
    if (same) {
      same.labels.push(label);
      return;
    }
    variants.push({ labels: [label], bytes, module: new WebAssembly.Module(bytes), samples: [] });
  }
  build('release', cli, false);
  if (baseline) {
    build('previousRelease', baseline, false);
    build('previousPGO', baseline, true);
  }
  build('pgo', cli, true);
  return variants;
}

async function measure(id) {
  const dir = path.join(gallery, id);
  const scenario = path.join(dir, 'expect.json');
  const input = existsSync(scenario) ? JSON.parse(text(scenario)) : {};
  const frames = input.frames || 0;
  const stdout = text(path.join(dir, 'expect.out'));
  const screen = path.join(dir, 'expect.screen');
  const log = frames ? JSON.parse(text(path.join(dir, 'expect.log'))) : null;
  const assetDir = path.join(dir, 'assets');
  const assets = existsSync(assetDir) ? Object.fromEntries(readdirSync(assetDir).map(name =>
    ['assets/' + name, new Uint8Array(readFileSync(path.join(assetDir, name)))])) : null;
  const variants = compileVariants(dir, scenario);
  const options = { stdin: input.stdin || [], keys: input.keys || '', keyEvents: input.key_events || [],
    maxFrames: frames, assets, measureExecution: true };
  let reference;
  for (let r = -1; r < warmups + rounds; r++) {
    for (let j = 0; j < variants.length; j++) {
      const v = variants[(r + j + variants.length) % variants.length];
      // Validate the full log once. Keep recording and comparisons outside the timed work.
      const result = await runModule(v.module, { ...options, recordCommands: r < 0 && !!frames });
      assert.equal(result.stop, frames ? 'frame_limit' : 'done', id + ' ' + (result.detail || result.stop));
      assert.equal(result.exitCode, 0, id);
      assert.equal(result.stdout, stdout, id);
      if (frames) assert.equal(result.frames, frames, id);
      reference ??= result;
      assert.equal(result.pix, reference.pix, id);
      assert.equal(result.screen, reference.screen, id);
      if (r < 0) {
        if (existsSync(screen)) assert.equal(result.screen, text(screen), id);
        if (log) assert.deepEqual({ frames: result.frames, ...result.commands }, log, id);
      }
      if (r >= warmups) v.samples.push(result.executionMs);
    }
  }
  return { id, frames, variants: variants.map(({ labels, bytes, samples }) => ({
    labels, bytes: bytes.length, medianMs: samples.toSorted((a, b) => a - b)[rounds >> 1], samples,
  })) };
}

try {
  run('go', ['build', '-o', cli, './cmd/wasbas-dev']);
  const demos = [];
  for (const id of positionals.length ? positionals : ids) {
    const row = await measure(id);
    demos.push(row);
    const times = row.variants.map(v => v.labels.join('/') + ' ' + v.medianMs.toFixed(3) + ' ms');
    console.error(id, times.join(', '));
  }
  console.log(JSON.stringify({ node: process.version, v8: process.versions.v8, cpu: cpus()[0]?.model, warmups, rounds, demos }));
} finally {
  rmSync(work, { recursive: true, force: true });
}
