// Run from the repository root with node scripts/wasbas/bench-pulse.mjs.
// Use the gallery source itself, excluding rendering, asset decoding and Flip.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadRuntime, REPO_ROOT } from './node-host.mjs';

export function buildPulse(dir) {
  const cli = path.join(dir, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
  execFileSync('go', ['build', '-o', cli, './cmd/wasbas-dev'], { cwd: REPO_ROOT });
  copyFileSync(path.join(REPO_ROOT, 'internal/wasbas/examples/pulse/engine.bas'), path.join(dir, 'engine.bas'));
  writeFileSync(path.join(dir, 'main.bas'), `Import engine
Dim frame, i As Integer
Dim total As Double
For frame = 1 To 16
    Solve frame * 0.25, frame / 20.0
    For i = 0 To 8191
        total += CDbl(field(i))
    Next
Next
Print SIMDActive()
Print total
`);
  function compile(simd) {
    const file = path.join(dir, simd ? 'simd.wasm' : 'scalar.wasm');
    execFileSync(cli, ['build', '--profile', 'release', '--passes', simd ? 'default' : 'default,-simd', '-o', file, dir]);
    return readFileSync(file);
  }
  return [compile(true), compile(false)];
}

// Compilation, instantiation and result parsing are outside the timed section.
// Check the output of every run. Vary order to distribute warm-up and GC noise.
export function measurePulse(R, binaries) {
  const modules = binaries.map(bytes => new WebAssembly.Module(bytes));
  const results = [[], [], []];
  const rounds = 11;
  const cells = new Float32Array(8192);
  const f = Math.fround;
  function javascript() {
    let total = 0;
    for (let frame = 1; frame <= 16; frame++) {
      const seed = 0.015 * Math.sin(frame * 0.25 * 0.3);
      const bias = f(1.72 + 0.25 * (frame / 20));
      for (let i = 0; i < cells.length; i++) cells[i] = (i - 4096) * 0.00041 + seed;
      for (let pass = 0; pass < 128; pass++) {
        for (let i = 0; i < cells.length; i++) {
          const x = cells[i];
          // WasBas Single rounds the product, then the typed store rounds the difference.
          cells[i] = f(x * x) - bias;
        }
      }
      for (let i = 0; i < cells.length; i++) total += cells[i];
    }
    return total;
  }
  const expected = javascript();
  for (let round = -4; round < rounds; round++) {
    for (let slot = 0; slot < 3; slot++) {
      const k = (slot + round + 6) % 3;
      let start, ms, checksum;
      if (k === 2) {
        start = performance.now();
        checksum = javascript();
        ms = performance.now() - start;
      } else {
        const host = R.createHost({});
        const ex = new WebAssembly.Instance(modules[k], host.imports).exports;
        host.bind(ex);
        start = performance.now();
        const status = ex.wb_main();
        ms = performance.now() - start;
        const [marker, sum] = host.console.stdout().trim().split(/\s+/);
        if (status !== 0 || marker !== (k === 0 ? 'True' : 'False')) throw new Error('Unexpected kernel or run status');
        checksum = Number(sum);
      }
      if (!Number.isFinite(checksum) || Math.abs(expected - checksum) > 1e-8) {
        throw new Error('PULSE checksum ' + checksum + ', expected ' + expected);
      }
      if (round >= 0) results[k].push(ms);
    }
  }
  const [simd, scalar, js] = results.map(row => row.sort((a, b) => a - b)[Math.floor(rounds / 2)]);
  return { steps: 16 * 128 * 8192, rounds, checksum: expected, medianMs: { simd, scalar, js } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = mkdtempSync(path.join(tmpdir(), 'wasbas-pulse-'));
  try {
    console.log(JSON.stringify({ node: process.version, v8: process.versions.v8, ...measurePulse(loadRuntime(), buildPulse(dir)) }, null, 2));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
