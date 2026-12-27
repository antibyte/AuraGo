// Compare Release with selected passes disabled or a previous CLI. Each run
// covers wb_main only, with a new instance and an independent JS checksum.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadRuntime, REPO_ROOT } from './node-host.mjs';
import { run as countPrimes } from './bench/sieve.js';

const { values: { baseline } } = parseArgs({ options: { baseline: { type: 'string' } } });
const rounds = baseline ? 21 : 15;
const warmups = 5;
const update = `Dim a(n) As Single, b(n) As Single, c(n) As Single
Dim i, r As Integer
For i = 0 To n
 a(i) = CSng(i Mod 5)
 b(i) = CSng(0.999 + (i Mod 3) * 0.0001)
 c(i) = CSng((i Mod 97) * 0.001)
Next
For r = 1 To 1024
 For i = 1 To n
  a(i) = a(i) * b(i) + c(i)
 Next
Next
Dim total As Double
For i = 0 To n
 total += a(i)
Next
Print total
`;
function updateSum(n) {
  const f = Math.fround;
  let sum = 0;
  for (let i = 1; i <= n; i++) {
    let a = i % 5;
    const b = f(0.999 + (i % 3) * 0.0001), c = f((i % 97) * 0.001);
    for (let r = 0; r < 1024; r++) a = f(f(a * b) + c);
    sum += a;
  }
  return sum;
}

const divmod = `Dim i, x, q, m As Integer
For i = 1 To 16000000
 x = x * 1664525 + 1013904223
 q += x \\ 37
 m += x Mod 97
Next
Print q
Print m
`;
function signedSums() {
  let x = 0, q = 0, m = 0;
  for (let i = 0; i < 16000000; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) | 0;
    q = (q + Math.trunc(x / 37)) | 0;
    m = (m + x % 97) | 0;
  }
  return [q, m];
}

// Exercise a changing divisor in both evaluation orders. The Long dividend
// exceeds i32, but the reference and both final sums stay exact JS integers.
function pairedDivision(wide) {
  const source = `Dim i, x As Integer
Dim y, d, q, m As ${wide ? 'Long' : 'Integer'}
For i = 1 To 6000000
 x = x * 1664525 + 1013904223
 y = ${wide ? 'CLng(x) * 3' : 'x'}
 d = (i And 4095) + 1
 ${wide ? 'm += y Mod d\n q += y \\ d' : 'q += y \\ d\n m += y Mod d'}
Next
Print q
Print m
`;
  let x = 0, q = 0, m = 0;
  for (let i = 1; i <= 6000000; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) | 0;
    const y = wide ? x * 3 : x, d = (i & 4095) + 1;
    q += Math.trunc(y / d);
    m += y % d;
  }
  return [source, wide ? [q, m] : [q | 0, m | 0]];
}

const list = `Dim i As Integer, s As String
For i = 1 To 8000
 s = s & i
 If i < 8000 Then s = s + Chr$(44)
Next
Print Len(s)
Print InStr(s, ",7999,8000")
`;
const search = `Dim s As String = String$(80000, "a") + "bcd"
Dim i, total As Integer
For i = 1 To 100
 total += InStr(i, s, "bcd")
 total += InStr(i, s, "aaaaaaaaaaab")
Next
Print total
`;

function measure(runtime, dir, cli, name, source, expected, passes) {
  const src = path.join(dir, name + '.bas');
  const file = path.join(dir, name + '.wasm');
  writeFileSync(src, source);
  const variants = (baseline ? ['baseline', 'default'] : passes).map(flags => {
    const previous = flags === 'baseline';
    const compiler = previous ? path.resolve(baseline) : cli;
    execFileSync(compiler, ['build', '--profile', 'release', '--passes', previous ? 'default' : flags, '-o', file, src], { cwd: REPO_ROOT });
    const data = readFileSync(file);
    return { flags, module: new WebAssembly.Module(data), bytes: data.length, times: [] };
  });
  for (let round = 0; round < warmups + rounds; round++) {
    for (let slot = 0; slot < variants.length; slot++) {
      const v = variants[(round + slot) % variants.length];
      const host = runtime.createHost({});
      const ex = new WebAssembly.Instance(v.module, host.imports).exports;
      host.bind(ex);
      const start = performance.now();
      const status = ex.wb_main();
      const ms = performance.now() - start;
      const got = host.console.stdout().trim().split(/\s+/).map(Number);
      if (status !== 0 || got.length !== expected.length || got.some((x, i) => x !== expected[i])) {
        throw new Error(`${name} ${v.flags}: status ${status}, got ${got}, expected ${expected}`);
      }
      if (round >= warmups) v.times.push(ms);
    }
  }
  return variants.map(({ flags, bytes, times }) => ({
    name, flags, bytes, medianMs: +times.sort((a, b) => a - b)[rounds >> 1].toFixed(3),
  }));
}

const dir = mkdtempSync(path.join(tmpdir(), 'wasbas-release-'));
try {
  const cli = path.join(dir, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
  execFileSync('go', ['build', '-o', cli, './cmd/wasbas-dev'], { cwd: REPO_ROOT });
  const bench = measure.bind(null, loadRuntime(), dir, cli);
  const sieve = readFileSync(path.join(REPO_ROOT, 'internal/wasbas/testdata/bench/sieve.bas'), 'utf8');
  const bigSum = updateSum(32770);
  const variants = ['default,-arrayloops', 'default,-simd', 'default'];
  const paired = ['default,-peephole', 'default'];
  const csv = Array.from({ length: 8000 }, (_, i) => i + 1).join(',');
  const text = 'a'.repeat(80000) + 'bcd';
  const results = [
    ...bench('sieve', sieve, [countPrimes()], ['default,-packed', 'default']),
    ...bench('divmod', divmod, signedSums(), paired),
    ...bench('paired-i32', ...pairedDivision(false), paired),
    ...bench('paired-i64', ...pairedDivision(true), paired),
    ...bench('list', list, [csv.length, csv.indexOf(',7999,8000') + 1], ['default,-strbuild', 'default']),
    ...bench('instr', search, [100 * (text.indexOf('bcd') + text.indexOf('aaaaaaaaaaab') + 2)], ['default']),
    ...bench('fixed', 'Const n = 32770\n' + update, [bigSum], variants),
    ...bench('dynamic', `Sub Transform(n As Integer)
${update}End Sub
Transform 32770
Transform 500
`, [bigSum, updateSum(500)], variants),
  ];
  console.log(JSON.stringify({ node: process.version, v8: process.versions.v8, cpu: cpus()[0]?.model, warmups, rounds, results }, null, 2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
