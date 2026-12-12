// Recreate the two gallery songs offline. Night Train is an original score.
// Copper Bars is the four-channel AuraGo intro from scripts/tracker-demos/.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../internal/wasbas/examples/', import.meta.url));
function asset(id, name) {
  const dir = join(root, id, 'assets');
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}
const u32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
function delta(n) {
  const out = [n & 127];
  while ((n >>= 7)) out.unshift((n & 127) | 128);
  return out;
}
const file = [...Buffer.from('MThd'), ...u32(6), 0, 1, 0, 6, 0, 96];
const length = 16 * 384;
function track(channel, patch, pan, compose) {
  const events = [];
  function add(tick, ...bytes) { events.push({ tick, bytes }); }
  function note(tick, n, duration, velocity) {
    add(tick, 144 + channel, n, velocity);
    add(tick + duration, 128 + channel, n, 0);
  }
  if (channel < 0) {
    add(0, 255, 81, 3, 0x09, 0x27, 0xc0); // 100 BPM
    add(384 * 8, 255, 81, 3, 0x08, 0x52, 0xaf); // 110 BPM
  } else {
    add(0, 192 + channel, patch);
    add(0, 176 + channel, 10, pan);
    compose(note, add);
  }
  add(length, 255, 47, 0);
  let prev = 0;
  const bytes = [];
  for (const e of events.sort((a, b) => a.tick - b.tick)) {
    bytes.push(...delta(e.tick - prev), ...e.bytes);
    prev = e.tick;
  }
  file.push(...Buffer.from('MTrk'), ...u32(bytes.length), ...bytes);
}
const chords = [
  [50, 57, 60, 65, 69], [46, 53, 57, 62, 65], [41, 53, 57, 60, 67], [48, 55, 58, 62, 67],
  [50, 57, 60, 65, 69], [46, 53, 57, 62, 65], [43, 53, 58, 62, 69], [45, 52, 55, 61, 64],
];
function bars(fn) {
  for (let b = 0; b < 16; b++) fn(b * 384, chords[b % 8], b);
}
track(-1);
track(0, 4, 49, note => bars((t, chord, b) => {
  for (let k = 1; k < 5; k++) {
    note(t + 4 * k, chord[k], 139, 54 + k * 5);
    note(t + 213 + k * 3, chord[k], 82, b < 8 ? 38 : 54);
  }
}));
track(1, 33, 64, note => bars((t, c, b) => {
  note(t, c[0], 128, 83);
  note(t + 166, c[0] + 12, 31, 57);
  note(t + 220, c[0] + 7, 74, 65);
  note(t + 336, c[0] + (b % 2 ? 10 : 12), 42, 59);
}));
track(2, 11, 84, note => bars((t, c, b) => {
  const line = b % 4 === 3 ? [4, 3, 2, 1, 3, 2] : [1, 2, 4, 3, 2, 4];
  for (const [i, step] of [0, 54, 96, 165, 240, 296].entries())
    note(t + step, c[line[i]] + 12, i === 3 ? 73 : 40, (i % 3 ? 45 : 72) + (b >= 8 ? 6 : 0));
}));
track(3, 73, 72, (note, add) => bars((t, c, b) => {
  if (b < 4) return;
  add(t, 227, 0, 64);
  note(t, c[3] + 12, 139, 59);
  note(t + 147, c[2] + 12, 41, 45);
  note(t + 195, c[b % 2 ? 1 : 4] + 12, 158, 53);
  add(t + 315, 227, 0, 59);
}));
track(9, 0, 64, note => bars((t, c, b) => {
  if (b < 2) return;
  for (let i = 0; i < 8; i++) note(t + 48 * i + (i % 2) * 6, i === 7 && b % 2 ? 46 : 42, 28, i % 2 ? 29 : 54);
  for (const t0 of [0, 166, 216]) note(t + t0, 36, 36, 90);
  for (const t0 of [98, 290]) note(t + t0, 38, 48, 68);
  if (b % 4 === 3) for (const t0 of [312, 336, 360]) note(t + t0, 41, 20, 54);
}));
writeFileSync(asset('nighttrain', 'night-train.mid'), Buffer.from(file));
copyFileSync(new URL('../../ui/js/desktop/apps/tracker-demos/copper-bars.mod', import.meta.url), asset('coppertide', 'copper-bars.mod'));
