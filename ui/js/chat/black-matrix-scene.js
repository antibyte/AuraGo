/* The city of the Black Matrix chat theme: a rainy night street that is written in signs and becomes real when an answer arrives.
   Owns start and stop, the geometry taken from the page and everything that happens. Painting: black-matrix-world.js. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const PATH = '/img/black-matrix/', TAU = Math.PI * 2, HIGH = 1080;          // the picture is always 1080 units high
    const LADDER = [{ dpr: 1.75, fps: 60 }, { dpr: 1.25, fps: 60 }, { dpr: 1, fps: 60 }, { dpr: 1, fps: 30 }, { dpr: 0.75, fps: 30 }];
    const CELL = [9, 15], AMBER = [1, 0.60, 0.23], PALE = [1, 0.74, 0.42], NEON = [0.24, 1, 0.55], RED = [1, 0.13, 0.05];
    const FILES = ['sky', 'houses', 'houses-light', 'strips', 'strips-light', 'atlas', 'atlas-light'];
    const GO_WORDS = 'func go chan select defer range struct interface return error nil true false make append context goroutine channel package import type const switch case sync mutex string byte rune hello gopher rain city light home';
    // Tools and the sign that stands for them. The first match wins.
    const TRADES = [
        ['memory', /memor|knowledge|remember|recall|note|wiki|journal|contact/], ['home', /home|light|switch|sensor|climate|mqtt|fritz|media_player/], ['mail', /mail|telegram|discord|whatsapp|notif|push|sms|message/],
        ['box', /docker|container|proxmox|virtual|compose|kube|vm_/], ['date', /cron|schedul|calendar|mission|remind|timer|plan/], ['art', /image|video|music|paint|draw|svg|design|render|speech|tts/],
        ['files', /file|folder|dir|pdf|archive|office|sheet/], ['web', /web|http|browser|scrap|url|fetch|api|network|ssh|remote/], ['search', /search|find|query|sql|lookup|discover|grep/], ['shell', /shell|exec|python|code|run|script|command|git/]
    ];
    const GLOWS = { shell: NEON, web: NEON, art: NEON };
    const BODY = [1.55, 1.6, 1.5], REAL = { cat: [70, 40], lady: [104, 96], sir: [128, 92], scooter: [112, 72], drone: [74, 0] };   // living things: brightness; radius and height of their own clear view
    let runtime = null, failed = false;

    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const smooth = (low, high, v) => { const t = clamp((v - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
    const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, dt * rate);
    const between = (low, high) => low + Math.random() * (high - low);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t;
    const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
    const asset = path => path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    const clockOf = date => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

    /* ── Light: one row per hour, everything in between is mixed ─────────────── */
    // sky: dark and light clouds · haze · light from the sky (linear) · share of lit windows
    const DAY = [
        [0, '#05140f #1b5042', '#134538', [0.14, 0.23, 0.20], 0.52], [3, '#04110d #174639', '#103c31', [0.12, 0.20, 0.175], 0.22], [5.4, '#06170f #22564a', '#184c3e', [0.17, 0.25, 0.215], 0.34],
        [7, '#112d27 #6f8a6c', '#4c6a54', [0.36, 0.43, 0.35], 0.66], [9.5, '#1f463c #7fb29c', '#548573', [0.56, 0.70, 0.62], 0.36], [13, '#234d43 #8cc0a9', '#5b907c', [0.62, 0.77, 0.68], 0.30],
        [16.5, '#1a3d34 #759c80', '#517860', [0.48, 0.57, 0.47], 0.50], [18.6, '#0f2822 #7f7a4c', '#526243', [0.31, 0.34, 0.25], 0.80], [20.3, '#071b15 #2a5d4a', '#1d5040', [0.18, 0.27, 0.23], 0.94],
        [22.3, '#05140f #1b5042', '#134538', [0.14, 0.23, 0.20], 0.80], [24, '#05140f #1b5042', '#134538', [0.14, 0.23, 0.20], 0.52]
    ].map(([hour, sky, haze, ambient, share]) => ({ hour, sky: sky.split(' ').map(rgb), haze: rgb(haze), ambient, share }));
    function lightAt(hour) {
        const next = Math.max(1, DAY.findIndex(row => row.hour >= hour)), a = DAY[next - 1], b = DAY[next], t = smooth(0, 1, (hour - a.hour) / (b.hour - a.hour)), light = {};
        for (const key of Object.keys(a)) light[key] = mix(a[key], b[key], t);
        return light;
    }
    function daylight(rt) {
        rt.hour = rt.clock !== null ? rt.clock : clockOf(new Date());
        rt.lightTill = rt.now + 5;
        rt.light = lightAt(rt.hour);
        rt.night = rt.hour < 6 || rt.hour > 20;
    }

    /* ── Geometry ────────────────────────────────────────────────────────────── */
    function frameOf() {
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), unit = h / HIGH;       // CSS pixels of one unit
        const box = selector => { const node = document.querySelector(selector), r = node && node.getBoundingClientRect(); return r && r.width ? r : null; };
        const rail = w >= 768 && box('.matrix-nav'), content = box('#chat-content') || box('#chat-box');
        const left = (rail && rail.right < w * 0.3 ? rail.right : 0) / unit, lane = content ? [content.left / unit, content.right / unit] : [w * 0.25 / unit, w * 0.75 / unit];
        return { w, h, unit, W: w / unit, left, lane, wide: w >= 768 };
    }
    function arrange(rt) {
        const { W, left, lane, wide } = rt.frame, strip = lane[0] - left, houses = rt.data.house, place = rt.place;
        place.ground = wide ? 906 : 806;
        place.street = place.ground + 40;
        const high = wide ? 930 : 800, wideL = houses['house-left'].box[2] * high / houses['house-left'].box[3];
        // The houses frame the chat: their open side ends a little behind the first and last letters.
        place.houses = {
            'house-left': { high, wide: wideL, x: wide ? Math.min(left - 14, lane[0] + 64 - wideL) : 44 - wideL * 0.72 },
            'house-right': { high: high * 0.97, wide: houses['house-right'].box[2] * high * 0.97 / houses['house-right'].box[3], x: wide ? Math.max(lane[1] - 44, W - 520) : W - 120 }
        };
        const xl = place.houses['house-left'].x + wideL, xr = place.houses['house-right'].x;
        Object.assign(place, { xl, xr, tower: wide ? xl + clamp((xr - xl) * 0.17, 70, 260) : W * 0.5, lamp: wide ? xr - 46 : W * 0.72 });
        rt.gopher.size = wide ? 236 : 200;
        rt.gopher.x = wide && strip > 150 ? left + clamp(strip * 0.52, 100, strip - 96) : wide ? left + 104 : 96;
        place.signs = [[xl - 34, 300], [xr + 26, 380], [xl - 34, 470], [xr + 26, 545], [xl - 34, 640]];
        for (const pane of rt.panes) if (pane.house) {
            const at = place.houses[pane.house], s = at.high / houses[pane.house].box[3];
            Object.assign(pane, { x: at.x + (pane.rect[0] + pane.rect[2] / 2) * s, y: place.ground + 6 - at.high + (pane.rect[1] + pane.rect[3] / 2) * s, w: pane.rect[2] * s / 2, h: pane.rect[3] * s / 2 });
        }
    }
    function resize() {
        const rt = runtime;
        if (!rt || !rt.ready) return;
        rt.frame = frameOf();
        const dpr = Math.min(window.devicePixelRatio || 1, LADDER[rt.level].dpr), width = Math.round(rt.frame.w * dpr), height = Math.round(rt.frame.h * dpr);
        rt.canvas.width = width; rt.canvas.height = height;
        rt.paint.resize(width, height, height / HIGH, CELL.map(v => Math.max(5, Math.round(v * dpr))), '"Geist Mono", "JetBrains Mono", Consolas, monospace');
        arrange(rt);
        if (rt.still) still(rt);
    }

    /* ── Windows ─────────────────────────────────────────────────────────────── */
    /* Every window of the city: its number in the light map, its place and whether somebody is at home. */
    function panesOf(data) {
        const list = [], add = (row, first, windows, more) => windows.forEach((rect, i) => {
            const id = first + i, seed = row * 500 + id;
            list.push({ row, id, rect, seed, power: 0, on: false, next: 0, x: hash(seed + 0.3) * 1900, y: 0, tint: mix([1, 1, 1], [1, 0.84, 0.62], hash(seed + 0.7)), ...more(rect, i) });
        });
        for (const [name, { first, windows }] of Object.entries(data.house)) add(0, first, windows, rect => ({ house: name, always: rect[1] > 1040 }));      // shops, doors and lamps never sleep
        add(1, data.strip.town.first, data.strip.town.windows, () => ({}));
        add(1, data.strip.viaduct.first, data.strip.viaduct.windows, () => ({ always: true, lamp: true }));
        add(2, data.lit.tower.first, data.lit.tower.windows, rect => ({ always: rect[2] > 100, clock: rect[2] > 100 }));
        return list;
    }
    function windows(rt, dt) {
        const share = clamp(rt.light.share + 0.42 * rt.work, 0, 1), { cut, paint } = rt;
        for (const pane of rt.panes) {
            if (rt.now > pane.next) {
                pane.next = rt.now + (rt.busy ? between(2, 14) : between(14, 80));
                pane.on = pane.always || Math.random() < share;
            }
            let goal = pane.on ? 1 : 0;
            if (cut) {
                // The current fails block by block and comes back the same way.
                const age = rt.now - cut.at - Math.abs(pane.x - cut.x) * 0.00075 - 0.10 * hash(pane.seed);
                if (age > 0 && rt.now < cut.at + 3.3 + hash(pane.seed + 5) * 1.9) goal = age < 0.22 && Math.sin(age * 70) > 0 ? 0.8 : 0;
            }
            pane.power = ease(pane.power, goal, goal > pane.power ? 7 : 16, dt);
            const live = pane.power * (0.94 + 0.06 * Math.sin(rt.now * (0.7 + 2 * hash(pane.seed)) + pane.seed)), at = (pane.row * 256 + pane.id) * 4, red = pane.lamp && rt.alarm > 0.02;
            const tint = red ? [1.15, 0.16, 0.08] : pane.tint;
            for (let i = 0; i < 3; i++) paint.lit[at + i] = clamp(tint[i], 0, 1) * 255;
            paint.lit[at + 3] = (red ? rt.alarm : live) * 204;
        }
    }

    /* ── What the chat sets off ──────────────────────────────────────────────── */
    function sound(rt, name, x) {
        const bus = window.AuraChatActivity;
        if (bus && !rt.still) bus.emit('scene:' + name, { pan: clamp((x / rt.frame.W - 0.5) * 1.5, -0.75, 0.75) });
    }
    function pose(rt, name, seconds) { rt.pose = { name, until: rt.now + seconds }; }
    /* What was said last. It only leaves the page as painted signs on the canvas. */
    function lastWords(own) {
        const list = document.querySelectorAll('#chat-content ' + (own ? '.bubble.user' : '.bubble')), last = list[list.length - 1], text = last ? last.textContent : '';
        return AuraMatrixCode.spell(own ? text.slice(0, 160) : text.slice(-260), 12);
    }
    function speak(rt, words, columns) {
        if (!words.length) return;
        rt.sheet.write(words, columns);
        rt.paint.words(rt.sheet);
    }
    function activity(event) {
        const rt = runtime, detail = event.detail || {};
        if (!rt || !rt.ready || rt.still) return;
        if (detail.type === 'busy' || detail.type === 'start') rt.busy = true;
        if (detail.type === 'idle') rt.busy = false;
        if (detail.type === 'sent') {
            pose(rt, 'send', 1.8);
            rt.panes.forEach(pane => { if (Math.random() < 0.3) pane.next = rt.now + between(0.2, 2.5); });
            setTimeout(() => { if (runtime === rt && rt.ready) { const words = lastWords(true); rise(rt, words); speak(rt, words, 70); } }, 60);       // the new bubble is in the page a moment later
        }
        if (detail.type === 'start') { if (!rt.train) train(rt); }
        if (detail.type === 'received') { reveal(rt); speak(rt, lastWords(false), 90); }
        if (detail.type === 'error') { rt.busy = false; blackout(rt); }
        if (detail.type !== 'idle') rt.quiet = 0;
    }
    function tool(payload) {
        const rt = runtime;
        if (!rt || !rt.ready || rt.still) return;
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        const state = String(payload && payload.state || '').toLowerCase(), name = String(payload && (payload.tool_name || payload.tool || payload.name || payload.action) || '').toLowerCase();
        rt.quiet = 0;
        if (state === 'started') strike(rt, (TRADES.find(([, test]) => test.test(name)) || ['other'])[0]);
        const open = rt.signs.filter(sign => !sign.end)[0];
        if (!open) return;
        if (state === 'failed' || state === 'blocked') { open.end = rt.now; open.bad = true; pose(rt, 'alarm', 1.6); sound(rt, 'fuse', open.x); }
        else if (state === 'succeeded' || state === 'sanitized') open.end = rt.now + 2.6;
    }
    /* The neon sign of a trade comes on. */
    function strike(rt, kind) {
        const used = new Set(rt.signs.map(sign => sign.slot)), slots = rt.place.signs;
        let slot = slots.findIndex((_, i) => !used.has(i));
        if (slot < 0) { slot = rt.signs[0].slot; rt.signs.shift(); }
        rt.signs.push({ kind, slot, at: rt.now, x: slots[slot][0], end: 0, bad: false });
        sound(rt, 'sign', slots[slot][0]);
    }
    /* The answer: the signs become the city itself, starting at the umbrella. */
    function reveal(rt) { rt.open = { at: rt.now }; pose(rt, 'cheer', 3.2); sound(rt, 'clear', rt.gopher.x); }
    function blackout(rt) {
        rt.cut = { at: rt.now, x: rt.place.xr };
        rt.open = null;
        pose(rt, 'alarm', 4.2);
        sound(rt, 'blackout', rt.place.xr);
    }
    /* The words of a sent message fly up as bright signs and join the rain. */
    function rise(rt, words) {
        const { lane, W, left } = rt.frame, slots = words.slice(0, 14), cell = rt.paint.view.cell.map(v => v / rt.paint.view.unit), from = [(lane[0] + lane[1]) / 2, HIGH - 130];
        slots.forEach((word, i) => {
            const side = i % 2 ? 1 : -1, reach = rt.frame.wide ? 1 : 0.4, column = side < 0 ? between(left + 20, lane[0] + 40) : between(lane[1] - 40, W - 20), x = Math.floor((rt.frame.wide ? column : between(20, W - 20)) / cell[0]) * cell[0] + cell[0] / 2, y = Math.floor(between(60, 330) / cell[1]) * cell[1] + cell[1] / 2;
            word.forEach((slot, k) => rt.letters.push({ slot, age: -0.055 * i - 0.030 * k, from: [from[0] + (k - word.length / 2) * cell[0] + (i - slots.length / 2) * 34 * reach, from[1]], to: [x, y + k * cell[1]], bend: side * between(40, 190), life: 2.3 + 0.03 * k }));
        });
        if (rt.letters.length > 170) rt.letters.splice(0, rt.letters.length - 170);
    }
    function lightning(rt) {
        const x = rt.frame.W * between(0.2, 0.95);
        rt.flash = [x, between(120, 420), 1, between(420, 700)];
        rt.thunder = rt.now + between(0.7, 2.2);
    }
    function train(rt) {
        const way = Math.random() < 0.5 ? 1 : -1, long = 540;
        rt.train = { way, x: way > 0 ? -long : rt.frame.W + long, speed: 235, long };
        sound(rt, 'metro', way > 0 ? 0 : rt.frame.W);
    }

    /* Visitors for quiet hours. */
    const GUESTS = {
        cat: rt => ({ speed: 62, x: rt.place.xl - 60, until: rt.place.xr + 120, twice: Math.random() < 0.4, sound: 'cat' }),
        lady: rt => ({ speed: 46, x: -120, size: 196 }),
        sir: rt => ({ speed: -38, x: rt.frame.W + 120, size: 192 }),
        scooter: rt => ({ speed: 270, x: -220, size: 158, sound: 'car' }),
        boat: rt => ({ speed: 24, x: rt.place.xl + 20, until: rt.place.xr + 60, size: 50 }),
        airship: rt => ({ speed: 21, x: -260, y: between(330, 400), size: 124, sound: 'airship' }),
        drone: rt => ({ speed: 74, x: -120, y: between(430, 520), size: 104 }),
        pigeons: rt => ({ speed: 210, x: rt.place.xl - 60, y: 150, many: 5 + Math.floor(Math.random() * 4), size: 40, sound: 'pigeons' }),
        train: rt => { if (!rt.train) train(rt); return null; },
        storm: rt => { lightning(rt); return null; }
    };
    function visit(rt, kind) {
        const facts = GUESTS[kind](rt);
        if (!facts) return null;
        const guest = { kind, age: 0, stride: 0, ...facts };
        rt.guests.push(guest);
        if (guest.sound) sound(rt, guest.sound, clamp(guest.x, 0, rt.frame.W));
        return guest;
    }

    /* ── One moment later ────────────────────────────────────────────────────── */
    function step(rt, dt) {
        rt.now += dt;
        if (rt.now > rt.lightTill) daylight(rt);
        rt.quiet = rt.busy ? 0 : rt.quiet + dt;
        rt.work = ease(rt.work, rt.busy ? 1 : 0, 0.7, dt);
        const cut = rt.cut ? rt.now - rt.cut.at : -1, dark = cut >= 0 ? smooth(0.2, 1.0, cut) * smooth(5.0, 3.4, cut) : 0;
        rt.dark = dark;
        rt.alarm = dark * Math.pow(0.5 + 0.5 * Math.sin(cut * 5.2), 2);
        rt.run = ease(rt.run, dark > 0.3 ? 0 : 0.62 + 0.75 * rt.work, dark > 0.3 ? 5 : 1.6, dt);          // the rain itself holds its breath while the current is off
        rt.rainTime += dt * rt.run;
        if (rt.cut && !rt.cut.back && cut > 3.4) { rt.cut.back = true; sound(rt, 'power', rt.place.xl); }
        if (cut > 6) rt.cut = null;
        if (rt.open && rt.now - rt.open.at > 9.5) rt.open = null;
        rt.flash[2] = rt.flash[2] > 0.004 ? rt.flash[2] * Math.exp(-dt * 6) : 0;
        if (rt.thunder && rt.now > rt.thunder) { rt.thunder = 0; sound(rt, 'storm', rt.flash[0]); }
        windows(rt, dt);
        if (rt.train) {
            const one = rt.train; one.x += one.way * one.speed * (1 - 0.9 * dark) * dt;
            if (one.way > 0 ? one.x > rt.frame.W + one.long : one.x < -one.long) rt.train = null;
        } else if (rt.busy && rt.now > rt.nextTrain) { rt.nextTrain = rt.now + between(14, 26); train(rt); }
        for (const sign of rt.signs) sign.gone = sign.end && rt.now > sign.end + (sign.bad ? 1.5 : 0.6);
        rt.signs = rt.signs.filter(sign => !sign.gone && rt.now - sign.at < 40);
        if (!rt.busy) rt.signs.forEach(sign => { if (!sign.end && rt.now - sign.at > 6) sign.end = rt.now; });          // its end was never reported
        for (const letter of rt.letters) letter.age += dt;
        rt.letters = rt.letters.filter(letter => letter.age < letter.life);
        umbrella(rt, dt);
        lens(rt, dt);
        guests(rt, dt);
        tower(rt);
    }
    /* On the full hour the bell tolls. */
    function tower(rt) {
        const now = Math.floor(rt.hour);
        if (rt.bell !== null && now !== rt.bell && rt.clock === null) sound(rt, 'tower', rt.place.tower);
        rt.bell = now;
    }
    /* Signs fall on the umbrella and burst into real water. */
    function umbrella(rt, dt) {
        const { gopher } = rt, name = rt.shown, dry = name !== 'cheer' && name !== 'alarm', w = gopher.size * 0.78;
        for (rt.dripping += dt * rt.run * 8; rt.dripping > 1; rt.dripping--) if (dry && rt.drops.length < 26) {
            const u = between(0.05, 0.95), x = gopher.x + (u - 0.62) * w;
            rt.drops.push({ x, y: between(300, 520), floor: rt.place.street - 6 - gopher.size * (0.99 - 0.46 * Math.pow(Math.abs(u - 0.52) * 2, 2.2)), speed: between(520, 640), slot: 1 + Math.floor(Math.random() * (AuraMatrixCode.SIGNS - 1)) });
        }
        for (const drop of rt.drops) {
            drop.y += drop.speed * Math.min(1, rt.run * 1.6) * dt;
            if (drop.y < drop.floor) continue;
            drop.gone = true;
            for (let i = 0; i < 3; i++) if (rt.splash.length < 80) rt.splash.push({ x: drop.x, y: drop.floor, vx: between(-70, 70), vy: -between(40, 130), age: 0, life: between(0.25, 0.5) });
        }
        rt.drops = rt.drops.filter(drop => !drop.gone);
        for (const one of rt.splash) { one.age += dt; one.x += one.vx * dt; one.y += one.vy * dt; one.vy += 620 * dt; }
        rt.splash = rt.splash.filter(one => one.age < one.life);
    }
    function lens(rt, dt) {
        const { lens } = rt, on = rt.now < lens.until ? 1 : 0;
        lens.power = ease(lens.power, on, on ? 7 : 3, dt);
        lens.x = ease(lens.x, lens.goal[0], 14, dt); lens.y = ease(lens.y, lens.goal[1], 14, dt);
    }
    function guests(rt, dt) {
        const { W } = rt.frame;
        for (const guest of rt.guests) {
            guest.age += dt;
            const go = guest.kind === 'cat' && guest.age % 9 > 6.4 ? 0 : 1;                                   // the cat sits down from time to time
            guest.still = !go;
            guest.x += guest.speed * go * dt; guest.stride += Math.abs(guest.speed) * go * dt;
            const end = guest.speed > 0 ? guest.x > (guest.until || W + 260) : guest.x < -260;
            if (end && !guest.gone) {
                guest.gone = true;
                // Déjà vu: now and then the very same cat walks by a second time.
                if (guest.twice) rt.again = rt.now + 1.4;
            }
        }
        rt.guests = rt.guests.filter(guest => !guest.gone);
        if (rt.again && rt.now > rt.again) { rt.again = 0; const cat = visit(rt, 'cat'); cat.twice = false; cat.glitch = true; }
        if (rt.busy || rt.now < rt.nextGuest) return;
        rt.nextGuest = rt.now + between(13, 28);
        const free = Object.keys(GUESTS).filter(kind => !rt.guests.some(guest => guest.kind === kind) && kind !== rt.lastGuest);
        rt.lastGuest = pick(free);
        visit(rt, rt.lastGuest);
    }

    /* ── Picture ─────────────────────────────────────────────────────────────── */
    function city(rt) {
        const { paint, place, light, data } = rt, { W } = rt.frame, G = place.ground, sway = Math.sin(rt.now * 0.05) * 14, on = 1 - rt.dark;
        paint.sky({ uSky: light.sky.map(c => c.map(v => v * (1 - 0.35 * rt.dark))), uFlash: rt.flash, uGround: G - 60, uDrift: rt.now * 5 });
        for (const guest of rt.guests) if (guest.kind === 'airship') {
            const y = guest.y + Math.sin(guest.age * 0.35) * 9;
            paint.sprite('airship', guest.x, y, guest.size, { haze: 0.22, pivotY: 0.5, turn: Math.sin(guest.age * 0.3) * 0.02, power: 1.8, color: [1.5, 1.5, 1.4] });
            paint.spark(guest.x - 96, y - 14, 26, RED, Math.sin(guest.age * 4) > 0.6 ? 1 : 0.1);
        }
        paint.strip('town', 260 + sway * 0.4, G - 96, 350, { haze: 0.36 });
        // The tower shows the time of the place where the reader is.
        const high = 850, foot = G - 20, s = high / data.sprites.tower[3], face = data.lit.tower.windows.find(rect => rect[2] > 100), cx = place.tower + (face[0] + face[2] / 2 - data.sprites.tower[2] / 2) * s + sway * 0.55, cy = foot - high + (face[1] + face[3] / 2) * s, r = face[2] / 2 * s;
        paint.sprite('tower', place.tower + sway * 0.55, foot, high, { haze: 0.20 });
        for (const [turn, long, thick] of [[rt.hour / 12, 0.52, 11], [rt.hour % 1, 0.80, 7]]) { const a = turn * TAU, dx = Math.sin(a), dy = -Math.cos(a); paint.line(cx - dx * r * 0.14, cy - dy * r * 0.14, cx + dx * r * long, cy + dy * r * long, thick, { color: [0.02, 0.05, 0.04], glow: 0, add: 0 }); }
        paint.spark(place.tower + sway * 0.55, foot - high + 4, 40, RED, rt.dark > 0.1 ? 0.3 + rt.alarm : 0.55 * Math.pow(0.5 + 0.5 * Math.sin(rt.now * 1.3), 4));
        paint.light(cx, cy, r * 3.2, r * 3.2, PALE, 0.8 * on);
        paint.strip('town', 1210 + sway * 0.8, G + 12, 372, { haze: 0.10 });
        for (const guest of rt.guests) if (guest.kind === 'drone') {
            const y = guest.y + Math.sin(guest.age * 1.7) * 12;
            paint.sprite('drone', guest.x, y, guest.size, { pivotY: 0.5, turn: 0.05 + Math.sin(guest.age * 1.1) * 0.03, haze: 0.08, power: 1.4 });
            paint.light(guest.x + 18, y + 30, 130, 150, PALE, 0.7);
        }
        // Viaduct and train; the railing stands in front of the wheels.
        const tall = 430, top = G + 8 - tall * 0.757, tile = data.strip.viaduct.box[2] * tall / data.strip.viaduct.box[3], shift = 330 + sway * 1.2;
        if (rt.train) {
            const one = rt.train, shake = Math.sin(rt.now * 21) * 0.5;
            paint.sprite('train', one.x, top + 9 + shake, one.long * data.sprites.train[3] / data.sprites.train[2], { flip: one.way < 0, power: 1.25 * (1 - 0.85 * rt.dark), color: [1.1, 1.1, 1.1] });
            paint.light(one.x, top + 40, one.long * 0.62, 150, AMBER, 0.75 * on, one.long * 0.4, 10);
            paint.light(one.x + one.way * one.long * 0.62, top - 34, 190, 60, PALE, 0.9 * on);
        }
        paint.strip('viaduct', shift, G + 8, tall, {});
        for (const pane of rt.panes) if (pane.lamp) for (let x = -((shift % tile) + tile) % tile + pane.rect[0] * tall / 724; x < W + 100; x += tile) paint.light(x, G + 8 - tall + (pane.rect[1] + 12) * tall / 724, 170, 150, rt.alarm > 0.02 ? RED : AMBER, (rt.alarm > 0.02 ? rt.alarm : pane.power) * 0.8);
        ropes(rt, on);
        for (const [name, at] of Object.entries(place.houses)) paint.house(name, at.x, G + 6, at.high, { pivotX: 0 });
        for (const pane of rt.panes) if (pane.house) paint.light(pane.x, pane.y, pane.w + 86, pane.h + 92, mix(AMBER, PALE, hash(pane.seed)), pane.power * (pane.w < 24 ? 1.2 : 0.85), pane.w * 0.9, pane.h * 0.9);
        paint.sprite('lamp', place.lamp, G + 14, 322, { power: 1.3 * on });
        paint.light(place.lamp, G - 262, 210, 250, AMBER, 1.15 * on * (0.96 + 0.04 * Math.sin(rt.now * 13)));
        paint.sprite('hydrant', place.xr + 118, G + 16, 92, { flip: true });
        steam(rt);
        neon(rt);
        for (const guest of rt.guests) if (guest.kind === 'pigeons') for (let i = 0; i < guest.many; i++) {
            const x = guest.x - i * 46 - 30 * hash(i + 2), y = guest.y + 40 * hash(i + 5) + Math.sin(guest.age * 1.3 + i) * 16 - guest.age * 9;
            paint.sprite('pigeon-' + Math.floor(guest.age * 15 + i * 3) % 8, x, y, guest.size * (0.85 + 0.3 * hash(i)), { pivotY: 0.5, turn: -0.08 });
        }
        paint.strip('kerb', 140, place.street + 5, 46, { color: [0.66, 0.72, 0.68] });
        for (const guest of rt.guests) {
            const y = place.street - 4;
            if (guest.kind === 'lady' || guest.kind === 'sir') paint.sprite(guest.kind + '-' + Math.floor(guest.stride / 21) % 4, guest.x, y + Math.abs(Math.sin(guest.stride / 21 * Math.PI / 2)) * -2, guest.size, { flip: guest.speed < 0, color: BODY });
            if (guest.kind === 'scooter') { paint.sprite('scooter', guest.x, y + Math.sin(guest.age * 19) * 0.8, guest.size, { power: 1.6, color: BODY }); paint.light(guest.x + 170, y - 60, 230, 90, PALE, 1.2); }
            if (guest.kind === 'cat') {
                const key = guest.still ? (guest.age % 18 > 9 ? 'cat-lick' : 'cat-sit') : 'cat-' + Math.floor(guest.stride / 13) % 8, high = (data.sprites[key][3] / data.sprites['cat-0'][3]) * 84;
                paint.sprite(key, guest.x + (guest.glitch && guest.age % 1.7 < 0.09 ? 24 : 0), y, high, { color: BODY });
            }
        }
    }
    function ropes(rt, on) {
        const { place, paint, data } = rt, { wide, W } = rt.frame, x0 = place.xl - 60, x1 = place.xr + 70, broad = x1 - x0, size = clamp(broad / 1520, 0.4, 0.78);
        if (!wide || broad < 420) return;
        const y = -58, wind = 5 + 8 * rt.work, [, , sw, sh] = data.sprites.ropes, high = broad * sh / sw, squash = Math.min(1, size * sh / high);
        const bend = t => [Math.sin(rt.now * 1.1 + t * 7) * wind * 0.9 + Math.sin(rt.now * 2.3 + t * 13) * wind * 0.3, Math.sin(rt.now * 0.8 + t * 5) * 2.4 * Math.sin(Math.PI * t)];
        paint.swing('ropes', x0, y, broad, 26, bend, { power: 1.15 * on, haze: 0.03 });
        for (const [lx, ly, lw, lh] of data.lit.ropes.windows) { const t = (lx + lw / 2) / sw, at = bend(t); paint.light(x0 + broad * t + at[0], y + (ly + lh / 2) / sh * high * (squash ? 1 : 1) + at[1], 150, 140, AMBER, 0.62 * on); }
    }
    /* Warm steam over the pots of the noodle bar and from the chimneys. */
    function steam(rt) {
        const { place, paint, light } = rt, right = place.houses['house-right'], left = place.houses['house-left'], tone = light.haze.map(v => v * 1.5 + 0.05);
        for (const [x, y, size, many, seed] of [[right.x + right.wide * 0.52, place.ground - right.high * 0.20, 34, 5, 1], [left.x + left.wide * 0.10, place.ground - left.high + 8, 46, 6, 2], [right.x + right.wide * 0.93, place.ground - right.high * 0.93, 40, 5, 3]]) for (let i = 0; i < many; i++) {
            const t = (rt.now * 0.13 + i / many + seed * 0.37) % 1;
            paint.sprite('glow', x + Math.sin(t * 5 + seed + i) * 14 * t + t * 46, y - t * 150, size * (0.8 + 3.2 * t), { pivotY: 0.5, color: tone, glow: 1, alpha: 0.34 * Math.sin(Math.PI * t), power: 0 });
        }
    }
    function signPower(rt, sign) {
        const age = rt.now - sign.at, start = age < 0.75 ? (Math.sin(age * 62) > 0.1 || age > 0.5 ? smooth(0, 0.6, age) : 0.08) : 1;
        if (!sign.end || rt.now < sign.end) return start * (0.95 + 0.05 * Math.sin(rt.now * 31 + sign.slot));
        const over = rt.now - sign.end;
        return sign.bad ? (Math.sin(over * 47) + Math.sin(over * 29) > 0.4 ? 1.2 : 0.05) * smooth(1.2, 0.3, over) : smooth(0.5, 0, over);
    }
    function neon(rt) {
        for (const sign of rt.signs) {
            const [x, y] = rt.place.signs[sign.slot], power = signPower(rt, sign) * (1 - rt.dark), size = 122, bad = sign.bad && rt.now > sign.end, color = bad ? RED : GLOWS[sign.kind] || AMBER, swing = Math.sin(rt.now * 1.6 + sign.slot) * 0.018;
            sign.x = x; sign.y = y; sign.power = power;
            rt.paint.sprite('sign-' + sign.kind, x, y, size, { pivotY: 0.5, power: power * 2.4, turn: swing, color: bad ? [1.2, 0.6, 0.6] : [1.2, 1.2, 1.2] });
            rt.paint.light(x, y, 250, 220, color, power * 1.9, 46, 30);
        }
    }

    /* Everything real, in front of the code. */
    function real(rt) {
        const { paint, place, gopher } = rt, y = place.street - 3, typing = rt.now - rt.typedAt < 2.6;
        const name = rt.pose.until > rt.now ? rt.pose.name : typing ? 'type' : rt.busy ? (rt.now % 9 < 6 ? 'look' : 'type') : rt.quiet > (rt.night ? 50 : 120) ? 'sleep' : 'stand';
        rt.shown = name;
        for (const guest of rt.guests) if (guest.kind === 'boat') {
            const bob = Math.sin(guest.age * 1.9) * 2.2;
            paint.sprite('boat', guest.x, y + 2 + bob * 0.5, guest.size, { turn: Math.sin(guest.age * 1.5) * 0.06, power: 1.4 });
            paint.spark(guest.x + 6, y - 24 + bob, 90, AMBER, 0.28);
        }
        const key = 'gopher-' + name, box = rt.data.sprites[key], size = gopher.size * box[3] / rt.data.sprites['gopher-stand'][3], hop = name === 'cheer' ? Math.abs(Math.sin(rt.now * 6.4)) * 26 : 0, breath = 1 + 0.010 * Math.sin(rt.now * (name === 'sleep' ? 1.4 : 2.4));
        paint.sprite('glow', gopher.x, y - 1, 16, { width: gopher.size * 0.62, pivotY: 0.5, color: [0, 0, 0], alpha: 0.75 });
        paint.sprite(key, gopher.x, y - hop, size * breath, { turn: name === 'alarm' ? Math.sin(rt.now * 30) * 0.010 : Math.sin(rt.now * 1.1) * 0.008, power: 1.2 });
        for (const drop of rt.drops) paint.glyph(drop.slot, drop.x, drop.y, [0.55, 1, 0.76], 0.55 * smooth(290, 380, drop.y) + 0.12);
        for (const one of rt.splash) paint.spark(one.x, one.y, 7, [0.75, 0.95, 0.95], 0.8 * (1 - one.age / one.life));
        for (const letter of rt.letters) if (letter.age > 0) {
            const t = clamp(letter.age / 1.35, 0, 1), k = t * t * (3 - 2 * t), x = letter.from[0] + (letter.to[0] - letter.from[0]) * k + Math.sin(Math.PI * k) * letter.bend, h = letter.from[1] + (letter.to[1] - letter.from[1]) * Math.pow(k, 0.82);
            const fade = smooth(letter.life, letter.life - 0.5, letter.age) * smooth(0, 0.12, letter.age);
            paint.spark(x, h, 58, NEON, (0.34 - 0.20 * t) * fade);
            paint.glyph(letter.slot, x, h, mix([1, 1, 0.96], [0.46, 1, 0.70], t), fade, 1 + 0.85 * (1 - k));
        }
        for (const sign of rt.signs) if (sign.bad && rt.now > sign.end && rt.now - sign.end < 0.9) for (let i = 0; i < 7; i++) {
            const t = (rt.now - sign.end) / 0.9, a = hash(sign.at + i) * TAU;
            paint.spark(sign.x + Math.cos(a) * 90 * t, sign.y + Math.sin(a) * 50 * t + 150 * t * t, 9, [1, 0.72, 0.30], 1 - t);
        }
    }

    function draw(rt) {
        const { paint, light, place, gopher, lens } = rt, off = [0, 0, 0, 1];
        const ambient = light.ambient.map((v, i) => v * (1 - 0.62 * rt.dark) + rt.flash[2] * [0.20, 0.34, 0.30][i] + rt.alarm * [0.10, 0.006, 0][i]);
        paint.begin({ time: rt.now, rainTime: rt.rainTime, haze: light.haze.map(v => v * (1 - 0.30 * rt.dark)), ambient });
        city(rt);
        // Openings in the code: the answer, the little world of the gopher, the pointer and the neon signs.
        const holes = Array(AuraMatrixWorld.HOLES).fill(off), own = gopher.size * (0.60 + 0.02 * Math.sin(rt.now * 0.9)), middle = place.street - gopher.size * 0.46;
        let hold = 1.2;
        if (rt.open) { const age = rt.now - rt.open.at; holes[0] = [gopher.x, middle, 120 + 2700 * Math.pow(smooth(0, 2.4, age), 1.5), 60]; hold = 1.15 - 1.3 * smooth(6, 9.4, age); }
        holes[1] = [gopher.x + gopher.size * 0.02, middle, own, 34];
        if (lens.power > 0.02) holes[2] = [lens.x, lens.y, 74 * lens.power, 26];
        rt.signs.slice(-3).forEach((sign, i) => { if (sign.y) holes[3 + i] = [sign.x, sign.y, 94 * clamp(sign.power * 1.4, 0, 1), 20]; });
        // Whoever lives here stays real: a small clear view walks along.
        rt.guests.filter(guest => REAL[guest.kind]).slice(0, 3).forEach((guest, i) => { const [r, up] = REAL[guest.kind]; holes[6 + i] = [guest.x, guest.kind === 'drone' ? guest.y : place.street - up, r, 24]; });
        const w = gopher.size * 0.78, closed = rt.shown === 'cheer' || rt.shown === 'alarm';
        paint.write({ uRain: 0.34 + 0.50 * rt.work, uHold: hold, uUnder: 0.54, uHole: holes, uDry: closed ? [0, 0, 0, 0] : [gopher.x - w * 0.62, gopher.x + w * 0.38, place.street - gopher.size, 0] });
        real(rt);
        paint.finish({ uStreet: place.street, uWet: 0.55 + 0.45 * rt.work, uLane: [rt.frame.lane[0], rt.frame.lane[1], rt.frame.wide ? 90 : 10, 0], uVeil: rt.frame.wide ? 0.92 : 0.72, uAlarm: rt.alarm * 0.35 });
    }

    /* With reduced motion one composed picture: the code has just opened around the gopher. Painted again when the size, the
       chat column or the hour changes. */
    function still(rt) {
        rt.now = 20; rt.rainTime = 31; rt.work = 0; rt.open = { at: 19.08 }; daylight(rt);
        for (const pane of rt.panes) { pane.on = pane.always || hash(pane.seed + 9) < rt.light.share; pane.power = pane.on ? 1 : 0; pane.next = 1e9; }
        windows(rt, 0);
        rt.train = { way: 1, x: (rt.place.xl + rt.place.xr) / 2 + 60, speed: 0, long: 540 };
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
        rt.cost = s.gpuFrames ? s.gpu / s.gpuFrames : null;
        Object.assign(s, { time: 0, frames: 0, gpu: 0, gpuFrames: 0 });
        if (!late || rt.level >= LADDER.length - 1) return;
        const dpr = Math.min(window.devicePixelRatio || 1, LADDER[rt.level].dpr);
        do rt.level++; while (rt.level < LADDER.length - 1 && LADDER[rt.level].fps === 60 && LADDER[rt.level].dpr >= dpr);
        s.time = -1000;
        resize();
    }
    /* The chat column moves when a drawer opens or the first message arrives; the houses make room. */
    function follow(rt) {
        const seen = frameOf(), was = rt.frame;
        if (seen.W !== was.W || seen.h !== was.h) { resize(); return; }
        if (Math.abs(seen.left - was.left) + Math.abs(seen.lane[0] - was.lane[0]) + Math.abs(seen.lane[1] - was.lane[1]) > 6) { rt.frame = seen; arrange(rt); if (rt.still) still(rt); }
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
    const breathe = () => new Promise(done => setTimeout(done, 12));
    async function build(rt) {
        const alive = () => { if (runtime !== rt || rt.lost) throw rt; };
        const [data, ...blobs] = await Promise.all([file('world.json', 'json'), ...FILES.map(name => file(name + '.webp', 'blob')), document.fonts && document.fonts.load ? document.fonts.load('600 15px "Geist Mono"').catch(() => null) : null]);
        alive();
        rt.data = data;
        rt.paint = AuraMatrixWorld.create(rt.gl, data, null, AuraMatrixCode);
        // One picture after the other: decoding and uploading all at once would freeze the page.
        for (let i = 0; i < FILES.length; i++) {
            const mask = FILES[i].endsWith('-light'), image = await createImageBitmap(blobs[i], { premultiplyAlpha: mask ? 'none' : 'premultiply', colorSpaceConversion: 'none' });
            alive();
            rt.paint.picture(FILES[i], image);
            image.close();
            await breathe();
            alive();
        }
        await rt.paint.compile();
        alive();
        rt.panes = panesOf(data);
        rt.sheet = AuraMatrixCode.sheet();
        rt.sheet.write(AuraMatrixCode.spell(GO_WORDS, 12), 150);
        rt.paint.words(rt.sheet);
        rt.ready = true;
        daylight(rt);
        rt.bell = Math.floor(rt.hour);
        for (const pane of rt.panes) { pane.on = pane.always || Math.random() < rt.light.share; pane.power = pane.on ? 1 : 0; pane.next = between(3, 60); }
        resize();
        pose(rt, 'wave', 2.8);
        if (rt.still) rt.watch = setInterval(() => { if (Math.abs(clockOf(new Date()) - rt.seen) > 0.1) { rt.seen = clockOf(new Date()); still(rt); } else follow(rt); }, 1500);
        else { step(rt, 0.016); draw(rt); }
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.AuraMatrixWorld || !window.AuraMatrixCode || root.dataset.theme !== 'black-matrix' || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'black-matrix-scene';
        canvas.setAttribute('aria-hidden', 'true');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: motion.matches });
        if (!gl) { fallback(); return; }
        const bus = window.AuraChatActivity;
        const rt = {
            canvas, gl, still: motion.matches, level: 0, ready: false, lost: false, raf: 0, last: 0, now: 0, seen: clockOf(new Date()), clock: null, hour: 0, lightTill: 0, followAt: 0, typedAt: -9, quiet: 0,
            busy: !!(bus && bus.snapshot && bus.snapshot().busy), work: 0, run: 0.6, rainTime: 40, dark: 0, alarm: 0, cut: null, open: null, flash: [0, 0, 0, 1], thunder: 0, train: null, nextTrain: 6, bell: null, again: 0,
            gopher: { x: 0, size: 230 }, place: {}, panes: [], signs: [], letters: [], drops: [], splash: [], dripping: 0, guests: [], nextGuest: 5, lens: { x: 0, y: 0, goal: [0, 0], until: -1, power: 0 },
            pose: { name: 'stand', until: 0 }, shown: 'stand', stats: { time: -1500, frames: 0, gpu: 0, gpuFrames: 0 }, timer: timer(gl), cost: null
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
            console.warn('[AuraGo] Black Matrix scene unavailable, showing the still picture', error);
            stop();
            fallback();
        });
    }
    /* The still picture is only fetched where the scene cannot be painted. */
    function poster() { root.style.setProperty('--matrix-poster', 'url("' + asset(PATH + 'poster.webp') + '")'); }
    function fallback() { failed = true; poster(); }
    function sync() {
        if (root.dataset.theme !== 'black-matrix') { stop(); failed = false; root.style.removeProperty('--matrix-poster'); return; }
        if (runtime && runtime.still !== motion.matches) stop();
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.lost && !runtime.still && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }

    /* For tests and for making the still picture: runs the city by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.clock !== undefined) { rt.clock = options.clock; daylight(rt); for (const pane of rt.panes) { pane.on = pane.always || hash(pane.seed + 9) < rt.light.share; pane.power = pane.on ? 1 : 0; } }
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.tool) tool({ state: options.tool, tool_name: options.name });
            if (options.words) { const words = AuraMatrixCode.spell(options.words, 12); rise(rt, words); speak(rt, words, 70); }
            if (options.visit) { const guest = visit(rt, options.visit); if (guest) Object.assign(guest, options.guest || {}); }
            if (options.train !== undefined) { rt.train = null; train(rt); rt.train.x = options.train; }
            if (options.lens) Object.assign(rt.lens, { goal: options.lens, x: options.lens[0], y: options.lens[1], until: rt.now + 3 });
            if (options.typing) rt.typedAt = rt.now;
            if (options.quiet !== undefined) rt.quiet = options.quiet;
            for (let left = options.seconds || 0; left > 0; left -= 0.033) step(rt, Math.min(left, 0.033));
            if (rt.still) still(rt); else draw(rt);
        }
        return { level: rt.level, still: rt.still, busy: rt.busy, work: rt.work, dark: rt.dark, alarm: rt.alarm, open: !!rt.open, pose: rt.shown, night: rt.night, hour: rt.hour, cost: rt.cost, lit: rt.panes.filter(pane => pane.power > 0.5).length, panes: rt.panes.length,
            signs: rt.signs.map(sign => sign.kind + (sign.bad ? '!' : '')), letters: rt.letters.length, guests: rt.guests.map(guest => guest.kind), train: !!rt.train, drops: rt.drops.length, frame: rt.frame, place: rt.place, gopher: rt.gopher, cell: rt.paint.view.cell };
    }

    window.AuraGoBlackMatrix = { start, stop, sync, debug };
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('aurago:themechange', sync);
    window.addEventListener('aurago:chat-activity', activity);
    window.addEventListener('resize', resize);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('input', event => { if (runtime && event.target && event.target.id === 'user-input') runtime.typedAt = runtime.now; }, { passive: true });
    window.addEventListener('pointermove', event => {
        const rt = runtime;
        if (!rt || !rt.ready || event.pointerType === 'touch') return;
        const at = [event.clientX / rt.frame.unit, event.clientY / rt.frame.unit];
        if (rt.now > rt.lens.until) { rt.lens.x = at[0]; rt.lens.y = at[1]; }
        rt.lens.goal = at; rt.lens.until = rt.now + 1.6;
    }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
