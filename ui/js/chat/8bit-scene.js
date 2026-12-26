/* Life in the world of the 8-bit chat theme: the gopher, whom he meets, and what the chat sets off.
   Owns start and stop, the geometry taken from the page and the clock. Pictures, light and water: 8bit-world.js. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const TAU = Math.PI * 2, GRAVITY = 640, PACE = 96;
    let runtime = null, failed = false, loading = null;

    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const smooth = (low, high, v) => { const t = clamp((v - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
    const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, dt * rate);
    const between = (low, high) => low + Math.random() * (high - low);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const hash = n => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
    const clockOf = date => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

    /* ── Geometry: one grid for the whole world ──────────────────────────────── */
    function measure(rt) {
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), dpr = window.devicePixelRatio || 1;
        const dots = Math.max(1, Math.round(Math.min(h * dpr / 262, w * dpr / 190))), unit = dots / dpr;       // one art pixel in device and in CSS pixels
        const box = selector => { const node = document.querySelector(selector), r = node && node.getBoundingClientRect(); return r && r.width ? r : null; };
        const form = box('#chat-form'), content = box('#chat-content'), coins = box('#bit-coins'), rail = box('.bit-nav');
        const W = Math.ceil(w / unit), H = Math.ceil(h / unit);
        const lip = (form ? form.top : h - 96) - (w < 768 ? 12 : 20), floor = clamp(Math.round(lip / unit), H - Math.round(H * 0.36), H - 14);
        const left = (rail && rail.right < w * 0.3 ? rail.right : 0) / unit, free = (content ? content.left : w * 0.28) / unit;
        // The gopher stands in the middle of the free strip beside the chat; without a strip in the left quarter.
        const home = free - left > 60 ? (left + free) / 2 + 6 : left + Math.max(34, W * 0.22);
        const seen = { W, H, dots, unit, floor, left, home: Math.round(home), strip: free - left, coins: coins ? [(coins.left + coins.width / 2) / unit, (coins.top + coins.height / 2) / unit] : [W * 0.3, 4], wide: w >= 768 };
        const old = rt.at;
        if (old && ['W', 'H', 'dots'].every(key => old[key] === seen[key])) { rt.at = { ...seen, floor: old.floor }; rt.floorWish = seen.floor; return old.home !== seen.home; }
        rt.at = seen; rt.floorWish = seen.floor;
        rt.canvas.width = W; rt.canvas.height = H;
        rt.canvas.style.width = W * unit + 'px'; rt.canvas.style.height = H * unit + 'px';
        rt.pen.imageSmoothingEnabled = false;
        return true;
    }

    function daylight(rt, clock) {
        rt.lightAt = rt.now + 45;
        rt.light = AuraBitWorld.lightAt(rt.clock !== null ? rt.clock : clock);
        AuraBitWorld.paint(rt.world, rt.light);
        heaven(rt);
    }
    function heaven(rt) {
        const { W, floor, left, strip, wide } = rt.at, { light } = rt, horizon = floor - 74, r = light.night ? 24 : wide ? 21 : 19;
        rt.sun = { x: Math.round(wide && strip > 60 ? left + strip * 0.44 : W * 0.27), y: Math.round(horizon - (horizon - 26) * clamp(light.alt, 0, 0.86)), r };
        rt.sky = AuraBitWorld.sky(rt.world, W, floor + 4, horizon, light.night ? { ...rt.sun, r: r * 0.92 } : rt.sun);
        const count = Math.round(W * horizon / 760);
        rt.stars = Array.from({ length: count }, (_, i) => ({ x: Math.floor(hash(i * 31 + 7) * W), y: Math.floor(Math.pow(hash(i * 17 + 5), 1.35) * horizon * 0.92), phase: hash(i + 90) * TAU, big: hash(i + 400) > 0.86, share: hash(i + 700) }));
    }

    /* ── Drawing ─────────────────────────────────────────────────────────────── */
    function sprite(rt, name, x, foot, options) {
        const place = rt.world.sprites[name];
        if (!place) return;
        const [sx, sy, w, h] = place, from = options && options.air ? rt.world.air : rt.world.art.sprites, { pen } = rt;
        const left = Math.round(x), top = Math.round(foot) - h + 1;
        if (options && options.flip) { pen.save(); pen.translate(left + w, top); pen.scale(-1, 1); pen.drawImage(from.canvas, sx, sy, w, h, 0, 0, w, h); pen.restore(); }
        else if (options && options.narrow) pen.drawImage(from.canvas, sx, sy, w, h, left + Math.round(w * (1 - options.narrow) / 2), top, Math.max(1, Math.round(w * options.narrow)), h);
        else if (options && options.rows) pen.drawImage(from.canvas, sx, sy, w, options.rows, left, top, w, options.rows);
        else pen.drawImage(from.canvas, sx, sy, w, h, left, top, w, h);
    }
    const middle = (rt, name, x, foot, options) => sprite(rt, name, x - rt.world.sprites[name][2] / 2, foot, options);
    const dot = (rt, x, y, w, h, colour) => { rt.pen.fillStyle = colour; rt.pen.fillRect(Math.round(x), Math.round(y), w, h); };

    /* A layer that repeats: its picture starts at shift and lies with its row 0 on top. Returns the loop position of the left screen edge. */
    function layer(rt, name, shift, top) {
        const art = rt.world.art[name], from = Math.floor(AuraBitWorld.wrap(shift, art.w));
        for (let x = -from; x < rt.at.W; x += art.w) rt.pen.drawImage(art.canvas, x, top);
        return from;
    }
    /* Where a place of a loop is on the screen, for every repetition that can be seen. */
    function spots(rt, name, from, x, room) {
        const { w } = rt.world.art[name], out = [];
        for (let at = x - from - w; at < rt.at.W + room; at += w) if (at > -room) out.push(at);
        return out;
    }
    /* Rings of light with a dithered rim. */
    function shine(rt, x, y, r, colour, power) {
        const key = r + colour + Math.round(power * 10), cache = rt.shines;
        if (!cache.has(key)) {
            const target = AuraBitWorld.sheet(r * 2 + 1, r * 2 + 1), image = target.pen.createImageData(target.w, target.h);
            for (let py = 0; py < target.h; py++) for (let px = 0; px < target.w; px++) {
                const far = Math.hypot(px - r, py - r) / r, step = clamp((1 - far) * 4, 0, 4), level = Math.floor(step) + (step % 1 * 16 > AuraBitWorld.BAYER[(py & 3) * 4 + (px & 3)] ? 1 : 0);
                if (far < 1) image.data.set([...colour.split(',').map(Number), level * 21 * power], (py * target.w + px) * 4);
            }
            target.pen.putImageData(image, 0, 0);
            cache.set(key, target.canvas);
            if (cache.size > 40) cache.delete(cache.keys().next().value);
        }
        rt.pen.globalCompositeOperation = 'lighter';
        rt.pen.drawImage(cache.get(key), Math.round(x) - r, Math.round(y) - r);
        rt.pen.globalCompositeOperation = 'source-over';
    }

    /* After a quiet while at night the gopher sits down by a fire. */
    const camping = rt => rt.light.night && rt.quiet > 40;
    function sound(rt, name, x) {
        const bus = window.AuraChatActivity;
        if (bus && !rt.still) bus.emit('scene:' + name, { pan: clamp((x / rt.at.W - 0.5) * 1.5, -0.75, 0.75) });
    }

    /* ── Small things: dust, sparks, coins, drops ────────────────────────────── */
    function bit(rt, one) { rt.bits.push({ age: 0, vx: 0, vy: 0, pull: 0, ...one }); if (rt.bits.length > 160) rt.bits.shift(); }
    function puff(rt, x, y, count) { for (let i = 0; i < count; i++) bit(rt, { kind: 'puff', x: x + between(-6, 6), y: y + between(-2, 1), vx: between(-26, 26), vy: between(-16, -3), life: between(0.3, 0.55) }); }
    function sparkle(rt, x, y, spread, count) { for (let i = 0; i < count; i++) bit(rt, { kind: 'spark', x: x + between(-spread, spread), y: y + between(-spread, spread), life: between(0.3, 0.6), wait: i * 0.05 }); }
    /* A coin jumps out, then flies to the counter in the bar above. */
    function coins(rt, x, y, count, high) {
        for (let i = 0; i < count; i++) bit(rt, { kind: 'coin', x, y, vx: (i - (count - 1) / 2) * 22 + between(-5, 5), vy: -between(105, 150) * (high || 1), pull: 420, life: 9, home: 0.46 + i * 0.09, spin: Math.random() });
    }
    function moveBits(rt, dt) {
        const [cx, cy] = rt.at.coins, drift = rt.speed * dt;
        for (const one of rt.bits) {
            if (one.wait > 0) { one.wait -= dt; continue; }
            one.age += dt;
            if (one.kind === 'coin' && one.age > one.home) {
                one.from = one.from || [one.x, one.y];
                const u = clamp((one.age - one.home) / 0.62, 0, 1), t = u * u * (3 - 2 * u);
                one.x = one.from[0] + (cx - one.from[0]) * t; one.y = one.from[1] + (cy - one.from[1]) * (t * t * 0.4 + t * 0.6) - Math.sin(Math.PI * t) * 10;
                if (u >= 1) { one.age = 99; window.dispatchEvent(new CustomEvent('aurago:bit-coin')); sound(rt, 'coin', cx); }
                continue;
            }
            one.vy += one.pull * dt; one.x += one.vx * dt - (one.free ? 0 : drift); one.y += one.vy * dt;
            if (one.pull && one.y > rt.at.floor && one.vy > 0) { one.y = rt.at.floor; one.vy *= -0.45; one.vx *= 0.6; }
        }
        rt.bits = rt.bits.filter(one => one.age < one.life);
    }
    function drawBits(rt) {
        for (const one of rt.bits) {
            if (one.wait > 0) continue;
            const part = one.age / one.life;
            if (one.kind === 'coin') middle(rt, 'coin' + [0, 1, 2, 1][Math.floor((one.age * 9 + one.spin * 4) % 4)], one.x, one.y + 6);
            else if (one.kind === 'puff') middle(rt, 'puff' + Math.min(2, Math.floor(part * 3)), one.x, one.y);
            else if (one.kind === 'spark') middle(rt, 'spark' + [0, 1, 2][Math.min(2, Math.floor(part * 3))], one.x, one.y + 2);
            else if (one.kind === 'drop') dot(rt, one.x, one.y, one.size, one.size, one.colour);
            else if (one.kind === 'star') middle(rt, 'spark1', one.x, one.y);
            else if (one.kind === 'z' || one.kind === 'note' || one.kind === 'heart') middle(rt, one.kind, one.x + Math.sin(one.age * 4) * 2, one.y);
        }
    }

    /* ── The gopher ──────────────────────────────────────────────────────────── */
    function hero(rt) { return { mode: 'stand', since: 0, y: 0, vy: 0, stride: 0, blink: between(2, 4), look: between(7, 12), greet: 0, pose: 0, dizzy: 0 }; }
    function jump(rt, power) {
        const one = rt.hero;
        if (one.y > 1 || one.dizzy > 0) return false;
        one.vy = power || 232; one.y = 0.1;
        puff(rt, rt.at.home - 8, rt.at.floor, 3);
        sound(rt, 'jump', rt.at.home);
        return true;
    }
    function tumble(rt) {
        const one = rt.hero;
        one.dizzy = 1.9; one.vy = Math.min(one.vy, 60); rt.speed = 0;
        for (let i = 0; i < 5; i++) bit(rt, { kind: 'star', x: rt.at.home + 14, y: rt.at.floor - 22, vx: between(-60, 60), vy: between(-90, -30), pull: 260, life: 0.6 });
        sound(rt, 'dizzy', rt.at.home);
    }
    function moveHero(rt, dt) {
        const one = rt.hero, air = one.y > 0;
        one.since += dt;
        if (air) {
            one.vy -= GRAVITY * dt; one.y += one.vy * dt;
            if (one.y <= 0) { one.y = 0; one.vy = 0; one.pose = 0.09; puff(rt, rt.at.home, rt.at.floor, 2); }
        }
        one.pose = Math.max(0, one.pose - dt); one.dizzy = Math.max(0, one.dizzy - dt); one.greet = Math.max(0, one.greet - dt); one.cheer = Math.max(0, (one.cheer || 0) - dt);
        const before = one.stride;
        one.stride = rt.speed > 8 ? one.stride + dt * clamp(rt.speed / 7.4, 4, 15) : 0;
        if (rt.speed > 8 && !air && Math.floor(before / 4) !== Math.floor(one.stride / 4)) { sound(rt, 'step', rt.at.home); if (rt.speed > 60) bit(rt, { kind: 'puff', x: rt.at.home - 16, y: rt.at.floor + 1, vx: -8, vy: -6, life: 0.32 }); }
        const quiet = rt.quiet;
        one.blink -= dt; one.look -= dt;
        if (one.blink < -0.13) one.blink = between(2.2, 5.5);
        if (one.look < -2.2) one.look = between(9, 20);
        if (quiet > 95 && rt.now > (one.snore || 0)) { one.snore = rt.now + 1.5; bit(rt, { kind: 'z', x: rt.at.home + 14, y: rt.at.floor - 36, vx: 5, vy: -9, life: 1.9, free: true }); }
    }
    function heroPicture(rt) {
        const one = rt.hero;
        if (one.dizzy > 0) return one.dizzy > 1.15 ? 'land' : 'dizzy';
        if (one.y > 0) return one.vy > 0 ? 'jump' : 'fall';
        if (one.pose > 0) return 'duck';
        if (rt.speed > 8) return 'run' + Math.floor(one.stride) % 8;
        if (one.cheer > 0) return Math.floor(one.cheer * 5) % 2 ? 'cheer' : 'stand';
        if (one.greet > 0) return Math.floor(one.greet * 5) % 2 ? 'wave' : 'stand';
        if (rt.quiet > 95) return 'sleep';
        if (rt.quiet > 40) return 'sit';
        if (one.blink < 0) return 'blink';
        return one.look < 0 ? 'look' : 'stand';
    }
    function drawHero(rt) {
        const one = rt.hero, name = rt.still ? 'stand' : heroPicture(rt), { home, floor } = rt.at, lift = name === 'run3' || name === 'run7' ? 3 : 0;
        const shade = clamp(1 - one.y / 60, 0.3, 1), wide = Math.round(24 * shade);
        rt.pen.fillStyle = 'rgba(8,12,44,.38)'; rt.pen.fillRect(home - (wide >> 1), floor + 1, wide, 1); rt.pen.fillRect(home - (wide >> 1) + 3, floor + 2, wide - 6, 1);
        sprite(rt, name, home - rt.world.anchors[name], floor + 1 - Math.round(one.y) - lift);
        if (one.dizzy > 0) for (let i = 0; i < 3; i++) { const a = rt.now * 6 + i * TAU / 3; middle(rt, 'spark1', home + 6 + Math.cos(a) * 15, floor - 40 + Math.sin(a) * 4 + (one.dizzy > 1.15 ? 9 : 0)); }
    }

    /* ── Whom he meets: every tool that runs is a slime or something to collect ── */
    const FAMILY = [[/memory|knowledge|remember|graph|journal|think|plan|agent|llm/, 'crystal'], [/file|read|write|doc|note|pdf|wiki|text|code|shell|python|exec/, 'scroll'], [/web|http|search|fetch|brows|scrap|url|news|rss|crawl|query|sql/, 'book'],
        [/image|video|music|audio|media|photo|tts|speech|sound|draw|pixel|render|svg/, 'gem'], [/health|repair|clean|backup|update|cron|maint/, 'potion'], [/mail|message|telegram|discord|chat|notify|push|send/, 'satchel']];
    const thingFor = (rt, name) => { const found = FAMILY.find(([words]) => words.test(String(name).toLowerCase())); rt.turn++; return found && rt.turn % 2 ? found[1] : 'slime'; };

    function appear(rt, name) {
        const waiting = rt.actors.filter(one => one.state === 'ahead' || one.state === 'come');
        if (waiting.length > 3) return;
        const kind = thingFor(rt, name), seat = rt.at.home + 66 + waiting.length * 44;
        const one = { kind, name: String(name), state: 'come', x: seat + 80, seat, y: 0, age: 0, phase: Math.random(), said: false };
        rt.actors.push(one);
        puff(rt, one.x, rt.at.floor, 4);
        sound(rt, kind === 'slime' ? 'slime' : 'crystal', one.x);
    }
    function settle(rt, name, good) {
        const waiting = rt.actors.filter(one => one.state === 'ahead' || one.state === 'come'), one = waiting.find(actor => actor.name === String(name)) || waiting[0];
        if (!one) { if (good) coins(rt, rt.at.home + 40, rt.at.floor - 20, 1); else tumble(rt); return; }
        one.state = good ? 'meet' : 'trap'; one.age = 0;
    }
    function moveActors(rt, dt) {
        const { home, floor } = rt.at, one = rt.hero;
        for (const actor of rt.actors) {
            actor.age += dt; actor.phase += dt;
            const slime = actor.kind === 'slime', busyWith = rt.actors.find(other => other.state === 'meet' || other.state === 'trap');
            if (actor.state === 'come' || actor.state === 'ahead') {
                actor.x = ease(actor.x, actor.seat, 2.2, dt);
                if (actor.state === 'come' && Math.abs(actor.x - actor.seat) < 3) actor.state = 'ahead';
                actor.y = slime ? Math.max(0, Math.sin(actor.phase * TAU * 1.45)) * 9 : 15 + Math.sin(actor.phase * 3.4) * 4;
                if (!slime && Math.random() < dt * 4) sparkle(rt, actor.x, floor - actor.y - 12, 13, 1);
            } else if (actor.state === 'meet' || actor.state === 'trap') {
                if (busyWith !== actor) continue;                                       // one after the other
                rt.chase = 0.3;
                actor.x -= Math.max(rt.speed, 104) * dt;
                if (slime) actor.y = Math.max(0, actor.y - 60 * dt);
                const far = actor.x - home;
                if (actor.state === 'meet' && !actor.said && far < (slime ? 72 : 44)) { actor.said = true; jump(rt, slime ? 236 : 208); }
                const above = slime && actor.state === 'meet' && one.y > 0 && far < 5;            // it waits below him until he comes down
                if (above) actor.x = home + 5;
                if (actor.state === 'meet' && (slime ? far < 30 && (one.y <= 0 && actor.said || one.vy < 0 && one.y < 24) : far < 16)) {
                    if (slime) {
                        actor.state = 'burst'; actor.age = 0; one.vy = Math.max(one.vy, 165); one.y = Math.max(one.y, 12);
                        for (let i = 0; i < 9; i++) bit(rt, { kind: 'drop', x: actor.x, y: floor - 8, vx: between(-85, 85), vy: between(-150, -40), pull: 520, life: between(0.4, 0.8), size: pick([1, 2, 2, 3]), colour: pick(['#5fd35c', '#c9f27a', '#2f9e4c']) });
                        sound(rt, 'stomp', actor.x); coins(rt, actor.x, floor - 16, 2);
                    } else { actor.state = 'taken'; actor.age = 0; sparkle(rt, home + 8, floor - 34, 12, 7); coins(rt, home + 8, floor - 34, 2); }
                }
                if (actor.state === 'trap' && far < 25) {
                    if (slime) { actor.state = 'laugh'; sound(rt, 'laugh', actor.x); } else { actor.state = 'gone'; puff(rt, actor.x, floor - 14, 7); }
                    actor.age = 0; tumble(rt);
                }
            } else if (actor.state === 'laugh') {
                actor.y = Math.abs(Math.sin(actor.age * 9)) * 5;
                if (actor.age > 1.5) { actor.x += 130 * dt; actor.y = Math.abs(Math.sin(actor.age * 7)) * 16; }
            }
            if (actor.state === 'ahead' && actor.age > 150 || actor.state === 'burst' && actor.age > 0.42 || actor.state === 'taken' && actor.age > 0.65 || actor.x > rt.at.W + 60 || actor.x < -60) actor.state = 'gone';
        }
        rt.actors = rt.actors.filter(actor => actor.state !== 'gone');
    }
    function drawActors(rt) {
        const { floor, home } = rt.at;
        for (const actor of rt.actors) {
            if (actor.kind !== 'slime') {
                if (actor.state === 'taken') middle(rt, actor.kind, home + 8, floor - 50 - actor.age * 14);
                else middle(rt, actor.kind, actor.x, floor - actor.y);
                continue;
            }
            const look = actor.state === 'burst' ? actor.age < 0.07 ? 'squash' : actor.age < 0.24 ? 'burst' : 'drops' : actor.state === 'laugh' ? 'laugh' : actor.state === 'meet' && actor.x - home < 46 ? 'wonder' : actor.y > 5 ? 'tall' : actor.y < 0.6 && actor.phase % 0.69 > 0.36 ? 'flat' : 'rest';
            middle(rt, 'slime-' + look, actor.x, floor + 1 - (look === 'drops' ? 8 : actor.y));
        }
    }

    /* ── The chest that opens with an answer ─────────────────────────────────── */
    // After quick tools he still has encounters ahead; the chest waits until the way is clear.
    function treasure(rt) {
        if (rt.chest && rt.chest.age < 7) return;
        rt.prize = rt.actors.some(one => one.state === 'meet' || one.state === 'trap');
        if (rt.prize) return;
        rt.chest = { x: rt.at.home + (rt.speed > 20 ? 150 : 96), age: 0, open: 0 };
        if (rt.speed <= 20) puff(rt, rt.chest.x, rt.at.floor - 6, 8);
    }
    function moveChest(rt, dt) {
        if (rt.prize) treasure(rt);
        const chest = rt.chest;
        if (!chest) return;
        const goal = rt.at.home + 47;
        if (chest.x > goal + 0.5 && !chest.open) { const step = Math.min(chest.x - goal, clamp((chest.x - goal) * 3.2, 26, 120) * dt); chest.x -= step; rt.lead = step / dt; }
        else if (!chest.open) {
            chest.open = 0.001; rt.hero.cheer = 1.5; rt.lead = 0;
            sound(rt, 'chest', chest.x);
        } else {
            const before = chest.open;
            chest.open += dt; chest.x -= rt.speed * dt;
            if (before < 0.34 && chest.open >= 0.34) { coins(rt, chest.x + 2, rt.at.floor - 26, 5, 1.12); sparkle(rt, chest.x + 2, rt.at.floor - 26, 17, 9); }
            if (chest.open > 2 && Math.random() < dt * 1.6) sparkle(rt, chest.x + 3, rt.at.floor - 24, 12, 1);
        }
        chest.age += dt;
        if (chest.age > 26 || chest.x < -40) { if (chest.x > 0) puff(rt, chest.x, rt.at.floor - 8, 8); rt.chest = null; }
    }

    /* ── What the chat sets off ──────────────────────────────────────────────── */
    function awake(rt) { if (rt.quiet > 40) rt.hero.pose = 0.12; rt.quiet = 0; }
    function activity(event) {
        const rt = runtime, type = event.detail && event.detail.type;
        if (!rt || !rt.ready || rt.still || !type) return;
        if (type === 'sent') { awake(rt); rt.hero.greet = 0.9; rt.dove = { x: rt.at.home + 16, y: rt.at.floor - 34, age: 0 }; sound(rt, 'letter', rt.at.home); }
        else if (type === 'busy' || type === 'start') { awake(rt); rt.busy = true; }
        else if (type === 'received') { awake(rt); treasure(rt); }
        else if (type === 'error') { awake(rt); rt.busy = false; rt.shake = 0.5; tumble(rt); for (const one of rt.actors) if (one.state === 'ahead' || one.state === 'come') { one.state = 'laugh'; one.age = 0; } }
        else if (type === 'idle') { rt.busy = false; for (const one of rt.actors) if (one.state === 'ahead' || one.state === 'come') { one.state = 'meet'; one.age = 0; } }
    }
    function tool(payload) {
        const rt = runtime, state = String(payload && payload.state || '').toLowerCase(), name = payload && (payload.tool_name || payload.toolName || payload.tool) || 'tool';
        if (!rt || !rt.ready || rt.still || !state) return;
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        awake(rt);
        if (state === 'started') appear(rt, name);
        else if (state === 'succeeded' || state === 'sanitized') settle(rt, name, true);
        else if (state === 'failed' || state === 'blocked') settle(rt, name, false);
        else if (state === 'cancelled') { const one = rt.actors.find(actor => actor.name === String(name) && (actor.state === 'ahead' || actor.state === 'come')); if (one) { one.state = 'gone'; puff(rt, one.x, rt.at.floor - 8, 5); } }
    }

    /* ── Quiet life: birds, rabbit, butterfly, dragon, balloon, fish, fireflies ── */
    function visit(rt, kind) {
        const { W, floor, home } = rt.at;
        if (kind === 'birds') { const y = between(34, Math.max(50, floor - 150)); for (let i = 0; i < pick([1, 2, 3]); i++) rt.guests.push({ kind, x: -30 - i * 25, y: y + (i % 2) * 14 + i * 4, vx: 42, phase: Math.random() * 4, age: 0 }); sound(rt, 'bird', 0); }
        else if (kind === 'rabbit') rt.guests.push({ kind, x: W + 20, y: 0, vx: -46, phase: 0, age: 0, rest: between(1.2, 3), at: between(home + 60, Math.max(home + 70, W * 0.7)) });
        else if (kind === 'butterfly') rt.guests.push({ kind, x: between(home + 30, home + 120), y: floor - 20, vx: 0, phase: Math.random() * 9, age: 0, stay: between(14, 24) });
        else if (kind === 'dragon') { rt.guests.push({ kind, x: -60, y: between(48, Math.max(60, floor - 150)), vx: 30, phase: 0, age: 0 }); sound(rt, 'dragon', 0); }
        else if (kind === 'balloon') rt.guests.push({ kind, x: W + 30, y: between(70, Math.max(86, floor - 116)), vx: -5.5, phase: 0, age: 0 });
        else if (kind === 'meteor') rt.guests.push({ kind, x: between(W * 0.05, W * 0.95), y: between(4, 40), vx: 120, phase: 0, age: 0, stay: 0.9 });
    }
    function moveGuests(rt, dt) {
        const { W, floor } = rt.at;
        for (const one of rt.guests) {
            one.age += dt; one.phase += dt;
            if (one.kind === 'rabbit') {
                if (Math.abs(one.x - one.at) < 3 && one.rest > 0) { one.rest -= dt; one.y = 0; one.phase = 0; one.x -= rt.speed * dt; one.at -= rt.speed * dt; continue; }
                one.y = Math.abs(Math.sin(one.phase * 7)) * 11;
            }
            if (one.kind === 'butterfly') { one.x += Math.sin(one.phase * 1.3) * 18 * dt - rt.speed * dt; one.y = floor - 22 - Math.sin(one.phase * 0.9) * 10 - Math.abs(Math.sin(one.phase * 3)) * 4; continue; }
            one.x += one.vx * dt - rt.speed * dt * (one.kind === 'rabbit' ? 1 : one.kind === 'balloon' || one.kind === 'dragon' ? 0.06 : 0.1);
            if (one.kind === 'meteor') one.y += 62 * dt;
        }
        rt.guests = rt.guests.filter(one => one.x > -80 && one.x < W + 130 && !(one.stay && one.age > one.stay));
        if (rt.now > rt.nextGuest) {
            rt.nextGuest = rt.now + between(9, 20);
            const day = !rt.light.night, idle = rt.speed < 4;
            const kind = day ? pick(['birds', 'birds', 'butterfly', 'butterfly', idle ? 'rabbit' : 'birds', idle ? 'rabbit' : 'butterfly', 'balloon', 'dragon']) : pick(['meteor', 'meteor', 'meteor', idle ? 'rabbit' : 'meteor', 'dragon']);
            if (!rt.guests.some(one => one.kind === kind)) visit(rt, kind);
        }
        if (rt.dove) { const dove = rt.dove; dove.age += dt; dove.x += (70 + dove.age * 46) * dt; dove.y -= (20 + dove.age * 20) * dt; if (dove.x > W + 40 || dove.y < -30) rt.dove = null; }
        // A fish leaps in the lake now and then.
        if (rt.fish) { rt.fish.age += dt; if (rt.fish.age > 0.85) { if (!rt.fish.wet) { rt.fish.wet = true; if (rt.fish.seen !== undefined) sound(rt, 'splash', rt.fish.seen); } if (rt.fish.age > 1.7) rt.fish = null; } }
        else if (rt.now > rt.nextFish) { rt.nextFish = rt.now + between(7, 17); rt.fish = { x: pick([850, 990, 1010, 1040]), age: 0 }; }
        // Crickets sing after dark, and the fire crackles for as long as it burns.
        if (!rt.light.night) return;
        if (rt.now > rt.nextCricket) { rt.nextCricket = rt.now + between(9, 26); sound(rt, 'cricket', between(0, W)); }
        if (camping(rt) && rt.now > rt.nextFire) { rt.nextFire = rt.now + 4.5; sound(rt, 'fire', rt.at.home + 40); }
    }
    function drawGuests(rt, far) {
        const { floor } = rt.at;
        for (const one of rt.guests) {
            if (far !== (one.kind === 'dragon' || one.kind === 'balloon')) continue;
            if (one.kind === 'birds') middle(rt, 'bird' + [0, 1, 2, 3][Math.floor(one.phase * 9) % 4], one.x, one.y + Math.sin(one.phase * 2) * 5, { air: true });
            else if (one.kind === 'dragon') middle(rt, 'dragon' + [0, 1, 2, 3, 2, 1][Math.floor(one.phase * 7) % 6], one.x, one.y + Math.sin(one.phase * 1.6) * 7, { air: true });
            else if (one.kind === 'balloon') middle(rt, 'balloon', one.x, one.y + Math.sin(one.phase * 0.7) * 4, { air: true });
            else if (one.kind === 'rabbit') middle(rt, one.y < 0.5 ? 'rabbit0' : one.y > 5 ? 'rabbit1' : 'rabbit2', one.x, floor + 1 - one.y, { flip: true });
            else if (one.kind === 'butterfly') middle(rt, 'butterfly', one.x, one.y, { narrow: Math.floor(one.phase * 9) % 2 ? 1 : 0.5 });
            else if (one.kind === 'meteor') for (let i = 0; i < 9; i++) dot(rt, one.x - i * 2, one.y - i, 2, 1, `rgba(255,248,214,${(1 - i / 9) * Math.sin(Math.PI * one.age / one.stay)})`);
        }
        if (!far && rt.dove) middle(rt, 'dove' + [0, 1, 2, 3][Math.floor(rt.dove.age * 11) % 4], rt.dove.x, rt.dove.y + Math.sin(rt.dove.age * 5) * 3);
    }

    /* ── Ground: what grows and stands there follows from the place alone ────── */
    const GROWS = ['daisies', 'foxglove', 'yellow', 'mushroom', 'mushrooms', 'fern', 'blooms', 'daisies', 'yellow', 'bush', 'rock', 'foxglove', 'fern', 'stump', 'fence', 'barrel', 'crate', 'sign'];
    const STEP = 34;
    function garden(rt, lamps) {
        const { W, floor } = rt.at, cam = Math.floor(rt.cam);
        for (let k = Math.floor((cam - 50) / STEP); k * STEP - cam < W + 50; k++) {
            const luck = hash(k * 13 + 5), x = k * STEP - cam + Math.floor(hash(k * 7 + 3) * 14);
            if (AuraBitWorld.wrap(k, 9) === 4) { sprite(rt, 'lantern', x, floor + 1); lamps.push([x + 17, floor - 12]); continue; }
            if (luck < 0.72) sprite(rt, GROWS[Math.floor(hash(k * 29 + 11) * GROWS.length)], x, floor + 1);
        }
    }

    /* ── Time ────────────────────────────────────────────────────────────────── */
    function step(rt, dt) {
        rt.now += dt;
        const typing = rt.now - rt.typedAt < 1.3, one = rt.hero;
        rt.chase = Math.max(0, rt.chase - dt); rt.shake = Math.max(0, rt.shake - dt);
        const running = one.dizzy <= 0 && (rt.busy || rt.chase > 0 || rt.actors.some(actor => actor.state === 'meet' || actor.state === 'trap'));
        const chest = rt.chest && !rt.chest.open, wish = one.dizzy > 0 || one.cheer > 0 ? 0 : chest ? Math.min(rt.lead || 60, 120) : running ? PACE : typing && one.greet <= 0 ? 30 : 0;
        rt.speed = one.dizzy > 0 ? 0 : ease(rt.speed, wish, wish > rt.speed ? 3.4 : 6, dt);
        if (rt.speed < 1.5 && !wish) rt.speed = 0;
        rt.cam += rt.speed * dt; rt.wind += dt * 2.4;
        rt.quiet = running || typing || rt.chest && rt.chest.age < 4 ? 0 : rt.quiet + dt;
        rt.at.floor = Math.abs(rt.floorWish - rt.at.floor) < 0.6 ? rt.floorWish : ease(rt.at.floor, rt.floorWish, 9, dt);
        moveChest(rt, dt); moveActors(rt, dt); moveHero(rt, dt); moveGuests(rt, dt); moveBits(rt, dt);
        if (rt.now > rt.look) { rt.look = rt.now + 0.5; if (measure(rt)) heaven(rt); }
        if (rt.now > rt.lightAt) daylight(rt, clockOf(new Date()));
        if (rt.now > rt.nextWave) { rt.nextWave = rt.now + 0.125; AuraBitWorld.flow(rt.world, rt.now); }
        if (rt.now > rt.nextSmoke) { rt.nextSmoke = rt.now + 0.55; rt.smoke.push({ age: 0, chimney: rt.smokes++ % 4, sway: Math.random() * 6 }); }
        for (const cloud of rt.smoke) cloud.age += dt;
        rt.smoke = rt.smoke.filter(cloud => cloud.age < 5.5);
    }

    /* ── Picture ─────────────────────────────────────────────────────────────── */
    /* Islands in the sky; from two of them water falls and turns to spray before it reaches the land. */
    function islands(rt) {
        const { W, floor, wide } = rt.at, room = W + 260, { pen } = rt, colours = rt.world.streams;
        // which island | where it hangs | lower or higher | spring: column and row in its picture
        const list = wide ? [[2, 0.735, -34], [0, 0.44, -8, 19, 46], [1, 0.24, 24, 33, 42]] : [[2, 1.02, 8], [0, 0.62, 30, 19, 46]];
        list.forEach(([kind, part, down, column, row], i) => {
            const [, , , h] = rt.world.sprites['island' + kind], x = Math.round(AuraBitWorld.wrap(part * W - rt.cam * 0.08 + 120, room) - 120), foot = Math.round(floor - 118 + down + Math.sin(rt.now * 0.5 + i * 2) * 2.4) - (wide ? 0 : 60);
            sprite(rt, 'island' + kind, x, foot, { air: true });
            if (!column) return;
            const top = foot - h + 1 + row, long = 74 + i * 6;
            for (let c = -2; c < 10; c++) for (let y = c < 0 || c > 7 ? long - 34 : c === 0 || c === 7 ? 2 : 0; y < long; y++) {
                const thin = Math.max(0, (y - long + 40) / 40) + (c < 0 || c > 7 ? 0.35 : 0);
                if (thin && AuraBitWorld.BAYER[((y - Math.floor(rt.now * 9)) & 3) * 4 + (c & 3)] / 16 < thin) continue;
                const streak = hash(c * 97 + Math.floor((y - rt.now * 38) / 5) * 31 + i * 7), rim = c <= 0 || c >= 7;
                pen.fillStyle = colours[rim ? streak > 0.5 ? 1 : 2 : y > long - 26 || streak > 0.62 ? 0 : streak > 0.34 ? 4 : streak > 0.14 ? 3 : 2];
                pen.fillRect(x + column + c, top + y, 1, 1);
            }
        });
    }
    function clouds(rt) {
        const { W, floor } = rt.at, room = W + 240;
        for (let i = 0; i < (W > 300 ? 8 : 5); i++) {
            const high = hash(i * 53 + 9), depth = 0.5 + hash(i * 71 + 2) * 0.7, x = AuraBitWorld.wrap(hash(i * 37 + 21) * room + (rt.wind + rt.cam * 0.05) * -depth, room) - 120;
            sprite(rt, 'cloud' + (i % 8), x, 34 + Math.round(high * (floor - 150)), { air: true });
        }
    }
    function picture(rt) {
        const { pen, world, light } = rt, { W, H, wide } = rt.at, floor = Math.round(rt.at.floor), lamps = [], { places } = world, night = light.lamp;
        rt.at.floor = rt.at.floor === rt.floorWish ? floor : rt.at.floor;
        pen.setTransform(1, 0, 0, 1, rt.shake > 0 ? Math.round(Math.sin(rt.now * 70) * rt.shake * 4) : 0, 0);
        pen.drawImage(rt.sky, 0, 0);
        if (light.stars > 0.02) for (const star of rt.stars) {
            const power = light.stars * (0.55 + 0.45 * Math.sin(rt.now * 1.4 + star.phase));
            if (star.share > light.stars + 0.05 || power < 0.2) continue;
            dot(rt, star.x, star.y, 1, 1, `rgba(255,248,222,${power})`);
            if (star.big && power > 0.7) { pen.fillStyle = `rgba(190,206,255,${power * 0.45})`; pen.fillRect(star.x - 1, star.y, 3, 1); pen.fillRect(star.x, star.y - 1, 1, 3); }
        }
        if (light.night) middle(rt, 'moon', rt.sun.x, rt.sun.y + 20, { air: true });
        clouds(rt);
        const shift = (share, x, part) => rt.cam * share + x - W * part;           // brings place x of a loop to this part of the window at the start
        layer(rt, 'far', shift(0.05, 118, wide ? 0.17 : 0.4), floor - 192);
        islands(rt);
        drawGuests(rt, true);
        const hills = layer(rt, 'hills', shift(0.14, 328, wide ? 0.885 : 0.70), floor - 232);
        if (night > 0.3) for (const x of spots(rt, 'hills', hills, places.lamp[0], 90)) {
            const turn = Math.sin(rt.now * 0.7), y = floor - 232 + places.lamp[1];
            shine(rt, x, y, 15, '255,214,120', night);
            for (let i = 5; i < 78; i++) { pen.fillStyle = `rgba(255,226,150,${0.17 * night * (1 - i / 78)})`; pen.fillRect(Math.round(x + Math.sign(turn) * i * Math.abs(turn)), y - Math.round(i * 0.10) - 1, 1, 2 + Math.round(i * 0.22)); }
        }
        const top = floor - 200, village = layer(rt, 'village', shift(0.4, 212, wide ? 0.80 : 0.62), top);
        for (const x of spots(rt, 'village', village, places.sails[0], 30)) middle(rt, 'sails' + Math.floor(rt.now * (6 + rt.speed * 0.03)) % 8, x, top + places.sails[1] + 25);
        for (const x of spots(rt, 'village', village, places.wheel[0], 40)) sprite(rt, 'wheel' + (5 - Math.floor(rt.now * 5) % 6), x, top + places.wheel[1] + 27);
        if (rt.fish) for (const x of spots(rt, 'village', village, rt.fish.x, 20)) {
            rt.fish.seen = x;
            const t = rt.fish.age / 0.85, y = top + 150;
            if (t < 1) sprite(rt, 'fish', x + t * 16, y - Math.sin(Math.PI * t) * 17);
            else { const r = Math.round((t - 1) * 9); dot(rt, x + 20 - r, y + 1, 2 * r + 1, 1, `rgba(214,240,252,${clamp(2 - t, 0, 1)})`); }
        }
        for (const cloud of rt.smoke) {
            const [cx, cy] = places.chimneys[cloud.chimney], size = 2 + Math.floor(cloud.age * 0.9), tone = light.cloud[2];
            for (const x of spots(rt, 'village', village, cx, 40)) { pen.fillStyle = `rgba(${tone.map(Math.round).join()},${0.72 * (1 - cloud.age / 5.5)})`; const px = Math.round(x + cloud.age * 3.2 + Math.sin(cloud.age * 1.8 + cloud.sway) * 2), py = Math.round(top + cy - cloud.age * 6.4); pen.fillRect(px, py, size, size); pen.fillRect(px - 1, py + 1, size + 2, Math.max(1, size - 2)); }
        }
        layer(rt, 'near', shift(0.68, wide ? 92 : 378, wide ? 0.03 : 0.2), floor - 128);
        const { surface } = world.layers.ground;
        layer(rt, 'ground', rt.cam, floor - surface);
        const under = floor - surface + world.art.ground.h;
        for (let y = under; y < H; y += world.art.ground.h - 12) for (let x = -Math.floor(AuraBitWorld.wrap(rt.cam + (y - under) * 3, world.art.ground.w)); x < W; x += world.art.ground.w) pen.drawImage(world.art.ground.canvas, 0, 12, world.art.ground.w, world.art.ground.h - 12, x, y, world.art.ground.w, world.art.ground.h - 12);
        garden(rt, lamps);
        if (rt.chest) middle(rt, 'chest' + (rt.chest.open ? Math.min(3, Math.floor(rt.chest.open * 9)) : 0), rt.chest.x, floor + 1);
        if (night > 0.2) for (const [x, y] of lamps) shine(rt, x, y, 26 + (Math.floor(rt.now * 5 + x) % 2), '255,196,92', night);
        drawGuests(rt, false);
        drawActors(rt);
        if (camping(rt)) { const x = rt.at.home + 40; sprite(rt, 'fire', x, floor + 1, { flip: Math.floor(rt.now * 7) % 2 === 1 }); shine(rt, x + 14, floor - 12, 38 + Math.floor(rt.now * 8) % 3, '255,150,56', 1.1); }
        drawHero(rt);
        if (light.night) for (let i = 0; i < (W > 300 ? 14 : 7); i++) {
            const x = AuraBitWorld.wrap(hash(i * 11 + 3) * W + Math.sin(rt.now * 0.5 + i * 2.2) * 15 - rt.cam, W), y = floor - 8 - hash(i * 5 + 1) * 46 + Math.sin(rt.now * 0.9 + i) * 7, power = Math.max(0, Math.sin(rt.now * 1.6 + i * 1.9));
            if (power > 0.15) { dot(rt, x, y, 1, 1, `rgba(232,255,140,${power})`); if (power > 0.6) shine(rt, x, y, 5, '190,255,96', 0.9); }
        }
        drawBits(rt);
        pen.setTransform(1, 0, 0, 1, 0, 0);
    }

    /* With reduced motion one picture, drawn again when the size, the chat column or the hour changes. */
    function still(rt) { if (!measure(rt) && rt.drawn && rt.now < rt.lightAt) return; rt.at.floor = rt.floorWish; daylight(rt, clockOf(new Date())); AuraBitWorld.flow(rt.world, 0); picture(rt); rt.drawn = true; }

    function frame(time) {
        const rt = runtime;
        if (!rt) return;
        rt.raf = requestAnimationFrame(frame);
        // A quiet world needs fewer pictures than a running one.
        const lively = rt.speed > 0 || rt.hero.y > 0 || rt.bits.length || rt.actors.length || rt.chest || rt.dove, since = time - rt.last;
        if (since < (lively ? 15 : 46)) return;
        rt.last = time;
        step(rt, Math.min(0.05, since / 1000));
        picture(rt);
    }
    function pause() { if (runtime && runtime.raf) { cancelAnimationFrame(runtime.raf); runtime.raf = 0; } }
    function stop() {
        const rt = runtime;
        if (!rt) return;
        pause();
        runtime = null;
        clearInterval(rt.watch);
        if (window.AuraSSE && window.AuraSSE.off) window.AuraSSE.off('agent_action', tool);
        rt.canvas.remove();
    }

    async function build(rt) {
        loading = loading || AuraBitWorld.load();
        rt.world = await loading;
        if (runtime !== rt) return;
        measure(rt);
        rt.cam = 0; rt.hero = hero(rt); rt.hero.greet = 1.8;
        daylight(rt, clockOf(new Date()));
        AuraBitWorld.flow(rt.world, 0);
        rt.ready = true;
        picture(rt); rt.drawn = true;
        if (rt.still) rt.watch = setInterval(() => { rt.now += 1.5; still(rt); }, 1500);
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.AuraBitWorld || root.dataset.theme !== '8bit' || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'bit-scene';
        canvas.setAttribute('aria-hidden', 'true');
        const bus = window.AuraChatActivity;
        const rt = {
            canvas, pen: canvas.getContext('2d', { alpha: false }), still: motion.matches, ready: false, raf: 0, last: 0, now: 0, look: 0, clock: null, lightAt: 0, nextWave: 0, nextSmoke: 0, smokes: 0, nextGuest: 5, nextFish: 6, nextCricket: 4, nextFire: 0,
            busy: !!(bus && bus.snapshot && bus.snapshot().busy), typedAt: -9, quiet: 0, speed: 0, cam: 0, wind: 0, chase: 0, shake: 0, turn: 1, lead: 0, bits: [], actors: [], guests: [], smoke: [], stars: [], chest: null, dove: null, fish: null, shines: new Map()
        };
        runtime = rt;
        if (window.AuraSSE && window.AuraSSE.on) window.AuraSSE.on('agent_action', tool);
        document.body.prepend(canvas);
        build(rt).catch(error => {
            if (runtime !== rt) return;
            console.warn('[AuraGo] 8-bit world unavailable, showing the plain sky', error);
            loading = null; failed = true;
            stop();
        });
    }
    function sync() {
        if (root.dataset.theme !== '8bit') { stop(); failed = false; return; }
        if (runtime && runtime.still !== motion.matches) stop();
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.still && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }
    const resize = () => { const rt = runtime; if (!rt || !rt.ready) return; if (rt.still) { still(rt); return; } if (measure(rt)) { rt.at.floor = rt.floorWish; heaven(rt); picture(rt); } };

    /* For tests: runs the world by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.clock !== undefined) { rt.clock = options.clock; daylight(rt, options.clock); }
            if (options.cam !== undefined) rt.cam = options.cam;
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.tool) tool(options.tool);
            if (options.visit) visit(rt, options.visit);
            if (options.typing) rt.typedAt = rt.now;
            if (options.quiet !== undefined) rt.quiet = options.quiet;
            for (let left = options.seconds || 0; left > 0; left -= 0.02) step(rt, Math.min(left, 0.02));
            picture(rt);
        }
        return { still: rt.still, busy: rt.busy, speed: rt.speed, cam: rt.cam, hero: heroPicture(rt), height: rt.hero.y, actors: rt.actors.map(one => [one.kind, one.state]), bits: rt.bits.length, chest: rt.chest ? rt.chest.open : null,
            guests: rt.guests.map(one => one.kind), clock: rt.light.clock, night: rt.light.night, at: rt.at };
    }

    window.AuraGoBit = { start, stop, sync, debug };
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
