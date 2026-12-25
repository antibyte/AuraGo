// Regatta 88, the rules of the race. Pure: no DOM, no clock, no Math.random. The cabinet, the attract
// screen and the node test drive the same code; everything runs in fixed 1/60 s steps.
(function (root) {
    'use strict';

    var STEP = 1 / 60;
    var SEG = 4;                    // metres of course per segment
    var HALF = 12;                  // metres from lane centre to lane edge (player x is in these units)
    var LIMIT = 1.8;                // nothing leaves the fairway further than this
    var GRAVITY = 22;               // arcade gravity: swell crests launch the boat above roughly 56 m/s
    var TAU = Math.PI * 2;

    // Sections: [metres, curvature in 1/km (positive bends right), swell height in metres]. Hand-tuned.
    var LEGS = [
        {
            id: 'bay', sections: [
                [320, 0, 0], [300, 1.2, 0], [220, 0, 0], [320, -1.5, 0], [240, 0, 1.6],
                [300, 1.8, 0.4], [200, 0, 0], [260, -1.0, 0], [240, 0, 0]
            ]
        },
        {
            id: 'atolls', sections: [
                [220, 0, 0], [260, -2.0, 0], [380, 0, 3.0], [180, 2.4, 0], [180, -2.4, 0],
                [180, 2.0, 0], [240, 0, 2.2], [360, -1.6, 0.8], [240, 1.4, 0], [320, 0, 0]
            ]
        },
        {
            id: 'cliffs', sections: [
                [240, 0, 0], [320, 2.2, 0.6], [200, 0, 0], [380, -4.2, 0], [220, 0, 2.6],
                [180, 2.6, 0], [180, -2.8, 0], [340, 0, 3.4], [300, 1.8, 0.8], [200, -1.4, 0], [240, 0, 0]
            ]
        },
        {
            id: 'night', sections: [
                [220, 0, 0], [180, -2.6, 0], [180, 2.8, 0], [180, -2.8, 0], [260, 0, 1.8],
                [360, 4.3, 0], [240, 0, 0], [320, -2.2, 2.4], [200, 0, 3.2], [360, 1.6, 0], [300, 0, 0]
            ]
        },
        {
            id: 'dawn', sections: [
                [200, 0, 0], [380, 0.4, 3.6], [240, 2.8, 0], [180, -3.0, 0], [380, -4.4, 0.6],
                [220, 0, 2.4], [240, 3.0, 0], [200, -2.6, 0], [360, 0, 3.0], [360, 1.0, 0], [240, 0, 0]
            ]
        }
    ];

    // Time granted on entering each leg (seconds). The first is the start budget.
    var BUDGET = [63, 49, 32, 33, 35];
    var RIVAL_NAMES = ['VEGA', 'MIKO', 'LOLA', 'DUKE', 'SASHA', 'BRUNO', 'KAI'];
    var RIVAL_PACE = [72, 69, 66.5, 64.5, 62.5, 60, 57.5];
    var FINISH_BONUS = [30000, 20000, 14000, 10000, 7000, 5000, 3000, 2000];

    function mulberry(seed) {
        var a = seed >>> 0;
        var next = function () {
            a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        next.state = function () { return a; };
        return next;
    }

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

    // ---------------------------------------------------------------- course

    // Scenery per leg: [sprite, world width in metres, weight, nearest |x|, farthest |x|]
    var SCENERY = [
        [['palm', 15, 2, 1.9, 4], ['bar', 20, 1, 2.6, 5], ['lighthouse', 30, 1, 3.4, 8], ['yacht', 9, 3, 1.8, 4.5], ['fisher', 11, 1, 2.2, 5], ['rock', 14, 2, 2.4, 7], ['palms', 26, 1, 3.5, 8]],
        [['palms', 28, 5, 2.0, 6], ['palm', 18, 5, 1.6, 4], ['bar', 20, 1, 2.4, 4], ['yacht', 9, 2, 2.0, 5], ['rock', 12, 1, 3, 7]],
        [['rock', 26, 6, 1.9, 5], ['rock', 40, 2, 4, 10], ['palm', 14, 1, 2, 4], ['fisher', 11, 1, 2.5, 5], ['lighthouse', 32, 1, 4, 9]],
        [['lighthouse', 30, 2, 3, 9], ['fisher', 12, 3, 1.9, 4.5], ['yacht', 10, 4, 1.7, 4.5], ['bar', 20, 3, 2.4, 5], ['rock', 12, 1, 3, 7], ['buoy', 4, 2, 2, 4]],
        [['stand', 32, 6, 1.9, 2.6], ['yacht', 10, 3, 2.6, 5], ['palm', 16, 2, 3, 6], ['lighthouse', 30, 1, 4, 9], ['mark', 3.6, 3, 1.35, 1.6]]
    ];
    // Obstacles standing inside the lane, per leg: [count, sprites]
    var HAZARDS = [[1, ['yacht']], [3, ['yacht', 'rock']], [4, ['rock', 'rock', 'fisher']], [5, ['fisher', 'yacht', 'buoy']], [5, ['rock', 'yacht', 'fisher']]];
    var WIDTHS = { rock: 7, yacht: 6.5, fisher: 8, buoy: 3.6, mark: 3.4 };

    function buildCourse(seed) {
        var rng = mulberry((seed ^ 0x52454741) >>> 0);
        var curve = [];
        var height = [];
        var legStart = [];
        var i, l, s;
        for (l = 0; l < LEGS.length; l++) {
            legStart.push(curve.length * SEG);
            var sections = LEGS[l].sections;
            for (s = 0; s < sections.length; s++) {
                var sec = sections[s];
                var n = Math.round(sec[0] / SEG);
                var k = sec[1] / 1000 * (0.93 + rng() * 0.14);
                var amp = sec[2] * (0.92 + rng() * 0.16);
                // whole swells per section, so the water is level again where the next one begins
                var waves = Math.max(1, Math.round(n * SEG / 120));
                for (i = 0; i < n; i++) {
                    var u = (i + 0.5) / n;
                    var ease = smooth(u / 0.28) * smooth((1 - u) / 0.28);
                    curve.push(k * ease);
                    var env = smooth(u / 0.18) * smooth((1 - u) / 0.18);
                    height.push(amp * env * Math.sin(u * waves * TAU));
                }
            }
        }
        var finishZ = curve.length * SEG;
        legStart.push(finishZ);
        for (i = 0; i < 420; i++) { curve.push(0); height.push(0); }

        var count = curve.length;
        var objects = new Array(count);   // per segment: null or a list
        var obstacles = [];
        var gates = [];
        var add = function (z, sprite, x, w, extra) {
            var seg = Math.floor(z / SEG);
            if (seg < 0 || seg >= count) return null;
            var o = { z: z, x: x, sprite: sprite, w: w, hit: 0, flip: false };
            if (extra) for (var key in extra) o[key] = extra[key];
            (objects[seg] || (objects[seg] = [])).push(o);
            return o;
        };
        var solid = function (z, sprite, x, w, r) {
            var o = add(z, sprite, x, w, { r: r });
            if (o) obstacles.push(o);
            return o;
        };

        // the start gate, one arch of bunting per leg border and the finish
        add(84, 'start', 0, 56, { banner: 'start' });
        for (l = 1; l < LEGS.length; l++) add(legStart[l], 'start', 0, 56, { banner: 'leg', leg: l });
        add(finishZ, 'start', 0, 56, { banner: 'finish' });

        // stone arches over the lane among the red cliffs
        var cliffs = legStart[2], cliffsEnd = legStart[3];
        [0.2, 0.62, 0.9].forEach(function (f) {
            var z = Math.round((cliffs + (cliffsEnd - cliffs) * f) / SEG) * SEG;
            add(z, 'arch', 0, 104);
            solid(z + 0.5, null, -1.36, 0, 0.3);
            solid(z + 0.5, null, 1.36, 0, 0.3);
        });

        // gates to steer through, two or three per leg
        for (l = 0; l < LEGS.length; l++) {
            var span = legStart[l + 1] - legStart[l];
            var per = l === 0 ? 4 : 3;
            for (i = 0; i < per; i++) {
                var gz = legStart[l] + span * (0.14 + 0.78 * (i + 0.5 * rng()) / per);
                gz = Math.floor(gz / SEG) * SEG + 2;
                var gx = (rng() - 0.5) * 0.9;
                var gate = { z: gz, x: gx, done: false };
                gates.push(gate);
                add(gz, 'mark', gx - 0.44, WIDTHS.mark, { gate: gate });
                add(gz, 'mark', gx + 0.44, WIDTHS.mark, { gate: gate });
            }
        }
        gates.sort(function (a, b) { return a.z - b.z; });

        var clearOfGates = function (z) {
            for (var g = 0; g < gates.length; g++) if (Math.abs(gates[g].z - z) < 90) return false;
            for (var b = 0; b < legStart.length; b++) if (Math.abs(legStart[b] - z) < 90) return false;
            return true;
        };

        for (l = 0; l < LEGS.length; l++) {
            var from = legStart[l], to = legStart[l + 1];
            // hazards in the lane, spread out, never in front of a gate or border
            var want = HAZARDS[l][0];
            for (i = 0; i < want; i++) {
                var hz = from + (to - from) * ((i + 0.3 + rng() * 0.4) / want);
                if (!clearOfGates(hz) || (l === 0 && hz < 900)) continue;
                var kinds = HAZARDS[l][1];
                var kind = kinds[(rng() * kinds.length) | 0];
                var side = rng() < 0.5 ? -1 : 1;
                solid(hz, kind, side * (0.3 + rng() * 0.45), WIDTHS[kind], WIDTHS[kind] * 0.36 / HALF);
            }
            // red lane buoys on both edges, the harbour at night closer together
            var gap = l === 3 ? 28 : 40;
            for (var bz = from + 20; bz < to; bz += gap) {
                if (bz < 70) continue;
                solid(bz, 'buoy', -1.12, WIDTHS.buoy, 0.05);
                solid(bz, 'buoy', 1.12, WIDTHS.buoy, 0.05);
            }
            // scenery beside the lane
            var list = SCENERY[l];
            var total = 0;
            for (i = 0; i < list.length; i++) total += list[i][2];
            var step = l === 4 ? 30 : l === 2 ? 22 : 26;
            for (var z = from + 30; z < to + (l === LEGS.length - 1 ? 700 : 0); z += step * (0.7 + rng() * 0.6)) {
                var pick = rng() * total, e = 0;
                while (pick > list[e][2]) { pick -= list[e][2]; e++; }
                var item = list[e];
                var sgn = rng() < 0.5 ? -1 : 1;
                var w = item[1] * (0.85 + rng() * 0.3);
                var near = item[3] + w / HALF / 2 - 0.35;
                var x = sgn * (near + rng() * rng() * (item[4] - item[3]));
                if (item[0] === 'stand') x = sgn * (1.2 + w / HALF / 2 + rng() * 0.3);
                var nearBorder = false;
                for (var b = 0; b < legStart.length; b++) if (Math.abs(legStart[b] - z) < 40) nearBorder = true;
                if (nearBorder && Math.abs(x) < 4) continue;
                var o = add(z, item[0], x, w);
                if (o) o.flip = rng() < 0.5 && item[0] !== 'mark';
            }
        }
        obstacles.sort(function (a, b) { return a.z - b.z; });
        return {
            seg: SEG, half: HALF, count: count,
            curve: Float32Array.from(curve), height: Float32Array.from(height),
            legStart: legStart, legIds: LEGS.map(function (g) { return g.id; }),
            finishZ: finishZ, length: count * SEG,
            objects: objects, obstacles: obstacles, gates: gates
        };
    }

    function heightAt(course, z) {
        var f = z / SEG - 0.5;
        var i = Math.floor(f);
        if (i < 0) return 0;
        if (i >= course.count - 1) return 0;
        var t = f - i;
        return course.height[i] * (1 - t) + course.height[i + 1] * t;
    }

    function curveAt(course, z) {
        var i = Math.floor(z / SEG);
        return i >= 0 && i < course.count ? course.curve[i] : 0;
    }

    function legAt(course, z) {
        var l = 0;
        while (l < course.legStart.length - 2 && z >= course.legStart[l + 1]) l++;
        return l;
    }

    // ---------------------------------------------------------------- race

    function create(seed) {
        seed = (seed >>> 0) || 1;
        var rng = mulberry(seed);
        var course = buildCourse(seed);
        var acc = 0;
        var gateNext = 0, obstacleNext = 0;
        var held = { turbo: false, start: false };
        var latch = { turbo: false, start: false };
        var warned = 0;

        var player = {
            z: 0, pz: 0, x: 0, px: 0, v: 0, vx: 0, y: 0, py: 0, vy: 0, air: false, airTime: 0,
            rudder: 0, lean: 0, off: false, crash: 0, inv: 0, turbo: 0, slip: 0, rub: 0, spin: 0, ground: 0
        };
        var rivals = [];
        var state = {
            phase: 'ready', t: 0, round: 0, count: 0, time: BUDGET[0], leg: 0, score: 0, position: 8,
            charges: 3, chargeProgress: 0, overtakes: 0, cleanGates: 0, raceTime: 0, finishedAt: 0,
            result: null, player: player, rivals: rivals, events: [], alpha: 0
        };

        function emit(type, value) {
            if (state.events.length < 64) state.events.push({ type: type, value: value || 0 });
        }

        function grid() {
            var i;
            rivals.length = 0;
            var order = RIVAL_PACE.slice();
            for (i = order.length - 1; i > 0; i--) {
                var j = (rng() * (i + 1)) | 0;
                // only neighbours swap, so there is always one fast boat to chase
                if (j >= i - 1) { var t = order[i]; order[i] = order[j]; order[j] = t; }
            }
            for (i = 0; i < RIVAL_NAMES.length; i++) {
                var z = 12 + i * 6.5;
                var x = (i % 2 ? 0.48 : -0.48);
                rivals.push({
                    id: i, name: RIVAL_NAMES[i], z: z, pz: z, x: x, px: x, v: 0, y: 0, py: 0, lean: 0,
                    pace: order[i], line: x, aim: x, think: rng(), mistake: 6 + rng() * 14, slip: 0, passed: false, bump: 0, done: 0
                });
            }
        }

        function reset(round) {
            var keep = round > 0;
            var p = player;
            p.z = p.pz = 0; p.x = p.px = 0; p.v = p.vx = 0; p.y = p.py = p.vy = 0; p.air = false; p.airTime = 0;
            p.rudder = p.lean = 0; p.off = false; p.crash = p.inv = p.turbo = p.slip = p.rub = p.spin = 0; p.ground = 0;
            state.round = round;
            state.time = BUDGET[0] * factor();
            state.leg = 0; state.position = 8; state.charges = 3; state.chargeProgress = 0;
            state.raceTime = 0; state.finishedAt = 0; state.result = null;
            if (!keep) { state.score = 0; state.overtakes = 0; state.cleanGates = 0; }
            gateNext = 0; obstacleNext = 0; warned = 0;
            for (var i = 0; i < course.gates.length; i++) course.gates[i].done = false;
            for (i = 0; i < course.obstacles.length; i++) course.obstacles[i].hit = 0;
            grid();
        }

        function factor() { return Math.pow(0.95, state.round); }

        function countdown() {
            state.phase = 'count';
            state.count = 3.4;
            emit('count', 3);
        }

        function refill(part) {
            if (state.charges >= 3) { state.chargeProgress = 0; return; }
            state.chargeProgress += part;
            if (state.chargeProgress >= 1) {
                state.chargeProgress -= 1;
                state.charges++;
                emit('refill', state.charges);
            }
        }

        function crash(strength) {
            var p = player;
            p.crash = 1.35;
            p.inv = 3.2;
            p.turbo = 0;
            p.v = Math.max(14, p.v * (strength ? 0.3 : 0.5));
            p.vx = -p.x * 9;
            p.spin = p.x >= 0 ? 1 : -1;
            emit('crash', strength);
        }

        function movePlayer(input) {
            var p = player;
            var racing = state.phase === 'race';
            var steer = racing && p.crash <= 0 ? clamp(input.steer || 0, -1, 1) : 0;
            var throttle = racing && p.crash < 0.55 && !!input.throttle;
            var brake = racing && !!input.brake;

            if (racing && latch.turbo && state.charges > 0 && p.turbo <= 0.25 && p.crash <= 0) {
                state.charges--;
                p.turbo = 2.4;
                p.v += 9;
                emit('turbo', state.charges);
            }
            latch.turbo = false;

            var top = 72 + state.round * 6;
            var vmax = top + (p.turbo > 0 ? 24 : 0) + p.slip * 8;
            if (p.turbo > 0) throttle = p.crash <= 0;
            if (throttle) {
                if (p.v < vmax) p.v = Math.min(vmax, p.v + (9 + 24 * Math.max(0, 1 - p.v / vmax) + (p.turbo > 0 ? 30 : 0)) * STEP);
                else p.v -= (p.v - vmax) * 1.1 * STEP;
            } else {
                p.v -= (5 + p.v * 0.12) * STEP;
            }
            if (brake) p.v -= 38 * STEP;
            p.off = Math.abs(p.x) > 1.08;
            if (p.off && !p.air) {
                var cap = 32;
                if (p.v > cap) p.v -= (p.v - cap) * 1.6 * STEP;
                if (p.turbo > 0) p.turbo = Math.min(p.turbo, 0.2);
            }
            if (state.phase === 'finish') p.v += (24 - p.v) * 0.8 * STEP;
            if (state.phase === 'over') p.v -= p.v * 1.1 * STEP;
            p.v = clamp(p.v, 0, 120);

            p.rudder += (steer - p.rudder) * Math.min(1, 9 * STEP);
            var bite = Math.min(1, p.v / 26);
            var k = curveAt(course, p.z);
            var grip = p.air ? 0.5 : 5.2 - Math.min(2.2, Math.abs(k) * p.v * p.v / 12);
            p.vx += (p.rudder * 25 * bite - p.vx) * Math.min(1, grip * STEP);
            var drift = -k * p.v * p.v * 0.8 * (p.air ? 0.6 : 1);
            var x = p.x + (p.vx + drift) * STEP / HALF;
            if (state.phase === 'finish' || state.phase === 'over') x += (0 - x) * 1.5 * STEP;
            if (p.crash > 0) x += (clamp(x, -0.55, 0.55) - x) * 2.4 * STEP;
            if (x > LIMIT || x < -LIMIT) { p.vx = 0; x = clamp(x, -LIMIT, LIMIT); }
            p.x = x;
            // the boat leans with the rudder and a little with the slide
            var lean = clamp(p.rudder * 0.85 + drift / 45, -1, 1);
            p.lean += (lean - p.lean) * Math.min(1, 10 * STEP);

            var before = p.z;
            p.z = Math.min(p.z + p.v * STEP, course.length - 1200);

            var ground = heightAt(course, p.z);
            if (p.air) {
                p.airTime += STEP;
                p.vy -= GRAVITY * STEP;
                p.y += p.vy * STEP;
                if (p.y <= ground) {
                    var impact = clamp((p.airTime - 0.1) * 1.6, 0, 1);
                    p.y = ground;
                    p.air = false;
                    p.vy = 0;
                    if (p.airTime > 0.22) {
                        emit('land', impact);
                        p.v *= 1 - impact * 0.03 - Math.abs(p.rudder) * 0.02;
                        if (racing && p.airTime > 0.32) {
                            var points = Math.round(p.airTime * 20) * 100;
                            state.score += points;
                            emit('jump', points);
                            refill(0.5);
                        }
                    }
                    p.airTime = 0;
                }
            } else {
                var free = p.y + p.vy * STEP - GRAVITY * STEP * STEP;
                if (p.v > 46 && ground < free - 0.004) {
                    p.air = true;
                    p.airTime = 0;
                    p.y = free;
                    emit('lift');
                } else {
                    p.vy = (ground - p.y) / STEP;
                    p.y = ground;
                }
            }
            p.ground = ground;
            p.crash = Math.max(0, p.crash - STEP);
            p.inv = Math.max(0, p.inv - STEP);
            p.turbo = Math.max(0, p.turbo - STEP);
            p.rub = Math.max(0, p.rub - STEP);
            return before;
        }

        function collide(before) {
            var p = player;
            var list = course.obstacles;
            while (obstacleNext < list.length && list[obstacleNext].z < before) obstacleNext++;
            for (var i = obstacleNext; i < list.length && list[i].z <= p.z; i++) {
                var o = list[i];
                if (p.inv > 0 || p.y - p.ground > 2.4) continue;
                if (Math.abs(p.x - o.x) < o.r + 0.13) {
                    o.hit = state.t;
                    crash(o.sprite === 'buoy' ? 0 : 1);
                }
            }
            while (gateNext < course.gates.length && course.gates[gateNext].z <= p.z) {
                var g = course.gates[gateNext++];
                var d = Math.abs(p.x - g.x);
                if (d < 0.36) {
                    g.done = true;
                    state.cleanGates++;
                    state.score += 1500;
                    emit('gate', 1500);
                    refill(0.5);
                } else if (d < 0.53 && p.inv <= 0 && p.y - p.ground < 2) {
                    p.v *= 0.86;
                    p.vx += (p.x > g.x ? 1 : -1) * 5;
                    emit('bump');
                }
            }
        }

        function moveRival(r) {
            var p = player;
            var d = r.z - p.z;
            var k = curveAt(course, r.z + 30);
            var target = r.pace + state.round * 5.5 - Math.abs(k) * 1100;
            var leg = legAt(course, r.z);
            target *= leg === 0 ? 0.93 : leg === 1 ? 0.965 : 1;
            // a gentle leash keeps the field in the race without cheating near the player
            if (d > 160) target *= d > 420 ? 0.82 : 0.92;
            else if (d < -180) target *= d < -500 ? 1.16 : 1.07;

            r.think -= STEP;
            r.mistake -= STEP;
            if (r.think <= 0) {
                r.think = 0.25 + rng() * 0.3;
                var aim = r.line;
                if (rng() < 0.06) r.line = (rng() - 0.5) * 1.3;
                // cut the inside of the coming bend
                aim += clamp(k * 220, -0.5, 0.5);
                // fair blocking: move in front of a player who is closing, but not at the last moment
                if (d > 9 && d < 34 && p.v > r.v && rng() < 0.55) aim = aim * 0.4 + p.x * 0.6;
                for (var j = 0; j < rivals.length; j++) {
                    var q = rivals[j];
                    var gap = q.z - r.z;
                    if (q !== r && gap > 0 && gap < 28 && Math.abs(q.x - aim) < 0.36) aim = q.x + (q.x > 0 ? -0.55 : 0.55);
                }
                if (d < 0 && d > -26 && Math.abs(p.x - aim) < 0.4) aim = p.x + (p.x > 0 ? -0.6 : 0.6);
                var list = course.obstacles;
                for (var i = lowerBound(list, r.z); i < list.length && list[i].z < r.z + 75; i++) {
                    var o = list[i];
                    if (o.sprite && o.sprite !== 'buoy' && Math.abs(o.x - aim) < o.r + 0.22) aim = o.x + (o.x > 0 ? -0.62 : 0.62);
                }
                r.aim = clamp(aim, -0.86, 0.86);
            }
            if (r.mistake <= 0) {
                if (r.mistake < -1.1) r.mistake = 9 + rng() * 14;
                else {
                    target *= 0.82;
                    r.aim = r.line > 0 ? 1.0 : -1.0;
                }
            }
            if (r.bump > 0) { r.bump -= STEP; target *= 0.94; }
            r.v += clamp(target - r.v, -30 * STEP, (13 + 9 * Math.max(0, 1 - r.v / 40)) * STEP);
            var dx = clamp((r.aim - r.x) * 2.2, -1.05, 1.05);
            r.x = clamp(r.x + dx * STEP * Math.min(1, r.v / 30), -1.2, 1.2);
            r.lean += (clamp(dx * 0.9 - k * 90, -1, 1) - r.lean) * Math.min(1, 6 * STEP);
            r.z = Math.min(r.z + r.v * STEP, course.length - 100);
            r.y = heightAt(course, r.z);
            if (!r.done && r.z >= course.finishZ) r.done = state.raceTime;
        }

        function lowerBound(list, z) {
            var lo = 0, hi = list.length;
            while (lo < hi) {
                var mid = (lo + hi) >> 1;
                if (list[mid].z < z) lo = mid + 1; else hi = mid;
            }
            return lo;
        }

        function contacts() {
            var p = player;
            var slip = 0;
            for (var i = 0; i < rivals.length; i++) {
                var r = rivals[i];
                var d = r.z - p.z;
                var dx = p.x - r.x;
                if (Math.abs(d) < 4.6 && Math.abs(dx) < 0.36 && p.y - p.ground < 1.5) {
                    var s = dx >= 0 ? 1 : -1;
                    var push = (0.36 - Math.abs(dx)) * 0.5;
                    p.x = clamp(p.x + s * push, -LIMIT, LIMIT);
                    r.x = clamp(r.x - s * push, -1.2, 1.2);
                    p.vx += s * 1.2;
                    if (d > 1.5 && p.v > r.v) { p.v = r.v * 0.97; r.v += 2; }
                    else if (d < -1.5 && r.v > p.v) { r.v = p.v * 0.96; r.bump = 0.6; }
                    if (p.rub <= 0) { p.rub = 0.5; emit('rub', s); }
                }
                if (d > 4 && d < 42 && Math.abs(dx) < 0.3 && r.v > 30) slip = 1;
                var ahead = d > 0;
                if (!ahead && !r.passed) {
                    r.passed = true;
                    if (state.phase === 'race' && state.raceTime > 3) {
                        state.overtakes++;
                        state.score += 500;
                        emit('overtake', 500);
                    }
                } else if (ahead && r.passed && d > 8) {
                    r.passed = false;
                }
            }
            p.slip = clamp(p.slip + (slip && p.v > 40 ? 1.4 : -1.8) * STEP, 0, 1);
        }

        function standings() {
            var p = player;
            var pos = 1;
            for (var i = 0; i < rivals.length; i++) if (rivals[i].z > p.z) pos++;
            state.position = pos;
        }

        function finish() {
            var table = rivals.map(function (r) { return { id: r.id, name: r.name, z: r.done ? 1e7 - r.done : r.z }; });
            table.push({ id: -1, name: '', z: 1e7 - state.raceTime });
            table.sort(function (a, b) { return b.z - a.z; });
            var place = 1;
            for (var i = 0; i < table.length; i++) if (table[i].id === -1) place = i + 1;
            var timeBonus = Math.floor(state.time) * 1000;
            var placeBonus = FINISH_BONUS[place - 1] || 0;
            state.score += timeBonus + placeBonus;
            state.position = place;
            state.result = {
                place: place, raceTime: state.raceTime, timeLeft: state.time, timeBonus: timeBonus, placeBonus: placeBonus,
                table: table.map(function (e) { return e.id; })
            };
            state.phase = 'finish';
            state.finishedAt = state.t;
            player.turbo = 0;
            emit('finish', place);
        }

        function tick(input) {
            var p = player;
            state.t += STEP;
            p.pz = p.z; p.px = p.x; p.py = p.y;
            for (var i = 0; i < rivals.length; i++) { var r = rivals[i]; r.pz = r.z; r.px = r.x; r.py = r.y; }

            var start = latch.start;
            latch.start = false;
            if (state.phase === 'ready') {
                latch.turbo = false;
                if (start) countdown();
                return;
            }
            if (state.phase === 'count') {
                latch.turbo = false;
                var was = Math.ceil(state.count - 0.4);
                state.count -= STEP;
                var now = Math.ceil(state.count - 0.4);
                if (now !== was && now > 0) emit('count', now);
                if (state.count <= 0.4) {
                    state.phase = 'race';
                    state.t = Math.max(state.t, 0);
                    emit('go');
                }
                return;
            }
            if (start && (state.phase === 'over' || state.phase === 'finish') && state.t - state.finishedAt > 2.2) {
                reset(state.phase === 'finish' ? state.round + 1 : 0);
                countdown();
                return;
            }

            var before = movePlayer(input);
            if (state.phase === 'race') collide(before);
            for (i = 0; i < rivals.length; i++) moveRival(rivals[i]);
            if (state.phase !== 'race') return;

            contacts();
            standings();
            state.raceTime += STEP;
            state.score += p.v * STEP * (p.off ? 0.2 : 1);
            state.time -= STEP;

            var leg = legAt(course, p.z);
            if (leg > state.leg) {
                state.leg = leg;
                var extra = BUDGET[leg] * factor();
                state.time += extra;
                warned = 0;
                emit('leg', Math.round(extra));
            }
            if (p.z >= course.finishZ) { finish(); return; }
            if (state.time <= 10) {
                var sec = Math.ceil(state.time);
                if (sec !== warned && sec > 0) { warned = sec; emit('warn', sec); }
            }
            if (state.time <= 0) {
                state.time = 0;
                state.phase = 'over';
                state.finishedAt = state.t;
                p.turbo = 0;
                emit('over');
            }
        }

        var idle = { steer: 0, throttle: false, brake: false, turbo: false, start: false };

        function step(dt, input) {
            input = input || idle;
            // presses are latched, so a tap between two fixed steps is never lost
            if (input.turbo && !held.turbo) latch.turbo = true;
            if (input.start && !held.start) latch.start = true;
            held.turbo = !!input.turbo;
            held.start = !!input.start;
            acc += clamp(+dt || 0, 0, 0.1);
            while (acc >= STEP - 1e-9) {
                acc -= STEP;
                tick(input);
            }
            state.alpha = clamp(acc / STEP, 0, 1);
            return state;
        }

        reset(0);
        return {
            seed: seed, state: state, course: course, step: step,
            heightAt: function (z) { return heightAt(course, z); },
            curveAt: function (z) { return curveAt(course, z); },
            legAt: function (z) { return legAt(course, z); },
            // lets the cabinet show any stretch of the race at once (attract screen, photographs)
            warp: function (z, v) {
                var p = player;
                z = clamp(z, 0, course.finishZ - 1);
                if (state.phase === 'ready' || state.phase === 'count') { state.phase = 'race'; state.raceTime = 5; }
                var shift = z - p.z;
                p.z = p.pz = z; p.v = v == null ? 68 : v; p.y = p.py = heightAt(course, z); p.vy = 0; p.air = false;
                state.leg = legAt(course, z);
                for (var i = 0; i < rivals.length; i++) {
                    var r = rivals[i];
                    r.z = r.pz = z + 14 + (r.z - (p.z - shift)) * 0.5 + i * 9 - 20;
                    r.v = p.v - 6; r.passed = r.z < z;
                }
                obstacleNext = lowerBound(course.obstacles, z);
                gateNext = lowerBound(course.gates, z);
                standings();
            }
        };
    }

    // ---------------------------------------------------------------- computer drivers

    // 'ace' drives the attract screen and proves the course can be beaten; 'beginner' reacts late and
    // steers in full strokes, as a first-time player does.
    function driver(sim, profile) {
        var novice = profile === 'beginner';
        var course = sim.course;
        var input = { steer: 0, throttle: true, brake: false, turbo: false, start: false };
        var wait = 0, seenX = 0, seenK = 0;
        return function (dt) {
            var s = sim.state, p = s.player;
            var step = dt == null ? STEP : dt;
            input.turbo = false;
            input.start = s.phase === 'ready';
            input.throttle = true;
            input.brake = false;
            if (novice) {
                wait -= step;
                if (wait <= 0) {
                    wait = 0.42;
                    // what was seen is acted on one beat later
                    var want = seenX * -1 + seenK * 190;
                    input.steer = want > 0.3 ? 1 : want < -0.3 ? -1 : 0;
                    if (Math.abs(seenX) < 0.35 && Math.abs(seenK) < 0.001) input.steer = 0;
                    seenX = p.x;
                    seenK = sim.curveAt(p.z + 25);
                }
                return input;
            }
            var look = p.z + p.v * 0.35;
            var k = sim.curveAt(look);
            var target = clamp(k * 90, -0.35, 0.35);
            var gates = course.gates;
            for (var g = 0; g < gates.length; g++) {
                var gd = gates[g].z - p.z;
                if (gd > 0 && gd < 130) { target = gates[g].x; break; }
            }
            var rivals = s.rivals;
            for (var i = 0; i < rivals.length; i++) {
                var rd = rivals[i].z - p.z;
                if (rd > 0 && rd < 20 && Math.abs(rivals[i].x - target) < 0.4) target = rivals[i].x + (rivals[i].x > 0 ? -0.55 : 0.55);
            }
            var list = course.obstacles;
            var lo = 0, hi = list.length;
            while (lo < hi) { var mid = (lo + hi) >> 1; if (list[mid].z < p.z) lo = mid + 1; else hi = mid; }
            for (i = lo; i < list.length && list[i].z < p.z + p.v * 1.3; i++) {
                var o = list[i];
                if (o.sprite && o.sprite !== 'buoy' && Math.abs(o.x - target) < o.r + 0.25) target = o.x + (o.x > 0 ? -0.62 : 0.62);
            }
            target = clamp(target, -0.75, 0.75);
            var feed = sim.curveAt(p.z + p.v * 0.12) * p.v * p.v * 0.8 / 25;
            input.steer = clamp(feed + (target - p.x) * 2.4 - p.vx * 0.035, -1, 1);
            input.turbo = s.charges > 0 && p.turbo <= 0 && s.phase === 'race' && Math.abs(k) < 0.001 &&
                Math.abs(sim.curveAt(p.z + 150)) < 0.0015 && Math.abs(p.x) < 0.8 && s.raceTime > 4;
            return input;
        };
    }

    root.SysWorldRegattaSim = {
        STEP: STEP, SEG: SEG, HALF: HALF, LIMIT: LIMIT,
        create: create, driver: driver
    };
})(typeof window !== 'undefined' ? window : globalThis);
