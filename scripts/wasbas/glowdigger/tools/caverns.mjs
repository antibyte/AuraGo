// caverns.mjs - the GLOWDIGGER caverns (32 x 21 tiles each) as small drawing programs. Used by build.mjs and reach.mjs.
import { ID, W, H } from './tiles.mjs';

const A = (ink, paper = 0, bright = 0) => bright * 64 + paper * 8 + ink;

class Grid {
  constructor() { this.m = new Array(W * H).fill(ID.air); this.cry = 0; }
  put(r, c, id) { this.m[r * W + c] = typeof id === 'string' ? ID[id] : id; return this; }
  h(r, c0, c1, id) { for (let c = c0; c <= c1; c++) this.put(r, c, id); return this; }
  v(c, r0, r1, id) { for (let r = r0; r <= r1; r++) this.put(r, c, id); return this; }
  box(r0, c0, r1, c1, id) { for (let r = r0; r <= r1; r++) this.h(r, c0, c1, id); return this; }
  frame() { this.h(0, 0, 31, 'rock').v(0, 0, 20, 'rock').v(31, 0, 20, 'rock').h(20, 1, 30, 'floor').put(20, 0, 'rock').put(20, 31, 'rock'); return this; }
  crystal(r, c) { return this.put(r, c, 'crystal'); }
  lift(r, c) { return this.put(r, c, 'liftTL').put(r, c + 1, 'liftTR').put(r + 1, c, 'liftBL').put(r + 1, c + 1, 'liftBR'); }
  ascii() {
    const ch = { air: ' ', rock: '#', floor: '=', crumble1: 'c', crumble2: 'c', crumble3: 'c', convL: '<', convR: '>', spikes: '^', wire: 'w',
      stalactite: 'v', crystal: '*', oneway: '-', spring: 's', liftTL: 'L', liftTR: 'L', liftBL: 'L', liftBR: 'L', switchOff: 'x', switchOn: 'X', door: 'D', deco5: '~' };
    const names = Object.keys(ID);
    const rows = [];
    for (let r = 0; r < H; r++) {
      let s = '';
      for (let c = 0; c < W; c++) { const n = names[this.m[r * W + c]]; s += ch[n] || (n.startsWith('deco') ? '.' : '?'); }
      rows.push(s);
    }
    return rows;
  }
}

// default attribute table; caverns override single entries
function attrs(over = {}) {
  const a = Array(32).fill(0);
  a[ID.rock] = A(5, 1);
  a[ID.floor] = A(4, 1, 1);
  for (const n of ['crumble1', 'crumble2', 'crumble3']) a[ID[n]] = A(6, 0, 1);
  a[ID.convL] = A(0, 6, 1);
  a[ID.convR] = A(0, 6, 1);
  a[ID.spikes] = A(7, 0, 1);
  a[ID.wire] = A(6, 0, 1);
  a[ID.stalactite] = A(7, 0, 0);
  a[ID.crystal] = A(5, 0, 1);
  a[ID.oneway] = A(3, 0, 1);
  a[ID.spring] = A(2, 0, 1);
  for (const n of ['liftTL', 'liftTR', 'liftBL', 'liftBR']) a[ID[n]] = A(7, 2, 1);
  for (const n of ['openTL', 'openTR', 'openBL', 'openBR']) a[ID[n]] = A(7, 4, 1);
  a[ID.switchOff] = A(2, 0, 1);
  a[ID.switchOn] = A(4, 0, 1);
  a[ID.door] = A(2, 0, 1);
  a[ID.deco1] = A(1, 0, 1);
  a[ID.deco2] = A(4, 0, 0);
  a[ID.deco3] = A(1, 0, 1);
  a[ID.deco4] = A(2, 0, 1);
  a[ID.deco5] = A(2, 0, 0);
  a[ID.deco6] = A(5, 0, 0);
  a[ID.deco7] = A(1, 0, 0);
  for (const [k, v] of Object.entries(over)) a[ID[k]] = v;
  return a;
}

