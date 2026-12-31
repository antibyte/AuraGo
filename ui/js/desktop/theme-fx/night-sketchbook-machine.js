(function () {
    'use strict';

    // The dream machine: battery, valve, switch, telegraph key, bells, water works, bulb flower, sheep counter and clock.
    // It keeps the few things that a visitor can change (current on or off, a rung bell, an early spout) and draws the whole
    // cast for one moment. Parts are found again by a pointer through `hit` and set off through `poke`.

    const C = window.AuraNightSketchbookCreatures;
    const { TAU, CREAM, WATER, GOLD, CORAL, NAVY, clamp, frac, mix, smooth, seeded } = C;
    const NEVER = -1e6, EMBER = [1, .52, .18];

    // The key taps the name of the house in Morse code.
    const TAPS = (() => {
        const out = []; let at = 0;
        for (const letter of ['.-', '..-', '.-.', '.-', '--.', '---']) { for (const sign of letter) { const n = sign === '-' ? 3 : 1; out.push([at, at + n]); at += n + 1; } at += 2; }
        return { list: out, length: at };
    })();
    const UNIT = .17, WORD = TAPS.length * UNIT + 9;
    const tapped = t => { const at = frac(t / WORD) * WORD / UNIT; return TAPS.list.some(([a, b]) => at >= a && at < b); };

    function create(plan) {
        const P = plan.parts, memory = { story: 0, spoutAt: NEVER, sheepAt: NEVER, planeAt: NEVER, catAt: NEVER, moonAt: null };
        const row = name => (P.row || []).filter(part => part.name === name);
        let on = true, power = 1, flow = 0, key = 0, ringAt = NEVER, windAt = NEVER, rainAt = NEVER, wheelTurn = 0, lamp = 0, hover = '', gears = 0;
        const flower = P.flower ? { x: P.flower.x + 10.5, y: P.flower.y - 178 } : null;

        const spots = [];
        const spot = (id, x, y, r) => spots.push({ id, x, y, r });
        for (const part of P.row || []) if (['switch', 'bells', 'morse', 'horn'].includes(part.name)) spot(part.name, part.x, part.y - (part.name === 'bells' ? 24 : part.name === 'horn' ? 34 : 6), part.name === 'bells' ? 52 : 38);
        spot('whale', P.whale.x - 30 * P.whale.scale, P.whale.y + 12, 130 * P.whale.scale); spot('counter', P.counter.x, P.counter.y - 62 * P.counter.scale, 112 * P.counter.scale);
        if (P.cat) spot('cat', P.cat.x + 6, P.cat.y - 18, 42);
        spot('clock', P.clock.x, P.clock.y - 94 * P.clock.scale, 78 * P.clock.scale); spot('moon', P.moon.x, P.moon.y + 12, 66);
        if (P.gopher) spot('gopher', P.gear.x + 37, P.gopher.y - 62, 58);
        if (flower) { spot('wheel', P.wheel.x, P.wheel.y, 32); spot('bulb', flower.x, flower.y, 46); }
        const hit = (x, y) => { const found = spots.find(s => Math.hypot(x - s.x, y - s.y) < s.r); return found ? found.id : ''; };
        const lift = id => (hover === id ? 1.035 : 1);

        function poke(id, t) {
            if (id === 'switch' || id === 'bulb') on = !on;
            else if (id === 'bells' || id === 'horn') ringAt = t;
            else if (id === 'whale') memory.spoutAt = t;
            else if (id === 'counter') memory.sheepAt = t;
            else if (id === 'cat') memory.catAt = t;
            else if (id === 'clock') windAt = t;
            else if (id === 'wheel') rainAt = t;
            else if (id === 'morse') memory.planeAt = t;
            else if (id === 'moon' || id === 'gopher') {                // wake him, or let him crank at once
                const p = frac((t + memory.story) / C.STORY) * C.STORY;
                memory.story += (p >= C.WAKE ? C.STORY : C.WAKE) - p;
            }
            return { id, on };
        }

        // ---- parts of the wire ----
        function straightParts(b, s) {
            for (const part of P.row || []) {
                const { x, y } = part, k = lift(part.name);
                b.birth(x, y, .02);
                if (part.name === 'valve') {
                    const glow = s.power * (.75 + .18 * Math.sin(s.t * 2.1) + .07 * Math.sin(s.t * 31));
                    b.sprite('valve', x, y + 22, { scale: 1.06 }); b.glow(x, y - 6, 46, EMBER, .62 * glow); b.glow(x, y - 5, 17, [1, .74, .36], .7 * glow);
                    for (let i = 0; i < 4; i++) { const a = -2.62 + i * .27; b.stroke(x + Math.cos(a) * 45, y - 8 + Math.sin(a) * 45, x + Math.cos(a) * (53 + 3 * Math.sin(s.t * 3 + i)), y - 8 + Math.sin(a) * (53 + 3 * Math.sin(s.t * 3 + i)), 1.8, GOLD, glow); }
                } else if (part.name === 'switch') {
                    b.sprite('switch', x, y, { scale: k }); b.sprite('switch-lever', x, y, { turn: mix(-.62, .62, 1 - s.lever), scale: k });
                } else if (part.name === 'capacitor') b.sprite('capacitor', x, y + 28);
                else if (part.name === 'fuse') { b.sprite('fuse', x, y); b.glow(x, y, 26, EMBER, .3 * s.power); }
                else if (part.name === 'meter') {
                    b.sprite('meter', x, y);
                    const a = mix(-1.05, .55 + .16 * Math.sin(s.t * 1.3) + .06 * Math.sin(s.t * 5.7), s.power) + s.key * .22;
                    for (let i = 0; i <= 8; i++) { const q = -1.1 + i * .275; b.stroke(x + Math.sin(q) * 16, y + 7 - Math.cos(q) * 16, x + Math.sin(q) * (i % 4 ? 19 : 21), y + 7 - Math.cos(q) * (i % 4 ? 19 : 21), 1.2, NAVY, 1); }
                    b.stroke(x, y + 7, x + Math.sin(a) * 19, y + 7 - Math.cos(a) * 19, 1.9, CORAL, 1); b.disc(x, y + 7, 2.8, 2.8, NAVY, 1); b.tag('mA', x, y + 15, 13, 1, 0);
                } else if (part.name === 'horn') {
                    const blow = Math.exp(-Math.max(0, s.t - ringAt) * 1.4) * (s.t >= ringAt ? 1 : 0);
                    b.sprite('horn', x + 4, y + 3, { scale: k * (1 + blow * .05 * Math.sin(s.t * 40)) });
                    if (blow > .05) for (let i = 0; i < 3; i++) b.stroke(x - 74, y - 34 + (i - 1) * 16, x - 90 - blow * 8, y - 34 + (i - 1) * 26, 1.8, CREAM, blow);
                } else if (part.name === 'knife') b.sprite('knife', x, y);
                else if (part.name === 'morse') {
                    b.sprite('morse', x, y + 2, { scale: k }); b.sprite('morse-lever', x - 22, y - 17, { turn: -.17 + s.key * .13, scale: .92 * k });
                    if (s.key > .4) { b.glow(x + 34, y - 14, 22, GOLD, .8 * s.key); for (let i = 0; i < 3; i++) b.stroke(x + 48, y - 14 + (i - 1) * 7, x + 56, y - 14 + (i - 1) * 11, 1.6, GOLD, s.key); }
                } else if (part.name === 'bells') bells(b, s, part);
            }
        }
        function bells(b, s, part) {
            const age = s.t - ringAt, loud = age >= 0 ? Math.exp(-age * .85) : 0, top = part.y - 46;
            [-31, 31].forEach((dx, i) => {
                const swing = Math.sin(s.t * 13 + i * 1.3) * .36 * loud + Math.sin(s.t * .9 + i * 2) * .018, x = part.x + dx;
                b.sprite('clapper', x, top + 11, { turn: Math.sin(s.t * 13 + i * 1.3 - .9) * .5 * loud + swing }); b.sprite('bell', x, top, { turn: swing, scale: lift('bells') });
                for (let q = 0; q < 4; q++) { const a = Math.PI / 2 + (q - 1.5) * .42; b.stroke(x + Math.cos(a) * 56, top + Math.sin(a) * 56, x + Math.cos(a) * (62 + loud * 7), top + Math.sin(a) * (62 + loud * 7), 1.7, CREAM, .30 * s.power + loud * .7); }
                if (loud > .06) { const k = frac(age * .7 + i * .4); b.tag('note', x + (i ? 1 : -1) * (24 + k * 20), top + 10 - k * 44, 23, Math.sin(k * Math.PI) * Math.min(1, loud * 3), Math.sin(k * 7) * .3); }
            });
        }

        // ---- water works and the bulb flower ----
        function waterWorks(b, s) {
            const { tank, wheel, shower } = P, f = P.flower, heavy = s.t >= rainAt ? 1 - smooth(4.5, 6.5, s.t - rainAt) : 0, rain = .55 + .45 * heavy, level = .66 + .05 * Math.sin(s.t * .23) - heavy * .12;
            b.birth(tank.x, tank.y, .04);
            b.sprite('tank', tank.x, tank.y); b.water(tank.x, tank.y + 1.5, 33, 55, level, s.t * 1.9);
            const wave = tank.y + 29 - 55 * level;
            b.sprite('boat', tank.x + Math.sin(s.t * .42) * 4.5, wave + 2.5 + Math.sin(s.t * 1.9) * .8, { scale: .74, turn: Math.sin(s.t * 1.3) * .10 });
            for (let i = 0; i < 4; i++) { const k = frac(s.t * .21 + seeded(i)); b.disc(tank.x - 10 + seeded(i + 5) * 22, tank.y + 27 - k * 50 * level, 1.5, 1.5, CREAM, .55 * Math.sin(k * Math.PI)); }
            b.stroke(tank.x - 13, tank.y - 20, tank.x - 13, tank.y + 21, 2, CREAM, .5); b.stroke(tank.x - 8, tank.y - 21, tank.x - 11, tank.y - 12, 2, CREAM, .5);
            b.birth(shower.x, shower.y, .04);
            wheelTurn = heavy ? smooth(0, 1.6, s.t - rainAt) * TAU * 1.5 : 0;
            b.sprite('gauge', wheel.x - 38, wheel.y, { scale: .74 }); b.sprite('wheel', wheel.x + 13, wheel.y, { turn: wheelTurn, scale: .9 * lift('wheel') });
            const mouth = shower.y + 54;
            for (let i = 0; i < 26; i++) {                              // fall on the bulb in the middle, on the leaves beside it
                const lane = seeded(i + 3) * 2 - 1, k = frac(s.t * (1.05 + seeded(i) * .3) + seeded(i + 60)), x0 = shower.x + lane * 20, x1 = shower.x + lane * 41;
                const land = Math.abs(x1 - flower.x) < 29 ? flower.y - Math.sqrt(Math.max(0, 900 - (x1 - flower.x) ** 2)) : flower.y + 44 + seeded(i + 9) * 40, fall = k * k * .6 + k * .4;
                if (seeded(i + 80) > rain) continue;
                const y = mix(mouth, land, fall), x = mix(x0, x1, fall);
                b.stroke(x, y, x + lane * 2.4, y + 7.5, 1.9, WATER, .95 * (1 - smooth(.90, 1, k)));
                if (k > .9) for (const d of [-1, 1]) b.disc(x1 + d * (k - .9) * 60, land - Math.sin((k - .9) * 31) * 4, 1.1, 1.1, WATER, 1 - (k - .9) * 9);
            }
            b.sprite('shower', shower.x, shower.y, { scale: .78 });
            b.birth(f.x, f.y, .04);
            lamp = b.born;
            const sway = Math.sin(s.t * .7) * .012, glow = s.power * (.93 + .05 * Math.sin(s.t * 1.7) + .02 * Math.sin(s.t * 23)), strong = .45 + .55 * s.night;
            b.glow(flower.x, flower.y, 170, [1, .66, .24], .34 * glow * strong);
            b.sprite('bulb-dark', f.x + 10.5, f.y - 107, { turn: sway, scale: .95 * lift('bulb') }); b.sprite('bulb', f.x + 10.5, f.y - 107, { turn: sway, scale: .95 * lift('bulb'), alpha: glow });
            b.sprite('plant', f.x, f.y, { scale: .97, turn: 0 });
            b.glow(flower.x, flower.y, 56, [1, .78, .36], .42 * glow);
            for (let i = 0; i < 11; i++) { const a = -Math.PI + (i + .5) / 11 * Math.PI * 1.18 - .28, r = 40 + (i % 2) * 2 + Math.sin(s.t * 2 + i) * 1.4; b.stroke(flower.x + Math.cos(a) * r, flower.y + Math.sin(a) * r, flower.x + Math.cos(a) * (r + 9 + (i % 2) * 4), flower.y + Math.sin(a) * (r + 9 + (i % 2) * 4), 2, GOLD, glow); }
            C.moth(b, s, P, flower);
        }

        // ---- clock and counter ----
        function clock(b, s) {
            const c = P.clock, k = c.scale * lift('clock'), age = s.t - windAt, wind = age >= 0 && age < 4 ? smooth(0, 1.2, age) * (1 - smooth(2.6, 4, age)) : 0;
            const gear = gears, hub = [c.x, c.y - 98 * k], spin = age >= 0 && age < 4 ? smooth(0, 4, age) * TAU : 0;
            b.birth(c.x, c.y - 40, .02);
            if (!plan.slim) {
                b.sprite('gear20', c.x - 100, c.y - 74, { turn: gear }); b.sprite('gear20', c.x + 96, c.y - 62, { turn: -gear + .1 }); b.sprite('gear12', c.x - 104, c.y - 22, { turn: -gear * 1.66 });
                b.sprite('clock-key', c.x - 101, c.y - 74, { scale: .84, sy: .22 + .78 * Math.abs(Math.cos(gear * .5 + wind * 6)) });
            }
            b.sprite('clock', c.x, c.y, { scale: k });
            const tick = Math.floor(s.day), beat = frac(s.day), jerk = beat < .16 ? Math.sin(beat / .16 * Math.PI) * .035 : 0;
            const hour = s.day / 43200 * TAU + spin, minute = Math.floor(s.day / 60) / 60 * TAU + smooth(59.7, 60, s.day % 60) * TAU / 60 + spin * 12, second = tick / 60 * TAU + jerk;
            b.sprite('hour-hand', hub[0], hub[1], { turn: hour, scale: .82 * k }); b.sprite('minute-hand', hub[0], hub[1], { turn: minute, scale: .88 * k });
            b.stroke(hub[0] - Math.sin(second) * 13 * k, hub[1] + Math.cos(second) * 13 * k, hub[0] + Math.sin(second) * 58 * k, hub[1] - Math.cos(second) * 58 * k, 1.7, CORAL, 1); b.disc(hub[0], hub[1], 3.4 * k, 3.4 * k, CORAL, 1);
            if (P.cat) C.cat(b, s, P, memory);
            if (!P.lamp) return;
            const alarm = s.unread ? .5 + .5 * Math.sin(s.t * 5) : s.key, l = P.lamp;
            b.birth(l.x, l.y);
            b.sprite('lamp', l.x, l.y + 6, { scale: .94, tint: [.55 + .45 * alarm, .55 + .45 * alarm, .6 + .4 * alarm] }); b.glow(l.x, l.y - 32, 54, [1, .36, .26], .75 * alarm * s.power);
            if (alarm > .3) for (let i = 0; i < 5; i++) { const a = -Math.PI + (i + .5) / 5 * Math.PI; b.stroke(l.x + Math.cos(a) * 26, l.y - 32 + Math.sin(a) * 26, l.x + Math.cos(a) * 33, l.y - 32 + Math.sin(a) * 33, 1.8, [1, .62, .50], alarm * s.power); }
        }
        function counter(b, s) {
            const c = P.counter, k = c.scale * lift('counter'), a = (C.count(s.day) / 100 - .5) * Math.PI * .985 + Math.sin(s.t * 21) * .010 * smooth(2, 2.4, frac(s.day / C.PACE) * C.PACE), y = c.y - 35 * k;
            b.birth(c.x, c.y);
            b.sprite('counter', c.x, c.y, { scale: k }); b.tag('plate', c.x, c.y - 14.5 * k, 21.500 * k, 1, 0);
            for (const [w, colour, l] of [[6.6, NAVY, 81], [3.8, CORAL, 78]]) b.stroke(c.x - Math.sin(a) * 4 * k, y + Math.cos(a) * 4 * k, c.x + Math.sin(a) * l * k, y - Math.cos(a) * l * k, w * k, colour, 1);
            b.disc(c.x, y, 9 * k, 9 * k, NAVY, 1); b.disc(c.x, y, 7 * k, 7 * k, GOLD, 1); b.disc(c.x, y, 2.4 * k, 2.4 * k, NAVY, 1);
        }

        function current(b, s) {                                        // light beads run along the wire while the current is on
            const main = plan.main, gap = 118, n = Math.floor(main.length / gap), dark = main.hidden.filter(([a, e]) => e - a > 100);
            b.born = clamp((s.reveal - .9) * 10);
            for (let i = 0; i < n; i++) {
                const at = (flow + i * gap) % (n * gap), p = plan.at(main, at);
                if (dark.some(([a, e]) => at > a - 6 && at < e + 6)) continue;
                b.glow(p[0], p[1], 15, GOLD, .55 * s.power); b.disc(p[0], p[1], 2.3, 2.3, [1, .96, .80], .95 * s.power);
            }
        }
        function desk(b, s) {                                           // things left lying on the sheet
            if (P.coffee) { b.birth(P.coffee.x, P.coffee.y, .3); b.sprite('coffee', P.coffee.x, P.coffee.y, { alpha: .8, turn: .4 }); }
            if (P.swatch) { b.birth(P.swatch.x, P.swatch.y, .3); b.sprite('swatch', P.swatch.x, P.swatch.y, { turn: .05 }); b.sprite('pin', P.swatch.x + 2, P.swatch.y - 40, { scale: .9 }); }
            if (P.calendar) { const c = P.calendar, turn = -.045 + Math.sin(s.t * .6) * .004; b.birth(c.x, c.y, .3); b.sprite('calendar', c.x, c.y, { turn }); b.tag('day', c.x, c.y - 1, 78, 1, turn); }
            if (P.catcher) { const c = P.catcher; b.birth(c.x, c.y, .06); b.sprite('catcher', c.x, c.y, { turn: Math.sin(s.t * .8) * .035 + Math.sin(s.t * .53) * .02, scale: .92 }); }
            for (const d of plan.doodles) if (d.kind === 'star') { b.born = 1; const k = Math.pow(Math.max(0, Math.sin(s.t * (.5 + seeded(d.x) * .5) + seeded(d.y) * 9)), 8); b.glint(d.x, d.y, d.size * (1.8 + 1.4 * k), CREAM, k * (.4 + .6 * s.night) * clamp(s.reveal * 5 - 3)); }
        }
        function pencil(b, s) {                                         // draws the wire at the start and then lies down
            const rest = P.coffee ? [P.coffee.x - 34, P.coffee.y + 138] : null;
            b.born = 1;
            if (s.reveal >= 1) { if (rest) b.sprite('pencil', rest[0], rest[1], { turn: .75 }); return; }
            const k = s.reveal / .84, tip = plan.at(plan.main, plan.main.length * clamp(k)), away = smooth(.84, 1, s.reveal), goal = rest || [tip[0] + 60, -140];
            b.sprite('pencil', mix(tip[0], goal[0], away), mix(tip[1], goal[1], away) - Math.sin(away * Math.PI) * 60, { turn: mix(Math.sin(s.t * 26) * .07, .75, away), scale: 1 + Math.sin(away * Math.PI) * .12 });
        }

        // One moment: brush, clock, seconds of the day, date, 0..1 for night and opening, unread messages, connection.
        function draw(b, now) {
            const target = on && now.online ? 1 : 0, dt = now.frozen ? 10 : now.dt, tap = tapped(now.t) ? 1 : 0;
            power += (target - power) * (1 - Math.exp(-dt * 5)); if (Math.abs(target - power) < .004) power = target;
            const flicker = power > .02 && power < .97 && target ? (Math.sin(now.t * 47) + Math.sin(now.t * 71) > .2 ? 1 : .35) : 1;
            key += (tap * power - key) * (1 - Math.exp(-dt * 34));
            memory.lever = memory.lever === undefined ? 1 : memory.lever + ((on ? 1 : 0) - memory.lever) * (1 - Math.exp(-dt * 16));
            const wind = now.t - windAt >= 0 && now.t - windAt < 4 ? 9 : 1;
            flow = now.frozen ? now.t * 74 : flow + Math.min(now.dt, .2) * 74 * power; gears = now.frozen ? now.t * .22 : gears + Math.min(now.dt, .2) * .22 * wind;
            const s = { ...now, power: power * flicker, key, lever: memory.lever };
            desk(b, s);
            C.whale(b, s, P, memory);
            C.moon(b, s, P, memory);
            if (P.battery) { b.birth(P.battery.x, P.battery.y); b.sprite('battery', P.battery.x, P.battery.y, { scale: 1 }); }
            straightParts(b, s);
            if (P.tank) waterWorks(b, s);
            counter(b, s); C.sheep(b, s, P, plan, memory);
            clock(b, s);
            C.snail(b, s, P, plan); current(b, s); C.plane(b, s, plan, memory); pencil(b, s);
            return { light: flower ? { x: flower.x, y: flower.y, power: lamp * s.power * (.32 + .68 * s.night), radius: 270 } : { x: P.counter.x, y: P.counter.y - 200, power: 0, radius: 200 } };
        }

        return {
            draw, hit, poke, ring(t) { ringAt = t; }, setHover(id) { const changed = hover !== id; hover = id; return changed; },
            adopt(old) { if (old) { const m = old.memory(); on = m.on; power = on ? 1 : 0; Object.assign(memory, m.memory); } },
            memory: () => ({ on, memory: { ...memory } }), inspect: () => ({ on, power: Math.round(power * 100) / 100, spots: spots.map(s => ({ ...s })), parts: (P.row || []).map(p => p.name) })
        };
    }

    window.AuraNightSketchbookMachine = { create, tapped };
})();
