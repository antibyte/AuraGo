// JS reference of internal/wasbas/testdata/bench/strings.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9). BASIC positions count from 1, JS indexes from 0; the text and the checksum are the same.
const REPS = 20;
const WORDS = 5000;
const ALPHA = 'abcdefghijklmnopqrstuvwxyz';

function build(n, seed) {
  let s = '';
  for (let i = 1; i <= n; i++) {
    const start = (i * 7 + seed) % 23;
    const len = 1 + ((i + seed) % 4);
    s = s + ALPHA.slice(start, start + len) + ' ';
  }
  return s;
}

function score(s) {
  let spaces = 0;
  let hits = 0;
  let codes = 0;
  for (let p = s.indexOf(' '); p >= 0; p = s.indexOf(' ', p + 1)) spaces++;
  for (let p = s.indexOf('de'); p >= 0; p = s.indexOf('de', p + 1)) hits++;
  for (let k = 0; k < s.length; k += 7) codes += s.charCodeAt(k);
  return s.length + spaces * 3 + hits * 5 + codes;
}

export function run() {
  let total = 0;
  for (let r = 1; r <= REPS; r++) total += score(build(WORDS, r));
  return total;
}