const CRAWLER = 1, DRIFTER = 2, SPARK = 4, DRIP = 5, VENT = 6;
const guard = (kind, x, y, dir, lo, hi, spd, c1, c2, ex = 0) => ({ kind, x, y, dir, lo, hi, spd, c1, c2, ex });

export const CAVERNS = [];

// 1 - FIRST LIGHT: a gentle staircase of ledges, one slow crawler on the floor
{
  const g = new Grid().frame();
  g.box(18, 28, 19, 29, 'air').lift(18, 28);
  g.h(17, 4, 10, 'floor').crystal(16, 7);
  g.h(14, 12, 18, 'floor').crystal(13, 15);
  g.h(11, 21, 27, 'floor').crystal(10, 24);
  g.h(8, 13, 19, 'floor').crystal(7, 16);
  g.h(5, 3, 10, 'floor').crystal(4, 6);
  g.crystal(19, 25).crystal(19, 21);
  g.put(19, 3, 'deco4').put(19, 24, 'deco3').put(16, 5, 'deco3').put(10, 22, 'deco3').put(7, 14, 'deco3');
  g.put(1, 5, 'deco2').put(1, 18, 'deco2').put(1, 26, 'deco2').put(2, 18, 'deco2');
  g.put(4, 20, 'deco1').put(9, 8, 'deco1').put(12, 26, 'deco1').put(15, 24, 'deco1').put(6, 28, 'deco1').put(13, 3, 'deco1');
  CAVERNS.push({
    name: 'FIRST LIGHT', border: 0, drain: 13, pip: [2, 18, 0], map: g.m,
    attrs: attrs(),
    guards: [guard(CRAWLER, 48, 144, 0, 40, 176, 2, 67, 66)],
  });
}

// 2 - THE LONG BELT: conveyors, crumbling ledges, spikes
{
  const g = new Grid().frame();
  g.h(19, 9, 11, 'spikes').h(19, 20, 22, 'spikes');
  g.crystal(16, 10).crystal(16, 21);
  g.h(17, 13, 18, 'convL');
  g.crystal(16, 15);
  g.h(14, 3, 8, 'crumble1').crystal(13, 5);
  g.h(14, 22, 29, 'convR');
  g.h(11, 12, 19, 'floor').crystal(10, 16);
  g.h(8, 22, 30, 'floor').crystal(7, 26);
  g.h(8, 3, 9, 'convR').crystal(7, 6);
  g.box(18, 28, 19, 29, 'air');
  g.h(5, 12, 20, 'floor').lift(3, 18);
  g.put(19, 4, 'deco4').put(19, 15, 'deco3').put(19, 27, 'deco4').put(1, 8, 'deco2').put(1, 22, 'deco2').put(2, 22, 'deco2');
  g.put(10, 5, 'deco1').put(6, 24, 'deco1').put(12, 8, 'deco1');
  CAVERNS.push({
    name: 'THE LONG BELT', border: 0, drain: 12, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(3, 1, 0), floor: A(6, 1, 1) }),
    guards: [guard(CRAWLER, 60, 144, 0, 56, 90, 1, 70, 66), guard(DRIFTER, 160, 56, 0, 56, 112, 2, 71, 67)],
  });
}

