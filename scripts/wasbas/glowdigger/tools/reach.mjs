// reach.mjs - proves every crystal and the lift can be reached in every cavern (guardians ignored; hazards are deadly).
// Usage: node reach.mjs [cavern number ...]
import { CAVERNS } from './caverns.mjs';
import { ID, W, H, JTAB } from './tiles.mjs';
import { step, touches, J_GROUND } from './physics.mjs';

export function analyse(cav) {
  const closed = Array.from(cav.map);
  const opened = closed.map((id) => (id === ID.door ? ID.air : id));
  const hasSwitch = closed.includes(ID.switchOff);
  // the lift counts as open for this analysis
  for (const m of [closed, opened]) for (let i = 0; i < m.length; i++) if (m[i] >= ID.liftTL && m[i] <= ID.liftBR) m[i] += 4;
  const crystals = [];
  for (let i = 0; i < closed.length; i++) if (closed[i] === ID.crystal) crystals.push(i);
  const start = { x: cav.pip[0] * 8, y: cav.pip[1] * 8, j: J_GROUND, o: 0 };
  const key = (s, p) => s.x + "," + s.y + "," + s.j + "," + p + "," + s.o;
  const seen = new Set([key(start, 0)]);
  let queue = [[start, 0]];
  const gotC = new Set();
  let lift = false;
  const inputs = [];
  for (const dir of [-1, 0, 1]) for (const jmode of [0, 1, 2]) inputs.push({ l: dir < 0, r: dir > 0, jh: jmode > 0, je: jmode === 2 });
  let n = 0;
  while (queue.length) {
    const next = [];
    for (const [s, parity] of queue) {
      n++;
      const map = s.o ? opened : closed;
      const t = touches(map, s);
      for (const c of t.crystals) gotC.add(c);
      if (t.lift) lift = true;
      for (const inp of inputs) {
        if (inp.je && s.j !== J_GROUND) continue;
        if (!inp.jh && s.j === J_GROUND && inp.je) continue;
        const ns = step(map, s, inp, parity);
        ns.o = s.o;
        if (ns.x < 0 || ns.x > 248 || ns.y < 0 || ns.y > 160) continue;
        const tn = touches(map, ns);
        if (tn.dead) continue;
        if (tn.sw) ns.o = 1;
        const np = parity ^ 1;
        const k = key(ns, np);
        if (!seen.has(k)) { seen.add(k); next.push([ns, np]); }
      }
    }
    queue = next;
  }
  const missing = crystals.filter((c) => !gotC.has(c));
  return { crystals: crystals.length, missing, lift, states: n, hasSwitch };
}

if (import.meta.url.endsWith(process.argv[1].split(String.fromCharCode(92)).join("/").split("/").pop())) {
  const only = process.argv.slice(2).map(Number);
  let bad = 0;
  CAVERNS.forEach((cav, i) => {
    if (only.length && !only.includes(i + 1)) return;
    const r = analyse(cav);
    const miss = r.missing.map((c) => `(${Math.floor(c / W)},${c % W})`).join(' ');
    const ok = r.missing.length === 0 && r.lift;
    if (!ok) bad++;
    console.log(`${String(i + 1).padStart(2)} ${cav.name.padEnd(16)} crystals ${r.crystals - r.missing.length}/${r.crystals} lift ${r.lift ? 'yes' : 'NO'} states ${r.states} ${ok ? 'OK' : 'FAIL missing ' + miss}`);
  });
  process.exit(bad ? 1 : 0);
}
