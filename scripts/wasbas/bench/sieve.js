// JS reference of internal/wasbas/testdata/bench/sieve.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9): Eratosthenes up to N, REPS times, over 32-bit flags like the BASIC Integer array.
const N = 2000000;
const REPS = 5;

export function run() {
  const flags = new Int32Array(N + 1);
  let count = 0;
  for (let rep = 1; rep <= REPS; rep++) {
    count = 0;
    for (let i = 2; i <= N; i++) flags[i] = 1;
    for (let i = 2; i <= N; i++) {
      if (flags[i] === 1) {
        count++;
        for (let j = i + i; j <= N; j += i) flags[j] = 0;
      }
    }
  }
  return count;
}