// 3 - SPRINGWELL: bounce pads lift Pip to ledges four rows up; drifters guard the shafts
{
  const g = new Grid().frame();
  g.put(20, 6, 'spring');
  g.h(16, 9, 14, 'floor').crystal(15, 11);
  g.h(13, 1, 5, 'floor').crystal(12, 3);
  g.h(13, 16, 21, 'floor').crystal(12, 20).put(13, 17, 'spring');
  g.h(9, 19, 27, 'floor').crystal(8, 22);
  g.h(6, 6, 16, 'floor').crystal(5, 13).lift(4, 7);
  g.crystal(19, 26);
  g.put(19, 14, 'deco4').put(19, 22, 'deco3').put(1, 12, 'deco2').put(1, 24, 'deco2').put(2, 24, 'deco2');
  g.put(11, 14, 'deco1').put(3, 20, 'deco1').put(14, 28, 'deco1').put(10, 4, 'deco1');
  CAVERNS.push({
    name: 'SPRINGWELL', border: 0, drain: 12, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(4, 1, 0), floor: A(5, 1, 1), spring: A(6, 0, 1) }),
    guards: [guard(DRIFTER, 216, 80, 0, 80, 144, 2, 71, 67), guard(CRAWLER, 100, 144, 0, 64, 168, 1, 67, 66)],
  });
}

// 4 - THE SAGGING STAIR: crumbling steps over a spike pit, a drifter bobbing in the gap
{
  const g = new Grid().frame();
  g.h(19, 10, 21, 'spikes');
  g.h(17, 10, 12, 'crumble1').h(17, 15, 17, 'crumble1').h(17, 20, 21, 'crumble1');
  g.crystal(16, 11).crystal(16, 16).crystal(16, 20);
  g.h(17, 2, 6, 'floor');
  g.h(14, 7, 12, 'floor').crystal(13, 9);
  g.h(11, 1, 5, 'floor').crystal(10, 3);
  g.h(8, 8, 14, 'floor').crystal(7, 11);
  g.h(5, 17, 26, 'floor').lift(3, 24).crystal(4, 19);
  g.h(17, 25, 29, 'floor').crystal(16, 27).crystal(19, 28);
  g.put(19, 4, 'deco4').put(19, 25, 'deco3').put(1, 6, 'deco2').put(1, 20, 'deco2').put(2, 20, 'deco2').put(1, 28, 'deco2');
  g.put(12, 16, 'deco1').put(9, 22, 'deco1').put(14, 26, 'deco1').put(5, 4, 'deco1').put(13, 2, 'deco1');
  CAVERNS.push({
    name: 'THE SAGGING STAIR', border: 0, drain: 12, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(2, 1, 0), floor: A(6, 1, 1), crumble1: A(6, 0, 1), crumble2: A(6, 0, 1), crumble3: A(6, 0, 1) }),
    guards: [guard(DRIFTER, 108, 96, 0, 96, 136, 2, 71, 67), guard(CRAWLER, 184, 144, 0, 184, 224, 1, 68, 66)],
  });
}

// 5 - SPARK ALLEY: sparks race along the rails above every ledge
{
  const g = new Grid().frame();
  g.h(17, 2, 13, 'floor').h(17, 19, 29, 'floor');
  g.h(14, 8, 23, 'floor');
  g.h(11, 2, 9, 'floor').h(11, 22, 29, 'floor');
  g.h(8, 12, 19, 'floor').lift(6, 15);
  g.h(16, 2, 13, 'deco5').h(16, 19, 29, 'deco5').h(13, 8, 23, 'deco5').h(10, 2, 9, 'deco5').h(10, 22, 29, 'deco5').h(19, 1, 30, 'deco5');
  g.crystal(15, 5).crystal(15, 11).crystal(15, 24).crystal(12, 12).crystal(12, 19).crystal(9, 4).crystal(9, 27).crystal(6, 13);
  g.put(1, 7, 'deco2').put(1, 17, 'deco2').put(2, 17, 'deco2').put(1, 25, 'deco2');
  g.put(12, 16, 'deco1').put(5, 15, 'deco1').put(3, 22, 'deco1').put(15, 14, 'deco1');
  CAVERNS.push({
    name: 'SPARK ALLEY', border: 0, drain: 12, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(1, 0, 1), floor: A(5, 1, 1), deco5: A(2, 0, 1) }),
    guards: [
      guard(SPARK, 24, 128, 0, 16, 104, 2, 70, 70), guard(SPARK, 200, 128, 1, 152, 232, 2, 70, 70),
      guard(SPARK, 120, 104, 0, 64, 184, 2, 70, 70), guard(SPARK, 40, 80, 0, 16, 72, 2, 70, 70),
      guard(SPARK, 120, 152, 0, 72, 224, 1, 70, 70),
    ],
  });
}

