(function () {
    'use strict';

    // Plan of the Night Sketchbook: where every part of the dream machine sits. One closed circuit runs around the edges of
    // the sheet and leaves the middle quiet. All values are units of a 1600 x 900 board; the parts hang on the corners, the
    // straight runs are filled with as many components as fit, so the drawing suits every window shape.

    const RULER = 64;                                                   // height of the taskbar on the reference board
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    // Components of the straight runs: width of the gap in the wire and rank (1 stays longest when space is short).
    const TOP = [
        { name: 'resistor', w: 78, rank: 2, label: 'R₁ = 470 Ω' }, { name: 'capacitor', w: 46, rank: 8, label: 'C₁ = 47 µF' }, { name: 'coil', w: 96, rank: 4, label: 'L = 12 mH' },
        { name: 'valve', w: 44, rank: 1, note: 'valve', label: '(V1)' }, { name: 'meter', w: 64, rank: 7 }, { name: 'switch', w: 60, rank: 3 }, { name: 'fuse', w: 78, rank: 9, label: '2 A' },
        { name: 'resistor', w: 78, rank: 5, label: 'R₂ = 1 kΩ' }, { name: 'transistor', w: 50, rank: 6, label: 'Q₁ (NPN)' }
    ];
    const BOTTOM = [
        { name: 'coil', w: 96, rank: 3 }, { name: 'morse', w: 74, rank: 2 }, { name: 'horn', w: 34, rank: 8 }, { name: 'bells', w: 126, rank: 1 }, { name: 'resistor', w: 78, rank: 5, label: 'R₃ = 220 Ω' },
        { name: 'knife', w: 78, rank: 7 }, { name: 'coil', w: 96, rank: 9 }, { name: 'transistor', w: 50, rank: 4, label: 'Q₂ (PNP)' }, { name: 'fuse', w: 78, rank: 10, label: '1 A' }
    ];

    function spread(list, length) {
        const ranked = list.slice().sort((a, b) => a.rank - b.rank), chosen = [];
        let used = 34;
        for (const part of ranked) if (used + part.w + 34 <= length) { chosen.push(part); used += part.w + 34; }
        const row = list.filter(part => chosen.includes(part)), gap = (length - row.reduce((sum, part) => sum + part.w, 0)) / (row.length + 1);
        let x = gap;
        return row.map(part => { const at = x; x += part.w + gap; return { ...part, x: at }; });
    }

    // A wire is a list of corner points. Hidden stretches lie behind a component or a cloud.
    function wire(style) {
        const points = [], hidden = [];
        let open = null;
        const api = {
            style, points, hidden,
            to(x, y) { points.push([x, y]); return api; },
            hide() { open = points.length - 1; return api; },
            show() { hidden.push([open, points.length - 1]); open = null; return api; }
        };
        return api;
    }
    // Round the corners and measure the line, so that pulses, the pencil and the ink agree about every position.
    function finish(line, radius = 13) {
        const p = line.points, out = [], corner = [];
        p.forEach((q, i) => {
            const a = p[i - 1], b = p[i + 1];
            if (a && b) {
                const la = Math.hypot(q[0] - a[0], q[1] - a[1]), lb = Math.hypot(b[0] - q[0], b[1] - q[1]);
                const ua = [(q[0] - a[0]) / (la || 1), (q[1] - a[1]) / (la || 1)], ub = [(b[0] - q[0]) / (lb || 1), (b[1] - q[1]) / (lb || 1)];
                if (la > .01 && lb > .01 && ua[0] * ub[0] + ua[1] * ub[1] < .98) {
                    const r = Math.min(radius, la / 2, lb / 2);
                    corner[i] = out.length + 3;
                    for (let k = 0; k <= 6; k++) {
                        const t = k / 6, u = 1 - t;
                        out.push([u * u * (q[0] - ua[0] * r) + 2 * u * t * q[0] + t * t * (q[0] + ub[0] * r), u * u * (q[1] - ua[1] * r) + 2 * u * t * q[1] + t * t * (q[1] + ub[1] * r)]);
                    }
                    return;
                }
            }
            corner[i] = out.length; out.push(q);
        });
        const s = [0];
        for (let i = 1; i < out.length; i++) s.push(s[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
        return { style: line.style, points: out, s, length: s[s.length - 1], hidden: line.hidden.map(([a, b]) => [s[corner[a]], s[corner[b]]]) };
    }
    function at(line, distance) {
        const { points, s } = line;
        let lo = 0, hi = s.length - 1;
        if (distance <= 0) return points[0];
        if (distance >= line.length) return points[hi];
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid] <= distance) lo = mid; else hi = mid; }
        const k = (distance - s[lo]) / Math.max(s[hi] - s[lo], 1e-6);
        return [points[lo][0] + (points[hi][0] - points[lo][0]) * k, points[lo][1] + (points[hi][1] - points[lo][1]) * k];
    }

    // Size and floor (upper edge of the taskbar) in CSS pixels, left = width that the desktop icons need on the left side.
    function create(width, height, floor, left) {
        const slim = width < 760;
        const u = slim ? clamp(Math.min(width / 640, floor / 900), .5, .9) : Math.max(.62, Math.min(width / 1600, (floor + RULER) / 900));
        const W = width / u, F = floor / u, L = slim ? 14 : clamp(left / u + 22, 40, W * .3), R = W - (slim ? 14 : 40);
        const tall = slim && F > 980;                                   // an upright sheet has room for the flower
        const plan = {
            u, W, H: height / u, F, L, R, slim, wires: [], symbols: [], nodes: [], texts: [], dims: [], doodles: [], parts: {}, at
        };
        const P = plan.parts, main = wire('wire');
        const text = (key, x, y, options) => plan.texts.push({ key, x, y, size: 17, align: 'left', ...options });

        // ---- left side: the moon on its winch, the battery, the clock ----
        const top = slim ? 62 : 92, base = F - 60;
        P.pulley = { x: L + 160, y: 62 }; P.pulleySmall = { x: L + 84, y: 112 };
        if (slim) { P.pulley = { x: L + 66, y: 40 }; P.pulleySmall = null; if (tall) P.cat = { x: L + 92, y: base - 147 }; }
        P.moon = { x: P.pulley.x + 36, y: slim ? 150 : 192, drop: slim ? 22 : 34 };
        P.clock = { x: slim ? L + 92 : L + 152, y: base, scale: slim ? .8 : 1 };
        if (!slim) {
            P.winch = { x: L + 60, y: 446 }; P.gear = { x: L + 130, y: 394 }; P.gopher = { x: L + 178, y: 446 };
            P.battery = { x: L + 62, y: 580 };
            P.lamp = { x: L + 34, y: Math.max(632, base - 144) }; P.cat = { x: P.clock.x, y: base - 184 };
            plan.doodles.push({ kind: 'plank', x: L - 10, y: 447, w: 254, at: .10 });
            main.to(L + 86, 488).to(L + 86, 466).to(L + 274, 466).to(L + 274, top);
        } else { main.to(P.pulley.x + 90, top).to(P.pulley.x + 100, top); plan.nodes.push([P.pulley.x + 90, top]); }

        // ---- right side: whale, water works, light bulb flower, sheep counter ----
        const whale = P.whale = slim ? { x: R - 146, y: 150, scale: .66 } : { x: R - 232, y: 152, scale: 1 };
        const cloudIn = whale.x - 244 * whale.scale, cloudOut = whale.x + 186 * whale.scale;
        const runFrom = main.points[main.points.length - 1][0], runTo = cloudIn;
        const place = (part, y, side) => {
            const x0 = part.x, cx = x0 + part.w / 2;
            const entry = { name: part.name, x: cx, y, w: part.w, label: part.label, side };
            if (part.name === 'resistor' || part.name === 'coil' || part.name === 'transistor') plan.symbols.push(entry);
            else (P.row = P.row || []).push(entry);
            if (part.label) text(null, cx, y + (part.name === 'valve' ? -50 : part.name === 'transistor' ? -36 : part.name === 'capacitor' ? -52 : part.name === 'coil' ? -36 : -26), { literal: part.label, size: 14.5, align: 'center', near: entry });
            if (part.note) text(part.note, cx + 34, y - 67, { size: 16, near: entry, room: 170, arrow: [cx + 40, y - 58, cx + 39, y - 38, cx + 26, y - 26] });
            if (part.name === 'switch') { text('on', cx, y - 38, { align: 'center', size: 15.5, near: entry }); text('off', cx, y + 44, { align: 'center', size: 15.5, near: entry }); }
            return entry;
        };
        for (const part of spread(TOP, runTo - runFrom - 26)) {
            part.x += runFrom; place(part, top, 'top');
            main.to(part.x, top).hide().to(part.x + part.w, top).show();
        }
        main.to(runTo - 18, top).to(runTo - 18, slim ? 160 : 178).hide().to(cloudOut, slim ? 150 : 202).show();
        const down = R - 14;
        const counter = P.counter = slim ? { x: R - 118, y: base + 12, scale: .84 } : { x: R - 238, y: base + 12, scale: 1 };
        const half = 123 * counter.scale, ground = base + 6;
        if (!slim || tall) {
            const tank = P.tank = { x: R - 80, y: slim ? F * .5 - 90 : 334 }, roof = slim ? 150 : 202, coil = slim ? tank.y + 330 : F * .5 + 57;
            main.to(down, roof).to(down, coil - 43).hide().to(down, coil + 43).show();
            plan.symbols.push({ name: 'coil', x: down, y: coil, w: 86, vertical: true });
            plan.wires.push(finish(wire('pipe').to(down - 26, roof + 4).to(tank.x, roof + 4).to(tank.x, tank.y - 46)));
            plan.wires.push(finish(wire('pipe').to(tank.x - 24, tank.y - 34).to(R - 252, tank.y - 34).to(R - 252, tank.y - 18)));
            plan.wires.push(finish(wire('wire').to(tank.x, tank.y + 46).to(tank.x, tank.y + 82).to(down, tank.y + 82)));
            P.wheel = { x: R - 162, y: tank.y - 34 }; P.shower = { x: R - 252, y: tank.y - 24 };
            const flower = P.flower = { x: R - 264, y: slim ? tank.y + 272 : Math.min(606, F - 232) };
            plan.wires.push(finish(wire('wire').to(flower.x + 42, flower.y - 14).to(flower.x + 108, flower.y - 14).to(flower.x + 128, flower.y - 34).to(down, flower.y - 34)));
            plan.nodes.push([down, flower.y - 34], [down, tank.y + 82], [down, roof], [flower.x + 160, flower.y - 34]);
            text('flower', R - 176, tank.y + 108, { room: 150, arrow: [R - 170, tank.y + 134, R - 180, tank.y + 152, R - 199, tank.y + 152], break: true });
            if (!slim) text('sheep', R - 102, base - 158, { arrow: [R - 70, base - 140, R - 74, base - 122, R - 96, base - 112], break: true, room: 74 });
        } else main.to(down, 150);
        plan.ground = ground;
        main.to(down, ground).to(counter.x + half, ground).hide();

        // ---- bottom run: back to the clock ----
        const landing = counter.x - half - (slim ? 20 : 132), clockRight = P.clock.x + (slim ? 84 : 104);
        const low = slim ? ground : base - 24;
        main.to(counter.x - half, ground).show().to(landing, ground);
        if (!slim) main.to(landing, low);
        const back = tall ? [] : spread(BOTTOM, landing - clockRight - 20);  // the sheep sleeps there on an upright sheet
        for (const part of back.reverse()) {
            part.x += clockRight + 14;
            const entry = place(part, low, 'bottom');
            main.to(part.x + part.w, low).hide();
            main.to(part.x, low).show();
            if (part.name === 'bells') text('bells', entry.x + 78, low - 88, { near: entry, arrow: [entry.x + 98, low - 64, entry.x + 88, low - 52, entry.x + 70, low - 48], break: true });
        }
        main.to(clockRight, low);
        if (!slim) {
            main.hide().to(P.clock.x - 62, P.lamp.y).show().to(L + 2, P.lamp.y).to(L + 2, 466).to(L + 36, 466).to(L + 36, 488);
            plan.nodes.push([L + 2, 520], [L + 274, 300], [L + 2, 466]);
            text('moon', L - 2, 22, { room: 118, arrow: [L + 62, 34, L + 72, 52, L + 74, 78] });
            text('battery', L + 130, 516, { room: 136, arrow: [L + 142, 542, L + 134, 552, L + 118, 550], break: true });
            text('clock', L + 282, base - 116, { room: 130, arrow: [L + 296, base - 92, L + 286, base - 78, L + 262, base - 74], break: true });
        }
        text('whale', whale.x + (slim ? 10 : 46), slim ? 262 : 38, slim ? { size: 15, align: 'center' } : { arrow: [whale.x + 58, 56, whale.x + 52, 72, whale.x + 28, 84], break: true, room: 108 });
        plan.main = finish(main);
        plan.wires.unshift(plan.main);

        // ---- things left lying about the quiet middle ----
        if (!slim && R - L > 1080) {
            P.calendar = { x: R - 420, y: 322 }; P.swatch = { x: R - 462, y: 452 }; P.coffee = { x: R - 606, y: 462 };
            text(null, R - 520, 560, { literal: '✓ R₁ = 470 Ω', size: 15 }); text(null, R - 520, 584, { literal: '✓ R₂ = 1 kΩ', size: 15 }); text(null, R - 520, 608, { literal: '✓ R₃ = 220 Ω', size: 15, underline: true });
        }
        const loop = plan.symbols.find(part => part.name === 'coil' && !part.vertical && part.y === top);
        if (!slim && loop && R - L > 1080) P.catcher = { x: loop.x, y: top - 3 };

        // ---- measures: the real width and height of the sheet in millimetres ----
        const mm = value => Math.round(value * u / 96 * 25.4);
        const lineY = F - 17;
        if (!slim) {
            plan.dims.push({ x0: L + 2, y0: lineY, x1: landing, y1: lineY, label: mm(landing - L - 2) + ' mm' }, { x0: landing, y0: lineY, x1: R + 6, y1: lineY, label: mm(R + 6 - landing) + ' mm' });
            plan.dims.push({ x0: W - 18, y0: 206, x1: W - 18, y1: ground, label: mm(ground - 206) + ' mm' }, { x0: L - 4, y0: 146, x1: L - 4, y1: 326, label: mm(180) + ' mm' });
            P.snail = { from: L + 30, to: landing - 30, y: lineY };
        }
        for (const [x, y, size] of slim ? [[40, 260, 6], [300, 70, 5], [560, 300, 6]] : [
            [L + 24, 84, 6], [L + 262, 38, 5], [L + 222, 26, 4], [L + 104, 232, 5], [R - 512, 40, 5], [R - 330, 250, 5], [R + 14, 60, 7], [R - 20, 96, 4], [L - 30, base - 6, 8], [R + 12, base + 26, 6],
            [L + 330, 190, 4], [R - 356, 300, 4], [(L + R) / 2, 210, 4], [(L + R) / 2 - 190, 330, 3], [L + 330, 560, 5], [(L + R) / 2 + 60, 640, 4]]) plan.doodles.push({ kind: 'star', x, y, size });
        // The opening draws the wire once around the sheet; everything else appears when the pencil passes nearby.
        plan.reveal = position => clamp(position, 0, 1) * .84;
        const known = new Map();
        plan.moment = (x, y) => {
            const key = Math.round(x / 4) + ':' + Math.round(y / 4);
            if (!known.has(key)) {
                let best = 1e9, moment = .5;
                plan.main.points.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; moment = plan.main.s[i] / plan.main.length; } });
                known.set(key, plan.reveal(moment));
            }
            return known.get(key);
        };
        return plan;
    }

    window.AuraNightSketchbookPlan = { create, at };
})();
