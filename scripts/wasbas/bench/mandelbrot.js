// JS reference of internal/wasbas/testdata/bench/mandelbrot.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9). Same grid and the same operation order, so both print the same total.
const GRID_W = 600;
const GRID_H = 400;
const MAX_ITER = 500;

function escapeCount(cx, cy, maxIter) {
  let zx = 0;
  let zy = 0;
  let zx2 = 0;
  let zy2 = 0;
  let n = 0;
  while (n < maxIter && zx2 + zy2 <= 4) {
    zy = 2 * zx * zy + cy;
    zx = zx2 - zy2 + cx;
    zx2 = zx * zx;
    zy2 = zy * zy;
    n++;
  }
  return n;
}

export function run() {
  let total = 0;
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      total += escapeCount(-2.0 + (x * 3.0) / GRID_W, -1.2 + (y * 2.4) / GRID_H, MAX_ITER);
    }
  }
  return total;
}