// 6 - THE LEVER ROOM: a door seals the right half; the lever is on the top ledge of the left half
{
  const g = new Grid().frame();
  g.v(16, 1, 17, 'rock').put(18, 16, 'door').put(19, 16, 'door');
  g.h(17, 2, 8, 'floor').crystal(16, 5);
  g.h(14, 8, 14, 'floor').crystal(13, 11);
  g.h(11, 2, 8, 'floor').crystal(10, 4);
  g.h(8, 6, 14, 'floor').put(7, 13, 'switchOff');
  g.h(17, 20, 26, 'floor').crystal(16, 22);
  g.h(14, 24, 30, 'floor').crystal(13, 27);
  g.h(11, 17, 23, 'floor').crystal(10, 19);
  g.h(8, 22, 30, 'floor').lift(6, 27);
  g.crystal(19, 25).crystal(19, 19);
  g.put(19, 4, 'deco4').put(19, 12, 'deco3').put(1, 5, 'deco2').put(1, 24, 'deco2').put(2, 24, 'deco2');
  g.put(12, 4, 'deco1').put(6, 10, 'deco1').put(15, 20, 'deco1').put(5, 20, 'deco1').put(9, 26, 'deco1');
  CAVERNS.push({
    name: 'THE LEVER ROOM', border: 0, drain: 11, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(3, 1, 0), floor: A(5, 1, 1), door: A(2, 0, 1), switchOff: A(2, 0, 1), switchOn: A(4, 0, 1) }),
    guards: [guard(DRIFTER, 88, 72, 0, 72, 120, 2, 71, 67), guard(CRAWLER, 160, 144, 0, 152, 232, 2, 67, 66)],
  });
}

// 7 - DRIP HALL: drips fall from the ledges when Pip passes below
{
  const g = new Grid().frame();
  g.h(17, 2, 9, 'floor').h(17, 22, 29, 'floor');
  g.h(14, 10, 21, 'floor');
  g.h(11, 2, 9, 'floor').h(11, 22, 29, 'floor');
  g.h(8, 10, 21, 'floor').lift(6, 15);
  g.crystal(16, 5).crystal(16, 26).crystal(13, 13).crystal(13, 18).crystal(10, 4).crystal(10, 27).crystal(7, 12).crystal(7, 19);
  g.put(19, 4, 'deco4').put(19, 14, 'deco3').put(19, 26, 'deco4').put(1, 6, 'deco2').put(1, 16, 'deco2').put(2, 16, 'deco2').put(1, 25, 'deco2');
  g.put(12, 6, 'deco1').put(5, 26, 'deco1').put(16, 15, 'deco1').put(3, 14, 'deco1').put(12, 24, 'deco1');
  CAVERNS.push({
    name: 'DRIP HALL', border: 0, drain: 11, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(4, 1, 0), floor: A(4, 1, 1) }),
    guards: [
      guard(DRIP, 96, 72, 0, 72, 104, 1, 69, 69, 0), guard(DRIP, 152, 72, 0, 72, 104, 1, 69, 69, 35),
      guard(DRIP, 104, 120, 0, 120, 152, 1, 69, 69, 20), guard(DRIP, 144, 120, 0, 120, 152, 1, 69, 69, 55),
      guard(DRIP, 40, 96, 0, 96, 128, 1, 69, 69, 10), guard(DRIP, 216, 96, 0, 96, 128, 1, 69, 69, 45),
      guard(CRAWLER, 120, 144, 0, 112, 192, 2, 70, 66),
    ],
  });
}

