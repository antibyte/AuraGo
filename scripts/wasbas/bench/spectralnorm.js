// JS reference of internal/wasbas/testdata/bench/spectralnorm.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9). Same N and the same summation order, so both print the same checksum.
const N = 1000;

function evalA(i, j) {
  return 1 / (((i + j) * (i + j + 1)) / 2 + i + 1);
}

function multiplyAv(src, dst) {
  for (let i = 0; i < N; i++) {
    let acc = 0;
    for (let j = 0; j < N; j++) acc += evalA(i, j) * src[j];
    dst[i] = acc;
  }
}

function multiplyAtv(src, dst) {
  for (let i = 0; i < N; i++) {
    let acc = 0;
    for (let j = 0; j < N; j++) acc += evalA(j, i) * src[j];
    dst[i] = acc;
  }
}

function multiplyAtAv(src, dst, tmp) {
  multiplyAv(src, tmp);
  multiplyAtv(tmp, dst);
}

export function run() {
  const u = new Float64Array(N).fill(1);
  const v = new Float64Array(N);
  const t = new Float64Array(N);
  for (let k = 1; k <= 10; k++) {
    multiplyAtAv(u, v, t);
    multiplyAtAv(v, u, t);
  }
  let vBv = 0;
  let vv = 0;
  for (let k = 0; k < N; k++) {
    vBv += u[k] * v[k];
    vv += v[k] * v[k];
  }
  return Math.floor(Math.sqrt(vBv / vv) * 1e9);
}
