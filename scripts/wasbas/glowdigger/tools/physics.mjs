// physics.mjs - Pip's movement rules in JavaScript, a line-by-line mirror of asm/player.asm (used by reach.mjs)
import { ID, TF, FLAGS, HZ, JTAB, W, H } from './tiles.mjs';

export const J_GROUND = 255, J_APEX = 8, J_TERM = 16, J_SPRING = 17, J_SPRINGEND = 24;

export function tileAt(map, col, row) {
  if (row < 0 || row >= H || col < 0 || col >= W) return ID.rock;
  return map[row * W + col];
}
const colOf = (px) => (px >> 3) & 31;
const rowOf = (py) => (py >> 3) & 31;
function anyH(map, c0, c1, row, mask) { for (let c = c0; c <= c1; c++) if (FLAGS[tileAt(map, c, row)] & mask) return true; return false; }
function anyV(map, col, r0, r1, mask) { for (let r = r0; r <= r1; r++) if (FLAGS[tileAt(map, col, r)] & mask) return true; return false; }
const footCols = (x) => [colOf(x + 1), colOf(x + 6)];

export function floorBelow(map, x, y) {
  const py = (y + 16) & 255;
  const mask = (py & 7) ? TF.SOLID : TF.SOLID | TF.ONEWAY;
  const [c0, c1] = footCols(x);
  return anyH(map, c0, c1, rowOf(py), mask);
}
export function findUnder(map, x, y, mask) {
  const row = rowOf((y + 16) & 255);
  const [c0, c1] = footCols(x);
  for (let c = c0; c <= c1; c++) { const id = tileAt(map, c, row); if (FLAGS[id] & mask) return id; }
  return 0;
}
function tryRight(map, s) {
  if (anyV(map, colOf(s.x + 8), rowOf(s.y), rowOf(s.y + 15), TF.SOLID)) return false;
  s.x += 2; return true;
}
function tryLeft(map, s) {
  if (anyV(map, colOf((s.x - 1) & 255), rowOf(s.y), rowOf(s.y + 15), TF.SOLID)) return false;
  s.x -= 2; return true;
}
function stepDown(map, s) { if (floorBelow(map, s.x, s.y)) return false; s.y++; return true; }
function stepUp(map, s) {
  const [c0, c1] = footCols(s.x);
  if (anyH(map, c0, c1, rowOf((s.y - 1) & 255), TF.SOLID)) return false;
  s.y--; return true;
}
function nextJ(s) {
  if (s.j === J_TERM) return;
  s.j = s.j === J_SPRINGEND ? J_APEX : s.j + 1;
}
// inp: {l, r, jh (jump held), je (jump edge)}; frame parity decides the conveyor drift. Returns a new state.
export function step(map, st, inp, frame) {
  const s = { x: st.x, y: st.y, j: st.j };
  let dx = (inp.l ? -2 : 0) + (inp.r ? 2 : 0);
  if (s.j === J_GROUND && (frame & 1) === 0) {
    const u = findUnder(map, s.x, s.y, TF.CONV);
    if (u) dx += u === ID.convR ? 2 : -2;
  }
  if (dx > 0) { for (let n = dx >> 1; n > 0; n--) if (!tryRight(map, s)) break; }
  else if (dx < 0) { for (let n = (-dx) >> 1; n > 0; n--) if (!tryLeft(map, s)) break; }
  let doAir = true;
  let skipNext = false;
  if (s.j === J_GROUND) {
    if (!floorBelow(map, s.x, s.y)) s.j = J_APEX;
    else if (findUnder(map, s.x, s.y, TF.SPRING)) s.j = J_SPRING;
    else if (inp.je) s.j = 0;
    else doAir = false;
  }
  if (doAir) {
    if (s.j < 5 && !inp.jh) s.j = 5;
    const vy = JTAB[s.j];
    let landed = false, bumped = false;
    if (vy > 0) { for (let n = vy; n > 0; n--) if (!stepDown(map, s)) { landed = true; break; } }
    else if (vy < 0) { for (let n = -vy; n > 0; n--) if (!stepUp(map, s)) { bumped = true; break; } }
    if (bumped) s.j = J_APEX - 1;
    if (landed) {
      s.j = J_GROUND;
      skipNext = true;
    }
    if (!skipNext) nextJ(s);
  }
  return s;
}

// hazard check mirrors HazardZone / PlayerChecks (box x+2..x+5, y+1..y+15 cells)
export function touches(map, s) {
  const out = { crystals: [], lift: false, dead: false, sw: false };
  for (let r = rowOf(s.y + 1); r <= rowOf(s.y + 15); r++) {
    for (let c = colOf(s.x + 2); c <= colOf(s.x + 5); c++) {
      const id = tileAt(map, c, r);
      if (id === ID.crystal) out.crystals.push(r * W + c);
      else if (id === ID.switchOff) out.sw = true;
      else if (id >= ID.openTL && id <= ID.openBR) out.lift = true;
      else if (FLAGS[id] & TF.HAZ) {
        const [a, b] = HZ[id];
        const top = r * 8 + a, bot = r * 8 + b;
        if (!(s.y + 15 < top) && !(s.y + 2 > bot)) out.dead = true;
      }
    }
  }
  return out;
}