// 8 - STEAM WORKS: vents burn in turn; belts carry Pip towards them
{
  const g = new Grid().frame();
  g.h(17, 3, 12, 'convR');
  g.h(14, 14, 27, 'convL');
  g.h(11, 3, 12, 'floor');
  g.h(8, 16, 27, 'floor').lift(6, 22);
  g.crystal(16, 4).crystal(16, 11).crystal(13, 16).crystal(13, 25).crystal(10, 4).crystal(10, 11).crystal(7, 18).crystal(7, 25).crystal(19, 13).crystal(19, 28);
  g.put(19, 5, 'deco4').put(19, 24, 'deco3').put(1, 9, 'deco2').put(1, 18, 'deco2').put(2, 18, 'deco2').put(1, 27, 'deco2');
  g.put(12, 24, 'deco1').put(8, 8, 'deco1').put(15, 20, 'deco1').put(6, 5, 'deco1');
  CAVERNS.push({
    name: 'STEAM WORKS', border: 0, drain: 11, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(6, 1, 0), floor: A(7, 1, 1), convL: A(0, 5, 1), convR: A(0, 5, 1) }),
    guards: [
      guard(VENT, 72, 144, 0, 40, 60, 100, 71, 66, 0), guard(VENT, 176, 144, 0, 40, 60, 100, 71, 66, 50),
      guard(VENT, 160, 96, 0, 40, 60, 100, 71, 66, 25), guard(VENT, 56, 72, 0, 40, 60, 100, 71, 66, 75),
      guard(CRAWLER, 100, 144, 0, 96, 152, 2, 67, 66),
    ],
  });
}

// 9 - WIRE WALK: live wires on the floor, one-way ledges to hop through, sparks on the rails
{
  const g = new Grid().frame();
  g.h(19, 9, 11, 'wire').h(19, 20, 22, 'wire');
  g.h(17, 3, 8, 'oneway').h(17, 12, 19, 'oneway').h(17, 24, 29, 'oneway');
  g.h(14, 6, 14, 'oneway').h(14, 18, 26, 'oneway');
  g.h(11, 2, 9, 'oneway').h(11, 13, 19, 'oneway').h(11, 23, 29, 'oneway');
  g.h(8, 8, 23, 'oneway').lift(6, 15);
  g.h(13, 6, 14, 'deco5').h(13, 18, 26, 'deco5').h(10, 13, 19, 'deco5');
  g.crystal(16, 5).crystal(16, 15).crystal(16, 27).crystal(13, 10).crystal(13, 22).crystal(10, 4).crystal(10, 16).crystal(10, 27).crystal(7, 10).crystal(7, 21);
  g.put(19, 4, 'deco4').put(19, 15, 'deco3').put(19, 27, 'deco4').put(1, 8, 'deco2').put(1, 22, 'deco2').put(2, 22, 'deco2');
  g.put(5, 14, 'deco1').put(15, 10, 'deco1').put(5, 25, 'deco1').put(12, 28, 'deco1');
  CAVERNS.push({
    name: 'WIRE WALK', border: 0, drain: 11, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(5, 1, 0), floor: A(5, 1, 1), wire: A(6, 0, 1), oneway: A(3, 0, 1), deco5: A(2, 0, 1) }),
    guards: [
      guard(SPARK, 72, 104, 0, 48, 112, 2, 70, 70), guard(SPARK, 160, 104, 1, 144, 208, 2, 70, 70),
      guard(SPARK, 120, 80, 0, 104, 152, 2, 70, 70), guard(DRIFTER, 184, 16, 0, 16, 40, 2, 71, 67),
    ],
  });
}

