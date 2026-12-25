/* The voyage of the Sandstorm chat theme: a sand ship sails through painted dunes, the storm rises while the agent works.
   Owns start and stop, the geometry taken from the page and everything that happens. Painting: sandstorm-world.js. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const PATH = '/img/sandstorm/', TAU = Math.PI * 2, HIGH = 1080;          // the picture is always 1080 units high
    const LADDER = [{ dpr: 2, fps: 60 }, { dpr: 1.5, fps: 60 }, { dpr: 1, fps: 60 }, { dpr: 1, fps: 30 }, { dpr: 0.75, fps: 30 }];
    const HORIZON = 0.60 * HIGH;
    // Crest line, share of the ship's way and size of each dune layer.
    const DUNES = { far: { top: 0.582, share: 0.07, scale: 0.92 }, mid: { top: 0.632, share: 0.18, scale: 0.86 }, near: { top: 0.692, share: 0.42, scale: 0.92 }, track: { top: 0.790, share: 1, scale: 1 }, front: { top: 0.905, share: 1.7, scale: 1.15 } };
    const POSE = { steer: 0, storm: 1, look: 2, cheer: 3, send: 4, alarm: 5, sleep: 6, wave: 7 };
    const LAMPS = [[28, 628, 578], [195, 622, 574], [748, 684, 628], [1287, 804, 742]];           // x, flame, hook in the ship's picture
    const MASTS = [[628, 6, 330, [0.86, 0.17, 0.13]], [347, 100, 250, [0.98, 0.58, 0.16]], [978, 140, 215, [0.86, 0.17, 0.13]], [129, 466, 150, [0.90, 0.24, 0.14]]];
    const SAILS = [[395, 345, 190, 190], [770, 370, 225, 300], [1125, 470, 185, 225]];
    let runtime = null, failed = false;

    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const smooth = (low, high, v) => { const t = clamp((v - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
    const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, dt * rate);
    const between = (low, high) => low + Math.random() * (high - low);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const hash = n => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
    const asset = path => path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    const clockOf = date => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

    /* ── Geometry ────────────────────────────────────────────────────────────── */
    function frameOf() {
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), unit = h / HIGH;       // CSS pixels of one unit
        const box = selector => { const node = document.querySelector(selector), r = node && node.getBoundingClientRect(); return r && r.width ? r : null; };
        const rail = w >= 768 && box('.sand-nav'), content = box('#chat-content') || box('#chat-box');
        const left = (rail && rail.right < w * 0.3 ? rail.right : 0) / unit, lane = content ? [content.left / unit, content.right / unit] : [w * 0.25 / unit, w * 0.75 / unit];
        return { w, h, unit, W: w / unit, left, lane, strip: lane[0] - left, wide: w >= 768 };
    }
    function arrange(rt) {
        const { W, left, strip, wide } = rt.frame, roomy = wide && strip > 170;
        rt.ship.size = roomy ? clamp(strip * 1.16 + 24, 400, 660) : wide ? 460 : Math.min(W * 0.92, 470);
        rt.ship.x = roomy ? left + 14 : wide ? left + 10 : (W - rt.ship.size) / 2;
        rt.ship.scale = rt.ship.size / rt.data.ship.size[0];
    }
    function resize() {
        const rt = runtime;
        if (!rt || !rt.ready) return;
        rt.frame = frameOf();
        const dpr = Math.min(window.devicePixelRatio || 1, LADDER[rt.level].dpr), width = Math.round(rt.frame.w * dpr), height = Math.round(rt.frame.h * dpr);
        rt.canvas.width = width; rt.canvas.height = height;
        rt.paint.resize(width, height, height / HIGH);
        arrange(rt);
        if (rt.still) still(rt);
    }

    /* ── Light of the hour ───────────────────────────────────────────────────── */
    function daylight(rt) {
        const hour = rt.clock !== null ? rt.clock : clockOf(new Date()), { W, left, strip, wide } = rt.frame, free = wide && strip > 170;
        rt.lightAt = rt.now + 20;
        rt.light = AuraSandWorld.lightAt(hour);
        rt.night = hour < 5.35 || hour > 20.2;
        const day = (hour - 5.35) / 14.85, night = ((hour + 24 - 20.2) % 24) / 9.15, way = rt.night ? night : day, high = Math.sin(Math.PI * clamp(way, 0, 1));
        const r = rt.night ? 66 : 190 - 88 * smooth(0.1, 0.75, high), y = rt.night ? Math.max(170, HORIZON + 60 - 640 * Math.pow(high, 0.55)) : Math.max(185, HORIZON + 165 - 730 * Math.pow(high, 0.45));
        const x = free ? left + strip * (0.36 + 0.36 * way) : W * (0.28 + 0.44 * way);
        rt.sun = [x, y, wide ? r : r * 0.86, smooth(0, 0.035, way) * smooth(1, 0.965, way)];
        const synodic = 29.530588853, age = ((Date.now() / 864e5 - 10962.76) % synodic + synodic) % synodic / synodic;
        rt.phase = clamp(age, 0.14, 0.86);
    }

    function sound(rt, name, x) {
        const bus = window.AuraChatActivity;
        if (bus && !rt.still) bus.emit('scene:' + name, { pan: clamp((x / rt.frame.W - 0.5) * 1.5, -0.75, 0.75) });
    }
    const layer = (rt, name) => { const d = DUNES[name]; return { top: d.top * HIGH, scale: d.scale, scroll: rt.cam * d.share + d.start }; };
    const crest = (rt, name, x) => rt.paint.crest(name, rt.layers[name], x);

    /* ── What the chat sets off ──────────────────────────────────────────────── */
    function pose(rt, name, seconds) { rt.pose = { name, until: rt.now + seconds }; }
    function activity(event) {
        const rt = runtime, detail = event.detail || {};
        if (!rt || !rt.ready || rt.still) return;
        if (detail.type === 'busy' || detail.type === 'start') rt.busy = true;
        if (detail.type === 'idle') rt.busy = false;
        if (detail.type === 'sent') { rt.lit = 0; pose(rt, 'send', 1.5); rt.falcon = { way: 'out', age: 0, x: 0, y: 0 }; }
        if (detail.type === 'start') { rt.gust = 1; sound(rt, 'flap', rt.ship.x + rt.ship.size / 2); }
        if (detail.type === 'received') { rt.rays = 1; rt.falcon = { way: 'home', age: 0, x: 0, y: 0 }; pose(rt, 'cheer', 2.6); }
        if (detail.type === 'error') { rt.busy = false; rt.storm = Math.max(rt.storm, 0.72); rt.shake = 1; pose(rt, 'alarm', 3.4); strike(rt, true); }
        if (detail.type !== 'idle') rt.quiet = 0;
    }
    function tool(payload) {
        const rt = runtime;
        if (!rt || !rt.ready || rt.still) return;
        const state = String(payload && payload.state || '').toLowerCase();
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        rt.quiet = 0;
        if (state === 'started') leap(rt);
        else if (state === 'failed' || state === 'blocked') { strike(rt, false); pose(rt, 'alarm', 1.8); }
        else if (state === 'succeeded' || state === 'sanitized') { if (rt.lit < LAMPS.length) { rt.lit++; sound(rt, 'lantern', lampAt(rt, rt.lit - 1)[0]); } }
    }

    /* A sand dolphin jumps beside the ship. */
    function leap(rt) {
        if (rt.leaps.length > 2) return;
        const { ship } = rt, x = ship.x + ship.size * between(0.80, 1.12);
        rt.leaps.push({ age: -0.12 * rt.leaps.length, x, long: between(170, 230), high: between(150, 200), size: between(84, 104), wet: 0 });
    }
    function strike(rt, near) {
        const { W, wide } = rt.frame, x = near ? W * between(wide ? 0.70 : 0.45, 0.86) : W * between(0.78, 0.96), y = HORIZON + 40, from = [x + between(-90, 130), between(90, 170)], limbs = [];
        // Halving the way again and again with a little sidestep gives the crooked line of a bolt.
        const crook = (a, b, side) => {
            let line = [a, b];
            for (let round = 0; round < 6; round++, side *= 0.54) line = line.flatMap((p, i) => { const q = line[i + 1]; if (!q) return [p]; const s = (Math.random() - 0.5) * side; return [p, [(p[0] + q[0]) / 2 + s, (p[1] + q[1]) / 2 + s * 0.35]]; });
            return line;
        };
        const trunk = crook(from, [x, y], 170);
        limbs.push({ line: trunk, width: 1 });
        for (let i = 0; i < (near ? 6 : 4); i++) {
            const root = trunk[Math.floor(between(6, trunk.length * 0.8))], turn = between(0.35, 1.15) * (i % 2 ? 1 : -1), long = between(70, 210);
            limbs.push({ line: crook(root, [root[0] + Math.sin(turn) * long, root[1] + Math.cos(turn) * long], 60), width: 0.45 });
        }
        rt.bolts.push({ age: 0, limbs, near });
        rt.flash = [x, (from[1] + y) / 2, 1, near ? 620 : 460];
        if (!near) sound(rt, 'thunder', x);
    }

    /* Visitors for quiet hours. */
    const GUESTS = {
        caravan: rt => ({ x: rt.frame.W + 60, layer: 'near', speed: 26, many: 4 + Math.floor(Math.random() * 3), size: 56, sound: 'bells' }),
        ship: rt => ({ x: rt.frame.W + 160, layer: 'mid', speed: -34, boat: Math.floor(Math.random() * 4), size: between(92, 120) }),
        whale: rt => ({ x: rt.frame.W * between(0.70, 0.84), layer: 'mid', long: 17, size: between(420, 540), sound: 'whale' }),
        weed: rt => ({ x: -60, layer: 'track', speed: 150, size: 58 }),
        falcon: rt => ({ x: -80, y: between(150, 300), speed: 118, size: 60, sound: 'falcon' }),
        star: rt => ({ x: rt.frame.W * between(0.3, 0.95), y: between(60, 260), long: 1.1 })
    };
    function visit(rt, kind) {
        const guest = { kind, age: 0, ...GUESTS[kind](rt) };
        if (guest.x > rt.frame.W && guest.speed > 0) guest.speed *= -1;
        rt.guests.push(guest);
        if (guest.sound) sound(rt, guest.sound, clamp(guest.x, 0, rt.frame.W));
        return guest;
    }

    /* ── One moment later ────────────────────────────────────────────────────── */
    function puff(rt, x, y, size, options) {
        if (rt.dust.length < 46) rt.dust.push({ age: 0, life: between(0.75, 1.25), x, y, size, vx: 0, vy: 0, alpha: 0.9, flip: true, ...options });
    }
    function step(rt, dt) {
        rt.now += dt;
        if (rt.now > rt.lightAt) daylight(rt);
        const { ship } = rt, { W } = rt.frame;
        rt.quiet = rt.busy ? 0 : rt.quiet + dt;
        rt.storm = ease(rt.storm, rt.busy ? 1 : 0, rt.busy ? 0.42 : 0.34, dt);
        rt.gust = ease(rt.gust, 0, 0.8, dt);
        rt.rays = ease(rt.rays, 0, 0.22, dt);
        rt.shake = ease(rt.shake, 0, 2.4, dt);
        rt.flash[2] = rt.flash[2] > 0.004 ? rt.flash[2] * Math.exp(-dt * 7) : 0;
        rt.speed = ease(rt.speed, 34 + 120 * rt.storm + 60 * rt.gust, 0.9, dt);
        rt.cam += rt.speed * dt;
        rt.wind += dt * (5 + 26 * rt.storm);
        for (const name of AuraSandWorld.LAYERS) rt.layers[name] = layer(rt, name);
        // The ship follows the dune under its runners and swings a little behind it.
        const a = crest(rt, 'track', ship.x + ship.size * 0.26), b = crest(rt, 'track', ship.x + ship.size * 0.76), rock = 0.006 + 0.010 * rt.storm;
        ship.turn = ease(ship.turn, Math.atan2(b - a, ship.size * 0.5) * 0.9 + Math.sin(rt.now * 1.05) * rock + Math.sin(rt.now * 2.7) * rock * 0.5 - 0.03 * rt.gust, 3.2, dt);
        ship.y = ease(ship.y, (a + b) / 2 + Math.sin(rt.now * 1.9) * (0.8 + 2.4 * rt.storm), 6, dt);
        // Sand sprays from the runners.
        const want = 2.2 + rt.speed * 0.055;
        for (rt.spray += dt * want; rt.spray > 1; rt.spray--) {
            const bow = Math.random() < 0.34, at = bow ? between(0.70, 0.80) : between(0.10, 0.30), strong = 0.6 + rt.speed / 460;
            puff(rt, ship.x + ship.size * at, 0, ship.size * (bow ? 0.085 : 0.15) * strong * between(0.7, 1.25), { ground: true, vx: -rt.speed * 0.8, alpha: 0.8 });
        }
        for (const one of rt.dust) { one.age += dt; one.x += one.vx * dt; one.y += one.vy * dt; }
        rt.dust = rt.dust.filter(one => one.age < one.life);
        const grains = 26 + 200 * rt.storm + 70 * rt.gust;
        for (rt.grain += dt * grains; rt.grain > 1; rt.grain--) if (rt.grains.length < 420) {
            const spray = Math.random() < 0.5;
            rt.grains.push(spray ? { x: ship.x + ship.size * between(0.05, 0.32), y: ship.y + between(-14, 4), vx: -rt.speed * between(0.6, 1.6) - between(20, 90), vy: -between(30, 150), life: between(0.5, 1.2), age: 0, size: between(1.2, 3), drop: 260 }
                : { x: W + 20, y: between(HORIZON - 80 - 260 * rt.storm, HIGH), vx: -(260 + 560 * rt.storm) * between(0.6, 1.4), vy: between(-22, 22), life: 6, age: 0, size: between(1, 2.3), drop: 0 });
        }
        for (const g of rt.grains) { g.age += dt; g.x += g.vx * dt; g.y += g.vy * dt; g.vy += g.drop * dt; }
        rt.grains = rt.grains.filter(g => g.age < g.life && g.x > -30 && g.y < HIGH);
        rt.lamp = rt.lamp.map((v, i) => ease(v, Math.max(rt.light.lamps, rt.storm * 0.5, rt.lit > i ? 1 : 0), 2.4, dt));
        rt.bolts.forEach(bolt => { bolt.age += dt; });
        rt.bolts = rt.bolts.filter(bolt => bolt.age < 0.6);
        if (rt.busy && rt.storm > 0.6 && rt.now > rt.nextBolt) { rt.nextBolt = rt.now + between(7, 16); rt.flash = [rt.frame.W * between(0.74, 0.95), between(230, 420), 0.55, 380]; }   // silent sheet lightning; a bolt always means that something went wrong
        if (rt.now > rt.nextCreak) { rt.nextCreak = rt.now + between(9, 24); sound(rt, 'creak', ship.x + ship.size / 2); }
        leaps(rt, dt);
        falcon(rt, dt);
        guests(rt, dt);
    }
    function leaps(rt, dt) {
        for (const one of rt.leaps) {
            const before = one.age;
            one.age += dt / 1.15;
            one.x -= rt.speed * dt * 0.18;
            for (const [at, side] of [[0, 0], [1, 1]]) if (before < at && one.age >= at || (at === 0 && before <= 0 && one.age > 0 && !one.wet)) {
                if (one.wet > at) continue;
                one.wet = at + 1;
                for (let i = 0; i < 3; i++) puff(rt, one.x + side * one.long + between(-16, 16), 0, one.size * between(0.7, 1.15), { ground: true, flip: i === 1, life: between(0.6, 0.9), front: true });
                sound(rt, 'skip', one.x);
                if (!side && Math.random() < 0.6) sound(rt, 'dolphin', one.x);
            }
        }
        rt.leaps = rt.leaps.filter(one => one.age < 1.05);
    }
    function falcon(rt, dt) {
        const bird = rt.falcon;
        if (!bird) return;
        bird.age += dt;
        const { W } = rt.frame, hand = onShip(rt, 392, 560), t = bird.way === 'out' ? clamp(bird.age / 3.6, 0, 1) : 1 - clamp(bird.age / 2.8, 0, 1), soft = t * t * (3 - 2 * t);
        const goal = [W * 0.98, 150];
        bird.x = hand[0] + (goal[0] - hand[0]) * soft;
        bird.y = hand[1] + (goal[1] - hand[1]) * Math.pow(t, 0.62) - Math.sin(Math.PI * t) * 60;
        bird.size = 74 - 44 * soft;
        if ((bird.way === 'out' && t >= 1) || (bird.way === 'home' && t <= 0)) rt.falcon = null;
    }
    function guests(rt, dt) {
        const { W } = rt.frame;
        for (const guest of rt.guests) {
            guest.age += dt;
            if (guest.speed) guest.x += guest.speed * dt - (guest.layer ? rt.speed * DUNES[guest.layer].share * dt : 0);
            else if (guest.layer) guest.x -= rt.speed * DUNES[guest.layer].share * dt;
            guest.gone = guest.long ? guest.age > guest.long : guest.speed > 0 ? guest.x > W + 120 : guest.x < -620;
        }
        rt.guests = rt.guests.filter(guest => !guest.gone);
        if (rt.busy || rt.now < rt.nextGuest) return;
        rt.nextGuest = rt.now + between(16, 34);
        const free = Object.keys(GUESTS).filter(kind => (kind !== 'star' || rt.light.stars > 0.5) && !rt.guests.some(guest => guest.kind === kind) && kind !== rt.lastGuest);
        rt.lastGuest = pick(free);
        visit(rt, rt.lastGuest);
    }

    /* ── Picture ─────────────────────────────────────────────────────────────── */
    /* A place of the ship's picture on the screen, moved by wind, swing and slope. */
    function onShip(rt, px, py) {
        const { ship } = rt, t = rt.now, wind = 0.45 + 0.75 * rt.storm + 0.8 * rt.gust;
        let x = px, y = py;
        for (let i = 0; i < SAILS.length; i++) {
            const [sx, sy, rx, ry] = SAILS[i], d = ((px - sx) / rx) ** 2 + ((py - sy) / ry) ** 2;
            if (d >= 1) continue;
            const w = (1 - d) * (1 - d);
            x += w * (17 * wind + 9 * wind * Math.sin(t * 1.3 + i * 1.9) + 5 * wind * Math.sin(px * 0.028 + py * 0.016 - t * 6.2 + i));
            y += w * (4 * wind * Math.sin(px * 0.021 - t * 5.1 + i * 2));
        }
        for (let i = 0; i < LAMPS.length; i++) {
            const [lx, , hook] = LAMPS[i], down = py - hook;
            if (down > -20 && down < 120 && Math.abs(px - lx) < 46) x += Math.max(0, down) * Math.sin(t * 2.1 + i * 1.7) * (0.05 + 0.13 * rt.storm + 0.1 * rt.gust);
        }
        const s = ship.scale, dx = (x - 720) * s, dy = (y - 958) * s, c = Math.cos(ship.turn), n = Math.sin(ship.turn);
        return [ship.x + 720 * s + dx * c - dy * n, ship.y + dx * n + dy * c];
    }
    const lampAt = (rt, i) => onShip(rt, LAMPS[i][0], LAMPS[i][1]);
    function hull(rt, x0, y0, x1, y1, columns, rows) {
        const [w, h] = rt.data.ship.size, line = [];
        let above = null;
        for (let r = 0; r <= rows; r++) {
            const y = y0 + (y1 - y0) * r / rows, row = [];
            for (let c = 0; c <= columns; c++) { const x = x0 + (x1 - x0) * c / columns, at = onShip(rt, x, y); row.push([at[0], at[1], x / w, y / h]); }
            if (above) for (let c = 0; c < columns; c++) rt.paint.quad('ship', [above[c], above[c + 1], row[c], row[c + 1]], line);
            above = row;
        }
    }
    function pennants(rt) {
        const wind = 0.75 + 0.7 * rt.storm + 0.5 * rt.gust, { paint, ship } = rt, [aw, ah] = rt.data.atlas, [sx, sy, sw, sh] = rt.data.sprites.cloth;
        MASTS.forEach(([mx, my, long, color], k) => {
            const many = 15, start = onShip(rt, mx, my), reach = long * ship.scale * (0.86 + 0.14 * wind), wide = 34 * ship.scale;
            let before = null;
            for (let i = 0; i <= many; i++) {
                const t = i / many, wave = rt.now * (3.1 + 2.2 * wind) - t * 7.4 + k * 1.7, lift = (Math.sin(wave) * 0.30 + Math.sin(wave * 1.7 + 1) * 0.12) * t;
                const x = start[0] - reach * t * (0.95 - 0.06 * Math.sin(wave)), y = start[1] + reach * (lift * 0.55 + (0.34 - 0.24 * wind) * t * t) + 4;
                const half = wide * (0.62 - 0.40 * t) * (0.80 + 0.20 * Math.cos(wave * 1.3)), shade = 0.86 + 0.30 * Math.cos(wave + 0.6), warm = [shade, shade, shade], u = (sx + 4 + (sw - 8) * t) / aw;
                const now = [[x, y - half, u, (sy + 1) / ah, warm], [x, y + half, u, (sy + sh - 1) / ah, warm]];
                if (before) paint.quad('atlas', [before[0], now[0], before[1], now[1]], { color, alpha: 1 });
                before = now;
            }
        });
    }
    function gopher(rt) {
        const typing = rt.now - rt.typedAt < 2.6;
        let name = rt.pose.until > rt.now ? rt.pose.name : typing ? 'look' : rt.busy ? (rt.storm > 0.55 ? 'storm' : 'steer') : rt.quiet > (rt.night ? 45 : 110) ? 'sleep' : 'steer';
        rt.shown = name;
        const { ship, paint } = rt, key = 'gopher-' + POSE[name], high = rt.data.sprites[key][3] * 1.36 * ship.scale, hop = name === 'cheer' ? Math.abs(Math.sin(rt.now * 7)) * 20 : name === 'sleep' ? 0 : Math.sin(rt.now * 2.1) * 2;
        const foot = onShip(rt, name === 'sleep' ? 330 : 322, 802 - hop), breath = 1 + 0.012 * Math.sin(rt.now * (name === 'sleep' ? 1.5 : 2.6));
        paint.sprite(key, foot[0], foot[1], high * breath, { turn: ship.turn + (name === 'storm' ? 0.03 * Math.sin(rt.now * 5) : 0) });
    }

    /* Things along the way: each place of a layer always shows the same thing. */
    function things(rt, name, gap, seed, draw) {
        const { scroll } = rt.layers[name], from = Math.floor((scroll - 340) / gap), to = Math.ceil((scroll + rt.frame.W + 340) / gap);
        for (let i = from; i <= to; i++) draw((i + 0.15 + 0.7 * hash(i * 7 + seed)) * gap - scroll, k => hash(i * 131 + seed * 17 + k), i);
    }
    const SIGHTS = ['ruins-0', 'places-0', 'ruins-1', 'places-2', 'ruins-4', 'places-4', 'ruins-2', 'places-1', 'ruins-5', 'places-3', 'ruins-3', 'places-5'];
    const TALL = { 'places-0': 1.25, 'places-2': 1.2, 'places-3': 0.78, 'places-4': 1.3, 'places-5': 1.35, 'ruins-2': 1.12, 'ruins-3': 0.74, 'ruins-5': 0.8 };
    const WINDOWS = { 'places-1': [[0.29, 0.30], [0.73, 0.30], [0.49, 0.74]], 'places-2': [[0.28, 0.52], [0.46, 0.45], [0.62, 0.50], [0.72, 0.28], [0.16, 0.42]], 'places-5': [[0.53, 0.16]] };
    function sight(rt, name, key, x, high, haze) {
        const { paint, light } = rt, [, , w, h] = rt.data.sprites[key], wide = high * w / h, y = Math.max(...[-0.36, 0, 0.36].map(part => crest(rt, name, x + part * wide))) + high * 0.05;
        if (x < -wide || x > rt.frame.W + wide) return;
        paint.sprite(key, x, y, high, { haze });
        const glow = Math.max(light.lamps, rt.storm * 0.6);
        if (WINDOWS[key] && glow > 0.05) WINDOWS[key].forEach(([u, v], i) => {
            const beacon = key === 'places-5', power = glow * (beacon ? 0.75 + 0.25 * Math.sin(rt.now * 2.2) : 0.72 + 0.12 * Math.sin(rt.now * 6 + i * 2));
            paint.light(x + (u - 0.5) * wide, y - (1 - v) * high, high * (beacon ? 0.9 : 0.34), [1, 0.66, 0.26], power * (1 - haze) * 0.8);
        });
    }
    function company(rt, name) {
        const { paint } = rt, night = rt.light.lamps;
        for (const guest of rt.guests) if (guest.layer === name) {
            if (guest.kind === 'caravan') for (let i = 0; i < guest.many; i++) {
                const x = guest.x + i * guest.size * 1.5, y = crest(rt, name, x) + 5, frame = Math.floor(rt.now * 6 + i * 2.6) % 8;
                paint.sprite('camel-' + frame, x, y, guest.size * (i % 3 === 2 ? 0.9 : 1), { haze: 0.12, flip: guest.speed < 0, turn: Math.atan2(crest(rt, name, x + 12) - crest(rt, name, x - 12), 24) * 0.5 });
                if (night > 0.1 && i % 2 === 0) paint.light(x, y - guest.size * 0.62, 34, [1, 0.62, 0.24], night * 0.7);
            }
            if (guest.kind === 'ship') {
                const y = crest(rt, name, guest.x) + 9, tilt = Math.atan2(crest(rt, name, guest.x + 40) - crest(rt, name, guest.x - 40), 80);
                paint.sprite('fleet-' + guest.boat, guest.x, y, guest.size, { haze: 0.30, turn: tilt * 0.8 + Math.sin(rt.now * 1.2) * 0.012 });
                if (night > 0.1) paint.light(guest.x - guest.size * 0.35, y - guest.size * 0.25, 40, [1, 0.62, 0.24], night * 0.8);
            }
            if (guest.kind === 'whale') {
                // It rises out of the dunes, breathes a cloud of sand and sinks again.
                const t = guest.age / guest.long, up = Math.sin(Math.PI * clamp(t, 0, 1)), x = guest.x - 90 * t * 2 + 90, base = DUNES.mid.top * HIGH + 92;
                const [, , w, h] = rt.data.sprites.whale, high = guest.size * h / w;
                paint.sprite('whale', x, base + high * (1.0 - 1.12 * Math.pow(up, 0.7)), high, { haze: 0.14, flip: true, turn: 0.10 * Math.cos(Math.PI * t), pivotY: 1 });
            }
        }
    }
    function bolts(rt) {
        const { paint } = rt;
        for (const bolt of rt.bolts) {
            const t = bolt.age / 0.6, power = Math.exp(-t * 3.2) * (Math.sin(bolt.age * 95) > -0.35 || bolt.age < 0.07 ? 1 : 0.25);
            for (const { line, width } of bolt.limbs) for (let i = 1; i < line.length; i++) {
                const a = line[i - 1], b = line[i], thin = width * (1 - 0.55 * i / line.length);
                paint.line(a[0], a[1], b[0], b[1], 26 * thin, { color: [0.70, 0.45, 1], alpha: power * 0.35, glow: 1, add: 1 });
                paint.line(a[0], a[1], b[0], b[1], 7.5 * thin, { color: [1, 0.93, 1], alpha: power, glow: 1, add: 1 });
            }
        }
    }

    function draw(rt) {
        const { paint, light, ship } = rt, { W, wide } = rt.frame, L = rt.layers, sand = light.sand[2], shake = rt.shake > 0.01 ? Math.sin(rt.now * 63) * rt.shake * 5 : 0;
        const wall = 0.16 + 0.84 * smooth(0, 1, rt.storm);
        paint.begin({ time: rt.now, light, sun: rt.sun, gloom: rt.storm * 0.62 });
        paint.sky(HORIZON, rt.cam * 0.02 + rt.wind, { uRays: rt.rays * (rt.night ? 0.25 : 1), uMoon: rt.night ? 1 : 0, uPhase: rt.phase });
        for (const guest of rt.guests) if (guest.kind === 'star') { const t = guest.age / guest.long, x = guest.x - t * 330, y = guest.y + t * 130; paint.line(x + 130, y - 51, x, y, 6, { color: [0.86, 0.90, 1], alpha: Math.sin(Math.PI * t) * 0.9, glow: 1, add: 1 }); }
        // The wall of dust stands far on the right and grows over a good half of the sky.
        const big = (0.20 + (wide ? 0.80 : 0.62) * wall) * (HORIZON + 70), broad = big * 1.78;
        paint.storm([W - broad * (wide ? 0.90 : 0.72) - shake, HORIZON + 62 - big, broad, big], { uRamp: [light.sand[0].map(v => v * 0.9), light.sand[1], light.sand[2], light.cloud[1]], uFlash: rt.flash, uPower: rt.storm, uFade: 0.42 + 0.58 * wall });
        bolts(rt);
        const dune = (name, until, more) => paint.dune(name, L[name], until, { uDepth: 0, uKeep: 0.8, uRim: 0.10, uGlitter: 0, uShadow: 0.10, ...more });
        dune('far', L.mid.top + 110, { uDepth: 0.44, uRim: 0.05, uKeep: 0.5 });
        company(rt, 'mid');
        things(rt, 'mid', 760, 5, (x, h) => sight(rt, 'mid', SIGHTS[Math.floor(h(1) * 12)], x, (62 + 26 * h(2)) * (TALL[SIGHTS[Math.floor(h(1) * 12)]] || 1), 0.42));
        dune('mid', L.near.top + 150, { uDepth: 0.22, uRim: 0.08, uKeep: 0.65 });
        paint.wisp('mid', L.mid, 0.25 + 0.5 * rt.storm, sand);
        things(rt, 'near', 980, 11, (x, h, i) => { const key = SIGHTS[((i % 12) + 12) % 12]; sight(rt, 'near', key, x, (150 + 34 * h(2)) * (TALL[key] || 1), 0.10); });
        company(rt, 'near');
        dune('near', L.track.top + 90, { uDepth: 0.07, uGlitter: 0.4 });
        paint.wisp('near', L.near, 0.35 + 0.6 * rt.storm, sand);
        things(rt, 'track', 430, 23, (x, h) => {
            const kind = [0, 1, 2, 4, 5, 7, 8, 10, 1, 3, 11, 9][Math.floor(h(1) * 12)], key = 'small-' + kind;
            if (h(3) > 0.72) return;
            const sway = kind < 3 ? Math.sin(rt.now * 2.3 + x * 0.01) * (0.05 + 0.12 * rt.storm) - 0.05 * rt.storm : 0;
            paint.sprite(key, x, crest(rt, 'track', x) + 9, rt.data.sprites[key][3] * (kind === 3 || kind === 10 ? 0.95 : 0.62) * (0.8 + 0.4 * h(2)), { lean: sway, flip: h(4) > 0.5 && kind !== 10 });
        });
        for (const guest of rt.guests) if (guest.kind === 'weed') { const hop = Math.abs(Math.sin(guest.age * 3.4)) * 26; paint.sprite('small-6', guest.x, crest(rt, 'track', guest.x) - guest.size * 0.42 - hop, guest.size, { pivotY: 0.5, turn: guest.age * 5 }); }
        for (const one of rt.leaps) if (one.age > 0) {
            const t = one.age, x = one.x + t * one.long, y = crest(rt, 'track', one.x) + 30 - Math.sin(Math.PI * t) * one.high, frame = Math.min(4, Math.floor(t * 5));
            paint.sprite('skipper-' + frame, x, y, rt.data.sprites['skipper-' + frame][3] / 170 * one.size * 1.5, { pivotY: 0.5 });
        }
        // Ship, helmsman, then the wheel and the planks in front of him again.
        pennants(rt);
        hull(rt, 0, 0, rt.data.ship.size[0], rt.data.ship.size[1], 32, 22);
        gopher(rt);
        hull(rt, 312, 606, 478, 748, 5, 4);
        hull(rt, 252, 742, 482, 880, 6, 4);
        rt.lamp.forEach((power, i) => {
            if (power < 0.02) return;
            const [x, y] = lampAt(rt, i), live = power * (0.93 + 0.07 * Math.sin(rt.now * 9 + i * 3)), s = ship.scale;
            paint.light(x, y, 96 * s, [1, 0.88, 0.55], live); paint.light(x, y, 300 * s, [1, 0.60, 0.22], live * 0.70); paint.light(x, y, 900 * s, [1, 0.46, 0.15], live * 0.24);
        });
        { const [x, y] = onShip(rt, 186, 826), power = 0.22 + 0.5 * Math.max(light.lamps, rt.storm * 0.4); paint.light(x, y, 260 * ship.scale, [1, 0.62, 0.20], power); }
        dune('track', L.front.top + 100, { uGlitter: 0.9, uRim: 0.16, uShadow: 0.14 });
        const foot = x => crest(rt, 'track', x);
        paint.sprite('glow', ship.x + ship.size * 0.50, foot(ship.x + ship.size * 0.5) + 15, 58, { width: ship.size * 1.05, pivotY: 0.5, color: light.sand[0].map(v => v * 0.55), alpha: 0.72, glow: 1, turn: ship.turn });
        paint.wisp('track', L.track, 0.45 + 0.55 * rt.storm, sand);
        for (const one of rt.dust) {
            const t = one.age / one.life, frame = Math.min(7, Math.floor(t * 8)), [, , w, h] = rt.data.sprites['dust-' + frame];
            paint.sprite('dust-' + frame, one.x, (one.ground ? foot(one.x) + 12 : one.y), h / 250 * one.size * 1.7, { flip: one.flip, alpha: one.alpha * smooth(1, 0.60, t), pivotX: 0.12, haze: 0.18 });
        }
        for (const g of rt.grains) paint.sprite('glow', g.x, g.y, g.size * 2.4, { width: g.size * 2.4 + Math.hypot(g.vx, g.vy) * 0.03, turn: Math.atan2(g.vy, g.vx), pivotY: 0.5, color: light.sand[3], alpha: 0.85 * Math.min(1, (g.life - g.age) * 3), glow: 1 });
        if (rt.falcon) bird(rt, rt.falcon.x, rt.falcon.y, rt.falcon.size, rt.falcon.way === 'home', rt.falcon.age * 13);
        for (const guest of rt.guests) if (guest.kind === 'falcon') bird(rt, guest.x, guest.y + Math.sin(guest.age * 0.8) * 26, guest.size, false, guest.age % 6 < 2.4 ? guest.age * 11 : 7.2);
        paint.veil(0.07 + 0.55 * rt.storm + 0.12 * rt.gust, sand);
        things(rt, 'front', 520, 41, (x, h) => { const kind = [0, 1, 0, 2, 1, 4][Math.floor(h(1) * 6)], key = 'small-' + kind; if (h(3) < 0.8) paint.sprite(key, x, crest(rt, 'front', x) + 14, rt.data.sprites[key][3] * (0.8 + 0.4 * h(2)), { color: [0.42, 0.30, 0.32], lean: Math.sin(rt.now * 2 + x * 0.01) * (0.05 + 0.13 * rt.storm) }); });
        dune('front', HIGH, { uKeep: 0.55, uRim: 0.12, uShadow: 0.05, uRamp: [light.sand[0].map(v => v * 0.42), light.sand[0].map(v => v * 0.60), mix3(light.sand[0], light.sand[1], 0.35), light.sand[2]] });
        paint.wisp('front', L.front, 0.2 + 0.5 * rt.storm, light.sand[1]);
        paint.flush();
    }
    const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const bird = (rt, x, y, size, flip, beat) => { const key = 'falcon-' + (Math.floor(beat) % 8 + 8) % 8, h = rt.data.sprites[key][3]; rt.paint.sprite(key, x, y, h / 150 * size * 1.6, { pivotY: 0.5, flip, haze: 0.04 }); };

    /* With reduced motion one composed picture, painted again when the size, the chat column or the hour changes. */
    function still(rt) {
        rt.now = 3; rt.storm = 0.22; rt.lamp = rt.lamp.map(() => rt.light.lamps); daylight(rt);
        for (const name of AuraSandWorld.LAYERS) rt.layers[name] = layer(rt, name);
        const { ship } = rt, a = crest(rt, 'track', ship.x + ship.size * 0.26), b = crest(rt, 'track', ship.x + ship.size * 0.76);
        ship.turn = Math.atan2(b - a, ship.size * 0.5) * 0.9; ship.y = (a + b) / 2;
        rt.dust = [[0.16, 2, 0.20], [0.10, 4, 0.24], [0.02, 6, 0.24], [0.24, 1, 0.16], [0.74, 1, 0.10]].map(([at, frame, size]) => ({ x: ship.x + ship.size * at, y: 0, ground: true, flip: true, alpha: 0.9, size: ship.size * size, life: 1, age: (frame + 0.5) / 8 }));
        draw(rt);
    }

    /* ── Running ─────────────────────────────────────────────────────────────── */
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
    /* The chat column moves when a drawer opens or the first message arrives; the ship makes room. */
    function follow(rt) {
        const seen = frameOf(), was = rt.frame;
        if (Math.abs(seen.left - was.left) + Math.abs(seen.lane[0] - was.lane[0]) + Math.abs(seen.W - was.W) > 6) resize();
    }
    function frame(time) {
        const rt = runtime;
        if (!rt) return;
        rt.raf = requestAnimationFrame(frame);
        const since = time - rt.last;
        if (since < 1000 / LADDER[rt.level].fps - 4) return;
        rt.last = time;
        if (rt.now > rt.followAt) { rt.followAt = rt.now + 0.5; follow(rt); }
        step(rt, Math.min(0.05, since / 1000));
        rt.timer.begin(); draw(rt); rt.timer.end();
        regulate(rt, rt.timer.read(), since);
    }
    function pause() { if (runtime && runtime.raf) { cancelAnimationFrame(runtime.raf); runtime.raf = 0; } }
    function stop() {
        const rt = runtime;
        if (!rt) return;
        pause();
        runtime = null;
        clearInterval(rt.watch);
        rt.canvas.removeEventListener('webglcontextlost', rt.onLost);
        rt.canvas.removeEventListener('webglcontextrestored', rt.onRestored);
        if (window.AuraSSE && window.AuraSSE.off) window.AuraSSE.off('agent_action', tool);
        if (rt.paint) rt.paint.dispose();
        const lose = rt.gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        rt.canvas.remove();
    }

    async function file(path, kind) {
        const reply = await fetch(asset(PATH + path));
        if (!reply.ok) throw new Error(path + ' ' + reply.status);
        return reply[kind]();
    }
    const picture = path => file(path, 'blob').then(blob => createImageBitmap(blob, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' }));
    async function build(rt) {
        const alive = () => { if (runtime !== rt || rt.lost) throw rt; };
        const names = [...AuraSandWorld.LAYERS, 'sky', 'storm', 'ship', 'atlas'];
        const [data, ...images] = await Promise.all([file('world.json', 'json'), ...names.map(name => picture((AuraSandWorld.LAYERS.includes(name) ? 'dune-' : '') + name + '.webp'))]);
        alive();
        rt.data = data;
        rt.paint = AuraSandWorld.create(rt.gl, data, Object.fromEntries(names.map((name, i) => [name, images[i]])));
        images.forEach(image => image.close());
        await rt.paint.compile();
        alive();
        rt.ready = true;
        rt.frame = frameOf();
        daylight(rt);
        for (const name of AuraSandWorld.LAYERS) rt.layers[name] = layer(rt, name);
        rt.lamp = LAMPS.map(() => rt.light.lamps);
        resize();
        rt.ship.y = crest(rt, 'track', rt.ship.x + rt.ship.size / 2);
        pose(rt, 'wave', 2.6);
        if (rt.still) rt.watch = setInterval(() => { if (Math.abs(clockOf(new Date()) - rt.seen) > 0.2) { rt.seen = clockOf(new Date()); still(rt); } else follow(rt); }, 1500);
        else { step(rt, 0.016); draw(rt); }
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.AuraSandWorld || root.dataset.theme !== 'sandstorm' || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'sandstorm-scene';
        canvas.setAttribute('aria-hidden', 'true');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: motion.matches });
        if (!gl) { fallback(); return; }
        const bus = window.AuraChatActivity;
        const rt = {
            canvas, gl, still: motion.matches, level: 0, ready: false, lost: false, raf: 0, last: 0, now: 0, seen: clockOf(new Date()), clock: null, lightAt: 0, followAt: 0, typedAt: -9, quiet: 0,
            busy: !!(bus && bus.snapshot && bus.snapshot().busy), storm: 0, gust: 0.6, rays: 0, shake: 0, speed: 30, cam: 0, wind: 0, flash: [0, 0, 0, 1], lit: 0, lamp: [], layers: {}, spray: 0, grain: 0,
            ship: { x: 0, y: 0, turn: 0, size: 560, scale: 0.4 }, pose: { name: 'steer', until: 0 }, dust: [], grains: [], leaps: [], bolts: [], guests: [], falcon: null, nextGuest: 6, nextBolt: 4, nextCreak: 8,
            stats: { time: -1500, frames: 0, gpu: 0, gpuFrames: 0 }, timer: timer(gl)
        };
        runtime = rt;
        rt.onLost = event => { event.preventDefault(); pause(); canvas.classList.remove('is-ready'); rt.lost = true; poster(); };
        rt.onRestored = () => { if (runtime === rt) { stop(); failed = false; sync(); } };
        canvas.addEventListener('webglcontextlost', rt.onLost);
        canvas.addEventListener('webglcontextrestored', rt.onRestored);
        if (window.AuraSSE && window.AuraSSE.on) window.AuraSSE.on('agent_action', tool);
        document.body.prepend(canvas);
        build(rt).catch(error => {
            if (runtime !== rt || rt.lost) return;
            console.warn('[AuraGo] Sandstorm scene unavailable, showing the still picture', error);
            stop();
            fallback();
        });
    }
    /* The still picture is only fetched where the scene cannot be painted. */
    function poster() { root.style.setProperty('--sand-poster', 'url("' + asset(PATH + 'poster.webp') + '")'); }
    function fallback() { failed = true; poster(); }
    function sync() {
        if (root.dataset.theme !== 'sandstorm') { stop(); failed = false; root.style.removeProperty('--sand-poster'); return; }
        if (runtime && runtime.still !== motion.matches) stop();
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.lost && !runtime.still && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }

    /* For tests and for making the still picture: runs the voyage by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.clock !== undefined) { rt.clock = options.clock; daylight(rt); rt.lamp = rt.lamp.map(() => rt.light.lamps); }
            if (options.cam !== undefined) rt.cam = options.cam;
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.tool) tool({ state: options.tool });
            if (options.visit) Object.assign(visit(rt, options.visit), options.guest || {});
            if (options.typing) rt.typedAt = rt.now;
            if (options.quiet !== undefined) rt.quiet = options.quiet;
            for (let left = options.seconds || 0; left > 0; left -= 0.033) step(rt, Math.min(left, 0.033));
            if (options.storm !== undefined) rt.storm = options.storm;
            if (rt.still) still(rt); else draw(rt);
        }
        return { level: rt.level, still: rt.still, busy: rt.busy, storm: rt.storm, speed: rt.speed, cam: rt.cam, pose: rt.shown, lamps: rt.lamp, lit: rt.lit, falcon: rt.falcon && rt.falcon.way, leaps: rt.leaps.length, bolts: rt.bolts.length,
            guests: rt.guests.map(guest => guest.kind), rays: rt.rays, night: rt.night, sun: rt.sun, ship: rt.ship, frame: rt.frame, dust: rt.dust.length, grains: rt.grains.length };
    }

    // Where the voyage begins: the first view shall hold the triumphal arch on the right.
    DUNES.far.start = 300; DUNES.mid.start = 1240; DUNES.near.start = 0; DUNES.track.start = 420; DUNES.front.start = 0;

    window.AuraGoSandstorm = { start, stop, sync, debug };
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('aurago:themechange', sync);
    window.addEventListener('aurago:chat-activity', activity);
    window.addEventListener('resize', resize);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('input', event => { if (runtime && event.target && event.target.id === 'user-input') runtime.typedAt = runtime.now; }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
