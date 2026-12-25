/* Situation picture of the Cyberwar chat theme: a flat world map with radar, transmissions and a shield around home.
   Owns start and stop, the framing and what the chat, the agent's tools and the threat level set off. Drawing: cyberwar-map.js. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const PATH = '/img/cyberwar/', TAU = Math.PI * 2, RAD = Math.PI / 180;
    const ICE = [0.42, 0.90, 0.97], GREEN = [0.24, 0.96, 0.52], RED = [1, 0.22, 0.25], FAINT = [0.20, 0.62, 0.66];
    const LADDER = [{ dpr: 2, fps: 60 }, { dpr: 1.5, fps: 60 }, { dpr: 1, fps: 60 }, { dpr: 1, fps: 30 }, { dpr: 0.75, fps: 30 }];
    let runtime = null;
    let failed = false;

    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, dt * rate);
    const between = (low, high) => low + Math.random() * (high - low);
    const asset = path => path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    const slow = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    /* Home is the city of the browser's own time zone. Nothing is asked and nothing is sent. */
    function homeOf(world) {
        let zone = '';
        try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { /* the clock's offset has to do */ }
        const known = world.zones[zone];
        if (known) return known;
        const lon = -new Date().getTimezoneOffset() / 4;
        const near = world.nodes.reduce((best, node) => Math.hypot(node[2] - lon, (node[1] - 45) / 2) < Math.hypot(best[2] - lon, (best[1] - 45) / 2) ? node : best);
        return [near[1], near[2]];
    }

    /* Where the sun stands above the earth right now: latitude and longitude in radians. */
    function sun(date) {
        const day = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
        return [-23.44 * RAD * Math.cos(TAU * (day + 10) / 365.24), (12 - date.getUTCHours() - date.getUTCMinutes() / 60) * 15 * RAD];
    }

    /* ── Framing ─────────────────────────────────────────────────────────────── */
    function frameOf() {
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), wide = w >= 1024;
        const box = selector => { const found = document.querySelector(selector), r = found && found.getBoundingClientRect(); return r && r.width ? r : null; };
        const nav = wide && box('.cyberwar-nav'), rail = wide && box('.cyberwar-status'), content = box('#chat-content') || box('#chat-box');
        const left = nav ? nav.right : 0, right = rail ? rail.left : w;
        const lane = content ? [content.left, content.right] : [w * 0.25, w * 0.75], filled = !!document.querySelector('#chat-content .msg-row, #chat-box .msg-row');
        return { w, h, left, right, lane, strength: filled ? (w < 768 ? 0.66 : 0.52) : (w < 768 ? 0.50 : 0.40) };
    }

    /* The map moves sideways until home stands in the free strip beside the chat. The world repeats, so nothing gets lost. */
    function arrange(rt) {
        const { w, h, left, right, lane } = rt.frame, { world } = rt, strip = lane[0] - left;
        const scale = Math.max(h / (world.top - world.bottom), (right - left) / (TAU * 0.94)), y = AuraCyberwarMap.latitude(rt.at[0]);
        rt.shield = w < 768 ? 54 : clamp(strip / 2 - 34, 60, 104);
        const beside = strip > rt.shield * 2 + 20, x = w < 768 ? w * 0.5 : beside ? left + strip / 2 : left + rt.shield + 16;
        // The picture ends at the edges of the map, unless home would stand under the header or the composer: beyond them is only sea.
        const high = Math.min(h * 0.42, 72 + rt.shield), low = Math.max(high, h - rt.shield - (w < 768 ? 150 : beside ? 28 : 92));
        const top = y + clamp(clamp(y + 0.32 * h / scale, world.bottom + h / scale, world.top) - y, high / scale, low / scale), start = rt.at[1] * RAD - x / scale;
        rt.view = [scale, start, top];
        rt.home = [x, (top - y) * scale];
        const pad = 40 / scale;
        const spot = node => [((node[2] * RAD - start + pad) % TAU + TAU) % TAU * scale - 40, (top - AuraCyberwarMap.latitude(node[1])) * scale];
        // Big cities first; a smaller one only where there is still room for its dot and its letters.
        const clear = (px, py) => Math.hypot(px - rt.home[0], py - rt.home[1]) > rt.shield + 6;
        const taken = [], free = r => clear(r[0], r[1]) && clear(r[0], r[3]) && clear(r[2], r[1]) && clear(r[2], r[3]) && taken.every(t => r[2] < t[0] || r[0] > t[2] || r[3] < t[1] || r[1] > t[3]);
        rt.nodes = [];
        rt.homeLabel = -1;
        let nearest = 3.5;
        world.nodes.forEach((node, i) => { const d = Math.hypot(node[1] - rt.at[0], node[2] - rt.at[1]); if (d < nearest) { nearest = d; rt.homeLabel = i; } });
        for (const i of world.nodes.map((_, i) => i).sort((a, b) => world.nodes[b][3] - world.nodes[a][3])) {
            const [nx, ny] = spot(world.nodes[i]), far = Math.hypot(nx - rt.home[0], ny - rt.home[1]);
            if (nx < left + 12 || nx > right - 12 || ny < 74 || ny > h - 16 || far < rt.shield + 26) continue;
            if (!free([nx - 9, ny - 9, nx + 9, ny + 9])) continue;
            const { width, height } = AuraCyberwarMap.LABEL, tries = [[20, 0], [-20, 0], [0, -13], [0, 13]];
            const label = tries.find(([dx, dy]) => nx + dx - width / 2 > left + 4 && nx + dx + width / 2 < right - 4 && free([nx + dx - 11, ny + dy - 5, nx + dx + 11, ny + dy + 5]));
            taken.push([nx - 7, ny - 7, nx + 7, ny + 7]);
            if (label) taken.push([nx + label[0] - 12, ny + label[1] - 6, nx + label[0] + 12, ny + label[1] + 6]);
            rt.nodes.push({ index: i, x: nx, y: ny, far, turn: Math.atan2(ny - rt.home[1], nx - rt.home[0]), label, glow: 0, color: ICE, target: 0,
                open: nx < lane[0] - 10 || nx > lane[1] + 10 });
        }
        rt.arcs = []; rt.bursts = []; rt.later = [];
    }

    function resize() {
        const rt = runtime;
        if (!rt || !rt.ready) return;
        rt.frame = frameOf();
        rt.laneAt = 0;
        const dpr = Math.min(window.devicePixelRatio || 1, LADDER[rt.level].dpr), width = Math.round(rt.frame.w * dpr), height = Math.round(rt.frame.h * dpr);
        rt.canvas.width = width; rt.canvas.height = height;
        arrange(rt);
        rt.map.resize(width, height, dpr, [rt.view[0] * dpr, rt.view[1], rt.view[2]]);
        if (rt.still) still(rt);
    }

    /* The map gives way behind the chat. The lane follows the real text column; if the strip beside it moved, home moves too. */
    function lane(rt, now, dt) {
        if (now >= rt.laneAt) {
            rt.laneAt = now + 0.5;
            const seen = frameOf(), was = rt.frame;
            if ([seen.left - was.left, seen.right - was.right, seen.lane[0] - was.lane[0], seen.lane[1] - was.lane[1]].some(d => Math.abs(d) > 6)) { resize(); return; }
            rt.laneGoal = [seen.lane[0] / seen.w, seen.lane[1] / seen.w, seen.strength];
        }
        rt.lane = rt.lane.map((v, i) => ease(v, rt.laneGoal[i], 2.5, dt));
    }

    /* ── What happens on the map ─────────────────────────────────────────────── */
    function sound(rt, name, x) {
        const bus = window.AuraChatActivity;
        if (bus && !rt.still) bus.emit('scene:' + name, { pan: clamp((x / rt.frame.w - 0.5) * 1.5, -0.75, 0.75) });
    }
    const on = (arc, t) => { const s = 1 - t; return [0, 1].map(i => arc.from[i] * s * s + arc.bend[i] * 2 * s * t + arc.to[i] * t * t); };

    /* A flat bow between two places: it always rises towards the upper edge of the map. */
    function send(rt, from, to, color, options) {
        const dx = to[0] - from[0], dy = to[1] - from[1], size = Math.hypot(dx, dy) || 1, side = dx >= 0 ? 1 : -1, lift = Math.min(size * 0.34, 210) * (options.lift || 1);
        const bend = [(from[0] + to[0]) / 2 + dy / size * side * lift * 0.6, (from[1] + to[1]) / 2 - Math.abs(dx) / size * lift * 0.6 - lift * 0.4];
        const arc = { from, to, bend, color, age: 0, grow: clamp(size / 620, 0.55, 1.5) / (options.speed || 1), hold: 1.2, fade: 0.9, width: 1.5, light: 1, landed: false, ...options };
        rt.arcs.push(arc);
        if (rt.arcs.length > 40) rt.arcs.shift();
        return arc;
    }
    function wave(rt, x, y, color, power) {
        rt.waves.push({ x, y, color, power, start: power, radius: 0 });
        if (rt.waves.length > 4) rt.waves.shift();
    }
    function touch(node, color, target) { node.glow = 1; node.color = color; if (target) node.target = 1; }

    /* The same tool always talks to the same city, preferably one that is not hidden behind the chat. */
    function cityFor(rt, name) {
        const open = rt.nodes.filter(node => node.open && node.far > rt.shield * 1.7), list = open.length > 3 ? open : rt.nodes;
        let sum = 7;
        for (const letter of String(name)) sum = (sum * 31 + letter.codePointAt(0)) >>> 0;
        return list[sum % list.length];
    }
    const from = rt => [rt.home[0], rt.home[1]];
    const at = node => [node.x, node.y];

    function uplink(rt, node, color, options) {
        if (!node) return;
        send(rt, from(rt), at(node), color, { ...options, land: () => { touch(node, color, true); if (options && options.sound) sound(rt, options.sound, node.x); } });
    }
    function answer(rt, node, color, power) {
        if (!node) return;
        touch(node, color, true);
        send(rt, at(node), from(rt), color, { speed: 1.2, hold: 0.4, land: () => wave(rt, rt.home[0], rt.home[1], color, power) });
    }

    /* A red line from somewhere outside that breaks on the shield. */
    function strike(rt, power) {
        const { w, h } = rt.frame, [hx, hy] = rt.home, far = rt.nodes.filter(node => node.far > 260);
        const edge = Math.random() < 0.5 || !far.length, node = edge ? null : far[Math.floor(Math.random() * far.length)];
        const start = node ? at(node) : Math.random() < 0.6 && hx < w * 0.4 ? [-24, clamp(hy + between(-240, 300), 80, h - 60)] : [clamp(hx + between(-90, 460), 0, w), hy < h * 0.55 ? h + 24 : -24];
        const turn = Math.atan2(start[1] - hy, start[0] - hx) - (start[0] < hx ? -1 : 1) * between(0.05, 0.4), rim = rt.shield * 0.985;
        const to = [hx + Math.cos(turn) * rim, hy + Math.sin(turn) * rim];
        if (node) touch(node, RED, false);
        send(rt, start, to, RED, { speed: power > 0.5 ? 1.5 : 1, hold: 0.25, fade: 0.7, width: power > 0.5 ? 2 : 1.4, light: 0.55 + 0.6 * power, lift: 0.8, land: () => {
            rt.hits.push({ x: to[0] - hx, y: to[1] - hy, age: 0, power: 0.35 + 0.85 * power, color: RED });
            if (rt.hits.length > 4) rt.hits.shift();
            rt.bursts.push({ x: to[0], y: to[1], turn, age: 0, seed: Math.random() * 50, power });
            if (power > 0.5) { rt.alarm = Math.min(1, rt.alarm + 0.45); wave(rt, to[0], to[1], RED, 0.55); }
            sound(rt, power > 0.5 ? 'impact' : 'probe', to[0]);
        } });
    }
    const later = (rt, seconds, run) => rt.later.push({ at: rt.now + seconds, run });

    function activity(event) {
        const rt = runtime, type = event.detail && event.detail.type;
        if (!rt || !rt.ready || rt.still || !type) return;
        if (type === 'sent') {
            const far = rt.nodes.filter(node => node.open && node.far > rt.shield * 2.4), list = far.length ? far : rt.nodes;
            rt.partner = list[Math.floor(Math.random() * list.length)];
            rt.quiet = 0;
            wave(rt, rt.home[0], rt.home[1], ICE, 0.5);
            uplink(rt, rt.partner, ICE, { width: 2, hold: 2.2, runs: true });
            sound(rt, 'uplink', rt.home[0]);
        } else if (type === 'busy' || type === 'start') { rt.busy = true; rt.quiet = 0; }
        else if (type === 'received') {
            rt.quiet = 0;
            if (rt.nodes.includes(rt.partner)) answer(rt, rt.partner, ICE, 1); else wave(rt, rt.home[0], rt.home[1], ICE, 1);
        } else if (type === 'error') { rt.busy = false; rt.alarm = 1; strike(rt, 1); later(rt, 0.25, () => strike(rt, 1)); later(rt, 0.6, () => strike(rt, 0.8)); }
        else if (type === 'idle') rt.busy = false;
    }

    function tool(payload) {
        const rt = runtime, state = payload && payload.state, name = payload && (payload.tool_name || payload.tool || '');
        if (!rt || !rt.ready || rt.still || !state) return;
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        rt.quiet = 0;
        if (state === 'started') uplink(rt, cityFor(rt, name), GREEN, { hold: 3, runs: true, sound: 'link' });
        else if (state === 'succeeded' || state === 'sanitized') answer(rt, cityFor(rt, name), GREEN, 0.45);
        else if (state === 'failed' || state === 'blocked') strike(rt, 1);
    }

    /* Quiet life of the map: a few transmissions, now and then somebody who tries the door. */
    function traffic(rt) {
        const list = rt.nodes;
        if (list.length > 3 && rt.now > rt.nextTraffic) {
            rt.nextTraffic = rt.now + (rt.busy ? between(0.7, 1.7) : between(2.4, 5.2));
            const a = list[Math.floor(Math.random() * list.length)], near = list.filter(b => b !== a && Math.hypot(a.x - b.x, a.y - b.y) > 130 && Math.hypot(a.x - b.x, a.y - b.y) < 900);
            const b = near[Math.floor(Math.random() * near.length)], color = Math.random() < 0.4 ? GREEN : ICE;
            if (b && Math.random() > 0.3) { touch(a, color, false); send(rt, at(a), at(b), color, { light: 0.62, hold: between(0.6, 2.6), land: () => touch(b, color, false) }); }
            else uplink(rt, a, color, { light: 0.7 });
        }
        if (rt.now > rt.nextProbe) { rt.nextProbe = rt.now + between(26, 70); if (!rt.busy) strike(rt, 0.3); }
    }

    /* ── Time ────────────────────────────────────────────────────────────────── */
    function step(rt, dt) {
        const now = rt.now += dt, typing = now - rt.typedAt < 1.6;
        rt.reveal = Math.min(9000, rt.reveal + dt * (700 + rt.reveal * 1.1));
        rt.rate = ease(rt.rate, TAU / (rt.busy ? 6 : typing ? 10 : 15), 1.2, dt);
        rt.sweep = (rt.sweep + rt.rate * dt) % TAU;
        rt.power = ease(rt.power, rt.busy ? 1.15 : 0.85, 1.5, dt);
        rt.turn = (rt.turn + dt * 0.035) % TAU;
        rt.alarm = Math.max(0, rt.alarm - dt / 9);
        rt.red = ease(rt.red, Math.max(rt.alarm, rt.threat * 0.8), 2, dt);
        rt.quiet = rt.busy || typing ? 0 : rt.quiet + dt;
        if (rt.reveal > 1200) traffic(rt);
        if (typing && now > rt.nextPulse) { rt.nextPulse = now + 0.42; rt.pulses.push(0); }
        for (const task of rt.later.filter(one => one.at <= now)) { rt.later.splice(rt.later.indexOf(task), 1); task.run(); }
        for (const arc of rt.arcs) {
            arc.age += dt;
            if (!arc.landed && arc.age >= arc.grow) { arc.landed = true; if (arc.land) arc.land(); }
        }
        rt.arcs = rt.arcs.filter(arc => arc.age < arc.grow + arc.hold + arc.fade);
        rt.hits.forEach(hit => { hit.age += dt; }); rt.hits = rt.hits.filter(hit => hit.age < 3);
        rt.bursts.forEach(burst => { burst.age += dt / (0.6 + 0.5 * burst.power); }); rt.bursts = rt.bursts.filter(burst => burst.age < 1);
        rt.waves.forEach(one => { one.radius += dt * (420 + one.radius * 0.35); one.power = one.start * Math.exp(-one.radius / 900); }); rt.waves = rt.waves.filter(one => one.radius < 3000);
        rt.pulses = rt.pulses.map(age => age + dt / 1.1).filter(age => age < 1);
        for (const node of rt.nodes) { node.glow = Math.max(0, node.glow - dt / 2.6); node.target = Math.max(0, node.target - dt / 1.8); }
        if (now > rt.sunAt) { rt.sunAt = now + 60; rt.sun = sun(new Date()); }
        lane(rt, now, dt);
    }

    function draw(rt) {
        const { map, home } = rt, { KIND } = map, shown = place => clamp((rt.reveal - Math.hypot(place[0] - home[0], place[1] - home[1])) / 160, 0, 1);
        map.clear();
        for (const arc of rt.arcs) {
            const grown = Math.min(1, arc.age / arc.grow), head = slow(grown), over = clamp((arc.age - arc.grow - arc.hold) / arc.fade, 0, 1);
            map.arc(arc.from, arc.bend, arc.to, arc.color, head, over * over, arc.light * (1 - over * 0.6), arc.width);
            const t = grown < 1 ? head : arc.runs && !over ? (arc.age - arc.grow) / 1.3 % 1 : -1;
            if (t >= 0) map.sprite(KIND.packet, ...on(arc, t), 18, arc.color, arc.light, 0);
        }
        for (const node of rt.nodes) {
            const behind = ((rt.sweep - node.turn) % TAU + TAU) % TAU, blip = Math.exp(-behind * 1.5) * Math.exp(-node.far / 1100) * rt.power, light = shown(at(node));
            const glow = Math.max(node.glow, blip * 0.8), color = FAINT.map((v, i) => v + ((node.glow > blip ? node.color : ICE)[i] - v) * Math.min(1, glow * 1.6));
            map.sprite(KIND.node, node.x, node.y, 16, color, light * (0.62 + 0.75 * glow), 1.7 + 1.1 * glow, 5 + 3 * node.glow, 0.30 + 0.7 * node.glow);
            if (node.target > 0) map.sprite(KIND.brackets, node.x, node.y, 26, node.color, Math.min(1, node.target * 2.4), 9 + 13 * Math.pow(node.target, 6), 0, 0);
            if (node.label) map.label(node.index, node.x + node.label[0], node.y + node.label[1], color, light * (0.62 + 0.5 * glow));
        }
        for (const age of rt.pulses) map.sprite(KIND.ring, home[0], home[1], rt.shield, ICE, 0.7 * (1 - age), 8 + (rt.shield - 14) * age, 1.2);
        map.sprite(KIND.home, home[0], home[1], 30, ICE, clamp(rt.reveal / 60, 0, 1), 0);
        if (rt.homeLabel >= 0) map.label(rt.homeLabel, home[0], home[1] + 24, [0.86, 1, 1], clamp(rt.reveal / 200, 0, 1) * 0.95);
        for (const burst of rt.bursts) map.sprite(KIND.burst, burst.x, burst.y, 100, RED, 0.55 + 0.6 * burst.power, burst.age, burst.seed, burst.turn);
        map.draw({ home, sun: rt.sun, time: rt.now, sweep: rt.sweep, power: rt.power, turn: rt.turn, shield: rt.shield, alarm: rt.red, reveal: rt.reveal, hits: rt.hits, waves: rt.waves, lane: rt.lane });
    }

    /* With reduced motion one still picture: the same map, home and daylight, nothing moves. */
    function still(rt) {
        rt.reveal = 9000; rt.sweep = -0.95; rt.sun = sun(new Date()); rt.lane = rt.laneGoal = [rt.frame.lane[0] / rt.frame.w, rt.frame.lane[1] / rt.frame.w, rt.frame.strength];
        const open = rt.nodes.filter(node => node.open).sort((a, b) => b.far - a.far);
        rt.arcs = [];
        [0, Math.floor(open.length / 3), Math.floor(open.length / 1.4)].forEach((k, i) => {
            if (!open[k]) return;
            send(rt, from(rt), at(open[k]), i ? GREEN : ICE, {}); touch(open[k], i ? GREEN : ICE, false);
        });
        rt.arcs.forEach(arc => { arc.age = arc.grow + 0.1; arc.landed = true; });
        draw(rt);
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

    /* One step down after a slow stretch. A picture this light seldom needs it. */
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
        step(rt, Math.min(0.05, since / 1000));
        rt.timer.begin(); draw(rt); rt.timer.end();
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
        if (rt.map) rt.map.dispose();
        const lose = rt.gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        rt.canvas.remove();
    }

    async function file(path, kind) {
        const reply = await fetch(asset(PATH + path));
        if (!reply.ok) throw new Error(path + ' ' + reply.status);
        return reply[kind]();
    }
    async function build(rt) {
        const alive = () => { if (runtime !== rt || rt.lost) throw rt; };
        const letters = document.fonts ? document.fonts.load('500 10px "Geist Mono"').catch(() => null) : null;
        const [world, land] = await Promise.all([file('world.json', 'json'),
            file('land.webp', 'blob').then(blob => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })), letters]);
        alive();
        rt.world = world; rt.at = homeOf(world);
        rt.map = AuraCyberwarMap.create(rt.gl, world, land);
        land.close();
        await rt.map.compile();
        alive();
        rt.ready = true;
        rt.sun = sun(new Date());
        resize();
        rt.lane = rt.laneGoal = [rt.frame.lane[0] / rt.frame.w, rt.frame.lane[1] / rt.frame.w, rt.frame.strength];
        if (rt.still) rt.watch = setInterval(() => {        // nothing runs here, but the chat column may still change
            const seen = frameOf(), was = rt.frame;
            if (seen.strength !== was.strength || Math.abs(seen.lane[0] - was.lane[0]) + Math.abs(seen.right - was.right) + Math.abs(seen.left - was.left) > 6) resize();
        }, 1500);
        else { step(rt, 0.016); draw(rt); }
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.AuraCyberwarMap || root.dataset.theme !== 'cyberwar' || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'cyberwar-scene';
        canvas.setAttribute('aria-hidden', 'true');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: motion.matches });
        if (!gl) { fallback(); return; }
        const bus = window.AuraChatActivity;
        const rt = {
            canvas, gl, still: motion.matches, level: 0, ready: false, lost: false, raf: 0, last: 0, now: 0, typedAt: -9, laneAt: 0,
            busy: !!(bus && bus.snapshot && bus.snapshot().busy), quiet: 0, threat: threat, alarm: 0, red: 0, sweep: -2.2, rate: TAU / 15, power: 0.85, turn: 0, reveal: 0,
            nextTraffic: 0, nextProbe: between(18, 40), nextPulse: 0, sunAt: 0, arcs: [], hits: [], bursts: [], waves: [], pulses: [], later: [], nodes: [],
            stats: { time: -1500, frames: 0, gpu: 0, gpuFrames: 0 }, timer: timer(gl)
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
            console.warn('[AuraGo] Cyberwar map unavailable, showing the still picture', error);
            stop();
            fallback();
        });
    }

    /* The still picture is only fetched where the map cannot be drawn. */
    function fallback() {
        failed = true;
        root.style.setProperty('--cyberwar-poster', 'url("' + asset(PATH + 'poster.webp') + '")');
    }

    function sync() {
        if (root.dataset.theme !== 'cyberwar') { stop(); failed = false; root.style.removeProperty('--cyberwar-poster'); return; }
        if (runtime && runtime.still !== motion.matches) stop();
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.lost && !runtime.still && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }

    /* For tests and for making the still picture: advances the map by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.zone) { rt.at = options.zone; resize(); }
            if (options.date) { rt.sun = sun(new Date(options.date)); rt.sunAt = Infinity; }
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.reveal !== undefined) rt.reveal = options.reveal;
            if (options.sweep !== undefined) rt.sweep = options.sweep;
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.tool) tool(options.tool);
            if (options.strike) strike(rt, options.strike);
            if (options.typing) rt.typedAt = rt.now;
            if (options.lane !== undefined) { rt.laneAt = Infinity; rt.laneGoal[2] = rt.lane[2] = options.lane; }
            for (let left = options.seconds || 0; left > 0; left -= 0.033) step(rt, Math.min(left, 0.033));
            draw(rt);
        }
        return { level: rt.level, still: rt.still, busy: rt.busy, alarm: rt.red, home: rt.home, at: rt.at, shield: rt.shield, sweep: rt.sweep, nodes: rt.nodes.length, labels: rt.nodes.filter(node => node.label).length,
            arcs: rt.arcs.length, red: rt.arcs.filter(arc => arc.color === RED).length, hits: rt.hits.length, waves: rt.waves.length, reveal: rt.reveal };
    }

    let threat = 0;
    window.AuraGoCyberwar = { start, stop, sync, debug };
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('aurago:themechange', sync);
    window.addEventListener('aurago:chat-activity', activity);
    window.addEventListener('aurago:cyberwar-threat', event => { threat = clamp(Number(event.detail && event.detail.level) || 0, 0, 1); if (runtime) runtime.threat = threat; });
    window.addEventListener('resize', resize);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('input', event => { if (runtime && event.target && event.target.id === 'user-input') runtime.typedAt = runtime.now; }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
