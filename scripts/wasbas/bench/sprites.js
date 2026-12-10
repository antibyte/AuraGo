// JS reference of internal/wasbas/testdata/bench/sprites.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9): the same motion without drawing. bench.mjs uses it for the checksum only (no JS timing).
const SPRITES = 10000;
const FRAMES = 150;
const SW = 640;
const SH = 360;

export function run() {
  const px = new Int32Array(SPRITES);
  const py = new Int32Array(SPRITES);
  const vx = new Int32Array(SPRITES);
  const vy = new Int32Array(SPRITES);
  for (let i = 0; i < SPRITES; i++) {
    px[i] = (i * 37) % SW;
    py[i] = (i * 91) % SH;
    vx[i] = 1 + (i % 5);
    vy[i] = 1 + (Math.trunc(i / 5) % 4);
    if (i % 2 === 1) vx[i] = -vx[i];
  }
  for (let f = 1; f <= FRAMES; f++) {
    for (let i = 0; i < SPRITES; i++) {
      let x = px[i] + vx[i];
      if (x < 0 || x >= SW) {
        vx[i] = -vx[i];
        x = px[i] + vx[i];
      }
      let y = py[i] + vy[i];
      if (y < 0 || y >= SH) {
        vy[i] = -vy[i];
        y = py[i] + vy[i];
      }
      px[i] = x;
      py[i] = y;
    }
  }
  let total = 0;
  for (let i = 0; i < SPRITES; i++) total += px[i] * 3 + py[i] * 7;
  return total;
}
