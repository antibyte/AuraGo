(function () {
    'use strict';

    // Floor of the paper theatre: hills, the octopus at the grand piano and the parade of things on legs. One thing walks for
    // every open window (at least three), and everything steps to the beat of the piano.

    const { clamp, mix, smooth, hash, swell, spring, hop } = window.AuraPaperTheatrePlan;
    const BEAT = 1.92, TAU = Math.PI * 2;
    // name, distance from the hip up to the anchor, width between the hips, kind of legs
    const WALKERS = [['teapot', 4, 15, 0], ['typewriter', 6, 20, 1], ['sunpot', 4, 15, 2], ['alarm', 6, 13, 0], ['armchair', 4, 22, 1], ['snail', 6, 16, 2], ['bathtub', 8, 20, 1], ['globe', 6, 12, 0], ['helmet', 4, 14, 2]];
    const THIGH = 45, SHANK = 50;

    function bezier(p, q) { const r = 1 - q, a = r * r * r, b = 3 * r * r * q, c = 3 * r * q * q, d = q * q * q; return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]]; }

    function drawHills(b, plan) { for (let x = 260, i = 0; x < plan.W + 360; x += 560, i++) b.sprite('hills', x, plan.F + 6, { scale: .94, flip: i % 2 === 1, tone: .94, depth: .7 }); }

    // The octopus plays, holds the candles and conducts; without a connection it does not know how the piece goes on.
    function drawBand(b, plan, s, t) {
        const p = plan.piano, o = plan.octopus, k = p.scale, playing = s.online ? 1 : 0, rush = swell(t, s.at.octopus, .2, 2.4, .6), tempo = t * BEAT * (rush > .5 ? 2 : 1), hit = Math.pow(Math.abs(Math.sin(tempo * Math.PI)), 2), jump = hop(t, s.at.thump, .22) * 26;
        const px = p.x, py = p.y - jump * .8 - playing * (1.6 + 5 * rush) * hit, ox = o.x + 5 * Math.sin(tempo * Math.PI * .5) * playing, oy = o.y - jump - 5 * hit * playing;
        const root = [ox, oy - 34 * k], keys = [px - 212 * k, py - 132 * k], place = { scale: o.scale, turn: .05 * Math.sin(tempo * Math.PI * .5) * playing };
        const arm = (points, o2) => b.limb('tentacle', q => bezier(points, q), 18, o2), w = (f, a) => a * Math.sin(t * f);
        s.boxes.octopus = [ox - 90 * k, oy - 236 * k, 180 * k, 220 * k];
        // Behind: one arm with the candles, one that conducts, two that lie on the floor.
        const lamp = [ox - 104 * k + w(1.1, 8), oy - 232 * k + w(1.7, 10)];
        arm([[ox - 34 * k, root[1]], [ox - 150 * k, root[1] + 20], [ox - 160 * k, lamp[1] + 110 * k], [lamp[0], lamp[1] + 6]], { scale: .82 * k, flip: true, tone: .9 });
        b.sprite('candles', lamp[0], lamp[1] + 8, { scale: .82 * k, turn: w(1.7, .07) });
        const stick = [ox + 78 * k + 26 * Math.sin(tempo * Math.PI), oy - 262 * k - 22 * Math.abs(Math.sin(tempo * Math.PI))];
        arm([[ox + 26 * k, root[1]], [ox + 120 * k, root[1] - 40 * k], [ox + 40 * k, oy - 200 * k], stick], { scale: .66 * k, tone: .9 });
        b.sprite('piano', px, py, { scale: k, turn: .006 * rush * Math.sin(t * 30), depth: 1.4 });
        arm([[ox - 26 * k, root[1] + 8], [ox - 110 * k, plan.F + 8], [ox - 170 * k + w(.9, 10), plan.F - 4], [ox - 196 * k, plan.F - 58 * k + w(1.4, 16)]], { scale: .78 * k, flip: true });
        arm([[ox + 20 * k, root[1] + 10], [ox + 80 * k, plan.F + 14], [ox + 150 * k, plan.F + 4], [ox + 196 * k + w(1.1, 8), plan.F - 34 * k + w(1.9, 10)]], { scale: .7 * k });
        // In front: two arms that strike the keys in turn.
        for (let i = 0; i < 2; i++) {
            const down = playing ? Math.max(0, Math.sin(tempo * Math.PI + i * Math.PI)) : .5, tip = [keys[0] + (i ? 34 : 4) * k + w(2.3 + i, 5), keys[1] - 40 * k * down];
            arm([[ox + (i ? 30 : 8) * k, root[1] - 8], [ox + 50 * k, root[1] - (96 + i * 26) * k], [tip[0] - 14 * k, tip[1] - (84 + i * 14) * k], tip], { scale: .68 * k, depth: .7 });
        }
        b.sprite('octopus', ox, oy, place); b.eyes('octopus', ox, oy, place, s.look, window.AuraPaperTheatreCast.blink(t, 9), .55);
        if (!s.online) b.sprite('what', ox + 58 * k, oy - 262 * k + w(2, 6), { turn: w(2.2, .2), scale: 1.1 });
        const count = playing ? 6 : 0;
        for (let i = 0; i < count; i++) {
            const life = (t * (.13 + .1 * rush) + i / count) % 1, size = Math.min(1, life * 7, (1 - life) * 7) * .92, seed = Math.floor(t * .13 + i / count) + i * 5;
            b.sprite('note' + (1 + Math.floor(hash(seed) * 3)), px - 20 * k + 190 * k * (hash(seed + .3) - .4) + 30 * Math.sin(life * 9 + i), py - 236 * k - life * 330, { scale: size, turn: .35 * Math.sin(life * 11 + i) });
        }
    }

    // Knee and foot of one leg: the foot rests on the floor while the hip moves on, then it is lifted forward.
    function leg(b, kind, hip, ground, phase, stride, scale, tone, bent) {
        const f = ((phase % 1) + 1) % 1, stand = f < .56, q = stand ? f / .56 : (f - .56) / .44, x = hip[0] + stride * (stand ? .5 - q : -.5 + smooth(q)), y = ground - (stand ? 0 : Math.sin(Math.PI * q) * 20 * scale) - bent;
        const l1 = THIGH * scale, l2 = SHANK * scale, dx = x - hip[0], dy = y - hip[1], d = clamp(Math.hypot(dx, dy), 12 * scale, (l1 + l2) * .998), base = Math.atan2(dy, dx), inner = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), a = base - inner;
        const knee = [hip[0] + Math.cos(a) * l1, hip[1] + Math.sin(a) * l1], low = Math.atan2(hip[1] + Math.sin(base) * d - knee[1], hip[0] + Math.cos(base) * d - knee[0]);
        b.sprite('shank' + kind, knee[0], knee[1], { scale, turn: low - Math.PI / 2 + (stand ? 0 : .18 * Math.sin(Math.PI * q)), tone, depth: .5 });
        b.sprite('thigh' + kind, hip[0], hip[1], { scale, turn: a - Math.PI / 2, tone, depth: .5 });
    }

    function drawParade(b, plan, s, t) {
        const lane = plan.lane, room = plan.W + 280, count = clamp(s.windows, 3, plan.narrow ? 4 : 7), speed = 50 * lane.scale, z = lane.scale;
        s.walkers = [];
        for (let i = 0; i < 7; i++) {
            const known = s.troupe[i] || (s.troupe[i] = { shown: i < count ? 1 : 0 }), goal = i < count ? 1 : 0;
            known.shown = s.still ? goal : clamp(known.shown + (goal ? s.dt : -s.dt) * 1.4, 0, 1);
            if (known.shown <= 0) continue;
            const run = t * speed + i * room / count + 60 * Math.sin(i * 2.7), lap = Math.floor(run / room), x = run - lap * room - 140, kind = Math.floor(hash(i * 5.3 + lap * 1.7) * WALKERS.length) % WALKERS.length, [name, rise, wide, legs] = WALKERS[(kind + i) % WALKERS.length];
            const scare = clamp(1 - (t - (s.scared[i] || -99)) / 1.1, 0, 1), sink = (1 - spring(known.shown)) * 240, squashed = s.crushed && x > s.crushed[0] && x < s.crushed[1], phase = run / (74 * z) + i * .37, jump = hop(t, s.at.thump, Math.abs(x - plan.foot.x) * .0006) * 44 + Math.sin(Math.PI * scare) * 96;
            const ground = lane.y + sink + (i % 2) * 5, flat = squashed ? .2 : 1, high = ground - (88 * z + 3 * Math.cos(phase * TAU * 2)) * flat - jump, turn = .07 * Math.sin(phase * TAU) + scare * TAU * (scare > 0 ? 1 : 0), hipY = high + 2;
            leg(b, 1 + (legs + 1) % 3, [x + wide * z * .5, hipY], ground, phase + .5, 62 * z, z * (squashed ? .4 : 1), .8, jump);
            b.sprite(name, x, high + rise * z, { scale: z, turn, sy: squashed ? .3 : 1 + .03 * Math.cos(phase * TAU * 2), sx: squashed ? 1.35 : 1 });
            leg(b, 1 + (legs + 1) % 3, [x - wide * z * .5, hipY], ground, phase, 62 * z, z * (squashed ? .4 : 1), 1, jump);
            if (scare > .05) b.sprite('bang', x + 4, high - 128 * z, { scale: spring(1 - scare) * 1.1, turn: .1 });
            s.walkers.push([x - 56 * z, high - 100 * z, 112 * z, 190 * z, i]);
        }
    }

    function drawMoustache(b, plan, s, t) {                                // it belongs to the mouth that is the taskbar
        const twirl = clamp(1 - (t - s.at.moustache) / 1.3, 0, 1), x = plan.L * .5 + plan.W * .5, y = plan.F - (plan.narrow ? 16 : 23) - hop(t, s.at.thump, .02) * 16, size = plan.narrow ? 1 : 1.24;
        s.boxes.moustache = [x - 160 * size, y - 30, 320 * size, 44];
        b.sprite('moustache', x, y, { scale: size, turn: .02 * Math.sin(t * 1.3) + twirl * .16 * Math.sin(twirl * 24), sy: 1 + .10 * Math.sin(t * 2.1) + .5 * twirl * Math.abs(Math.sin(twirl * 16)), sx: 1 - .04 * Math.sin(t * 2.1) });
    }

    window.AuraPaperTheatreBand = Object.freeze({ drawHills, drawBand, drawParade, drawMoustache, WALKERS: WALKERS.length });
})();
