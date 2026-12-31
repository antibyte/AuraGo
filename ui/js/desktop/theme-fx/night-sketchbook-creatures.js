(function () {
    'use strict';

    // The inhabitants of the sheet: the gopher who winches up the moon and falls asleep over it, the mechanical whale, the
    // sheep, the cat, the moth, the snail and a paper plane. Each draws itself for one moment `s` with the brush of the scene.

    const TAU = Math.PI * 2, CREAM = [.957, .906, .784], WATER = [.62, .79, .95], GOLD = [.98, .80, .42], CORAL = [.90, .42, .34], NAVY = [.02, .10, .29];
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const frac = v => v - Math.floor(v), mix = (a, b, k) => a + (b - a) * k;
    const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
    const seeded = n => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);

    // Letters that rise from a sleeper.
    function snore(b, x, y, t, amount, side = 1) {
        for (let i = 0; i < 3; i++) {
            const k = frac(t / 3.6 + i / 3);
            b.tag('zed', x + side * (k * 20 + Math.sin(k * 7 + i) * 3), y - k * 34, 8 + k * 9, Math.sin(k * Math.PI) * .9 * amount, side * (.25 - k * .3));
        }
    }

    // ---- the moon on the winch: 40 seconds, from cranking to the startled awakening ----
    const STORY = 40, CRANK = 11, LOOK = 15, YAWN = 18, WAKE = 37, POSES = [-.70, .98, 2.37, 3.21];
    function lowered(p) {                                               // 0 = moon at the top, 1 = rope run out
        if (p < CRANK) { const k = p / CRANK, notch = k * 22; return 1 - smooth(0, 1, (Math.floor(notch) + smooth(.1, .8, frac(notch))) / 22); }
        if (p < YAWN) return 0;
        if (p < WAKE) { const x = (p - YAWN) / (WAKE - YAWN) * 6; return (Math.floor(x) + smooth(.72, 1, frac(x))) / 6; }
        return 1;
    }
    function moonPhase(date) { return frac((date.getTime() / 86400000 - 10962.76) / 29.530588); }   // 0 = new moon, .5 = full moon

    function moon(b, s, P, memory) {
        const p = frac((s.t + memory.story) / STORY) * STORY, k = lowered(p), drop = P.moon.drop * k, r2 = 33, r1 = 23.5;
        const c2 = P.pulley, c1 = P.pulleySmall, x = P.moon.x, hang = P.moon.y - 98 + drop;
        b.birth(c2.x, 92);
        b.sprite('bracket', c2.x, c2.y);
        const rope = [];
        if (c1) {
            const d = Math.atan2(c2.y - c1.y, c2.x - c1.x), far = Math.hypot(c2.x - c1.x, c2.y - c1.y), n = d - Math.PI / 2 - Math.asin((r2 - r1) / far);
            rope.push([c1.x - r1, P.winch.y - 78], [c1.x - r1, c1.y]);
            for (let i = 1; i <= 6; i++) { const a = -Math.PI + (n + Math.PI) * i / 6; rope.push([c1.x + Math.cos(a) * r1, c1.y + Math.sin(a) * r1]); }
            for (let i = 0; i <= 12; i++) { const a = n * (1 - i / 12); rope.push([c2.x + Math.cos(a) * r2, c2.y + Math.sin(a) * r2]); }
        } else for (let i = 0; i <= 14; i++) { const a = -Math.PI * (1 - i / 14); if (!i) rope.push([c2.x - r2, -8]); rope.push([c2.x + Math.cos(a) * r2, c2.y + Math.sin(a) * r2]); }
        const sway = Math.sin(s.t * .83) * .022 + Math.sin(s.t * .47 + 1) * .014, length = Math.max(8, hang - c2.y);
        const hx = x - Math.sin(sway) * length, hy = c2.y + Math.cos(sway) * length;
        rope.push([hx, hy + 2]);
        if (c1) b.sprite('pulley-small', c1.x, c1.y, { turn: -drop / r1 });
        b.sprite('pulley', c2.x, c2.y, { turn: drop / r2 });
        b.rope(rope, 6.6, drop);
        const cx = hx - Math.sin(sway) * 97, cy = hy + Math.cos(sway) * 97, lit = .35 + .65 * s.night;
        const phase = moonPhase(s.date), full = .5 - .5 * Math.cos(phase * TAU);
        b.glow(cx, cy, 150, [.80, .82, .70], .34 * lit * (.35 + .65 * full));
        b.moon(cx, cy, sway, phase);
        b.sprite('hook', hx, hy, { turn: sway });
        memory.moonAt = { x: cx, y: cy };
        if (P.winch) gopher(b, s, P, p, k);
    }

    function gopher(b, s, P, p, k) {
        b.birth(P.winch.x, P.winch.y);
        b.sprite('winch', P.winch.x, P.winch.y);
        // Four poses per turn: the crank rests in each and jumps to the next, together with the paws.
        const turn = (1 - k) * TAU * 10, g = P.gear, x = g.x + 37, y = P.gopher.y + 2, quarter = (1 - k) * 40, step = Math.floor(quarter + 1e-6), pull = smooth(.45, 1, quarter - step);
        const pose = n => POSES[((n % 4) + 4) % 4] + Math.floor(n / 4) * TAU, angle = mix(pose(step), pose(step + 1), pull), busy = p < CRANK;
        b.sprite('gear16', g.x, g.y, { turn: -angle });
        const frame = busy ? ((pull > .55 ? step + 1 : step) % 4) + 1 : p < LOOK ? 5 : p < YAWN ? 6 : p < WAKE ? 7 : 8;
        const breath = busy ? Math.abs(Math.sin(turn)) * .014 : Math.sin(s.t * (p > YAWN && p < WAKE ? 1.5 : 2.4)) * .010, jump = p >= WAKE ? Math.abs(Math.sin((p - WAKE) * 5.2)) * 7 * (1 - (p - WAKE) / 3) : 0;
        const nod = p >= YAWN && p < WAKE ? Math.sin(s.t * .75) * .025 + .02 : 0;
        b.sprite('gopher' + frame, x, y - jump, { flip: true, sx: 1 - breath, sy: 1 + breath, turn: nod });
        b.sprite('crank', g.x, g.y, { turn: Math.PI - angle, scale: .62 });
        if (p > YAWN + 1 && p < WAKE) snore(b, x - 14, y - 118, s.t, smooth(YAWN + 1, YAWN + 3, p) * (1 - smooth(WAKE - .4, WAKE, p)), -1);
        if (p >= WAKE) b.tag('bang', x + 4, y - 136 - jump, 25, 1 - smooth(WAKE + .8, WAKE + 1.6, p), 0);
    }

    // ---- the whale in the clouds ----
    // Around the middle of the whale: x, y, sprite, size, drift, in front of the whale
    const CLOUDS = [[-196, -50, 'cloud3', .95, .7, 0], [96, -62, 'cloud3', .62, 1.2, 0], [176, 2, 'cloud6', .72, .9, 0], [-216, 30, 'cloud1', 1, .5, 1], [118, 52, 'cloud5', 1, .6, 1], [-70, 76, 'cloud3', 1.05, .8, 1]];
    function whale(b, s, P, memory) {
        const w = P.whale, k = w.scale, t = s.t;
        const cx = w.x + Math.sin(t * .11) * 5, cy = w.y + Math.sin(t * .52) * 4.5, turn = Math.sin(t * .37) * .013, ca = Math.cos(turn), sa = Math.sin(turn), beat = t * 1.15;
        const bend = x => (x > 20 ? Math.pow((x - 20) / 195, 2) * Math.sin(beat) * 15 : 0) + (x < -60 ? Math.pow((x + 60) / 155, 2) * Math.sin(beat + 2.2) * 3 : 0);
        const at = (x, y) => { const q = y + bend(x); return [cx + (x * ca - q * sa) * k, cy + (x * sa + q * ca) * k]; };
        const cloud = c => { b.birth(w.x + c[0] * k, w.y + c[1] * k, .04); b.sprite(c[2], w.x + (c[0] + Math.sin(t * .13 * c[4] + c[0]) * 7) * k, w.y + (c[1] + Math.sin(t * .31 * c[4] + c[1]) * 2) * k, { scale: c[3] * k }); };
        CLOUDS.forEach(c => { if (!c[5]) cloud(c); });
        b.birth(w.x, w.y);
        const age = Math.min(s.t - memory.spoutAt, frac(t / 19) * 19 - 4), up = age > 0 && age < 3.4 ? smooth(0, .5, age) * (1 - smooth(2.6, 3.4, age)) : 0;
        if (up > 0) {
            const hole = at(-120, -27);
            b.sprite('spout', hole[0], hole[1], { sx: (.55 + .45 * up) * (1 + Math.sin(t * 17) * .02) * k, sy: up * (1 + Math.sin(t * 13) * .05) * k, turn });
            for (let i = 0; i < 14; i++) {
                const q = frac(t * .9 + seeded(i)), v = (seeded(i + 20) - .5) * 116, y = -50 * up - 26 * q + 74 * q * q;
                b.drop(hole[0] + v * q * k, hole[1] + y * k, 1.8 + seeded(i + 40), WATER, up * Math.sin(q * Math.PI));
            }
        }
        b.mesh('whale', at, k, 44);
        const fin = at(-26, 42); b.sprite('fin', fin[0], fin[1], { turn: turn + .27 + Math.sin(beat - .8) * .15, scale: .92 * k });
        const g1 = at(-11, 18), g2 = at(19, 17); b.sprite('gear9', g1[0], g1[1], { turn: t * .9, scale: .92 * k }); b.sprite('gear12', g2[0], g2[1], { turn: -t * .675 + .2, scale: .72 * k });
        const wink = frac(t / 6.1) * 6.1, shut = Math.max(1 - Math.abs(wink - .12) / .12, 1 - Math.abs(wink - .52) / .11, 0);
        if (shut > 0) { const e = at(-76, 6); b.disc(e[0], e[1], 9.6 * k, 9.6 * k * Math.min(1, shut * 1.5), [.024, .118, .318], 1); b.stroke(e[0] - 7.5 * k, e[1] + 1, e[0] + 7.5 * k, e[1] + 1, 2 * k, CREAM, Math.min(1, shut * 1.5)); }
        CLOUDS.forEach(c => { if (c[5]) cloud(c); });
    }

    // ---- sheep over the counter: one every PACE seconds ----
    const PACE = 5.4;
    function sheepAt(b, age, c, ground, t, lively) {
        if (age < 0 || age > PACE + 3.2) return;
        const k = c.scale, near = 170 * k, y0 = ground - 17 * k, top = 156 * k;
        let x, y = y0, frame, alpha = 1, turn = 0;
        if (age < 1) { x = near + (1 - age) * 58 * k; frame = frac(age * 4) < .5 ? 1 : 7; y -= Math.abs(Math.sin(age * 12)) * 4; alpha = smooth(0, .35, age); }
        else if (age < 1.3) { x = near; frame = 2; }
        else if (age < 3.1) { const q = (age - 1.3) / 1.8; x = mix(near, -near, q); y -= (4 * q * (1 - q)) * (top + 14 * k * lively); frame = q < .22 ? 3 : q < .68 ? 4 : 5; turn = (q - .5) * -.45; }
        else if (age < 3.45) { x = -near; frame = 6; }
        else if (age < 5) { x = -near - smooth(3.45, 4.3, age) * 26 * k; frame = 7; y -= age < 4.3 ? Math.abs(Math.sin((age - 3.45) * 11)) * 3 : 0; }
        else { x = -near - 26 * k; frame = 8; y += 6 * k; alpha = 1 - smooth(PACE + 1.6, PACE + 3.1, age); }
        b.sprite('sheep' + frame, c.x + x, y, { scale: k, alpha, turn });
        if (frame === 8) snore(b, c.x + x - 22 * k, y - 16 * k, t, alpha, -1);
    }
    function sheep(b, s, P, plan, memory) {
        const c = P.counter, phase = frac(s.day / PACE) * PACE;
        b.birth(c.x, plan.ground, .05);
        sheepAt(b, phase + PACE, c, plan.ground, s.t, 0);
        sheepAt(b, phase, c, plan.ground, s.t, 0);
        sheepAt(b, s.t - memory.sheepAt + .9, c, plan.ground, s.t, 1.6);
    }
    // The needle follows the sheep in the air; the count starts again at midnight.
    function count(day) { const n = Math.floor(day / PACE), age = frac(day / PACE) * PACE; return ((n - 1) % 101 + 101) % 101 + smooth(2, 2.7, age); }

    // ---- small ones ----
    function cat(b, s, P, memory) {
        const c = P.cat, breath = Math.sin(s.t * 1.25) * .016, awake = s.t - memory.catAt;
        b.birth(c.x, c.y);
        b.sprite('cat', c.x, c.y, { sx: 1 - breath * .5, sy: 1 + breath, scale: .82 });
        if (awake > 0 && awake < 3) for (let i = 0; i < 3; i++) { const k = clamp(awake / 1.8 - i * .22); if (k > 0 && k < 1) b.tag('note', c.x - 26 + i * 15 + Math.sin(k * 8 + i) * 4, c.y - 44 - k * 34, 21, Math.sin(k * Math.PI), Math.sin(k * 6) * .3); }
        else snore(b, c.x - 22, c.y - 34, s.t + 1.3, .85, -1);
    }
    function moth(b, s, P, bulb) {
        const n = s.night * s.power, x0 = P.flower.x + 70, y0 = P.flower.y - 152;
        b.birth(x0, y0, .06);
        if (n < .98) b.sprite('moth-shut', x0, y0, { turn: .5 + Math.sin(s.t * .9) * .04, scale: .56, alpha: 1 - smooth(.35, .6, n) });
        const alpha = smooth(.4, .65, n);
        if (!alpha) return;
        const t = s.t * .8, dive = 40 + 24 * Math.sin(t * .37) + 8 * Math.sin(t * 2.3), a = t * 1.7 + Math.sin(t * .9) * 1.2;
        const x = bulb.x + Math.cos(a) * dive * 1.3, y = bulb.y + Math.sin(a * 1.3) * dive * .8 - 6;
        b.sprite('moth', x, y, { sx: (.35 + .65 * Math.abs(Math.sin(s.t * 19))) * .52, sy: .52, turn: Math.cos(a) * .5, alpha });
    }
    function snail(b, s, P, plan) {
        if (!P.snail) return;
        const x = mix(P.snail.from, P.snail.to, clamp(s.day / 86400)), pull = Math.sin(s.t * 1.4);
        b.birth(x, P.snail.y, .1);
        for (let i = 1; i < 9; i++) b.stroke(x - 12 - i * 9, P.snail.y + 1.8, x - 8 - i * 9, P.snail.y + 1.8, 2.2, WATER, .5 * (1 - i / 9));
        b.sprite('snail', x, P.snail.y + 2, { sx: .62 * (1 + pull * .035), sy: .62 * (1 - pull * .03) });
    }
    const FLIGHT = 15;
    function plane(b, s, plan, memory) {
        const age = Math.min(s.t - memory.planeAt, frac(s.t / 73) * 73 - 30);
        if (age < 0 || age > FLIGHT + 2) return;
        const from = plan.slim ? -60 : plan.L + 250, path = q => [mix(from, plan.W + 90, q) - Math.sin(clamp(q * 2.4 - .7) * TAU) * 120, 410 - q * 150 + Math.sin(q * 9) * 38 - Math.sin(clamp(q * 2.4 - .7) * Math.PI) * 120];
        const k = age / FLIGHT;
        for (let i = 1; i < 26; i++) {
            const q = k - i * .011;
            if (q <= 0 || q > 1) continue;
            const a = path(q), c = path(q + .005); b.stroke(a[0], a[1], c[0], c[1], 1.5, CREAM, .55 * (1 - i / 26) * smooth(0, .06, q));
        }
        if (k > 1) return;
        const p = path(k), n = path(k + .004);
        b.sprite('plane', p[0], p[1], { turn: Math.atan2(n[1] - p[1], n[0] - p[0]) + .32, scale: .8, alpha: smooth(0, .05, k) });
    }

    window.AuraNightSketchbookCreatures = { moon, whale, sheep, cat, moth, snail, plane, count, moonPhase, lowered, STORY, WAKE, PACE, TAU, CREAM, WATER, GOLD, CORAL, NAVY, clamp, frac, mix, smooth, seeded };
})();