// 10 - THE RELAY: springs reach the lever ledge, the door guards the second half
{
  const g = new Grid().frame();
  g.put(20, 5, 'spring');
  g.v(23, 1, 17, 'rock').put(18, 23, 'door').put(19, 23, 'door');
  g.h(16, 8, 13, 'floor').crystal(15, 11);
  g.h(13, 15, 21, 'floor').crystal(12, 18);
  g.h(10, 7, 13, 'floor').put(9, 8, 'switchOff');
  g.h(7, 15, 22, 'floor').crystal(6, 19);
  g.h(17, 24, 26, 'floor').crystal(16, 25);
  g.h(14, 28, 30, 'floor').crystal(13, 29);
  g.h(11, 24, 27, 'floor').crystal(10, 25);
  g.h(8, 27, 30, 'floor').lift(6, 28);
  g.crystal(19, 18).crystal(19, 29);
  g.put(19, 3, 'deco4').put(19, 14, 'deco3').put(1, 6, 'deco2').put(1, 19, 'deco2').put(2, 19, 'deco2').put(1, 27, 'deco2');
  g.put(12, 4, 'deco1').put(14, 11, 'deco1').put(6, 11, 'deco1').put(4, 27, 'deco1');
  CAVERNS.push({
    name: 'THE RELAY', border: 0, drain: 11, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(1, 0, 1), floor: A(4, 1, 1), spring: A(6, 0, 1), door: A(2, 0, 1) }),
    guards: [guard(DRIFTER, 168, 56, 0, 40, 104, 2, 71, 67), guard(CRAWLER, 100, 144, 0, 96, 168, 2, 67, 66), guard(DRIFTER, 192, 24, 0, 24, 48, 1, 71, 67)],
  });
}

// 11 - THE GAUNTLET: belts push towards the spikes while sparks and vents keep Pip moving
{
  const g = new Grid().frame();
  g.h(19, 11, 13, 'spikes').h(19, 19, 21, 'spikes').h(19, 27, 29, 'spikes');
  g.h(17, 3, 9, 'convL').h(17, 14, 20, 'convR').h(17, 24, 29, 'floor');
  g.h(14, 8, 14, 'floor').h(14, 18, 26, 'convL');
  g.h(11, 3, 9, 'floor').h(11, 14, 22, 'convR');
  g.h(8, 8, 24, 'floor').lift(6, 15);
  g.h(10, 3, 9, 'deco5').h(7, 18, 23, 'deco5');
  g.crystal(16, 5).crystal(16, 17).crystal(16, 27).crystal(13, 11).crystal(13, 22).crystal(10, 6).crystal(10, 18).crystal(7, 10).crystal(7, 22).crystal(13, 20);
  g.put(19, 4, 'deco4').put(19, 24, 'deco3').put(1, 7, 'deco2').put(1, 17, 'deco2').put(2, 17, 'deco2').put(1, 26, 'deco2');
  g.put(5, 14, 'deco1').put(12, 28, 'deco1').put(15, 12, 'deco1');
  CAVERNS.push({
    name: 'THE GAUNTLET', border: 0, drain: 10, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(2, 1, 0), floor: A(6, 1, 1), convL: A(0, 2, 1), convR: A(0, 2, 1), spikes: A(7, 0, 1) }),
    guards: [
      guard(SPARK, 24, 80, 0, 24, 72, 2, 70, 70), guard(VENT, 112, 96, 0, 40, 60, 90, 71, 66, 0),
      guard(VENT, 192, 120, 0, 40, 60, 90, 71, 66, 45), guard(DRIFTER, 232, 72, 0, 72, 112, 2, 71, 67),
      guard(SPARK, 152, 56, 0, 144, 184, 2, 70, 70),
    ],
  });
}

