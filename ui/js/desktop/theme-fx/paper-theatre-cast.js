(function () {
    'use strict';

    // The soloists of the paper theatre: the professor with the hinged hat, sun and moon, the big foot, and the cow that rides
    // a unicycle over a rope between the tower and the giraffe. Everything is a function of the clock and of the moments kept
    // in `s` (see paper-theatre-scene.js), so a frozen frame can be repeated.

    const { clamp, mix, smooth, hash, swell, spring, hop } = window.AuraPaperTheatrePlan;
    const TAU = Math.PI * 2, HAT_EVERY = 34, STOMP_EVERY = 61;

    const blink = (t, seed) => { const beat = t * .23 + seed * 7.3, n = Math.floor(beat), at = hash(n + seed) * .8, k = (beat - n - at) / .045; return k > 0 && k < 1 ? Math.sin(Math.PI * k) : 0; };

    // ---- Professor -------------------------------------------------------------------------------------------------------------

    // What climbs out of the open head, `k` 0..1 = how far it is out, `q` = seconds since the hat opened.
    const INSIDE = [
        function fish(b, at, k, q, t) {
            for (let i = 0; i < 7; i++) {
                const age = q - .5 - i * .42; if (age < 0) continue;
                const far = age * (92 + i * 9), a = -1.25 + .34 * Math.sin(i * 2.4), x = at[0] + Math.cos(a) * far * .9 + 24 * Math.sin(age * 2 + i), y = at[1] + 30 + Math.sin(a) * far - 14 * Math.sin(age * 3.1 + i), size = Math.min(1, age * 1.6) * (.62 + .2 * hash(i));
                winged(b, 'carp', x, y, size, t + i * .3, Math.sin(age * 2 + i) * .2, 1);
            }
        },
        function arm(b, at, k, q, t) { b.sprite('wave', at[0] - 6, at[1] + 34, { turn: Math.sin(t * 7) * .24 * k, scale: .98, sy: spring(q / .9) * k + .02 }); },
        function nested(b, at, k, q, t, look, depth) { professor(b, { x: at[0], y: at[1] + 30, scale: .05 + .41 * spring(q / .8) * k, t: t + 3, look, open: smooth((q - 1.5) / .5) * smooth((6.4 - q) / .5), jaw: .5 + .5 * Math.sin(t * 9), q: q - 1.5, item: depth ? 1 : 2, depth: (depth || 0) + 1, lid: 0, turn: Math.sin(t * 2.2) * .06, flags: 0 }); },
        function works(b, at, k, q, t) {
            const parts = ['gear', 'spring', 'heart', 'key', 'bone', 'feather', 'button', 'gear', 'spring', 'heart', 'star', 'key'];
            for (let i = 0; i < parts.length; i++) {
                const age = q - .4 - i * .23; if (age < 0 || age > 2.6) continue;
                const vx = (hash(i * 3.1) - .45) * 270, x = at[0] + vx * age, y = at[1] + 26 - 420 * age + 300 * age * age;
                b.sprite(parts[i], x, y, { turn: age * (hash(i) - .5) * 14, scale: parts[i] === 'star' ? .4 : .95 });
            }
        },
        function dusting(b, at, k, q, t) { b.sprite('duster', at[0] + 20 + Math.sin(t * 8) * 34 * k, at[1] - 236 + (1 - k) * -330, { turn: Math.sin(t * 8) * .12, scale: .92 }); },
        function tea(b, at, k, q, t) { b.sprite('teapot', at[0], at[1] + 26 - Math.abs(Math.sin(t * 6)) * 26 * k, { turn: .26 * Math.sin(t * 3), scale: .05 + .9 * spring(q / .8) * k }); }
    ];

    // o: x, y, scale, t, look, open 0..1, jaw 0..1, q seconds since opening, item, lid, turn, flags (unread notices)
    function professor(b, o) {
        const place = { scale: o.scale, turn: o.turn || 0 }, on = (fx, fy) => b.spot('professor', o.x, o.y, place, fx, fy);
        const wrap = (fn, mouth) => fn(b, mouth, smooth(o.open), o.q, o.t, o.look, o.depth || 0);
        b.sprite('professor', o.x, o.y, place);
        b.eyes('professor', o.x, o.y, place, o.look, Math.max(o.lid || 0, blink(o.t, 1)), .5);
        if (o.jaw > .02) {
            const at = on(.517, .45), k = o.jaw * o.scale;
            b.disc(at[0], at[1] + 9 * k, 34 * o.scale, 15 * k, .07, .02, .03, 1);
            b.sprite('jaw', at[0], at[1] + 17 * k, { scale: o.scale, turn: place.turn, depth: .3 });
        }
        const hinge = on(.188, .158), opened = o.open > .02, tilt = place.turn - 1.16 * spring(o.open);
        if (!opened) { b.sprite('bowler-shut', hinge[0], hinge[1], { scale: o.scale, turn: place.turn }); return; }
        b.sprite('bowler', hinge[0], hinge[1], { scale: o.scale, turn: tilt });
        const mouth = on(.505, .02);
        if (o.flags && !o.depth) b.sprite('flag', mouth[0] - 62, mouth[1] + 36, { turn: Math.sin(o.t * 5) * .1, scale: .9, sy: .02 + .98 * smooth(o.open) });
        const inside = INSIDE[o.item % INSIDE.length];
        if (o.q < 90) wrap(inside, mouth);
        const brow = on(.505, .0644); b.sprite('brow', brow[0], brow[1], { scale: o.scale, turn: place.turn, depth: 0 });
    }

    function winged(b, name, x, y, scale, t, turn, face) {                 // a flying cut-out: one wing behind, one in front
        const beat = Math.sin(t * 11) * .62, flip = face < 0;
        b.sprite('wing', x + 4 * face * scale, y - 8 * scale, { scale: scale * .8, turn: (.5 + beat * .8) * face + turn, flip, tone: .84 });
        b.sprite(name, x, y, { scale, turn, flip });
        b.sprite('wing', x + 10 * face * scale, y - 6 * scale, { scale: scale * .86, turn: (.1 + beat) * face + turn, flip, depth: .6 });
    }

    function hat(t, s) {                                                   // when the head opens, and what comes out this time
        const n = Math.floor(t / HAT_EVERY), own = t - n * HAT_EVERY - 9, asked = t - s.at.professor;
        const pressed = asked < 7.4 ? { q: asked, item: s.count.professor + 1 } : null, q = pressed ? pressed.q : own, item = pressed ? pressed.item : n;
        let open = q < 0 ? 0 : smooth(q / .5) * smooth((7.2 - q) / .55);
        if (!pressed && s.unread) open = Math.max(open, .9);
        return { open, q: q < 0 || q > 7.4 ? 99 : q, item };
    }

    function drawProfessor(b, plan, s, t) {
        const p = plan.professor, h = hat(t, s), jump = hop(t, s.at.thump, .05) * 30, shock = swell(t, s.at.thump, .06, .9, .5), poke = s.nose || 0;
        const jaw = Math.max(h.open * (h.q < 3 ? 1 : .35 + .35 * Math.sin(t * 8)), shock, poke) * (h.open > .02 || shock > .02 || poke > .02 ? 1 : 0);
        s.boxes.professor = [p.x - 150 * p.scale, p.y - 480 * p.scale, 300 * p.scale, 440 * p.scale];
        professor(b, { x: p.x + poke * 18, y: p.y - jump + 5 * Math.sin(t * .9), scale: p.scale, t, look: s.look, open: h.open, jaw: clamp(jaw, 0, 1), q: h.q, item: h.item, lid: 0, turn: Math.sin(t * .62) * .022 + poke * .07 + (h.open > .1 ? Math.sin(t * 17) * .006 : 0), flags: s.unread });
    }

    // ---- Sun and moon -------------------------------------------------------------------------------------------------------------

    function drawSky(b, plan, s, t) {
        const p = plan.sky, age = t - s.at.sky, turning = age < 1.5 ? age / 1.5 : 1, spin = turning < 1 ? (1 - Math.pow(1 - turning, 3)) * TAU * 2 : 0, sneeze = s.tickle || 0;
        const name = s.sun ? 'sun' : 'moon', bob = 7 * Math.sin(t * .5), place = { scale: p.scale * (1 + .1 * Math.sin(Math.PI * turning) + .06 * sneeze), turn: Math.sin(t * .4) * .1 + spin + Math.sin(t * 38) * .05 * sneeze, depth: 1.5 };
        s.boxes.sky = [p.x - 116 * p.scale, p.y - 116 * p.scale, 232 * p.scale, 232 * p.scale];
        b.sprite(name, p.x, p.y + bob, place);
        b.eyes(name, p.x, p.y + bob, place, s.look, Math.max(blink(t, 2), sneeze * .8), .56);
    }

    // ---- The foot -------------------------------------------------------------------------------------------------------------------

    // Height of the sole above its resting place: the toes tap to the music, now and then the whole leg comes down.
    function footAt(plan, s, t) {
        const p = plan.foot, rest = p.y, ground = plan.F - 552 * p.scale, n = Math.floor(t / STOMP_EVERY), own = t - n * STOMP_EVERY - 41, asked = t - s.at.foot, q = asked < 4 ? asked : own;
        const beat = Math.pow(Math.abs(Math.sin(t * Math.PI * .5)), 3), dodge = s.cow ? 150 * smooth(1 - (Math.abs(s.cow[0] - p.x) - 70) / 150) : 0;
        let y = rest - 16 * beat - dodge;
        if (q >= 0 && q < 4) {
            const up = mix(y, rest - 190, smooth(q / .7));
            if (q < .8) y = up; else if (q < .98) y = mix(rest - 190, ground, Math.pow((q - .8) / .18, 2)); else if (q < 2.1) y = ground; else y = mix(ground, rest - 16 * beat, smooth((q - 2.1) / 1.6));
        }
        return { y, down: q >= .97 && q < 2.1, landed: q >= .98 && q < 4 ? t - q + .98 : -99, squash: q > .97 && q < 1.3 ? Math.sin((q - .97) / .33 * Math.PI) : 0 };
    }
    function drawFoot(b, plan, s, t) {
        const p = plan.foot, f = footAt(plan, s, t), size = 560 * p.scale;
        f.y -= swell(t, s.at.lent, .12, 1.15, .4) * 420 * p.scale;                 // it is busy with a window right now
        if (f.landed > s.at.thump + .2) { s.at.thump = f.landed; s.landed = true; }
        s.crushed = f.down ? [p.x - 100 * p.scale, p.x + 104 * p.scale] : null;
        s.boxes.foot = [p.x - 96 * p.scale, f.y + size - 260 * p.scale, 200 * p.scale, 260 * p.scale];
        b.sprite('foot', p.x, f.y + size * .05 * f.squash, { scale: p.scale, sy: 1 - .05 * f.squash, sx: 1 + .06 * f.squash, turn: Math.sin(t * .7) * .012, depth: 1.8 });
        const cuff = Math.max(f.y + 40, 34);
        b.sprite('cloud', p.x - 58 * p.scale, cuff - 14, { scale: .74 * p.scale, turn: .04 }); b.sprite('cloud', p.x + 74 * p.scale, cuff + 4, { scale: .62 * p.scale, flip: true });
    }

    // ---- Rope act ---------------------------------------------------------------------------------------------------------------------

    function ropeAct(b, plan, s, t) {
        const g = plan.giraffe, a = plan.rope.a; let end = plan.rope.b;
        if (plan.tower) {
            const p = plan.tower, sway = Math.sin(t * .55) * .02;
            b.sprite('tower', p.x, p.y, { scale: p.scale, turn: sway, depth: 1.2 });
            b.sprite('cloud', p.x + 6, p.y + 8, { scale: .62 }); a[1] = p.y - 118 * p.scale;
        }
        if (g) {
            const place = { scale: g.scale, flip: true, turn: Math.sin(t * .47) * .022 + .012 * Math.sin(t * 2.6) }, y = g.y - hop(t, s.at.thump, .3) * 20;
            end = b.spot('giraffe', g.x, y, place, .975, .272);
            s.boxes.giraffe = [end[0] - 10, end[1] - 130, 230, 330];
            s.giraffe = { place, y };
        }
        const cycle = t * .115, ride = .5 - .43 * Math.cos(cycle), way = Math.sin(cycle), dip = 20 * Math.min(1, ride * 6, (1 - ride) * 6), off = s.lift || 0;
        const at = q => { const pull = off > .02 ? 0 : dip * Math.min(q / ride, (1 - q) / (1 - ride)); return [mix(a[0], end[0], q), mix(a[1], end[1], q) + plan.rope.sag * 4 * q * (1 - q) + pull + (off > .02 ? 9 * Math.sin(q * Math.PI * 3) * Math.sin(t * 13) * Math.exp(-off * 3) : 0)]; };
        const points = []; for (let i = 0; i <= 34; i++) points.push(at(i / 34));
        b.rope(points, 10);
        if (g) { b.sprite('giraffe', g.x, s.giraffe.y, s.giraffe.place); b.eyes('giraffe', g.x, s.giraffe.y, s.giraffe.place, s.look, .34 + .5 * blink(t, 3), .6); }
        const spot = at(ride), face = clamp(way * 5, -1, 1), size = plan.narrow ? .72 : .8, jump = swell(t, s.at.cow, .3, .1, .4) * 90, run = ride * (end[0] - a[0]);
        s.cow = [spot[0], spot[1]];
        if (off >= .999) return;
        const lean = Math.sin(t * 1.7) * .10 + Math.sin(t * 2.9) * .05 + (jump ? (t - s.at.cow) / .8 * TAU : 0), x = spot[0] + (s.drift || 0), y = spot[1] - 6 - off * (s.liftHigh || 0) - jump, shrink = size * (1 - off * .72), turn = lean + off * 7;
        const rot = (dx, dy) => [x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * shrink, y - 36 * shrink + (dx * Math.sin(turn) + dy * Math.cos(turn)) * shrink];
        const hub = rot(0, 0), saddle = rot(0, -78), seat = rot(0, -70);
        b.sprite('wheel', hub[0], hub[1], { scale: shrink, turn: run / (36 * size) });
        b.sprite('fork', saddle[0], saddle[1], { scale: shrink, turn, sx: face < 0 ? -1 : 1, depth: .4 });
        const place = { scale: shrink, turn, flip: face < 0, sx: Math.max(.25, Math.abs(face)) };
        b.sprite('cow', seat[0], seat[1], place); b.eyes('cow', seat[0], seat[1], place, s.look, blink(t, 4), .62);
        s.boxes.cow = [x - 70 * size, y - 250 * size, 140 * size, 250 * size];
    }

    // ---- Winged eyes ----------------------------------------------------------------------------------------------------------------------

    function drawEyes(b, plan, s, t, dt, still) {
        plan.eyes.forEach((home, i) => {
            const goal = [home[0] + 58 * Math.sin(t * .31 + i * 2.1), home[1] + 34 * Math.sin(t * .47 + i * 1.3)], e = s.eyes[i] || (s.eyes[i] = { x: goal[0], y: goal[1], vx: 0, vy: 0 });
            if (still) { e.x = goal[0]; e.y = goal[1]; } else {
                const p = s.pointer; let ax = (goal[0] - e.x) * 5, ay = (goal[1] - e.y) * 5;
                if (p) { const dx = e.x - p[0], dy = e.y - p[1], d = Math.hypot(dx, dy) || 1; if (d < 150) { const f = (150 - d) * 26; ax += dx / d * f; ay += dy / d * f; } }
                e.vx = (e.vx + ax * dt) * Math.exp(-dt * 3.4); e.vy = (e.vy + ay * dt) * Math.exp(-dt * 3.4); e.x += e.vx * dt; e.y += e.vy * dt;
            }
            const scale = [1, .82, .7][i % 3] * (plan.narrow ? .8 : 1), beat = Math.sin(t * 8 + i * 2) * .5, y = e.y - beat * 6, turn = clamp(e.vx * .0012, -.4, .4), place = { scale, turn };
            b.sprite('wing', e.x - 34 * scale, y + 4 * scale, { scale: scale * .92, turn: beat + .1 }); b.sprite('wing', e.x + 34 * scale, y + 4 * scale, { scale: scale * .92, turn: -beat - .1, flip: true });
            b.sprite('eye', e.x, y, place); b.eyes('eye', e.x, y, place, s.look, blink(t, 5 + i), .5);
            s.boxes['eye' + i] = [e.x - 56 * scale, y - 40 * scale, 112 * scale, 80 * scale];
        });
    }

    window.AuraPaperTheatreCast = Object.freeze({ drawProfessor, drawSky, drawFoot, ropeAct, drawEyes, winged, blink });
})();
