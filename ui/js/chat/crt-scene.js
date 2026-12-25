/* Life on the glass of the Retro CRT chat theme: a flight through a valley of light, and what the chat, the tools and the panel
   set off. Owns start and stop, the geometry taken from the style sheet and the choice of colour. Drawing: crt-tube.js. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const PATH = '/img/crt/', TAU = Math.PI * 2;
    const LADDER = [{ dpr: 2, fps: 60 }, { dpr: 1.5, fps: 60 }, { dpr: 1, fps: 60 }, { dpr: 1, fps: 30 }, { dpr: 0.75, fps: 30 }];
    /* Phosphors: line, hottest point, unlit glass (linear light). */
    const PHOSPHOR = {
        green: { ink: [0.075, 1.0, 0.20], hot: [0.62, 0.55, 0.62], deep: [0.0006, 0.0032, 0.0014] },
        amber: { ink: [1.0, 0.44, 0.030], hot: [0.35, 0.62, 0.40], deep: [0.0036, 0.0016, 0.0005] },
        white: { ink: [0.56, 0.76, 1.0], hot: [0.52, 0.46, 0.40], deep: [0.0013, 0.0019, 0.0029] }
    };
    const EFFECT = [0, 0.72, 1.25];
    let runtime = null;
    let failed = false;

    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const smooth = (low, high, v) => { const t = clamp((v - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
    const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, dt * rate);
    const between = (low, high) => low + Math.random() * (high - low);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const asset = path => path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');

    /* ── The land ────────────────────────────────────────────────────────────── */
    const mix32 = n => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
    const spot = (x, z) => mix32(Math.imul(x, 374761393) + Math.imul(z, 668265263) + 1013);
    function noise(x, z) {
        const i = Math.floor(x), k = Math.floor(z), u = x - i, v = z - k, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
        return (spot(i, k) * (1 - s) + spot(i + 1, k) * s) * (1 - t) + (spot(i, k + 1) * (1 - s) + spot(i + 1, k + 1) * s) * t;
    }
    function heightAt(x, z, valley) {
        const side = smooth(valley, valley + 11, Math.abs(x - Math.sin(z * 0.045) * 1.2)), ridge = p => 1 - Math.abs(2 * p - 1);
        if (side <= 0) return 0;
        const big = ridge(noise(x * 0.105 + 7, z * 0.115)), small = ridge(noise(x * 0.31, z * 0.33 + 40)), tiny = noise(x * 0.9, z * 0.9);
        return side * (0.30 + 5.4 * Math.pow(big, 1.8) * (0.55 + 0.45 * small) + 1.2 * small * side + 0.45 * tiny + 0.35 * noise(x * 1.9 + 3, z * 1.9));
    }
    function fillRow(rt, index) {
        const { COLS, CELL } = AuraCrtTube, values = rt.values;
        for (let c = 0; c < COLS; c++) values[c] = heightAt((c - (COLS >> 1)) * CELL, index * CELL, rt.valley);
        rt.tube.row(index, values);
    }
    function relief(rt) {
        const { ROWS } = AuraCrtTube;
        for (let i = 0; i < ROWS; i++) fillRow(rt, rt.row + i);
    }

    /* ── Geometry ────────────────────────────────────────────────────────────── */
    function layoutOf() {
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), style = getComputedStyle(root);
        const px = (name, other) => { const v = parseFloat(style.getPropertyValue('--crt-' + name)); return Number.isFinite(v) ? v : other; };
        const left = px('left', 116), right = px('right', 256), top = px('top', 34), bottom = px('bottom', 40), lip = px('lip', 20), wide = w >= 768;
        const glass = { x: left, y: top, w: Math.max(40, w - left - right), h: Math.max(40, h - top - bottom) }, shoulder = wide ? 11 : 5, gap = 6;
        const column = left - lip - shoulder - gap * 1.5, panel = right - lip - shoulder - gap * 1.5;
        const inlays = [column > 50 ? [gap, gap, column - gap * 0.5, h - gap * 2] : [0, 0, 0, 0], panel > 100 ? [w - gap - panel + gap * 0.5, gap, panel - gap * 0.5, h - gap * 2] : [0, 0, 0, 0]];
        return { w, h, glass, radius: px('radius', 56), lip, bulge: wide ? 9 : 3, shoulder, inlays, wide };
    }
    function laneOf(layout) {
        const content = document.querySelector('#chat-content') || document.querySelector('#chat-box'), r = content && content.getBoundingClientRect(), { glass } = layout;
        const filled = !!document.querySelector('#chat-content .msg-row, #chat-box .msg-row'), left = r && r.width ? r.left : glass.x + glass.w * 0.2, right = r && r.width ? r.right : glass.x + glass.w * 0.8;
        return { left, right, strength: filled ? 0.84 : 0.55 };
    }

    const plainEnd = () => (AuraCrtTube.ROWS - 2) * AuraCrtTube.CELL;
    /* Horizon, eye and planet follow the free strips beside the chat column. */
    function arrange(rt) {
        const { glass, wide } = rt.layout, { left, right } = rt.lane, free = glass.x + glass.w - right, beside = left - glass.x;
        rt.focus = Math.max(glass.h * 0.92, glass.w * 0.46);
        rt.center = [glass.w * 0.5, glass.h * (wide ? 0.715 : 0.60)];
        rt.eye = 2.3;
        rt.horizon = rt.center[1] + rt.focus * rt.eye / plainEnd();       // the plain ends here, not at infinity
        const r = wide ? clamp(Math.max(free * 0.46, glass.h * 0.145), 76, glass.h * 0.24) : glass.w * 0.30;
        rt.planet = { x: wide ? glass.w - r * 1.12 - 6 : glass.w * 0.80, y: wide ? r + Math.max(76, glass.h * 0.115) : glass.h * 0.20, r };
        const valley = wide ? 7.5 : 3.4;
        // Things stand where nobody reads: in the middle of the strips beside the chat.
        rt.spots = [beside, free].map((strip, i) => strip > 150 ? (i ? right - glass.x + strip * 0.5 : strip * 0.5) : null);
        rt.strips = [beside, free];
        if (rt.valley !== valley) { rt.valley = valley; relief(rt); }
        const random = i => mix32(i * 7919 + 17), count = Math.round(clamp(glass.w * glass.h / 9500, 50, 170));
        rt.stars = Array.from({ length: count }, (_, i) => ({ x: random(i) * glass.w, y: Math.pow(random(i + 500), 1.25) * rt.center[1] * 0.97, light: 0.16 + 0.75 * Math.pow(random(i + 900), 3), phase: random(i + 1300) * TAU }));
    }

    function resize() {
        const rt = runtime;
        if (!rt || !rt.ready) return;
        rt.layout = layoutOf();
        rt.lane = laneOf(rt.layout);
        rt.laneAt = 0;
        const dpr = Math.min(window.devicePixelRatio || 1, LADDER[rt.level].dpr);
        rt.canvas.width = Math.round(rt.layout.w * dpr); rt.canvas.height = Math.round(rt.layout.h * dpr);
        rt.tube.resize({ ...rt.layout, dpr });
        arrange(rt);
        if (rt.still) still(rt);
    }

    function lane(rt, now, dt) {
        if (now >= rt.laneAt) {
            rt.laneAt = now + 0.5;
            const seen = laneOf(rt.layout);
            if (Math.abs(seen.left - rt.lane.left) + Math.abs(seen.right - rt.lane.right) > 6) { rt.lane = { ...seen, strength: rt.lane.strength }; arrange(rt); }
            rt.veil = seen.strength;
        }
        rt.lane.strength = ease(rt.lane.strength, rt.veil, 2, dt);
    }

    /* ── Wire models: corner points and the edges between them ───────────────── */
    const MODELS = (() => {
        const circle = (n, r, y, axis) => Array.from({ length: n }, (_, i) => { const a = TAU * i / n, c = r * Math.cos(a), s = r * Math.sin(a); return axis === 'z' ? [c, s + y, 0] : [c, y, s]; });
        const loop = (from, n) => Array.from({ length: n }, (_, i) => [from + i, from + (i + 1) % n]);
        const cube = s => [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => [x * s, y * s, z * s])));
        const near = (points, reach) => points.flatMap((a, i) => points.map((b, k) => [i, k]).filter(([, k]) => k > i && Math.abs(Math.hypot(a[0] - points[k][0], a[1] - points[k][1], a[2] - points[k][2]) - reach) < 0.02));
        const box = { points: [...cube(0.82), ...cube(0.40)], edges: [...near(cube(0.82), 1.64), ...near(cube(0.40), 0.80).map(([a, b]) => [a + 8, b + 8]), ...cube(1).map((_, i) => [i, i + 8])] };
        const eight = [[0, 1.05, 0], [0, -1.05, 0], [0.8, 0, 0], [0, 0, 0.8], [-0.8, 0, 0], [0, 0, -0.8]];
        const gem = { points: [...eight, ...circle(28, 1.3, 0)], edges: [...[2, 3, 4, 5].flatMap(i => [[0, i], [1, i]]), [2, 3], [3, 4], [4, 5], [5, 2], ...loop(6, 28)] };
        const g = 1.618 * 0.58, s = 0.58, ball = [0, 1, 2].flatMap(a => [-1, 1].flatMap(p => [-1, 1].map(q => { const v = [0, 0, 0]; v[a] = p * s; v[(a + 1) % 3] = q * g; return v; })));
        const mind = { points: ball, edges: near(ball, 2 * s) };
        const tower = { points: [...[[-0.6, -1.2], [0.6, -1.2], [-0.34, -0.3], [0.34, -0.3], [-0.14, 0.6], [0.14, 0.6]].flatMap(([x, y]) => [[x, y, Math.abs(x)], [x, y, -Math.abs(x)]]), [0, 1.35, 0]], edges: [] };
        for (const level of [0, 4, 8]) tower.edges.push([level, level + 1], [level, level + 2], [level + 1, level + 3], [level + 2, level + 3]);
        for (const level of [0, 4]) tower.edges.push(...[0, 1, 2, 3].map(i => [level + i, level + 4 + i]), [level, level + 6], [level + 2, level + 4], [level + 1, level + 7], [level + 3, level + 5]);
        tower.edges.push([8, 12], [9, 12], [10, 12], [11, 12]);
        const dish = { points: [], edges: [] };
        [[0.12, -0.42], [0.55, -0.27], [0.95, 0.10]].forEach(([r, y]) => { const from = dish.points.length; dish.points.push(...circle(16, r, y)); dish.edges.push(...loop(from, 16)); });
        for (let i = 0; i < 16; i += 2) dish.edges.push([i, i + 16], [i + 16, i + 32]);
        dish.points.push([0, 0.62, 0]); for (const i of [32, 37, 43]) dish.edges.push([i, 48]);
        dish.points = dish.points.map(([x, y, z]) => [x * 0.80 + y * 0.60, y * 0.80 - x * 0.60 + 0.25, z]);
        dish.points.push([0, -0.12, 0], [-0.45, -1.2, 0.35], [0.45, -1.2, 0.35], [0, -1.2, -0.5]); dish.edges.push([49, 50], [49, 51], [49, 52], [50, 51], [51, 52], [52, 50]);
        return { box, gem, mind, tower, dish };
    })();
    const FAMILY = [[/web|http|search|fetch|brows|scrap|url|news|wiki|mail|rss|crawl/, 'dish'], [/image|video|music|audio|media|photo|tts|speech|sound|draw|pixel|render|svg/, 'gem'],
        [/memory|knowledge|note|remember|graph|think|plan|agent|llm|journal|query/, 'mind'], [/home|device|mqtt|ssh|remote|docker|proxmox|network|light|sensor|wake|server|radio|tailscale/, 'tower']];
    const modelFor = name => { const found = FAMILY.find(([words]) => words.test(String(name).toLowerCase())); return found ? found[1] : 'box'; };

    /* Flat pictures for quiet times, drawn as strokes. */
    const LANDER = [[[-0.5, 0.35], [-0.32, 0.75], [0.32, 0.75], [0.5, 0.35], [0.32, 0.02], [-0.32, 0.02], [-0.5, 0.35]], [[-0.62, 0.02], [0.62, 0.02], [0.62, -0.34], [-0.62, -0.34], [-0.62, 0.02]], [[-0.62, -0.10], [-0.95, -0.92]], [[-0.62, -0.34], [-0.88, -0.70]],
        [[-1.1, -0.92], [-0.8, -0.92]], [[0.62, -0.10], [0.95, -0.92]], [[0.62, -0.34], [0.88, -0.70]], [[1.1, -0.92], [0.8, -0.92]], [[-0.2, -0.34], [-0.3, -0.58], [0.3, -0.58], [0.2, -0.34]], [[-0.14, 0.42], [0.14, 0.42], [0, 0.22], [-0.14, 0.42]], [[0.3, 0.75], [0.42, 1.02]]];
    const SAUCER = [[[-1, 0], [-0.42, 0.26], [0.42, 0.26], [1, 0], [0.42, -0.26], [-0.42, -0.26], [-1, 0], [1, 0]], [[-0.42, 0.26], [-0.22, 0.56], [0.22, 0.56], [0.42, 0.26]]];

    /* ── What the chat sets off ──────────────────────────────────────────────── */
    const inPlace = (rt, x, y, z) => [(x - rt.center[0]) * z / rt.focus, rt.eye - (y - rt.center[1]) * z / rt.focus, z];
    function sound(rt, name, x) {
        const bus = window.AuraChatActivity;
        if (bus && !rt.still) bus.emit('scene:' + name, { pan: clamp((x / rt.layout.glass.w - 0.5) * 1.5, -0.75, 0.75) });
    }
    // The knobs, the switch for the coil and the drive are heard in the still picture too: somebody moved them.
    const device = (name, pan) => { if (runtime && runtime.ready && window.AuraChatActivity) window.AuraChatActivity.emit('scene:' + name, { pan }); };
    function wave(rt, kind, power, speed, width) {
        rt.waves.push({ kind, at: kind ? 0 : 1, start: power, power, speed, width });
        if (rt.waves.length > 4) rt.waves.shift();
    }
    function tear(rt, power) { rt.tear = Math.max(rt.tear, power); }
    function degauss(rt) {
        if (rt.still) { device('degauss', 0.4); return; }
        rt.wobble = 1; rt.flash = Math.max(rt.flash, 0.5);
        sound(rt, 'degauss', rt.layout.glass.w * 0.5);
    }

    function seat(rt) {
        const taken = rt.things.filter(thing => thing.state === 'stand').map(thing => thing.seat), seats = [];
        rt.spots.forEach((x, i) => { if (x !== null) seats.push({ x, i }); });
        if (!seats.length) return { x: rt.layout.glass.w * (taken.includes(0) ? 0.82 : 0.18), i: taken.includes(0) ? 1 : 0 };
        return seats.find(one => !taken.includes(one.i)) || pick(seats);
    }
    function raise(rt, name) {
        const { x, i } = seat(rt), strip = rt.strips[i] || rt.layout.glass.w * 0.3, z = 11, size = clamp(strip * 0.27, 44, 92) * z / rt.focus;
        rt.things = rt.things.filter(thing => thing.seat !== i || thing.state !== 'stand' || (burst(rt, thing, true), false));
        rt.things.push({ name: String(name), model: MODELS[modelFor(name)], seat: i, x, size, z, age: 0, state: 'stand', turn: between(0, TAU) });
        sound(rt, 'object', x);
    }
    /* The edges of a finished thing fly off as sparks; those of a failed one fall to the ground. */
    function burst(rt, thing, good) {
        const base = foot(rt, thing);
        for (const [a, b] of corners(thing, base)) {
            const middle = a.map((v, k) => (v + b[k]) / 2), out = middle.map((v, k) => (v - [base[0], base[1] + thing.size * 1.6, base[2]][k]) * (good ? between(1.6, 3.4) : between(0.3, 1.1)));
            rt.sparks.push({ a, b, move: [out[0], out[1] + (good ? between(0.6, 2.2) : between(-0.2, 0.8)), out[2] * 0.5], spin: between(-5, 5) * (good ? 1 : 0.5), age: 0, life: good ? between(0.6, 1.2) : between(1, 1.7), good });
        }
        if (rt.sparks.length > 420) rt.sparks.splice(0, rt.sparks.length - 420);
        thing.state = 'gone';
    }
    const foot = (rt, thing) => { const p = inPlace(rt, thing.x, rt.center[1], thing.z); return [p[0], 0, thing.z]; };
    function corners(thing, base) {
        const grown = smooth(0, 0.7, thing.age), c = Math.cos(thing.turn), s = Math.sin(thing.turn), lift = base[1] + thing.size * (1.35 + 0.35 * grown + 0.05 * Math.sin(thing.age * 1.7));
        const placed = thing.model.points.map(([x, y, z]) => [base[0] + (x * c + z * s) * thing.size * grown, lift + y * thing.size * grown, base[2] + (z * c - x * s) * thing.size * grown]);
        return thing.model.edges.map(([a, b]) => [placed[a], placed[b]]);
    }

    function activity(event) {
        const rt = runtime, type = event.detail && event.detail.type;
        if (!rt || !rt.ready || rt.still || !type) return;
        if (type === 'sent') { rt.quiet = 0; wave(rt, 0, 1, 24, 1.9); rt.scanIn = 1.7; sound(rt, 'pulse', rt.layout.glass.w * 0.5); }
        else if (type === 'busy' || type === 'start') { rt.busy = true; rt.quiet = 0; }
        else if (type === 'received') { rt.quiet = 0; wave(rt, 1, 0.9, 15, 1.7); rt.glow = 1; }
        else if (type === 'error') { rt.busy = false; tear(rt, 1); rt.trouble = 1; for (const thing of rt.things) if (thing.state === 'stand') burst(rt, thing, false); sound(rt, 'glitch', rt.layout.glass.w * 0.5); }
        else if (type === 'idle') { rt.busy = false; for (const thing of rt.things) if (thing.state === 'stand') burst(rt, thing, true); }
    }
    function tool(payload) {
        const rt = runtime, state = payload && payload.state, name = payload && (payload.tool_name || payload.tool || '');
        if (!rt || !rt.ready || rt.still || !state) return;
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        rt.quiet = 0;
        if (state === 'started') { raise(rt, name); return; }
        const thing = rt.things.findLast(one => one.state === 'stand' && one.name === String(name)) || rt.things.findLast(one => one.state === 'stand');
        if (state === 'succeeded' || state === 'sanitized') { if (thing) { burst(rt, thing, true); sound(rt, 'spark', thing.x); } wave(rt, 1, 0.35, 15, 1.4); }
        else if (state === 'failed' || state === 'blocked') { if (thing) burst(rt, thing, false); tear(rt, 0.7); sound(rt, 'glitch', thing ? thing.x : rt.layout.glass.w * 0.5); }
    }

    /* Quiet times: somebody lands, somebody looks in, something falls from the sky. */
    function visit(rt, kind) {
        const { glass } = rt.layout, open = rt.spots.map((x, i) => x === null ? -1 : i).filter(i => i >= 0 && !rt.things.some(thing => thing.seat === i && thing.state === 'stand'));
        if (kind === 'lander' && open.length) { const i = pick(open); rt.guest = { kind, age: 0, life: 21, x: rt.spots[i], size: clamp(rt.strips[i] * 0.19, 26, 58) }; }
        else if (kind === 'saucer') { rt.guest = { kind, age: 0, life: 13, way: Math.random() < 0.5 ? 1 : -1, size: glass.w < 768 ? 18 : 32, y: between(0.12, 0.3) }; sound(rt, 'saucer', rt.guest.way > 0 ? 0 : glass.w); }
        else rt.guest = { kind: 'comet', age: 0, life: 2.6, x: between(0.1, 0.9), way: Math.random() < 0.5 ? 1 : -1 };
    }

    /* ── Time ────────────────────────────────────────────────────────────────── */
    function step(rt, dt) {
        const now = rt.now += dt, typing = now - rt.typedAt < 1.4, { ROWS, CELL } = AuraCrtTube;
        rt.speed = ease(rt.speed, rt.busy ? 2.6 : typing ? 1.1 : 0.55, 0.9, dt);
        rt.cam += rt.speed * dt;
        while (rt.cam >= (rt.row + 1) * CELL) { fillRow(rt, rt.row + ROWS); rt.row++; }
        rt.signal = ease(rt.signal, rt.busy ? 1 : typing ? 0.30 : 0, rt.busy ? 2.2 : 1.3, dt);
        rt.turn = (rt.turn + dt * (0.045 + rt.signal * 0.05)) % TAU;
        rt.tear = Math.max(0, rt.tear - dt * 2.1); rt.wobble = Math.max(0, rt.wobble - dt / 1.5); rt.trouble = Math.max(0, rt.trouble - dt / 4);
        rt.flash = Math.max(0, rt.flash - dt * 2.4); rt.glow = Math.max(0, rt.glow - dt / 2.8);
        if (rt.scanIn > 0 && (rt.scanIn -= dt) <= 0) rt.scan = 0;
        if (rt.scan < 1) rt.scan = Math.min(1, rt.scan + dt / 1.5);
        rt.on = Math.min(1, rt.on + dt / 0.85);
        rt.quiet = rt.busy || typing ? 0 : rt.quiet + dt;
        for (const one of rt.waves) { one.at += one.speed * dt; one.power = one.start * Math.exp(-one.at / 34); }
        rt.waves = rt.waves.filter(one => one.at < 60);
        for (const thing of rt.things) { thing.age += dt; thing.turn += dt * 0.75; }
        rt.things = rt.things.filter(thing => { if (thing.state === 'stand' && thing.age > 90) burst(rt, thing, true); return thing.state === 'stand'; });
        for (const spark of rt.sparks) {
            spark.age += dt; spark.move[1] -= dt * (spark.good ? 0.9 : 4.2);
            const c = Math.cos(spark.spin * dt), s = Math.sin(spark.spin * dt), m = spark.a.map((v, k) => (v + spark.b[k]) / 2);
            for (const end of [spark.a, spark.b]) {
                const x = end[0] - m[0], y = end[1] - m[1];
                end[0] = m[0] + x * c - y * s + spark.move[0] * dt; end[1] = Math.max(0.02, m[1] + x * s + y * c + spark.move[1] * dt); end[2] += (spark.move[2] - rt.speed * 0.4) * dt;
            }
        }
        rt.sparks = rt.sparks.filter(spark => spark.age < spark.life);
        if (rt.guest && (rt.guest.age += dt) > rt.guest.life) rt.guest = null;
        if (!rt.guest && rt.quiet > rt.nextGuest) { visit(rt, pick(['lander', 'lander', 'saucer', 'comet', 'comet'])); rt.nextGuest = rt.quiet + between(24, 55); }
        if (rt.quiet === 0) rt.nextGuest = between(14, 30);
        const wish = PHOSPHOR[root.dataset.crtPhosphor] || PHOSPHOR.green;
        for (const key of ['ink', 'hot', 'deep']) rt.color[key] = rt.color[key].map((v, i) => ease(v, wish[key][i], 5, dt));
        const effect = EFFECT[root.dataset.crtEffect];
        rt.effect = ease(rt.effect, effect === undefined ? EFFECT[1] : effect, 5, dt);
        if (now > rt.roomAt) { rt.roomAt = now + 60; rt.room = roomLight(new Date()); }
        lane(rt, now, dt);
    }

    /* The window that is mirrored in the glass knows the time: cool by day, orange in the evening, a street lamp at night. */
    function roomLight(date) {
        const hour = date.getHours() + date.getMinutes() / 60, dusk = Math.exp(-Math.pow((hour - 19) / 1.9, 2)) + Math.exp(-Math.pow((hour - 7) / 1.3, 2)), day = smooth(6.5, 9, hour) * (1 - smooth(17, 20, hour));
        return [0.026 + 0.044 * day + 0.105 * dusk, 0.018 + 0.046 * day + 0.046 * dusk, 0.013 + 0.046 * day + 0.004 * dusk];
    }

    /* ── Picture ─────────────────────────────────────────────────────────────── */
    /* The horizon turns into the trace of an oscilloscope while AuraGo thinks. */
    function trace(rt) {
        const { glass } = rt.layout, level = rt.horizon - 6, power = rt.signal, t = rt.now, points = Math.round(clamp(glass.w / 5, 90, 340));
        if (power < 0.015) return;
        let last = null;
        for (let i = 0; i <= points; i++) {
            const u = i / points, pack = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(u * 5.1 + t * 0.55) * Math.sin(u * 11.3 - t * 0.8)), 0.8), rim = smooth(0, 0.05, u) * smooth(1, 0.95, u);
            const v = Math.sin(u * 62 - t * 9) * 0.55 + Math.sin(u * 137 + t * 13) * 0.28 + (noise(u * 90 + t * 12, 3) - 0.5) * 0.9 * rt.trouble + Math.sin(u * 23 - t * 4) * 0.4;
            const here = [u * glass.w, level - v * pack * rim * power * Math.min(46, glass.h * 0.055)];
            if (last) rt.tube.line(last, here, (0.42 + 0.35 * pack) * power);
            last = here;
        }
    }
    function drawing(rt, strokes, x, y, size, light, tilt) {
        const c = Math.cos(tilt || 0), s = Math.sin(tilt || 0), at = ([u, v]) => [x + (u * c - v * s) * size, y - (v * c + u * s) * size];
        for (const stroke of strokes) for (let i = 1; i < stroke.length; i++) rt.tube.line(at(stroke[i - 1]), at(stroke[i]), light);
    }
    function guest(rt) {
        const one = rt.guest, { glass } = rt.layout, t = one.age;
        if (one.kind === 'comet') {
            const u = t / one.life, x = (one.x + one.way * u * 0.42) * glass.w, y = (0.05 + u * 0.40) * glass.h, light = Math.sin(Math.PI * u);
            for (let i = 0; i < 9; i++) rt.tube.line([x - one.way * i * 13, y - i * 12.4], [x - one.way * (i + 1) * 13, y - (i + 1) * 12.4], light * Math.pow(1 - i / 9, 2) * 1.1, light * Math.pow(1 - (i + 1) / 9, 2) * 1.1);
            return;
        }
        if (one.kind === 'saucer') {
            const u = t / one.life, x = one.way > 0 ? u * (glass.w + 160) - 80 : glass.w + 80 - u * (glass.w + 160), y = glass.h * one.y + Math.sin(t * 1.9) * 16 + Math.sin(t * 0.7) * 26;
            rt.tube.shade(x, y - one.size * 0.1, one.size * 1.7, one.size * 1.2, 0.9);
            drawing(rt, SAUCER, x, y, one.size, 0.62, Math.sin(t * 1.9) * 0.12);
            for (let i = 0; i < 5; i++) { const p = [x + (i - 2) * one.size * 0.3, y]; rt.tube.line(p, p, (Math.floor(t * 6) + i) % 5 === 0 ? 1.5 : 0.25); }
            return;
        }
        // Down with a flame, a rest on the plain, up again.
        const ground = rt.center[1] + glass.h * 0.115, down = smooth(0, 6.5, t), up = Math.max(0, t - 15), y = ground - (1 - Math.pow(down, 0.8)) * glass.h * 0.55 - up * up * 9.5, burn = t < 6.2 ? 1 : up > 0 ? 1.4 : 0;
        const sway = (1 - down) * Math.sin(t * 1.3) * 10;
        rt.tube.shade(one.x + sway, y - one.size * 0.8, one.size * 2.3, one.size * 2.2, 0.9);
        drawing(rt, LANDER, one.x + sway, y - one.size * 0.92, one.size, 0.75, (1 - down) * Math.sin(t * 1.3 + 0.8) * 0.08);
        if (burn) for (let i = -2; i <= 2; i++) { const long = one.size * burn * between(0.35, 1.0) * (1 - Math.abs(i) * 0.24), x = one.x + sway + i * one.size * 0.09; rt.tube.line([x, y - one.size * 0.32], [x + i * one.size * 0.06, y - one.size * 0.32 + long], 0.95, 0.05); }
        const dust = burn && Math.abs(y - ground) < one.size * 2.4 ? 1 - Math.abs(y - ground) / (one.size * 2.4) : 0;
        if (dust) for (let i = 0; i < 12; i++) { const side = i % 2 ? 1 : -1, far = one.size * between(0.5, 2.4); rt.tube.line([one.x + side * far, ground + between(-2, 6)], [one.x + side * (far + between(4, 14)), ground + between(-5, 4)], 0.5 * dust); }
    }

    function picture(rt) {
        const { tube } = rt, { glass } = rt.layout;
        tube.clear();
        for (const star of rt.stars) tube.line([star.x, star.y], [star.x, star.y], star.light * (0.75 + 0.25 * Math.sin(rt.now * 1.3 + star.phase)));
        const stars = tube.glassLines();
        // The far edge of the plain.
        tube.world([-rt.valley * 1.25, 0, plainEnd()], [rt.valley * 1.25, 0, plainEnd()], 0.55 * (1 - rt.signal * 0.7));
        trace(rt);
        if (rt.guest) guest(rt);
        for (const thing of rt.things) {
            const base = foot(rt, thing), light = 0.80 * smooth(0, 0.35, thing.age), wide = thing.size * rt.focus / thing.z;
            tube.shade(thing.x, rt.center[1] + rt.focus * (rt.eye - thing.size * 1.55) / thing.z, wide * 2.1, wide * 2.6, 0.86 * smooth(0, 0.6, thing.age));
            for (const [a, b] of corners(thing, base)) tube.world(a, b, light * (a[2] > thing.z ? 0.5 : 1), light * (b[2] > thing.z ? 0.5 : 1));
            // A ring on the ground and a beam that builds the thing.
            const ring = thing.size * (1.0 + 0.10 * Math.sin(thing.age * 3)), n = 36;
            for (let i = 0; i < n; i += 1) { const p = [i, i + 0.62].map(k => { const a = TAU * k / n + thing.age * 0.5; return [base[0] + Math.cos(a) * ring, 0.03, base[2] + Math.sin(a) * ring]; }); tube.world(p[0], p[1], light * 0.75); }
            if (thing.age < 0.9) for (let i = 0; i < 6; i++) { const a = TAU * i / 6 + thing.age * 5, x = base[0] + Math.cos(a) * ring, z = base[2] + Math.sin(a) * ring; tube.world([x, 0.03, z], [x, thing.size * 3 * smooth(0, 0.5, thing.age), z], 0.7 * (1 - thing.age / 0.9), 0); }
        }
        for (const spark of rt.sparks) { const left = 1 - spark.age / spark.life; tube.world(spark.a, spark.b, (spark.good ? 0.95 : 0.6 * (Math.random() < 0.25 ? 0.2 : 1)) * left); }
        const { COLS } = AuraCrtTube, tilt = 0.36, c = Math.cos(rt.turn), s = Math.sin(rt.turn), ct = Math.cos(tilt), st = Math.sin(tilt);
        const on = rt.on, thin = smooth(0, 0.16, on), tall = 0.004 + smooth(0.14, 0.52, on), warm = smooth(0.12, 0.95, on);
        tube.draw({
            time: rt.now, dt: rt.dt, row: rt.row, part: rt.cam - rt.row * AuraCrtTube.CELL, focus: rt.focus, eye: rt.eye, center: rt.center, waves: rt.waves, stars,
            planet: { ...rt.planet, turn: [c, s * st, -s * ct, 0, ct, st, s, -c * st, c * ct], glow: rt.glow, scan: rt.scan < 1 ? rt.scan * 2.6 - 1.3 : 9, power: rt.scan < 1 ? 1 : 0 },
            lane: [rt.lane.left, rt.lane.right, rt.lane.strength, rt.layout.wide ? 90 : 20], power: [Math.max(0.02, thin), on < 1 ? tall : 1, warm * (1 + rt.flash * 0.5), on < 1 ? 2.2 * (1 - smooth(0.1, 0.7, on)) : rt.flash * 0.12],
            tear: rt.tear * rt.tear, wobble: rt.wobble * rt.wobble, effect: rt.effect, ink: rt.color.ink, hot: rt.color.hot, deep: rt.color.deep, room: rt.room, columns: COLS
        });
    }

    /* With reduced motion one still picture, drawn again only when size, colour or chat column change. */
    function still(rt) {
        const wish = PHOSPHOR[root.dataset.crtPhosphor] || PHOSPHOR.green, effect = EFFECT[root.dataset.crtEffect];
        rt.color = { ink: wish.ink.slice(), hot: wish.hot.slice(), deep: wish.deep.slice() }; rt.effect = effect === undefined ? EFFECT[1] : effect;
        rt.on = 1; rt.scan = 1; rt.room = roomLight(new Date()); rt.dt = 1;
        rt.lane = laneOf(rt.layout); rt.veil = rt.lane.strength;
        picture(rt);
    }

    /* GPU time of a picture, where the browser tells it. */
    function timer(gl) {
        const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        const free = ext ? [0, 1, 2, 3].map(() => gl.createQuery()) : [], waiting = [];
        let active = null;
        return {
            begin() { if (free.length) { active = free.pop(); gl.beginQuery(ext.TIME_ELAPSED_EXT, active); } },
            end() { if (active) { gl.endQuery(ext.TIME_ELAPSED_EXT); waiting.push(active); active = null; } },
            read() {
                let ms = null;
                while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
                    const query = waiting.shift();
                    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
                    free.push(query);
                }
                return ms;
            }
        };
    }

    /* One step down after a slow stretch. */
    function regulate(rt, gpu, frame) {
        const s = rt.stats;
        if (frame > 250) return;
        s.time += frame;
        if (s.time < 0) return;
        s.frames++;
        if (gpu !== null) { s.gpu += gpu; s.gpuFrames++; }
        if (s.time < 3000) return;
        // A remote session or a slow display limits the frame rate as well. Only a busy graphics card is a reason to step down.
        const budget = 1000 / LADDER[rt.level].fps, late = s.gpuFrames > s.frames / 4 ? s.gpu / s.gpuFrames > budget * 0.85 : s.time / s.frames > budget * 1.4;
        Object.assign(s, { time: 0, frames: 0, gpu: 0, gpuFrames: 0 });
        if (!late || rt.level >= LADDER.length - 1) return;
        const dpr = Math.min(window.devicePixelRatio || 1, LADDER[rt.level].dpr);
        do rt.level++; while (rt.level < LADDER.length - 1 && LADDER[rt.level].fps === 60 && LADDER[rt.level].dpr >= dpr);
        s.time = -1000;
        resize();
    }

    function frame(time) {
        const rt = runtime;
        if (!rt) return;
        rt.raf = requestAnimationFrame(frame);
        const since = time - rt.last;
        if (since < 1000 / LADDER[rt.level].fps - 4) return;
        rt.last = time;
        rt.dt = Math.min(0.05, since / 1000);
        step(rt, rt.dt);
        rt.timer.begin(); picture(rt); rt.timer.end();
        regulate(rt, rt.timer.read(), since);
    }
    function pause() {
        if (!runtime || !runtime.raf) return;
        cancelAnimationFrame(runtime.raf);
        runtime.raf = 0;
    }
    function stop() {
        const rt = runtime;
        if (!rt) return;
        pause();
        runtime = null;
        clearInterval(rt.watch);
        rt.canvas.removeEventListener('webglcontextlost', rt.onLost);
        rt.canvas.removeEventListener('webglcontextrestored', rt.onRestored);
        if (window.AuraSSE && window.AuraSSE.off) window.AuraSSE.off('agent_action', tool);
        if (rt.tube) rt.tube.dispose();
        const lose = rt.gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        rt.canvas.remove();
    }

    async function build(rt) {
        rt.tube = AuraCrtTube.create(rt.gl);
        await rt.tube.compile();
        if (runtime !== rt || rt.lost) throw rt;
        rt.ready = true;
        rt.room = roomLight(new Date());
        const wish = PHOSPHOR[root.dataset.crtPhosphor] || PHOSPHOR.green;
        rt.color = { ink: wish.ink.slice(), hot: wish.hot.slice(), deep: wish.deep.slice() };
        resize();
        rt.veil = rt.lane.strength;
        if (rt.still) rt.watch = setInterval(() => {        // nothing runs here, but the chat column may still change
            const seen = laneOf(rt.layout), was = rt.lane;
            if (seen.strength !== was.strength || Math.abs(seen.left - was.left) + Math.abs(seen.right - was.right) > 6) resize();
        }, 1500);
        else { step(rt, 0.016); picture(rt); sound(rt, 'power', rt.layout.glass.w * 0.5); }
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.AuraCrtTube || root.dataset.theme !== 'retro-crt' || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'crt-scene';
        canvas.setAttribute('aria-hidden', 'true');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: motion.matches });
        if (!gl) { fallback(); return; }
        const bus = window.AuraChatActivity;
        const rt = {
            canvas, gl, still: motion.matches, level: 0, ready: false, lost: false, raf: 0, last: 0, now: 0, dt: 0.016, typedAt: -9, laneAt: 0, veil: 0.3,
            busy: !!(bus && bus.snapshot && bus.snapshot().busy), quiet: 0, nextGuest: between(14, 30), guest: null, row: 0, cam: 0, speed: 0.55, turn: 0.6, signal: 0, scan: 1, scanIn: 0, glow: 0,
            tear: 0, wobble: 0, flash: 0, trouble: 0, on: 0, effect: EFFECT[1], room: [0, 0, 0], roomAt: 0, waves: [], things: [], sparks: [], stars: [], valley: 0,
            values: new Float32Array(AuraCrtTube.COLS), stats: { time: -1500, frames: 0, gpu: 0, gpuFrames: 0 }, timer: timer(gl)
        };
        runtime = rt;
        rt.onLost = event => { event.preventDefault(); pause(); canvas.classList.remove('is-ready'); rt.lost = true; };
        rt.onRestored = () => { if (runtime === rt) { stop(); failed = false; sync(); } };
        canvas.addEventListener('webglcontextlost', rt.onLost);
        canvas.addEventListener('webglcontextrestored', rt.onRestored);
        if (window.AuraSSE && window.AuraSSE.on) window.AuraSSE.on('agent_action', tool);
        document.body.prepend(canvas);
        build(rt).catch(error => {
            if (runtime !== rt || rt.lost) return;
            console.warn('[AuraGo] Retro CRT tube unavailable, showing the still picture', error);
            stop();
            fallback();
        });
    }

    /* The still picture is only fetched where the tube cannot be drawn. */
    function fallback() {
        failed = true;
        const color = PHOSPHOR[root.dataset.crtPhosphor] ? root.dataset.crtPhosphor : 'green';
        root.style.setProperty('--crt-poster', 'url("' + asset(PATH + 'poster-' + color + '.webp') + '")');
    }
    function sync() {
        if (root.dataset.theme !== 'retro-crt') { stop(); failed = false; root.style.removeProperty('--crt-poster'); return; }
        if (runtime && runtime.still !== motion.matches) stop();
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.lost && !runtime.still && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }

    /* For tests and for making the still picture: runs the tube by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.on !== undefined) rt.on = options.on;
            if (options.date) { rt.room = roomLight(new Date(options.date)); rt.roomAt = Infinity; }
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.tool) tool(options.tool);
            if (options.visit) visit(rt, options.visit);
            if (options.degauss) degauss(rt);
            if (options.typing) rt.typedAt = rt.now;
            if (options.lane !== undefined) { rt.laneAt = Infinity; rt.veil = rt.lane.strength = options.lane; }
            rt.dt = 0.033;
            for (let left = options.seconds || 0; left > 0; left -= 0.033) { step(rt, Math.min(left, 0.033)); if (left < 0.6) picture(rt); }
            picture(rt);
        }
        return { level: rt.level, still: rt.still, busy: rt.busy, on: rt.on, signal: rt.signal, tear: rt.tear, wobble: rt.wobble, things: rt.things.length, sparks: rt.sparks.length, waves: rt.waves.length,
            guest: rt.guest ? rt.guest.kind : '', row: rt.row, glass: rt.layout.glass, center: rt.center, planet: rt.planet, spots: rt.spots, ink: rt.color.ink, effect: rt.effect };
    }

    window.AuraGoCrt = { start, stop, sync, debug };
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('aurago:themechange', sync);
    window.addEventListener('aurago:chat-activity', activity);
    window.addEventListener('aurago:crt-degauss', () => { if (runtime && runtime.ready) degauss(runtime); });
    window.addEventListener('aurago:crt-drive', event => { if (event.detail && event.detail.state === 'in') device('disk', 0.45); });
    window.addEventListener('aurago:crt-picture', () => { if (failed) fallback(); if (!runtime || !runtime.ready) return; device('knob', 0.4); if (runtime.still) still(runtime); else runtime.flash = Math.max(runtime.flash, 0.35); });
    window.addEventListener('resize', resize);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('input', event => { if (runtime && event.target && event.target.id === 'user-input') runtime.typedAt = runtime.now; }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
