/* StarTrader sim-mining: the mining field: rocks, veins, volatile rocks, the rock lock and the pod sweep. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // sim.field is null or { x, y, r, window, rocks: [rock] }; sim.rockTarget is null or the id string of a rock.
    // rock = { id, bit, kind: 'ore' | 'ice' | 'crystal' | 'gem', commodity, x, y, r, hp, maxHp, rot, spin, vein, veinDmg, volatile,
    //          state: 'whole' | 'fuse', fuse }. The tick turns rot itself: the vein always looks along the world angle rot + vein.
    // Ids: 'r0'..'r13' belong to the field, 'c0'.. are loose rocks of a signal (bit -1, never remembered).
    //
    // Event 'rock': { state, id, kind, x, y, r, by: 1, vein, dmg, hp, maxHp, qty, reach, time }. r is the radius of the rock.
    //   hit    the player hit it (a beam reports every sixth tick): dmg, vein = on the vein
    //   warn   a volatile rock is about to burst: time seconds left, reach = radius of the blast
    //   break  it fell apart: qty tonnes in pods, vein = the vein paid off
    //   blast  a volatile rock burst: qty and reach

    const H = function () { return ST.sim.H; };
    const C = function () { return ST.sim.C; };
    const TWO_PI = Math.PI * 2;

    const M = Object.freeze({
        WINDOW: 5, MASK: 16384, FIELD: 620, EDGE: 80, ANGLES: 12, SCAN: 48, OFF_BODY: 2000, OFF_DEBRIS: 2500, OFF_STORM: 900, DEBRIS_ARC: 0.08, ROOM_MIN: 0.6,
        COUNT_MIN: 8, COUNT_MAX: 14, R_MIN: 24, R_MAX: 48, GAP: 60, SPIN_MIN: 0.05, SPIN_MAX: 0.15,
        GEM: 0.15, VOLATILE: 0.18, VOLATILE_YIELD: 1.5, VEIN: 0.45, VEIN_REACH: 0.3, GRAZE: 0.12, LASER: 9,
        FUSE: 1.6, BLAST: 170, BLAST_SHIP: 45, BLAST_ROCK: 200, BLAST_KEEP: 0.05, BLAST_PUSH: 70,
        POD_LIFE: 240, POD_MAX: 4, POD_R: 8, LOCK: 3000, LOCK_DROP: 3600, NEAR: 900, LOOSE: 260, CALM: 0.2
    });
    const KINDS = Object.freeze({
        ore: Object.freeze({ commodity: 'ore', hp: 540, share: 0.50, base: 3, more: 2 }),
        ice: Object.freeze({ commodity: 'water', hp: 430, share: 0.27, base: 3, more: 2 }),
        crystal: Object.freeze({ commodity: 'crystals', hp: 860, share: 0.23, base: 1, more: 0 }),
        gem: Object.freeze({ commodity: 'gems', hp: 1080, share: 0, base: 1, more: 0 })
    });
    const COMMON = Object.freeze(['ore', 'ice', 'crystal']);

    function wrap(a) { return ST.util.wrapAngle(a); }

    // ---- where the field lies ------------------------------------------------------------------------------------

    // The angle of the debris field of this window, looted or not: looting it must not move the mining field.
    function debrisAngle(sim, world) {
        const now = sim.pois && sim.pois.debris;
        if (now) return now.angle;
        const plan = ST.simTraffic.poiPlan(sim.info.seed, sim.g, sim.s, world.day);
        return plan.debris ? ST.rng.fromState(ST.rng.seedOf(plan.seed, 'place')).range(0, TWO_PI) : null;
    }

    // How much room a place on the belt has: 1 and more = clear of every body, of the debris and of the ion storm.
    function room(sim, angle, mid, debris) {
        const x = Math.cos(angle) * mid;
        const y = Math.sin(angle) * mid;
        let best = Infinity;
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            best = Math.min(best, (Math.hypot(b.x - x, b.y - y) - b.r) / M.OFF_BODY);
        }
        if (debris !== null) {
            const off = Math.max(0, Math.abs(wrap(angle - debris)) - M.DEBRIS_ARC);
            best = Math.min(best, 2 * mid * Math.sin(off / 2) / M.OFF_DEBRIS);
        }
        const storm = sim.pois && sim.pois.storm;
        if (storm) best = Math.min(best, (Math.hypot(storm.x - x, storm.y - y) - storm.r) / M.OFF_STORM);
        return best;
    }

    // Twelve throws, the first good one wins; a crowded belt is searched all round for its emptiest stretch.
    function site(sim, world, r, mid) {
        const debris = debrisAngle(sim, world);
        const tries = [];
        for (let i = 0; i < M.ANGLES; i++) tries.push(r.range(0, TWO_PI));
        for (let i = 0; i < tries.length; i++) if (room(sim, tries[i], mid, debris) >= 1) return tries[i];
        let best = null;
        let most = M.ROOM_MIN;
        for (let i = 0; i < M.SCAN; i++) {
            const a = tries[0] + i * TWO_PI / M.SCAN;
            const free = room(sim, a, mid, debris);
            if (free >= 1) return a;
            if (free > most) { most = free; best = a; }
        }
        return best;
    }

    // ---- rocks ---------------------------------------------------------------------------------------------------

    function makeRock(id, bit, kind, radius, r, volatile) {
        const k = KINDS[kind];
        const rock = {
            id: id, bit: bit, kind: kind, commodity: k.commodity, x: 0, y: 0, r: radius, hp: k.hp, maxHp: k.hp,
            rot: r.range(0, TWO_PI), spin: r.range(M.SPIN_MIN, M.SPIN_MAX) * (r.chance(0.5) ? 1 : -1), vein: r.range(-Math.PI, Math.PI),
            veinDmg: 0, volatile: volatile, state: 'whole', fuse: 0
        };
        return rock;
    }

    function clearOf(rocks, x, y, radius) {
        for (let i = 0; i < rocks.length; i++) {
            if (Math.hypot(rocks[i].x - x, rocks[i].y - y) < rocks[i].r + radius + M.GAP) return false;
        }
        return true;
    }

    // ST.simTraffic.init calls this once, after the points of interest. Every number of the field is drawn from its own stream, so the
    // same window always shows the same rocks; the rocks the captain has cracked in this window are left out.
    function place(sim, world) {
        sim.field = null;
        sim.rockTarget = null;
        const belt = sim.info.belt;
        if (!belt) return;
        const window = Math.floor((Number(world.day) || 0) / M.WINDOW);
        const r = ST.rng.stream(sim.info.seed, 'mine', sim.info.systemId, window);
        const mid = (belt.r0 + belt.r1) / 2;
        const angle = site(sim, world, r, mid);
        const count = r.irange(M.COUNT_MIN, M.COUNT_MAX);
        const gem = r.chance(M.GEM) ? r.int(count) : -1;
        const gone = minedBits(world, sim.info.systemId, window);
        if (angle === null) return;
        const field = { x: Math.cos(angle) * mid, y: Math.sin(angle) * mid, r: M.FIELD, window: window, rocks: [] };
        const all = [];
        for (let i = 0; i < count; i++) {
            const drawn = r.weighted(COMMON, function (k) { return KINDS[k].share; });
            const kind = i === gem ? 'gem' : drawn;
            const blows = r.chance(M.VOLATILE);
            const rock = makeRock('r' + i, i, kind, r.range(M.R_MIN, M.R_MAX), r, blows && kind !== 'gem');
            let put = false;
            for (let n = 0; n < 60 && !put; n++) {
                const a = r.range(0, TWO_PI);
                const d = Math.sqrt(r.next()) * (M.FIELD - rock.r);
                rock.x = field.x + Math.cos(a) * d;
                rock.y = field.y + Math.sin(a) * d;
                put = clearOf(all, rock.x, rock.y, rock.r);
            }
            if (!put) continue;
            all.push(rock);
            if (!(gone & (1 << i))) field.rocks.push(rock);
        }
        sim.field = field;
    }

    // ---- what the captain has cracked: world.flags['mine.<system>'] = window * 16384 + one bit per rock --------------------------

    function minedBits(world, systemId, window) {
        const v = Number(world.flags && world.flags['mine.' + systemId]) || 0;
        return Math.floor(v / M.MASK) === window ? v % M.MASK : 0;
    }

    function markMined(sim, world, rock) {
        if (rock.bit < 0 || !world.flags) return;
        const id = sim.info.systemId;
        const window = sim.field.window;
        world.flags['mine.' + id] = window * M.MASK + (minedBits(world, id, window) | (1 << rock.bit));
    }

    // ---- finding rocks -------------------------------------------------------------------------------------------

    function find(sim, id) {
        const rocks = sim.field ? sim.field.rocks : null;
        if (!rocks || typeof id !== 'string') return null;
        for (let i = 0; i < rocks.length; i++) if (rocks[i].id === id) return rocks[i];
        return null;
    }

    // The locked rock itself, also while its fuse burns, or null.
    function locked(sim) {
        return sim.rockTarget ? find(sim, sim.rockTarget) : null;
    }

    function wholeLeft(sim) {
        return !!sim.field && sim.field.rocks.some(function (k) { return k.state === 'whole'; });
    }

    // The first rock on a ray (dx, dy is a unit vector): { rock, t } with t = distance, or null.
    function rayTest(sim, ox, oy, dx, dy, range) {
        const rocks = sim.field ? sim.field.rocks : null;
        if (!rocks) return null;
        let best = null;
        let bestT = range;
        for (let i = 0; i < rocks.length; i++) {
            const k = rocks[i];
            const wx = k.x - ox;
            const wy = k.y - oy;
            const along = wx * dx + wy * dy;
            const perp2 = wx * wx + wy * wy - along * along;
            const rr = k.r * k.r;
            if (perp2 >= rr) continue;
            const half = Math.sqrt(rr - perp2);
            if (along + half < 0) continue;
            const t = Math.max(0, along - half);
            if (t < bestT) { bestT = t; best = k; }
        }
        return best ? { rock: best, t: bestT } : null;
    }

    // The first rock on the way (dx, dy) of one step, for something pad units thick: { rock, t } with t = 0..1, or null.
    function segTest(sim, x0, y0, dx, dy, pad) {
        const len = Math.hypot(dx, dy);
        const rocks = sim.field ? sim.field.rocks : null;
        if (!rocks || !(len > 0)) return null;
        const ux = dx / len;
        const uy = dy / len;
        let best = null;
        let bestT = len;
        for (let i = 0; i < rocks.length; i++) {
            const k = rocks[i];
            const wx = k.x - x0;
            const wy = k.y - y0;
            const rad = k.r + (pad || 0);
            const far = rad + len;
            const d2 = wx * wx + wy * wy;
            if (d2 > far * far) continue;
            const along = wx * ux + wy * uy;
            const perp2 = d2 - along * along;
            if (perp2 > rad * rad) continue;
            const half = Math.sqrt(rad * rad - perp2);
            if (along + half < 0) continue;
            const t = Math.max(0, along - half);
            if (t <= bestT) { bestT = t; best = k; }
        }
        return best ? { rock: best, t: bestT / len } : null;
    }

    // ---- damage, vein, breaking ----------------------------------------------------------------------------------

    function rockEvent(sim, state, rock, more) {
        const ev = {
            type: 'rock', state: state, id: rock.id, kind: rock.kind, x: rock.x, y: rock.y, r: rock.r, by: 1,
            vein: false, dmg: 0, hp: rock.hp, maxHp: rock.maxHp, qty: 0
        };
        H().emit(sim, Object.assign(ev, more));
    }

    function veinShare(rock) {
        return rock.maxHp > 0 ? Math.min(1, rock.veinDmg / rock.maxHp) : 0;
    }

    // Tonnes in a rock: the size decides for ore and ice, the vein pays up to twice, a volatile rock half as much again.
    function yieldOf(rock) {
        const k = KINDS[rock.kind];
        const size = ST.util.clamp((rock.r - M.R_MIN) / (M.R_MAX - M.R_MIN), 0, 1);
        const base = k.base + (k.more ? Math.min(k.more, Math.floor(size * (k.more + 1))) : 0);
        return Math.max(1, Math.round(base * (1 + veinShare(rock)) * (rock.volatile ? M.VOLATILE_YIELD : 1)));
    }

    // Shooting at one rock while another is locked: a rock stands in the line of fire. After a second of it the lock follows the gun, and it
    // goes back to the first rock when the way is clear (sim.flags.rockBack).
    function followGun(sim, rock, beam) {
        const f = sim.flags;
        if (sim.rockTarget === rock.id) {
            if (f.rockWay) f.rockWay = null;
            return;
        }
        if (!sim.rockTarget) {
            // a shot at a rock while nothing is locked and nobody is near is meant for the rock: it becomes the target
            if (!sim.target && sim.alert < M.CALM && rock.hp > 0) sim.rockTarget = rock.id;
            return;
        }
        if (!f.rockWay || f.rockWay.id !== rock.id) f.rockWay = { id: rock.id, n: 0 };
        f.rockWay.n += beam ? 1 : 20;
        if (f.rockWay.n < 60 || rock.hp <= 0) return;
        f.rockWay = null;
        f.rockBack = f.rockBack || sim.rockTarget;
        sim.rockTarget = rock.id;
    }

    // The one way a rock loses strength. item is the weapon, (hx, hy) the place of the hit. Returns { broke, vein }.
    function damage(sim, world, rock, dmg, item, hx, hy) {
        const res = { broke: false, vein: false };
        if (!rock || rock.state !== 'whole' || !(dmg > 0)) return res;
        const took = Math.min(rock.hp, dmg * (item === 'mining_laser' ? M.LASER : 1));
        res.vein = Math.abs(wrap(Math.atan2(hy - rock.y, hx - rock.x) - rock.rot - rock.vein)) <= M.VEIN;
        rock.hp -= took;
        if (res.vein) rock.veinDmg += took;
        const def = ST.equipment.BY_ID[item];
        const beam = !!def && !!def.weapon && def.weapon.kind === 'beam';
        if (def) followGun(sim, rock, beam);
        if (!beam || sim.tick % 6 === 0) {
            rockEvent(sim, 'hit', rock, { x: hx, y: hy, vein: res.vein, dmg: beam ? took * 6 : took });
        }
        if (rock.hp <= 0) {
            res.broke = true;
            crack(sim, world, rock);
        }
        return res;
    }

    // At the end of its strength a rock falls apart; a volatile one hisses first and gives everybody time to back off.
    function crack(sim, world, rock) {
        rock.hp = 0;
        if (!rock.volatile) {
            shatter(sim, world, rock, 'break');
            return;
        }
        rock.state = 'fuse';
        rock.fuse = M.FUSE;
        rockEvent(sim, 'warn', rock, { time: M.FUSE, reach: M.BLAST });
        H().msgEvery(sim, 'rock_volatile', 1, 'startrader.mining.volatile', {}, 'alert');
    }

    function throwPods(sim, rock, qty) {
        const r = ST.rng.stream(sim.info.seed, 'mine-pods', sim.info.systemId, sim.field.window, rock.id, rock.bit < 0 ? sim.tick : 0);
        const n = Math.min(M.POD_MAX, Math.max(1, Math.ceil(qty / 2)));
        const turn = r.range(0, TWO_PI);
        let left = qty;
        for (let i = 0; i < n; i++) {
            const q = Math.ceil(left / (n - i));
            left -= q;
            const a = turn + (i + r.range(-0.3, 0.3)) * TWO_PI / n;
            const speed = r.range(16, 30);
            const out = rock.r * 0.35;
            const pod = ST.simHit.addPod(sim, null, rock.commodity, q, false, Math.cos(a) * speed, Math.sin(a) * speed,
                rock.x + Math.cos(a) * out, rock.y + Math.sin(a) * out);
            pod.life = M.POD_LIFE;
            pod.flags.mine = true;
        }
    }

    function shatter(sim, world, rock, state) {
        const field = sim.field;
        const share = veinShare(rock);
        const qty = yieldOf(rock);
        field.rocks = field.rocks.filter(function (k) { return k !== rock; });
        if (sim.rockTarget === rock.id) {
            const back = sim.flags.rockBack ? find(sim, sim.flags.rockBack) : null;
            sim.rockTarget = back && back.state === 'whole' ? back.id : null;
            sim.flags.rockBack = null;
        }
        markMined(sim, world, rock);
        rockEvent(sim, state, rock, Object.assign({ qty: qty, vein: share >= 0.5 }, state === 'blast' ? { reach: M.BLAST } : {}));
        throwPods(sim, rock, qty);
        const what = { qty: qty, commodity: { commodity: rock.commodity } };
        H().msg(sim, share >= 0.6 ? 'startrader.mining.cracked_vein' : 'startrader.mining.cracked', what);
        if (share < 0.3 && !sim.flags.veinHint) {
            sim.flags.veinHint = true;
            H().msg(sim, 'startrader.mining.vein_hint');
        }
        if (!field.rocks.length) emptied(sim);
    }

    // The last rock is gone: the field is no longer a place to fly to.
    function emptied(sim) {
        H().msg(sim, 'startrader.mining.empty');
        if (sim.nav.kind === 'field' && sim.nav.id === 'field') ST.sim.setNav(sim, null);
    }

    // A blast of the player's weapons at (x, y): rocks count from their surface.
    function blast(sim, world, x, y, radius, dmg, item) {
        if (!sim.field || !(radius > 0)) return;
        sim.field.rocks.slice().forEach(function (k) {
            const d = Math.max(0, Math.hypot(k.x - x, k.y - y) - k.r);
            if (d < radius) damage(sim, world, k, dmg * (1 - d / radius), item, x, y);
        });
    }

    // A volatile rock bursts: neighbours crack (and may burst in turn), a ship that stayed close takes a knock. It never takes the last of a hull.
    function burst(sim, world, rock) {
        shatter(sim, world, rock, 'blast');
        sim.field.rocks.slice().forEach(function (k) {
            const d = Math.max(0, Math.hypot(k.x - rock.x, k.y - rock.y) - k.r - rock.r);
            if (d < M.BLAST) damage(sim, world, k, M.BLAST_ROCK * (1 - d / M.BLAST), null, rock.x, rock.y);
        });
        const p = sim.ents[0];
        const d = Math.hypot(p.x - rock.x, p.y - rock.y);
        if (d >= M.BLAST || !(p.hp > 0) || sim.end) return;
        const f = 1 - d / M.BLAST;
        const mul = ST.simAi.params(sim.info.difficulty).dmgMul;
        const spare = p.shield + Math.max(0, p.hp - M.BLAST_KEEP * p.maxHp);
        const amount = Math.min(M.BLAST_SHIP * f, spare / mul);
        if (d > 1) {
            p.vx += (p.x - rock.x) / d * M.BLAST_PUSH * f;
            p.vy += (p.y - rock.y) / d * M.BLAST_PUSH * f;
        }
        if (!(amount > 0)) return;
        const res = ST.simHit.damage(sim, world, p, amount, 0, 0, 'blast');
        H().emit(sim, { type: 'hit', target: 1, by: 0, x: p.x, y: p.y, dmg: amount, shield: res.hull <= 0, kind: 'blast' });
    }

    // ---- lock and aim --------------------------------------------------------------------------------------------

    // ST.sim.setTarget hands every string id over. True when the rock is locked (sim.rockTarget = id, sim.target = 0).
    function target(sim, id) {
        const k = find(sim, id);
        const p = sim.ents[0];
        if (!k || k.state !== 'whole' || Math.hypot(k.x - p.x, k.y - p.y) > M.LOCK) return false;
        sim.target = 0;
        sim.flags.targetOut = 0;
        sim.flags.rockBack = null;
        sim.rockTarget = k.id;
        return true;
    }

    // The nearest rock the lock can reach: { id, dist } or null (ST.sim.cycleTarget compares dist with the nearest ship).
    function nearest(sim) {
        const rocks = sim.field ? sim.field.rocks : [];
        const p = sim.ents[0];
        let best = null;
        let bd = M.LOCK;
        for (let i = 0; i < rocks.length; i++) {
            const d = Math.hypot(rocks[i].x - p.x, rocks[i].y - p.y);
            if (rocks[i].state === 'whole' && d <= bd) { bd = d; best = rocks[i]; }
        }
        return best ? { id: best.id, dist: bd } : null;
    }

    // Where on the surface to aim from (x, y), as an angle from the line of sight. The vein as long as it can be hit; while it turns away
    // the aim slides back to the middle, and it comes out to meet the vein again: no jumps. hit = the vein is under the aim.
    function aimOff(rock, x, y) {
        const d = Math.hypot(x - rock.x, y - rock.y);
        const limit = Math.max(0, Math.acos(Math.min(1, rock.r / Math.max(d, rock.r))) - M.GRAZE);
        const off = wrap(rock.rot + rock.vein - Math.atan2(y - rock.y, x - rock.x));
        const over = Math.abs(off) - limit;
        const side = off < 0 ? -1 : 1;
        if (over <= 0) return { off: off, hit: true };
        if (over <= M.VEIN_REACH) return { off: side * limit, hit: true };
        return { off: side * limit * Math.max(0, 1 - (over - M.VEIN_REACH) / 0.5), hit: false };
    }

    // The point the guns and the aim assist take on the locked rock, seen from `from` (default: the ship), or null without a lock.
    // { x, y, vx, vy, rock, vein }; it has the shape of a target for ST.simWeapons.leadAngle.
    function aimPoint(sim, from) {
        const k = locked(sim);
        if (!k || k.state !== 'whole') return null;
        const o = from || sim.ents[0];
        const at = aimOff(k, o.x, o.y);
        const a = Math.atan2(o.y - k.y, o.x - k.x) + at.off;
        return { x: k.x + Math.cos(a) * k.r * 0.97, y: k.y + Math.sin(a) * k.r * 0.97, vx: 0, vy: 0, rock: k, vein: at.hit };
    }

    // ST.simWeapons asks when the aim point lies outside the aim cone of a gun: the shot bends as far as the cone allows, if that
    // still hits the rock. aim is an aimPoint, lead the angle to it, all seen from the muzzle mz.
    function bend(aim, mz, heading, lead, cone) {
        const k = aim.rock;
        const d = Math.hypot(k.x - mz.x, k.y - mz.y);
        if (d <= k.r) return heading;
        const turn = ST.util.clamp(wrap(lead - heading), -cone, cone);
        const mid = wrap(lead - heading + Math.atan2(k.y - mz.y, k.x - mz.x) - Math.atan2(aim.y - mz.y, aim.x - mz.x));
        return Math.abs(wrap(mid - turn)) < Math.asin(k.r / d) * 0.95 ? heading + turn : heading;
    }

    function gunReach(p) {
        let far = 0;
        for (let i = 0; i < p.mounts.length; i++) {
            const def = p.mounts[i].slot === 'primary' ? ST.equipment.BY_ID[p.mounts[i].item] : null;
            if (def && def.weapon) far = Math.max(far, def.weapon.range);
        }
        return far;
    }

    // What the target panel shows of the locked rock, or null. dist runs from the ship to the middle of the rock; share 0..1 is the part of
    // the work that went into the vein so far; inRange = a gun of the ship reaches it from here; notes are the text keys of the lines under
    // the name, the most urgent first.
    function targetInfo(sim) {
        const k = locked(sim);
        if (!k) return null;
        const p = sim.ents[0];
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        const facing = aimOff(k, p.x, p.y).hit;
        const inRange = d - k.r <= gunReach(p);
        const notes = [];
        if (k.state === 'fuse') {
            notes.push('startrader.mining.note_fuse');
        } else {
            if (!inRange) notes.push('startrader.mining.note_far');
            if (k.volatile) notes.push('startrader.mining.note_volatile');
            notes.push(facing ? 'startrader.mining.note_vein' : 'startrader.mining.note_away');
        }
        return {
            id: k.id, kind: k.kind, nameKey: 'startrader.mining.rock_' + k.kind, commodity: k.commodity, hp: k.hp, maxHp: k.maxHp, r: k.r, dist: d,
            veinFacing: facing, share: veinShare(k), volatile: k.volatile, state: k.state, fuse: k.fuse, inRange: inRange, notes: notes
        };
    }

    // The navigation point 'field' or 'lair': { id, x, y, r, stand } or null.
    function navPoint(sim, id) {
        if (id === 'field') return wholeLeft(sim) ? { id: 'field', x: sim.field.x, y: sim.field.y, r: sim.field.r, stand: sim.field.r + M.EDGE } : null;
        const l = sim.lair;
        if (id === 'lair' && l && l.state !== 'dead') return { id: 'lair', x: l.x, y: l.y, r: l.r, stand: 1900 };
        return null;
    }

    // ---- loose rocks of a signal (the tail of a comet) ---------------------------------------------------------------------------

    // Puts up to n rocks of one kind around (x, y), or ahead of the ship. Never on the ship, a body or another rock. Returns how many.
    function cluster(sim, kind, n, x, y) {
        const p = sim.ents[0];
        if (!KINDS[kind] || !(n > 0)) return 0;
        const cx = Number.isFinite(x) ? x : p.x + Math.cos(p.heading) * 460;
        const cy = Number.isFinite(y) ? y : p.y + Math.sin(p.heading) * 460;
        const r = ST.rng.stream(sim.info.seed, 'mine-loose', sim.info.systemId, sim.tick, kind);
        const old = sim.field ? sim.field.rocks : [];
        const next = old.reduce(function (m, k) { return k.bit < 0 ? Math.max(m, Number(k.id.slice(1)) + 1) : m; }, 0);
        const made = [];
        for (let i = 0; i < Math.min(8, Math.floor(n)); i++) {
            const rock = makeRock('c' + (next + i), -1, kind, r.range(M.R_MIN, M.R_MAX), r, false);
            for (let t = 0; t < 60; t++) {
                const a = r.range(0, TWO_PI);
                const d = Math.sqrt(r.next()) * M.LOOSE * (1 + t / 60);
                const px = cx + Math.cos(a) * d;
                const py = cy + Math.sin(a) * d;
                const ok = clearOf(old, px, py, rock.r) && clearOf(made, px, py, rock.r) && Math.hypot(px - p.x, py - p.y) > rock.r + p.stats.radius + 90 &&
                    sim.bodies.every(function (b) { return Math.hypot(b.x - px, b.y - py) > b.r + rock.r + 200; });
                if (!ok) continue;
                rock.x = px;
                rock.y = py;
                made.push(rock);
                break;
            }
        }
        if (!made.length) return 0;
        if (sim.field && old.length) sim.field.rocks = old.concat(made);
        else sim.field = { x: cx, y: cy, r: M.LOOSE * 1.6, window: sim.field ? sim.field.window : 0, rocks: made };
        return made.length;
    }

    // ---- once per tick -------------------------------------------------------------------------------------------

    // Only the player's ship knows the rocks: it is pushed out and loses the speed into the rock, never hull.
    function bump(sim, p) {
        const rocks = sim.field.rocks;
        for (let i = 0; i < rocks.length; i++) {
            const k = rocks[i];
            const dx = p.x - k.x;
            const dy = p.y - k.y;
            const min = k.r + p.stats.radius;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2);
            const nx = d > 1e-3 ? dx / d : 1;
            const ny = d > 1e-3 ? dy / d : 0;
            p.x = k.x + nx * min;
            p.y = k.y + ny * min;
            const into = -(p.vx * nx + p.vy * ny);
            if (into > 0) {
                p.vx += nx * into;
                p.vy += ny * into;
            }
            if (sim.autopilot) {
                // the autopilot does not know the rocks: it is led round them
                const side = Math.cos(p.heading) * -ny + Math.sin(p.heading) * nx < 0 ? -1 : 1;
                p.x += -ny * side * 1.5;
                p.y += nx * side * 1.5;
            }
            if (sim.cruise) ST.simFlight.dropCruise(sim, 'auto');
            if (into > 60) H().emit(sim, { type: 'collide', a: 1, b: k.id, x: k.x + nx * k.r, y: k.y + ny * k.r, impact: into });
        }
    }

    // Cruise ends before a rock ahead, early enough to lose the speed.
    function cruiseGuard(sim, p) {
        const v = Math.hypot(p.vx, p.vy);
        if (v < 1) return;
        const reach = 0.45 * v + 150;
        const hit = segTest(sim, p.x, p.y, p.vx / v * reach, p.vy / v * reach, p.stats.radius + 20);
        if (hit) ST.simFlight.dropCruise(sim, 'auto');
    }

    // Pods glide round the rocks: none ever sits in one, however the ship draws it in.
    function pushPods(sim) {
        const rocks = sim.field.rocks;
        for (let i = 0; i < sim.pods.length; i++) {
            const pod = sim.pods[i];
            if (!pod.flags || !pod.flags.mine) continue;
            for (let n = 0; n < rocks.length; n++) {
                const k = rocks[n];
                const dx = pod.x - k.x;
                const dy = pod.y - k.y;
                const min = k.r + M.POD_R;
                const d2 = dx * dx + dy * dy;
                if (d2 >= min * min) continue;
                const d = Math.sqrt(d2);
                const nx = d > 1e-3 ? dx / d : 1;
                const ny = d > 1e-3 ? dy / d : 0;
                const side = pod.vx * -ny + pod.vy * nx < 0 ? -1 : 1;
                pod.x = k.x + nx * min - ny * side * 0.8;
                pod.y = k.y + ny * min + nx * side * 0.8;
                const into = -(pod.vx * nx + pod.vy * ny);
                if (into > 0) {
                    pod.vx += nx * into;
                    pod.vy += ny * into;
                }
            }
        }
    }

    // Short words for a captain who does not know mining yet: once on arrival, and when the trigger is held in vain.
    function advise(sim, world, p) {
        const f = sim.field;
        if (!sim.flags.fieldHint && Math.hypot(p.x - f.x, p.y - f.y) < f.r + M.NEAR && !sim.cruise && wholeLeft(sim)) {
            sim.flags.fieldHint = true;
            const old = Object.keys(world.flags || {}).some(function (k) { return k.indexOf('mine.') === 0; });
            if (!old) H().msg(sim, 'startrader.mining.arrive');
        }
        if (!p.ctl.fire || !sim.rockTarget || sim.tick % 15 !== 0) return;
        const reach = gunReach(p);
        const info = targetInfo(sim);
        if (!info || info.state !== 'whole') return;
        if (reach <= 0) H().msgEvery(sim, 'rock_gun', 12, 'startrader.mining.no_gun', {}, 'warn');
        else if (!info.inRange) H().msgEvery(sim, 'rock_far', 8, 'startrader.mining.far', {}, 'warn');
    }

    // Once per simulation tick, after the traffic.
    function tick(sim, world) {
        const field = sim.field;
        if (!field) return;
        const DT = C().DT;
        const rocks = field.rocks;
        let due = null;
        for (let i = 0; i < rocks.length; i++) {
            const k = rocks[i];
            k.rot += k.spin * DT;
            if (k.state !== 'fuse') continue;
            k.fuse = Math.max(0, k.fuse - DT);
            if (k.fuse <= 1e-9) (due || (due = [])).push(k);
        }
        if (due) due.forEach(function (k) { burst(sim, world, k); });
        const p = sim.ents[0];
        if (p.hp > 0 && !p.flags.docking && (!sim.travel || sim.travel.phase === 'drop')) {
            bump(sim, p);
            if (sim.cruise) cruiseGuard(sim, p);
            advise(sim, world, p);
        }
        if (sim.pods.length) pushPods(sim);
        if (sim.rockTarget) {
            const k = find(sim, sim.rockTarget);
            if (!k || sim.target || Math.hypot(k.x - p.x, k.y - p.y) > M.LOCK_DROP) sim.rockTarget = null;
        }
    }

    // ---- the pod sweep -------------------------------------------------------------------------------------------

    const S = Object.freeze({
        RANGE: 1500, DRAW: 300, SLOW: 70, FAST: 170, STOP: 12, SKIP: 20, SIDE: 24, NODE: 12, CORNERS: 8, WAIT: 5
    });

    function sweepState(sim) {
        return sim.flags.podSweep || (sim.flags.podSweep = { pod: 0, until: 0, path: null, planT: -1, skip: [], again: false, tight: false, from: sim.t });
    }

    function liveNear(sim, skip) {
        const p = sim.ents[0];
        return sim.pods.filter(function (pod) {
            return pod.qty > 0 && pod.life > 1 && skip.indexOf(pod.id) < 0 && Math.hypot(pod.x - p.x, pod.y - p.y) <= S.RANGE;
        });
    }

    // Turns the sweep on or off. { ok, reason, text }: reason is null, 'no_pods', 'hold_full' or a reason of ST.sim ('ended', 'disabled', 'docking',
    // 'charging', 'busy'); text says it in words. ST.sim calls it with false on steering, docking, a jump and a quick travel.
    function setSweep(sim, on) {
        const p = sim.ents[0];
        delete sim.flags.podSweep;
        sim.sweep = false;
        if (!on) return { ok: true, reason: null, text: null };
        const no = function (reason, own) {
            return { ok: false, reason: reason, text: ST.util.text((own ? 'startrader.mining.' : 'startrader.sim.reason.') + reason, {}) };
        };
        if (sim.end || !(p.hp > 0)) return no('ended');
        if (p.disabled > 0) return no('disabled');
        if (p.flags.docking) return no('docking');
        if (sim.jump) return no('charging');
        if (sim.travel) return no('busy');
        if (!liveNear(sim, []).length) return no('no_pods', true);
        if (p.stats.cargo - (p.flags.payload || 0) < 1) return no('hold_full', true);
        sim.autopilot = false;
        sim.flags.dockOnArrive = null;
        ST.simFlight.dropCruise(sim, 'auto');
        sweepState(sim);
        sim.sweep = true;
        H().msg(sim, 'startrader.mining.sweep_on');
        return { ok: true, reason: null, text: null };
    }

    // Everything the sweep must fly round, with the distance the middle of the ship keeps; tight = just past it, for the gaps of a large hull.
    function obstacles(sim, p, tight) {
        const out = [];
        const add = function (x, y, c) { if (Math.hypot(x - p.x, y - p.y) < c + S.RANGE + 200) out.push({ x: x, y: y, c: c }); };
        if (sim.field) sim.field.rocks.forEach(function (k) { add(k.x, k.y, k.r + (tight ? p.stats.radius + 10 : p.stats.radius * 1.25 + S.SIDE)); });
        sim.bodies.forEach(function (b) { if (b.kind !== 'gate') add(b.x, b.y, (b.kind === 'star' ? 1.35 * b.r : b.r) + p.stats.radius + 60); });
        return out;
    }

    function freeLine(list, ax, ay, bx, by, slack) {
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        for (let i = 0; i < list.length; i++) {
            const o = list[i];
            const t = len2 > 0 ? ST.util.clamp(((o.x - ax) * dx + (o.y - ay) * dy) / len2, 0, 1) : 0;
            const c = o.c - slack;
            const ex = ax + dx * t - o.x;
            const ey = ay + dy * t - o.y;
            if (ex * ex + ey * ey < c * c) return false;
        }
        return true;
    }

    // A place next to an obstacle belongs outside of it.
    function outside(list, x, y) {
        let q = { x: x, y: y };
        for (let n = 0; n < 4; n++) {
            const o = list.find(function (k) { return Math.hypot(q.x - k.x, q.y - k.y) < k.c + 2; });
            if (!o) return q;
            const d = Math.hypot(q.x - o.x, q.y - o.y);
            q = { x: o.x + (d > 1 ? (q.x - o.x) / d : 1) * (o.c + 4), y: o.y + (d > 1 ? (q.y - o.y) / d : 0) * (o.c + 4) };
        }
        return q;
    }

    // The shortest way from the ship to (gx, gy) round the obstacles (A* over the corners around them): a list of points, the goal last, or
    // null when there is none.
    function route(list, sx, sy, gx, gy) {
        if (freeLine(list, sx, sy, gx, gy, 6)) return [{ x: gx, y: gy }];
        const nodes = [{ x: sx, y: sy }, { x: gx, y: gy }];
        list.forEach(function (o) {
            for (let i = 0; i < S.CORNERS; i++) {
                const a = i * TWO_PI / S.CORNERS;
                // the corners of a polygon whose sides stay outside of the circle
                const rad = (o.c + 2) / Math.cos(Math.PI / S.CORNERS);
                const q = { x: o.x + Math.cos(a) * rad, y: o.y + Math.sin(a) * rad };
                if (list.every(function (k) { return k === o || Math.hypot(q.x - k.x, q.y - k.y) >= k.c; })) nodes.push(q);
            }
        });
        const rest = nodes.map(function (q) { return Math.hypot(q.x - gx, q.y - gy); });
        const cost = nodes.map(function () { return Infinity; });
        const back = nodes.map(function () { return -1; });
        const done = nodes.map(function () { return false; });
        cost[0] = 0;
        for (;;) {
            let at = -1;
            for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i] < Infinity && (at < 0 || cost[i] + rest[i] < cost[at] + rest[at])) at = i;
            if (at < 0) return null;
            if (at === 1) break;
            done[at] = true;
            for (let i = 1; i < nodes.length; i++) {
                if (done[i]) continue;
                const c = cost[at] + Math.hypot(nodes[i].x - nodes[at].x, nodes[i].y - nodes[at].y);
                if (c < cost[i] && freeLine(list, nodes[at].x, nodes[at].y, nodes[i].x, nodes[i].y, at === 0 ? 6 : 1)) {
                    cost[i] = c;
                    back[i] = at;
                }
            }
        }
        const path = [];
        for (let i = 1; i > 0; i = back[i]) path.unshift({ x: nodes[i].x, y: nodes[i].y });
        return path;
    }

    // The way to a pod, or null when there is none for this ship. A ship that already stands too close to a rock leaves it first.
    function plan(list, p, goal) {
        const start = outside(list, p.x, p.y);
        const way = route(list, start.x, start.y, goal.x, goal.y);
        return way && Math.hypot(start.x - p.x, start.y - p.y) > S.NODE ? [start].concat(way) : way;
    }

    // A planned way stays good while the pod has not drifted off its end and nothing stands in it.
    function stillGood(list, p, path, goal) {
        const end = path[path.length - 1];
        if (Math.hypot(end.x - goal.x, end.y - goal.y) > 25) return false;
        let ax = p.x;
        let ay = p.y;
        for (let i = 0; i < path.length; i++) {
            if (!freeLine(list, ax, ay, path[i].x, path[i].y, 8)) return false;
            ax = path[i].x;
            ay = path[i].y;
        }
        return true;
    }

    // Keeps memo.path a good way to (x, y), planned anew twice a second at most; null when there is none.
    function follow(sim, p, memo, x, y) {
        if (!memo.path || sim.t - memo.planT >= 0.5) {
            let list = obstacles(sim, p, memo.tight);
            let goal = outside(list, x, y);
            if (!memo.path || !stillGood(list, p, memo.path, goal)) {
                memo.path = plan(list, p, goal);
                if (!memo.path || Math.hypot(goal.x - x, goal.y - y) > S.DRAW * 0.6) {
                    memo.tight = true;
                    list = obstacles(sim, p, true);
                    goal = outside(list, x, y);
                    memo.path = plan(list, p, goal) || memo.path;
                }
            }
            memo.planT = sim.t;
            // a corner is done as soon as the next one is in plain view
            while (memo.path && memo.path.length > 1 && freeLine(list, p.x, p.y, memo.path[1].x, memo.path[1].y, 2)) memo.path.shift();
        }
        const reach = Math.max(S.NODE, 16 / p.stats.turn);
        while (memo.path && memo.path.length > 1 && Math.hypot(memo.path[0].x - p.x, memo.path[0].y - p.y) < reach) memo.path.shift();
        return memo.path;
    }

    function wayLeft(p, path) {
        let left = Math.hypot(path[0].x - p.x, path[0].y - p.y);
        for (let i = 1; i < path.length; i++) left += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
        return left;
    }

    function pickPod(sim, st) {
        const p = sim.ents[0];
        const list = liveNear(sim, st.skip);
        let best = null;
        let bd = Infinity;
        list.forEach(function (pod) {
            const d = Math.hypot(pod.x - p.x, pod.y - p.y);
            const turn = Math.abs(wrap(Math.atan2(pod.y - p.y, pod.x - p.x) - p.heading));
            const cost = d + 60 * turn;
            if (cost < bd) { bd = cost; best = pod; }
        });
        st.pod = best ? best.id : 0;
        // time enough for the way there; a pod that takes longer is out of reach for some reason and is left for later
        st.until = sim.t + S.SKIP + (best ? Math.hypot(best.x - p.x, best.y - p.y) : 0) / Math.max(10, 0.2 * Math.min(S.FAST, p.stats.speed));
        st.path = null;
        st.tight = false;
        return best;
    }

    // Brings the ship to a stop; true when it stands.
    function brake(p) {
        const v = Math.hypot(p.vx, p.vy);
        const along = p.vx * Math.cos(p.heading) + p.vy * Math.sin(p.heading);
        p.ctl.face = null;
        p.ctl.turn = 0;
        p.ctl.boost = false;
        p.ctl.thrust = v <= S.STOP ? 0 : (along > 6 ? -1 : (along < -6 ? 0.6 : 0));
        return v <= S.STOP;
    }

    // One step of flying: towards the next point of the way, no faster than the way that is left allows.
    function flyTo(p, path) {
        const A = p.stats.accel;
        const left = wayLeft(p, path);
        const slow = ST.util.clamp(45 * p.stats.turn, 30, S.SLOW);   // a heavy ship takes the corners at walking pace
        const next = path[0];
        const d = Math.hypot(next.x - p.x, next.y - p.y);
        const face = Math.atan2(next.y - p.y, next.x - p.x);
        const v = p.vx * Math.cos(p.heading) + p.vy * Math.sin(p.heading);
        let want = Math.min(S.FAST, p.stats.speed, Math.hypot(S.SLOW, Math.sqrt(1.1 * A * Math.max(0, left - S.DRAW * 0.7))));
        if (path.length > 1 || d < 60) want = Math.min(want, Math.hypot(slow, Math.sqrt(A * d)));
        if (path.length > 1) {
            const bendAt = Math.abs(wrap(Math.atan2(path[1].y - next.y, path[1].x - next.x) - face));
            if (bendAt > 0.25) want = Math.min(want, Math.hypot(Math.min(40, slow), Math.sqrt(A * d)));
        }
        const off = Math.abs(wrap(face - p.heading));
        if (off > 0.35) want = Math.min(want, off > 1 ? 0 : 40);
        p.ctl.face = face;
        p.ctl.turn = 0;
        p.ctl.boost = false;
        p.ctl.thrust = v < want - 3 ? 1 : (v > want + 5 ? -1 : 0);
    }

    function endSweep(sim, code, level) {
        setSweep(sim, false);
        H().msg(sim, 'startrader.mining.' + code, {}, level);
    }

    // Steers the player's ship while sim.sweep is true; the autopilot calls it instead of its own work. It takes the pods one after the
    // other, flies round the rocks and stops when nothing is left, when the hold is full or when somebody opens fire.
    function sweep(sim, world) {
        const p = sim.ents[0];
        const st = sweepState(sim);
        const hits = p.flags.attackedBy;
        const shot = p.flags.killer > 1 ? hits[p.flags.killer] : undefined;
        if (shot !== undefined && shot > st.from) {
            endSweep(sim, 'sweep_attack', 'warn');
            return;
        }
        if (st.over) {
            // the sweep says once that the hold is full; the scoop need not repeat it for every pod that floats by
            if (st.over === 'hold_full') sim.flags.warnT.cargo_full = sim.t;
            if (brake(p) || sim.t - st.overT > S.WAIT) endSweep(sim, st.over, st.over === 'hold_full' ? 'warn' : 'info');
            return;
        }
        if (p.stats.cargo - ST.ships.cargoUsed(world.player, world) < 1) {
            st.over = 'hold_full';
            st.overT = sim.t;
            brake(p);
            return;
        }
        let pod = st.pod ? sim.pods.find(function (x) { return x.id === st.pod; }) : null;
        if (pod && sim.t > st.until) {
            st.skip.push(pod.id);
            pod = null;
        }
        if (!pod) pod = pickPod(sim, st);
        if (!pod && st.skip.length && !st.again) {
            st.again = true;
            st.skip = [];
            pod = pickPod(sim, st);
        }
        if (!pod) {
            st.over = 'swept';
            st.overT = sim.t;
            brake(p);
            return;
        }
        if (!follow(sim, p, st, pod.x, pod.y)) {
            st.until = 0;
            brake(p);
            return;
        }
        const near = Math.hypot(pod.x - p.x, pod.y - p.y);
        if (st.path.length === 1 && wayLeft(p, st.path) < S.NODE && near < S.DRAW) brake(p);
        else flyTo(p, st.path);
    }

    // For the aim assist: flies the ship round the rocks towards the locked one. False when the way there is straight.
    function around(sim, p, rock) {
        const f = sim.flags;
        if (!f.rockPath || f.rockPath.id !== rock.id) f.rockPath = { id: rock.id, path: null, planT: -1, tight: false };
        if (!follow(sim, p, f.rockPath, rock.x, rock.y) || f.rockPath.path.length < 2) return false;
        flyTo(p, f.rockPath.path);
        return true;
    }

    ST.simMining = {
        M: M,
        KINDS: KINDS,
        place: place,
        tick: tick,
        rayTest: rayTest,
        segTest: segTest,
        damage: damage,
        blast: blast,
        target: target,
        nearest: nearest,
        locked: locked,
        aimPoint: aimPoint,
        bend: bend,
        yieldOf: yieldOf,
        targetInfo: targetInfo,
        navPoint: navPoint,
        cluster: cluster,
        around: around,
        sweep: sweep,
        setSweep: setSweep
    };
})(typeof window !== 'undefined' ? window : globalThis);