// 12 - HEART OF THE MINE: the finale - crumbling steps, springs, a conveyor, a lever and a gated lift at the top
{
  const g = new Grid().frame();
  g.h(19, 11, 20, 'spikes');
  g.h(17, 12, 14, 'crumble1').h(17, 17, 19, 'crumble1');
  g.crystal(16, 13).crystal(16, 18);
  g.put(20, 5, 'spring');
  g.h(12, 2, 6, 'deco5');
  g.h(16, 7, 12, 'floor').crystal(15, 10);
  g.h(16, 19, 24, 'floor').crystal(15, 22);
  g.h(13, 2, 6, 'floor').crystal(12, 4);
  g.h(13, 25, 29, 'floor').crystal(12, 27);
  g.h(10, 7, 14, 'floor').put(9, 8, 'switchOff');
  g.h(10, 17, 24, 'convR').crystal(9, 20);
  g.h(7, 11, 20, 'floor').lift(5, 15);
  g.v(13, 3, 6, 'door').v(18, 3, 6, 'door');
  g.crystal(6, 11).crystal(6, 20).crystal(19, 8).crystal(19, 25);
  g.put(19, 3, 'deco4').put(19, 28, 'deco4').put(1, 6, 'deco2').put(1, 13, 'deco2').put(2, 13, 'deco2').put(1, 22, 'deco2').put(1, 28, 'deco2');
  g.put(12, 10, 'deco1').put(15, 14, 'deco1').put(10, 28, 'deco1').put(14, 22, 'deco1').put(4, 4, 'deco1');
  CAVERNS.push({
    name: 'HEART OF THE MINE', border: 0, drain: 10, pip: [2, 18, 0], map: g.m,
    attrs: attrs({ rock: A(3, 0, 1), floor: A(7, 2, 1), spring: A(6, 0, 1), crumble1: A(6, 0, 1), crumble2: A(6, 0, 1), crumble3: A(6, 0, 1), door: A(2, 0, 1), switchOff: A(2, 0, 1), convR: A(0, 6, 1) }),
    guards: [
      guard(SPARK, 24, 96, 0, 16, 48, 2, 70, 70), guard(VENT, 64, 112, 0, 40, 60, 90, 71, 66, 0),
      guard(DRIFTER, 104, 96, 0, 80, 128, 2, 71, 67), guard(CRAWLER, 196, 144, 0, 184, 232, 1, 67, 66),
      guard(DRIP, 168, 88, 0, 88, 120, 1, 69, 69, 0),
    ],
  });
}

// title scenery (not a playable cavern): floor, crystals, a crawler
{
  const g = new Grid();
  g.h(18, 0, 31, 'floor').h(19, 0, 31, 'rock');
  g.crystal(17, 2).crystal(17, 29).crystal(17, 15);
  g.put(17, 8, 'deco4').put(17, 22, 'deco4').put(17, 26, 'deco3').put(17, 5, 'deco3');
  for (const c of [6, 11, 20, 25]) g.put(12 + (c % 3), c, 'deco1');
  g.h(18, 12, 16, 'convR').h(18, 17, 19, 'convL');
  CAVERNS.TITLE = {
    name: ' '.repeat(32), border: 0, drain: 14, pip: [3, 16, 0], map: g.m, attrs: attrs(),
    guards: [guard(CRAWLER, 160, 128, 1, 120, 216, 2, 67, 66)],
  };
}

// ending scenery: the lit mine floor with a row of glowing crystals for Pip to celebrate among
{
  const g = new Grid();
  g.h(18, 0, 31, 'floor').h(19, 0, 31, 'rock').h(20, 0, 31, 'rock');
  for (const c of [2, 4, 7, 10, 19, 22, 25, 29]) g.crystal(17, c);
  g.put(17, 12, 'deco4').put(17, 17, 'deco4').put(17, 15, 'deco3').put(17, 13, 'deco3');
  for (const [r, c] of [[8, 3], [12, 9], [9, 14], [13, 20], [8, 27], [14, 29], [11, 24], [15, 6]]) g.put(r, c, 'deco1');
  CAVERNS.ENDING = {
    name: ' '.repeat(32), border: 0, drain: 14, pip: [14, 16, 0], map: g.m, attrs: attrs(), guards: [],
  };
}

export { Grid };
