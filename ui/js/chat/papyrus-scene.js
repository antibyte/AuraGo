/* The living painting of the Papyrus chat theme: a scribe, his cat and the Nile on one papyrus sheet.
   Owns start and stop, the geometry taken from the page and everything that happens.
   Painting: papyrus-world.js · hieroglyphs: papyrus-script.js. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const PATH = '/img/papyrus/', HIGH = 1080;          // the picture is always 1080 units high
    const LADDER = [{ dpr: 2, fps: 60 }, { dpr: 1.5, fps: 60 }, { dpr: 1, fps: 60 }, { dpr: 1, fps: 30 }, { dpr: 0.75, fps: 30 }];
    const INK = [0.13, 0.08, 0.05], OCHRE = [0.56, 0.17, 0.10], BLACK = [0.05, 0.06, 0.15];
    // The bearers are paper puppets: middle of the hips and place of the hands, as shares of the body's picture.
    const BEARERS = { jackal: [0.63, 0.120, 0.564], puss: [0.64, 0.121, 0.576], falcon: [0.705, 0.125, 0.554], thoth: [0.73, 0.125, 0.576], baboon: [0.777, 0.136, 0.533] };
    const TROOP = Object.keys(BEARERS), WALKER = 0.625, GIFT = 0.60, NUT_STAR = 66.5;
    let runtime = null, failed = false;

    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const smooth = (low, high, v) => { const t = clamp((v - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
    const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, dt * rate);
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const between = (low, high) => low + Math.random() * (high - low);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const hash = n => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
    const asset = path => path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    const clockOf = date => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

    /* ── Geometry ────────────────────────────────────────────────────────────── */
    function frameOf() {
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), unit = h / HIGH;       // CSS pixels of one unit
        const box = selector => { const node = document.querySelector(selector), r = node && node.getBoundingClientRect(); return r && r.width ? r : null; };
        const wide = w >= 768, rail = wide && box('.papy-nav'), content = box('#chat-content') || box('#chat-box'), head = box('.app-header'), foot = box('#chat-form');
        const left = (rail && rail.right < w * 0.3 ? rail.right : 0) / unit, lane = content ? [content.left / unit, content.right / unit] : [w * 0.25 / unit, w * 0.75 / unit];
        const composer = foot ? foot.top / unit : HIGH - 130;
        return { w, h, unit, wide, W: w / unit, left, lane, strip: lane[0] - left, side: w / unit - lane[1], top: (head ? head.bottom / unit : 60) + (wide ? 0 : 52 / unit), composer };
    }
    function arrange(rt) {
        const f = rt.frame, { W, left, strip, side, lane, wide, composer } = f, roomy = wide && strip > 170, place = rt.place;
        place.roomy = roomy;
        place.ground = Math.min(wide ? 905 : HIGH, composer - (wide ? 38 : 62));
        place.water = place.ground + 26;
        const size = roomy ? clamp((strip - 76) / 575, 0.50, 0.72) : wide ? 0.60 : Math.min(0.44, W * 0.5 / 575);
        place.scribe = { x: left + (roomy ? 72 : wide ? 16 : 10), size };
        // Offerings are laid down in front of the sphinx, close to the conversation.
        const from = roomy ? lane[1] + 44 : W * (wide ? 0.72 : 0.62);
        place.sphinx = { x: from + 120 + 138, size: roomy ? clamp(side / 700, 0.5, 0.78) : wide ? 0.6 : 0.42 };
        place.gifts = from;
        place.reeds = roomy ? Math.min(225, side * 0.44) : wide ? 250 : 130;
        rt.script.arrange(columnsOf(rt));
        rt.cat.home = roomy ? left + 46 : place.scribe.x + 62 * size;
        if (rt.cat.x === null) rt.cat.x = rt.cat.goal = rt.cat.home;
    }
    /* Size of the goddess who bends over the land; 0 where the window is too narrow for her. */
    function archOf(rt) {
        const { W, left, top, wide } = rt.frame, high = rt.place.ground - top, legs = rt.paint.size('nut-legs'), head = rt.paint.size('nut-head');
        const scale = Math.min((high - 6) / legs[3], (W - left - 14) / (legs[2] + head[2] + 40));
        return wide && legs[3] * scale >= high * 0.62 ? scale : 0;
    }
    /* Writing columns stand on both sides of the conversation, as many as there is room for. */
    function columnsOf(rt) {
        const { lane, strip, side, W, left, wide, top } = rt.frame, { ground, scribe, roomy } = rt.place, list = [], pitch = 84;
        const night = rt.light.nut > 0.3, head = top + (night && archOf(rt) > 0 || rt.light.edge > top + 180 ? 268 : 204), low = ground - 432 * scribe.size - 18, foot = ground - 262;
        if (!roomy) {
            // No room at the sides: a paler register runs below the sky, behind the conversation.
            const arch = night && archOf(rt) > 0, from = left + (arch ? 190 : 22), to = W - (arch ? 330 : 22), many = Math.floor((to - from) / pitch), bottom = Math.min(low, head + 318);
            for (let i = 0; i < many; i++) list.push({ x: (from + to) / 2 + pitch * (i + 0.5 - many / 2), top: head, bottom, soft: wide ? 0.72 : 0.6 });
            return bottom - head > 130 ? list : [];
        }
        const many = Math.min(5, Math.floor((strip - 150) / pitch));
        for (let i = 0; i < many; i++) list.push({ x: lane[0] - 26 - pitch * (many - i - 0.5), top: head, bottom: low });
        const right = Math.min(5, Math.floor((side - (night ? 340 : 200)) / pitch));
        for (let i = 0; i < right; i++) {
            const x = lane[1] + 26 + pitch * (i + 0.5);
            list.push({ x, top: head, bottom: x > W - rt.place.reeds - 90 ? foot - 130 : foot });      // above the fans of the thicket
        }
        return list.filter(column => column.bottom - column.top > 130 && column.x > left + 40 && column.x < W - 40);
    }
    function resize() {
        const rt = runtime;
        if (!rt || !rt.ready) return;
        rt.frame = frameOf();
        const dpr = Math.min(window.devicePixelRatio || 1, LADDER[rt.level].dpr), width = Math.max(1, Math.round(rt.frame.w * dpr)), height = Math.max(1, Math.round(rt.frame.h * dpr));
        rt.canvas.width = width; rt.canvas.height = height;
        rt.paint.resize(width, height, height / HIGH);
        daylight(rt);
        if (rt.still) still(rt);
    }

    /* ── Light of the hour ───────────────────────────────────────────────────── */
    /* A free place in the sky: left of the conversation before noon, right of it afterwards. */
    function skyway(rt, way, half, reserve) {
        const { W, left, lane, strip } = rt.frame;
        if (!rt.place.roomy) return W * (0.24 + 0.52 * way);
        const a = left + half + (rt.night ? 196 : 8), b = Math.max(a, lane[0] - half + 40), c = lane[1] + half - 40, d = Math.max(c, W - half - reserve);
        if (strip < half * 1.6) return W * (0.16 + 0.68 * way);
        return way < 0.46 ? a + (b - a) * way / 0.46 : way > 0.54 ? c + (d - c) * (way - 0.54) / 0.46 : b + (c - b) * smooth(0.46, 0.54, way);
    }
    function daylight(rt) {
        const hour = rt.clock !== null ? rt.clock : clockOf(new Date());
        rt.hour = hour;
        rt.lightAt = rt.now + 20;
        rt.light = AuraPapyrusWorld.lightAt(hour);
        rt.light.edge += rt.frame.top - 70;
        rt.night = hour < 5.5 || hour > 20.1;
        rt.way = rt.night ? ((hour + 24 - 20.1) % 24) / 9.4 : (hour - 5.5) / 14.6;
        arrange(rt);
        const high = Math.sin(Math.PI * clamp(rt.way, 0, 1)), top = rt.frame.top;
        rt.sun = rt.night ? { x: skyway(rt, rt.way, 130, 330), y: top + 236 + 34 * (1 - high) } : { x: skyway(rt, rt.way, 150, 130), y: top + (rt.frame.wide ? 176 + 72 * Math.pow(1 - high, 2.2) : 106) };
        rt.sun.power = smooth(0, 0.03, rt.way) * smooth(1, 0.97, rt.way);
    }

    function sound(rt, name, x) {
        const bus = window.AuraChatActivity;
        if (bus && !rt.still) bus.emit('scene:' + name, { pan: clamp((x / rt.frame.W - 0.5) * 1.5, -0.75, 0.75) });
    }

    /* ── What the chat sets off ──────────────────────────────────────────────── */
    function face(rt, name, seconds) { rt.face = { name, until: rt.now + seconds }; }
    function activity(event) {
        const rt = runtime, detail = event.detail || {};
        if (!rt || !rt.ready || rt.still) return;
        const { scribe, ground } = rt.place;
        if (detail.type === 'busy' || detail.type === 'start') rt.busy = true;
        if (detail.type === 'idle') { rt.busy = false; rt.script.rest(); }
        if (detail.type === 'sent') {
            face(rt, 'look', 2.4);
            rt.seal = null;
            rt.ibis = { way: 'out', age: 0, x: 0, y: 0 };
            for (const gift of rt.gifts) gift.gone = gift.gone || rt.now;
            rt.script.begin(lastWords(true));
        }
        if (detail.type === 'start') { rt.gust = 1; rt.sweep = Math.min(rt.sweep, 0); if (!rt.script.writing()) rt.script.begin(lastWords(false)); }
        if (detail.type === 'received') { rt.shine = 1; rt.sweep = Math.min(rt.sweep, 0); rt.ibis = { way: 'home', age: 0, x: 0, y: 0 }; face(rt, 'laugh', 3); rt.cat.mood = { name: 'tail', until: rt.now + 4 }; stamp(rt); }
        if (detail.type === 'error') {
            rt.busy = false; rt.script.rest();
            rt.spilt = rt.now; face(rt, 'fright', 4);
            const x = scribe.x + 430 * scribe.size, y = ground - 330 * scribe.size;
            spill(rt, x + 30, y - 40, 128); spill(rt, x - 90, y - 170, 46);
            rt.cat.mood = { name: 'fright', until: rt.now + 1.7 }; rt.cat.jump = rt.now; rt.cat.goal = rt.cat.x;
            sound(rt, 'startle', rt.cat.x);
        }
        if (detail.type !== 'idle') { rt.quiet = 0; if (rt.cat.asleep) { rt.cat.asleep = false; rt.cat.mood = { name: 'stretch', until: rt.now + 1.6 }; } }
    }
    /* What was said last. It only leaves the page as painted signs on the sheet. */
    function lastWords(own) {
        const list = document.querySelectorAll('#chat-content ' + (own ? '.bubble.user' : '.bubble')), last = list[list.length - 1];
        const text = last ? last.textContent : '';
        return own ? text.slice(0, 160) : text.slice(-90);
    }
    function tool(payload) {
        const rt = runtime;
        if (!rt || !rt.ready || rt.still) return;
        const state = String(payload && payload.state || '').toLowerCase();
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        rt.quiet = 0;
        if (state === 'started') { if (rt.bearers.filter(one => one.task !== 'leave').length < 5) summon(rt); return; }
        const good = state === 'succeeded' || state === 'sanitized', bad = state === 'failed' || state === 'blocked';
        const one = (good || bad) && rt.bearers.find(item => !item.verdict);
        if (one) one.verdict = good ? 'give' : 'drop';
        else if (bad) spill(rt, rt.place.gifts + 60, rt.place.ground - 120, 60);
    }
    /* A bearer steps in from the right with something precious. */
    function summon(rt) {
        const kind = TROOP[rt.next++ % TROOP.length], last = Math.max(0, ...rt.bearers.map(one => one.x));
        rt.bearers.push({ kind, x: Math.max(rt.frame.W + 110, last + 130), gift: Math.floor(hash(rt.next * 31 + 7) * 12), task: 'bring', stride: Math.random() * 6, verdict: null, age: 0, slot: null });
        sound(rt, 'procession', rt.frame.W);
    }
    /* Offerings pile up as a small pyramid. */
    function slotOf(rt) {
        const used = new Set(rt.gifts.filter(gift => !gift.gone).map(gift => gift.slot)), rows = [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2]];
        let slot = rows.findIndex((_, i) => !used.has(i));
        if (slot < 0) { const old = rt.gifts.find(gift => !gift.gone); old.gone = rt.now; slot = old.slot; }
        return { slot, x: rt.place.gifts + rows[slot][0] * 60, y: rt.place.ground - rows[slot][1] * 52 };
    }
    function spill(rt, x, y, size) {
        rt.blots.push({ x, y, size, age: 0, life: 7.5 + size * 0.03, seed: Math.random() * 6 });
        if (rt.blots.length > 3) rt.blots.shift();
    }
    /* The finished answer is sealed. */
    function stamp(rt) {
        const at = rt.script.end(), { lane, W } = rt.frame, { ground, roomy } = rt.place;
        const x = roomy ? (at && at.x > lane[1] ? at.x : lane[1] + 26 + 84) : W * 0.84, y = roomy ? Math.min(ground - 300, at && at.x > lane[1] ? at.y + 46 : ground - 330) : ground - 210;
        rt.seal = { x, y, age: 0, turn: between(-0.16, 0.12), pressed: false };
    }

    /* Visitors for quiet hours. */
    const GUESTS = {
        scarab: rt => ({ x: rt.frame.left - 80, speed: 34, sound: 'scarab' }),
        crocodile: rt => ({ x: rt.frame.W + 130, speed: -26, y: rt.place.water + 74 }),
        flock: rt => ({ x: -80, y: rt.frame.top + between(150, 230), speed: 92, sound: 'ibis' }),
        dragonfly: rt => ({ x: rt.frame.W + 40, y: rt.place.ground - between(150, 260), speed: -58 }),
        winged: rt => ({ x: -160, y: rt.frame.top + between(190, 260), speed: 70 }),
        hoopoe: rt => ({ long: 16, x: rt.place.scribe.x + 520 * rt.place.scribe.size }),
        owl: rt => ({ long: 26, x: rt.place.sphinx.x + 60 }),
        hawk: rt => ({ long: 24, x: rt.place.sphinx.x + 60 }),
        duck: rt => ({ x: rt.frame.W + 60, speed: -20, y: rt.place.water + 40 })
    };
    const DAYTIME = { hoopoe: false, hawk: false, dragonfly: false, flock: false, winged: true, owl: true, scarab: null, crocodile: null, duck: false };     // true: only at night
    function visit(rt, kind) {
        const guest = { kind, age: 0, ...GUESTS[kind](rt) };
        rt.guests.push(guest);
        if (guest.sound) sound(rt, guest.sound, clamp(guest.x, 0, rt.frame.W));
        return guest;
    }

    /* ── One moment later ────────────────────────────────────────────────────── */
    function step(rt, dt) {
        rt.now += dt;
        if (rt.now > rt.lightAt) daylight(rt);
        const { W } = rt.frame, { water } = rt.place;
        rt.quiet = rt.busy ? 0 : rt.quiet + dt;
        rt.shown = Math.min(1, rt.shown + dt / 2.6);
        rt.lively = ease(rt.lively, rt.busy ? 1 : 0, 0.7, dt);
        rt.gust = ease(rt.gust, 0, 0.7, dt);
        rt.shine = ease(rt.shine, 0, 0.55, dt);
        rt.flow += dt * (7 + 16 * rt.lively);
        rt.sweep += dt / 5.5;
        if (rt.sweep > 1.6) rt.sweep = -between(1.2, 2.4);
        rt.pointer[3] -= dt;
        rt.pointer[2] = ease(rt.pointer[2], rt.pointer[3] > 0 ? 1 : 0, 2.2, dt);
        for (let i = 0; i < 2; i++) rt.pointer[i] = ease(rt.pointer[i], rt.pointer[4 + i], 7, dt);
        const wrote = rt.script.step(dt, rt.busy, () => lastWords(false));
        if (wrote) sound(rt, 'pen', wrote);
        for (const blot of rt.blots) blot.age += dt;
        rt.blots = rt.blots.filter(blot => blot.age < blot.life);
        for (const boat of rt.boats) { boat.x -= dt * boat.speed * (1 + 1.6 * rt.lively); if (boat.x < -160) { boat.x = Math.max(W, ...rt.boats.map(one => one.x)) + between(240, 520); boat.kind = (boat.kind + 1) % 4; } }
        for (const fish of rt.fish) { fish.x += fish.speed * dt * (1 + rt.lively); if (fish.x < -80 || fish.x > W + 80) { fish.speed *= -1; fish.x = clamp(fish.x, -80, W + 80); fish.deep = between(62, 126); } }
        for (const jump of rt.jumps) {
            const was = jump.age;
            jump.age += dt / 0.95;
            if ((was <= 0 && jump.age > 0) || (was < 1 && jump.age >= 1)) { rt.dips.push({ x: jump.x + (jump.age >= 1 ? jump.long : 0), y: water + 34, age: 0 }); if (jump.age < 1) sound(rt, 'splash', jump.x); }
        }
        rt.jumps = rt.jumps.filter(jump => jump.age < 1.05);
        for (const dip of rt.dips) dip.age += dt;
        rt.dips = rt.dips.filter(dip => dip.age < 1.6).slice(-4);
        if (rt.now > rt.nextJump) { rt.nextJump = rt.now + between(9, 22) * (rt.busy ? 0.5 : 1); leap(rt); }
        troop(rt, dt);
        cat(rt, dt);
        if (rt.seal) {
            rt.seal.age += dt;
            if (!rt.seal.pressed && rt.seal.age > 0.34) { rt.seal.pressed = true; sound(rt, 'seal', rt.seal.x); }
        }
        if (rt.ibis) flight(rt, dt);
        for (const guest of rt.guests) { guest.age += dt; if (guest.speed) guest.x += guest.speed * dt; }
        rt.guests = rt.guests.filter(guest => guest.long ? guest.age < guest.long : guest.speed > 0 ? guest.x < W + 200 : guest.x > -260);
        if (!rt.busy && rt.now > rt.nextGuest) {
            rt.nextGuest = rt.now + between(16, 32);
            const free = Object.keys(GUESTS).filter(kind => (DAYTIME[kind] === null || DAYTIME[kind] === rt.night) && kind !== rt.lastGuest && !rt.guests.some(guest => guest.kind === kind));
            rt.lastGuest = pick(free);
            visit(rt, rt.lastGuest);
        }
        if (rt.now > rt.nextYawn) { rt.nextYawn = rt.now + between(26, 55); rt.yawn = rt.now; if (!rt.night) sound(rt, 'hippo', W - 150); }
        if (rt.now > rt.nextFrog) { rt.nextFrog = rt.now + between(18, 44); banks(rt); }
    }
    /* Now and then the river is heard: frogs at night, the musicians on their boat, the paddles by day. */
    function banks(rt) {
        const { W } = rt.frame, band = rt.boats.find(boat => boat.kind === 2 && boat.x > 0 && boat.x < W), other = rt.boats.find(boat => boat.kind !== 2 && boat.x > 0 && boat.x < W);
        if (band && !rt.busy && Math.random() < 0.45) sound(rt, 'harp', band.x);
        else if (rt.night && Math.random() < 0.7) sound(rt, 'frog', W * Math.random());
        else if (other) sound(rt, 'oars', other.x);
    }
    function leap(rt) {
        const { W, left, lane } = rt.frame, spots = rt.place.roomy ? [[left + 40, lane[0] - 150], [lane[1] + 40, W - 160]] : [[W * 0.1, W * 0.8]], at = pick(spots);
        rt.jumps.push({ age: 0, x: between(at[0], Math.max(at[0] + 10, at[1])), long: between(90, 130), high: between(64, 104), kind: Math.floor(Math.random() * 3) });
    }
    /* The bearers: walk in, wait for the verdict, lay the gift down or let it fall, walk home. */
    function troop(rt, dt) {
        const { gifts, ground } = rt.place;
        let ahead = -Infinity;
        for (const one of rt.bearers) {
            one.age += dt;
            const [hip, hand] = BEARERS[one.kind], reach = (hip - hand) * rt.paint.size(one.kind)[2] * WALKER;
            if (one.task === 'bring') {
                if (one.verdict && !one.slot) one.slot = slotOf(rt), rt.gifts.push(one.held = { slot: one.slot.slot, kind: one.gift, age: -9, x: one.slot.x, y: one.slot.y, from: null, hidden: true });
                const goal = Math.max((one.slot ? one.slot.x : gifts + 70) + reach, one.slot ? 0 : ahead + 118), way = goal - one.x, pace = one.verdict ? 250 : 150;
                const move = Math.sign(way) * Math.min(Math.abs(way), pace * dt);
                one.x += move; one.stride += Math.abs(move) * 0.036; one.moving = Math.abs(way) > 2;
                if (!one.moving && one.verdict) {
                    one.task = 'hand'; one.age = 0;
                    const from = { x: one.x - reach, y: handOf(rt, one) };
                    if (one.verdict === 'give') { Object.assign(one.held, { hidden: false, age: 0, from }); sound(rt, 'gift', one.x); }
                    else { rt.gifts.splice(rt.gifts.indexOf(one.held), 1); one.fall = { ...from, age: 0 }; one.task = 'drop'; }
                }
                if (!one.verdict && !rt.busy && one.age > 6) one.task = 'leave';
            } else if (one.task === 'hand') { if (one.age > 0.55) one.task = 'leave'; }
            else if (one.task === 'drop') {
                one.fall.age += dt;
                if (one.fall.age > 0.42 && !one.fall.down) { one.fall.down = true; sound(rt, 'spill', one.fall.x); spill(rt, one.fall.x, ground - 26, 58); }
                if (one.fall.age > 1.5) one.task = 'leave';
            } else { one.x += 165 * dt; one.stride += 165 * dt * 0.036; one.moving = true; }
            if (one.task !== 'leave') ahead = Math.max(ahead, one.x);
        }
        rt.bearers = rt.bearers.filter(one => one.task !== 'leave' || one.x < rt.frame.W + 160);
        for (const gift of rt.gifts) gift.age += dt;
        rt.gifts = rt.gifts.filter(gift => !gift.gone || rt.now - gift.gone < 1.2);
    }
    const handOf = (rt, one) => rt.place.ground - (rt.paint.size(one.kind + '-leg')[3] * 0.94 + rt.paint.size(one.kind)[3] * (1 - BEARERS[one.kind][2])) * WALKER + 10;
    function cat(rt, dt) {
        const { cat: pet, frame: { W, lane, left }, place } = rt, way = pet.goal - pet.x;
        if (Math.abs(way) > 3) { const move = Math.sign(way) * Math.min(Math.abs(way), 62 * dt); pet.x += move; pet.flip = way < 0; pet.stride += Math.abs(move); pet.asleep = false; return; }
        if (pet.x !== pet.home || pet.flip) pet.flip = pet.x > W / 2 || (pet.x === pet.home ? false : pet.flip);
        if (rt.quiet > (rt.night ? 40 : 95) && !pet.asleep && Math.abs(pet.x - pet.home) < 5) pet.asleep = true;
        if (rt.now < pet.nextAt || pet.asleep || pet.mood.until > rt.now) return;
        pet.nextAt = rt.now + between(7, 15);
        const roll = Math.random();
        if (roll < 0.3) { pet.goal = Math.abs(pet.x - pet.home) > 5 ? pet.home : pick(place.roomy ? [lane[0] - 50, lane[1] + 34, left + 40] : [W * 0.5, W * 0.7]); sound(rt, 'cat', pet.x); }
        else pet.mood = { name: pick(['lick', 'tail', 'sit', 'stretch']), until: rt.now + between(2, 5) };
    }
    function flight(rt, dt) {
        const bird = rt.ibis, { W, top } = rt.frame, { scribe, ground } = rt.place;
        bird.age += dt;
        const t = bird.way === 'out' ? clamp(bird.age / 4.2, 0, 1) : 1 - clamp(bird.age / 3.2, 0, 1), soft = t * t * (3 - 2 * t), hand = [scribe.x + 400 * scribe.size, ground - 380 * scribe.size], goal = [W + 90, top + 110];
        bird.x = hand[0] + (goal[0] - hand[0]) * soft;
        bird.y = hand[1] + (goal[1] - hand[1]) * Math.pow(t, 0.55) - Math.sin(Math.PI * t) * 46;
        bird.t = t;
        if ((bird.way === 'out' && t >= 1) || (bird.way === 'home' && t <= 0)) rt.ibis = null;
    }

    /* ── Picture ─────────────────────────────────────────────────────────────── */
    const nightAt = (rt, y) => smooth(rt.light.edge + rt.light.soft * 0.24, rt.light.edge + rt.light.soft * 0.02, y) * rt.light.nut;

    function heaven(rt) {
        const { paint, light, frame: { W, top, left, wide } } = rt, low = light.edge + light.soft * 0.35;
        paint.sky(top - 12);
        const gap = 88, rows = Math.ceil((low - top) / 46);
        for (let r = 0; r < rows; r++) for (let i = Math.floor(left / gap); i * gap < W + gap; i++) {
            const id = r * 311 + i, x = (i + 0.5 * (r % 2) + 0.36 * (hash(id) - 0.5)) * gap, y = top + 26 + r * 46 + 16 * (hash(id + 900) - 0.5), fade = smooth(low, low - 40 - light.soft * 0.6, y);
            if (fade < 0.03 || hash(id + 77) < 0.10) continue;
            const beat = 0.90 + 0.10 * Math.sin(rt.now * (0.7 + 1.8 * hash(id + 5)) + id) * (0.4 + light.stars);
            paint.sprite('star', x, y, (0.24 + 0.10 * hash(id + 3)) * beat, { py: 0.5, gold: 1, alpha: fade * (0.60 + 0.40 * light.stars), glow: 0.35 * light.nut, turn: 0.3 * (hash(id + 9) - 0.5) });
        }
        if (light.nut > 0.01 && wide) goddess(rt);
        vessel(rt);
    }
    /* Nut, the sky, bends over the whole land from her feet to her finger tips. */
    function goddess(rt) {
        const { paint, light, frame: { W, left, top }, place: { ground } } = rt, legs = paint.size('nut-legs'), back = paint.size('nut-back'), head = paint.size('nut-head');
        const from = left + 6, room = W - from - 8, scale = archOf(rt);
        if (!scale) return;
        const y = ground + 4 - legs[3] * scale, need = room - (legs[2] + head[2]) * scale, breath = 1 + 0.004 * Math.sin(rt.now * 0.7), look = { px: 0, py: 0, alpha: light.nut, gold: 1, glow: 0.10 };
        // Her back is as long as it has to be: whole stars are left out or repeated, the small rest is stretched.
        const [sx, sy, sw, sh] = back, rest = sw % NUT_STAR, long = Math.max(0, Math.round((need / scale - rest) / NUT_STAR)) * NUT_STAR + rest;
        for (let at = 0; at < long - 0.5;) {
            const part = Math.min(long - at, Math.floor((sw - 1) / NUT_STAR) * NUT_STAR), a = from + legs[2] * scale + at / long * need, b = from + legs[2] * scale + (at + part) / long * need, skip = at + part >= long - 0.5 ? sw - part : 0;
            paint.quad([[a - 0.6, y, sx + skip, sy + 0.5], [b + 0.6, y, sx + skip + part, sy + 0.5], [a - 0.6, y + sh * scale, sx + skip, sy + sh - 0.5], [b + 0.6, y + sh * scale, sx + skip + part, sy + sh - 0.5]], look);
            at += part;
        }
        paint.sprite('nut-legs', from, y, scale, look);
        paint.sprite('nut-head', W - 8 - head[2] * scale, y, scale, { ...look, stretch: breath, px: 0 });
        // By night the sun wanders through her body: swallowed in the evening, born again in the morning.
        const x = W - 8 - head[2] * scale * 0.62 - (room - (head[2] * 0.62 + legs[2] * 0.42) * scale) * clamp(rt.way, 0, 1);
        paint.sprite('glow', x, y + sh * scale * 0.5, 1.5, { py: 0.5, color: [1, 0.45, 0.16], alpha: 0.72 * light.nut, glow: 1 });
        paint.sprite('sun', x, y + sh * scale * 0.5, 0.25, { py: 0.5, color: [1, 0.52, 0.34], alpha: 0.80 * light.nut, glow: 0.8, gold: 1 });
    }
    function vessel(rt) {
        const { paint, sun, night, frame: { wide } } = rt, sway = Math.sin(rt.now * 0.9) * 0.022, y = sun.y + Math.sin(rt.now * 1.25) * 3, size = wide ? 1 : 0.62;
        if (sun.power < 0.01) return;
        const look = { alpha: sun.power, turn: sway };
        if (night) { paint.sprite('glow', sun.x, y - 40, 3.4 * size, { py: 0.5, color: [0.72, 0.80, 1], alpha: 0.26 * sun.power, glow: 1 }); paint.sprite('moonboat', sun.x, y, 0.345 * size, { ...look, gold: 2, glow: 0.42 }); return; }
        const up = y - 112 * size, r = 0.40 * size;
        if (rt.shine > 0.02) rays(rt, sun.x, up, 52 * size);
        paint.sprite('glow', sun.x, up, 2.3 * size, { py: 0.5, color: [1, 0.80, 0.36], alpha: (0.34 + 0.4 * rt.shine) * sun.power, glow: 0.8 });
        paint.sprite('sun', sun.x, up, r * (1 + 0.012 * Math.sin(rt.now * 1.4)), { py: 0.5, gold: 1, alpha: sun.power, glow: 0.22 });
        paint.sprite('sunboat', sun.x, y, 0.33 * size, { ...look, gold: 1 });
    }
    /* The rays of the sun end in small hands, as they were painted in Amarna. */
    function rays(rt, x, y, r) {
        const many = 13, reach = 235 * smooth(0, 0.5, rt.shine);
        for (let i = 0; i < many; i++) {
            const a = Math.PI * (0.08 + 0.84 * i / (many - 1)), c = Math.cos(a), s = Math.sin(a), far = r + reach * (0.8 + 0.2 * Math.sin(i * 2.3));
            rt.paint.line(x + c * r, y + s * r, x + c * far, y + s * far, 7, { color: [0.95, 0.72, 0.22], alpha: smooth(0, 0.3, rt.shine), gold: 1, glow: 0.4 });
            rt.paint.sprite(i % 4 === 2 ? 'sign-ankh' : 'sign-d', x + c * far, y + s * far, 0.17, { py: i % 4 === 2 ? 0 : 0.5, px: i % 4 === 2 ? 0.5 : 1, turn: i % 4 === 2 ? a - Math.PI / 2 : a + Math.PI, color: [0.93, 0.68, 0.20], alpha: smooth(0.1, 0.4, rt.shine), gold: 1, glow: 0.4 });
        }
    }

    function land(rt) {
        const { paint, frame: { W, lane, wide }, place: { ground, scribe, sphinx, roomy } } = rt, faded = { alpha: 0.62 }, middle = (lane[0] + lane[1]) / 2;
        if (wide) {
            paint.sprite('pyramids', middle - 235, ground + 1, 0.80, { ...faded, gold: 1 });
            paint.sprite('temple', middle + 225, ground + 1, 0.66, { ...faded, gold: 1 });
            paint.sprite('palm-1', middle - 5, ground + 1, 0.50, { ...faded, lean: 0.02 * Math.sin(rt.now * 0.8) });
            if (rt.frame.strip > 640) paint.sprite('obelisks', lane[0] - 116, ground + 1, 0.62, { ...faded, gold: 1 });
        } else paint.sprite('pyramids', W * 0.68, ground + 1, 0.5, faded);
        paint.stalk('palm-0', scribe.x + 40 * scribe.size, ground, 1.5 * scribe.size / 0.75, 0.03 * Math.sin(rt.now * 0.7) + 0.05 * rt.gust, { alpha: 0.86 });
        paint.river(ground, { uFlow: rt.flow, uSwell: rt.lively, uGlint: rt.sun.x, uGlow: (rt.night ? 0.9 : 0.55) * rt.sun.power, uDip: rt.dips.map(dip => [dip.x, dip.y, 10 + dip.age * 62, 1 - dip.age / 1.6]) });
        // Herons and an ibis stand on the bank; they look up when somebody flies over.
        if (wide) {
            const t = rt.now, up = rt.ibis || rt.guests.some(guest => guest.kind === 'flock');
            paint.sprite((t % 13) > 8.4 && !up ? 'wader-1' : 'wader-0', lane[0] + 92, ground + 4, 0.40, { px: (t % 13) > 8.4 && !up ? 0.66 : 0.6, flip: true });
            paint.sprite(up || (t % 17) > 14 ? 'heron-1' : 'heron-0', lane[1] - 84, ground + 4, 0.42, { px: 0.6 });
        }
        if (!roomy || rt.frame.side > 430) paint.sprite('sphinx', sphinx.x, ground + 2, sphinx.size, { gold: 1 });
    }
    /* Papyrus thicket at the right edge; one row stands behind the bearers, one in front of them. */
    function thicket(rt, front) {
        const { paint, frame: { W }, place: { ground, reeds } } = rt, many = front ? 9 : 8, wind = 0.045 + 0.10 * rt.gust + 0.03 * rt.lively;
        for (let i = 0; i < many; i++) {
            const id = i * 17 + (front ? 400 : 0), far = Math.pow((i + 0.35 + 0.4 * hash(id)) / many, front ? 1.25 : 0.85), x = W + 14 - (front ? reeds * 0.52 : reeds) * far, kind = (i * 3 + (front ? 0 : 1)) % 8;
            paint.stalk('stalk-' + kind, x, ground + (front ? 74 : 46) + 10 * hash(id + 2), (front ? 0.60 : 0.88) - 0.30 * far + 0.18 * hash(id + 1), wind * Math.sin(rt.now * (0.9 + 0.3 * hash(id + 3)) + x * 0.012) - 0.05 * rt.gust, { flip: hash(id + 5) > 0.5, color: front ? [1, 1, 1] : [0.90, 0.95, 0.92] });
        }
        if (front) paint.stalk('reeds', W - 40, ground + 92, 0.62, wind * Math.sin(rt.now * 1.1));
    }
    function bearer(rt, one) {
        const { paint, place: { ground } } = rt, body = paint.size(one.kind), leg = paint.size(one.kind + '-leg'), home = one.task === 'leave', flip = home, sign = flip ? -1 : 1;
        const swing = one.moving && one.task !== 'hand' && one.task !== 'drop' ? Math.sin(one.stride) : 0.55, bob = Math.abs(Math.cos(one.stride)) * (one.moving ? 3 : 0), hem = ground - leg[3] * 0.93 * WALKER + 4 * Math.abs(swing) - bob;
        const [hip, hx, hy] = BEARERS[one.kind];
        for (const side of [1, -1]) paint.sprite(one.kind + '-leg', one.x + side * 6 * sign, hem - 13, WALKER, { px: 0.68, py: 0.03, turn: side * swing * 0.36 * sign, flip, color: side > 0 ? [0.86, 0.86, 0.86] : [1, 1, 1] });
        const at = [one.x - (hip - hx) * body[2] * WALKER * sign, hem - body[3] * (1 - hy) * WALKER + 10];
        if (one.task === 'bring') paint.sprite('gift-' + one.gift, at[0], at[1], GIFT, { gold: 1, turn: 0.03 * Math.sin(one.stride * 2) });
        if (one.fall && !one.fall.down) paint.sprite('gift-' + one.gift, one.fall.x, one.fall.y + 640 * one.fall.age * one.fall.age, GIFT, { gold: 1, turn: one.fall.age * 2.6 });
        paint.sprite(one.kind, one.x, hem, WALKER, { px: hip, flip, turn: (one.task === 'drop' ? -0.06 : 0.012 * Math.sin(one.stride)) * sign });
    }
    function gifts(rt) {
        for (const gift of rt.gifts) {
            if (gift.hidden) continue;
            const t = clamp(gift.age / 0.38, 0, 1), from = gift.from || gift, x = from.x + (gift.x - from.x) * t, y = from.y + (gift.y - from.y) * t * t, bounce = t < 1 ? 1 : 1 + 0.05 * Math.exp(-(gift.age - 0.38) * 9) * Math.cos((gift.age - 0.38) * 26);
            const alpha = gift.gone ? clamp(1 - (rt.now - gift.gone) / 1.1, 0, 1) : 1, flash = Math.exp(-Math.max(0, gift.age - 0.38) * 1.7) * (t < 1 ? 0 : 1);
            if (flash > 0.02) rt.paint.sprite('glow', x, y - 34, 1.4 + 0.9 * (1 - flash), { py: 0.5, color: [1, 0.80, 0.34], alpha: flash * 0.8, glow: 1 });
            rt.paint.sprite('gift-' + gift.kind, x, y, GIFT * bounce, { gold: 1, glow: 0.30 * flash, alpha, drawn: gift.gone ? 1.02 * alpha : 1 });
        }
    }
    function scribe(rt) {
        const { paint, place: { ground, scribe: { x: left, size } } } = rt, t = rt.now, top = ground - 327 * size, at = (px, py) => [left + px * size, top + py * size];
        const typing = t - rt.typedAt < 2.6, asleep = !rt.busy && !typing && rt.quiet > (rt.night ? 55 : 130), writing = rt.busy || rt.script.writing();
        let look = rt.face.until > t ? rt.face.name : typing ? 'look' : asleep ? 'sleep' : (t % 5.3) < 0.14 || Math.abs((t % 11.7) - 7) < 0.07 ? 'blink' : 'calm';
        rt.pose = look;
        const spilt = rt.spilt !== null && t - rt.spilt < 9;
        paint.sprite('desk', ...at(418, 328), 1.143 * size, { gold: 1 });
        if (spilt) { const lie = smooth(0, 0.35, t - rt.spilt); paint.sprite(lie > 0.6 ? 'pot-spilt' : 'pot', ...at(470, 58), 0.36 * size, { px: 0.3, turn: lie > 0.6 ? -0.30 : lie * 1.2 }); }
        else paint.sprite('pot', ...at(512, 43), 0.40 * size, { gold: 1, turn: -0.32 });
        paint.sprite('scribe-body', ...at(0, 0), size, { px: 0, py: 0, gold: 1 });
        const laugh = look === 'laugh' ? Math.abs(Math.sin(t * 7)) * 5 : 0, nod = look === 'sleep' ? 0.10 + 0.03 * Math.sin(t * 1.3) : look === 'fright' ? -0.05 + 0.012 * Math.sin(t * 40) : writing ? 0.045 + 0.02 * Math.sin(t * 2.1) : 0.012 * Math.sin(t * 1.1);
        paint.sprite('head-' + look, ...at(146, 44 - laugh), 0.66 * size, { px: look === 'sleep' ? 0.27 : 0.24, py: 0.99, turn: nod, gold: 1 });
        // The pen runs over the scroll in short strokes and returns to the left.
        const run = (t * 0.32) % 1, stroke = writing && look !== 'fright' ? 1 : 0;
        rt.hand = ease(rt.hand, stroke, 5, 0.016);
        const turn = -0.60 + 0.10 * (1 - rt.hand) + rt.hand * (0.020 * Math.sin(t * 17) + 0.016 * Math.sin(t * 27) - 0.035 * run) + (look === 'fright' ? -0.5 : look === 'laugh' ? -0.12 * Math.abs(Math.sin(t * 7)) : look === 'sleep' ? 0.30 : 0);
        paint.sprite('scribe-arm', ...at(122 + rt.hand * 7 * run, 112), 0.72 * size, { px: 0.15, py: 0.25, turn, gold: 1 });
    }
    /* The lamp stands on a lotus column behind the desk. */
    const lampAt = rt => { const { ground, scribe: { x, size } } = rt.place; return [x + 604 * size, ground - 372 * size]; };
    function lamp(rt) {
        const { paint, place: { ground, scribe: { size } } } = rt, [x, y] = lampAt(rt), k = size / 0.75, t = rt.now, dark = [0.20, 0.10, 0.05];
        for (const [width, color] of [[30, dark], [20, [0.66, 0.20, 0.12]]]) { paint.line(x, ground, x, y + 26 * k, width * k, { color }); paint.line(x - 25 * k, ground - 5 * k, x + 25 * k, ground - 5 * k, (width - 6) * k, { color }); }
        for (const at of [0.16, 0.42, 0.68]) paint.line(x - 9 * k, ground + (y - ground) * at, x + 9 * k, ground + (y - ground) * at, 20 * k, { color: [0.93, 0.70, 0.24], gold: 1 });
        paint.quad(flower(rt, x, y, k), { gold: 1 });
        paint.sprite('lamp', x, y + 6 * k, 0.42 * k, { gold: 1 });
        if (rt.light.lamps > 0.02) paint.sprite('flame', x - 43 * k, y - 48 * k, 0.27 * k * (1 + 0.08 * Math.sin(t * 11) + 0.05 * Math.sin(t * 17.3)) * rt.light.lamps, { glow: 1, lean: 0.10 * Math.sin(t * 5.1), color: [1.1, 1.05, 1] });
    }
    /* Only the blossom of the open lotus, as the capital of the column. */
    function flower(rt, x, y, k) {
        const [sx, sy, sw, sh] = rt.paint.size('lotus-2'), part = 0.52, w = 84 * k, h = w * sh * part / sw, top = y - 3 * k;
        return [[x - w / 2, top, sx, sy], [x + w / 2, top, sx + sw, sy], [x - w / 2, top + h, sx, sy + sh * part], [x + w / 2, top + h, sx + sw, sy + sh * part]];
    }
    function pet(rt) {
        const { cat, paint, place: { ground, scribe } } = rt, walking = Math.abs(cat.goal - cat.x) > 3, size = 0.62 * scribe.size / 0.72, hop = rt.now - cat.jump < 0.5 ? Math.sin(Math.PI * (rt.now - cat.jump) / 0.5) * 46 : 0;
        const name = cat.mood.until > rt.now ? cat.mood.name : walking ? 'walk-' + Math.floor(cat.stride / 21) % 2 : cat.asleep ? 'sleep' : 'sit';
        paint.sprite('cat-' + name, cat.x, ground + 5 - hop, size * (cat.asleep ? 1 + 0.012 * Math.sin(rt.now * 1.6) : 1), { flip: cat.flip });
    }
    function river(rt) {
        const { paint, night, frame: { W, wide }, place: { water, ground } } = rt, t = rt.now, size = wide ? 1 : 0.8;
        for (const fish of rt.fish) paint.sprite('fish-' + fish.kind, fish.x, water + fish.deep + 3 * Math.sin(t * 2 + fish.x * 0.02), 0.34 * size, { py: 0.5, flip: fish.speed > 0, alpha: 0.86, turn: 0.05 * Math.sin(t * 5 + fish.kind) });
        for (const boat of rt.boats) {
            const y = water + 62 + 2.6 * Math.sin(t * 1.3 + boat.kind * 2), rock = 0.018 * Math.sin(t * 1.1 + boat.kind);
            paint.sprite('boat-' + boat.kind, boat.x, y + 8, 0.60 * size, { sink: 0.04, turn: rock, gold: 0.7 });
            if (rt.light.lamps > 0.05) paint.sprite('flame', boat.x - 88 * size, y - 46 * size, 0.10 * (1 + 0.1 * Math.sin(t * 12 + boat.kind)), { glow: 1, alpha: rt.light.lamps });
        }
        const yawn = t - rt.yawn < 2.4 && !night, x = W - (wide ? Math.min(rt.frame.side * 0.52, 300) : 90), low = water + 104 + 2 * Math.sin(t * 0.8);
        paint.sprite(night ? 'hippo-sleep' : yawn ? 'hippo-yawn' : (t % 47) > 36 ? 'hippo-peek' : 'hippo', x, low, 0.92 * size, { px: yawn ? 0.55 : 0.5, color: [1.02, 1.16, 1.06] });
        // A small egret rides on the hippo's back.
        if (!yawn && !night && (t % 47) <= 36) paint.sprite('egret', x + 26 * size, low - 92 * size, 0.36 * size, { px: 0.6, turn: 0.02 * Math.sin(t * 0.8) });
        paint.line(x - 104 * size, low + 1, x + 104 * size, low + 1, 9, { color: [0.93, 0.90, 0.80], alpha: 0.75 });
        for (const guest of rt.guests) {
            if (guest.kind === 'crocodile') paint.sprite(guest.age % 9 > 6.6 ? 'crocodile-open' : 'crocodile', guest.x, guest.y + 2 * Math.sin(t * 1.4), 0.92 * size, { sink: 0.18 });
            if (guest.kind === 'duck') for (let i = 0; i < 3; i++) paint.sprite('duck', guest.x + i * 62, guest.y + 2.5 * Math.sin(t * 2 + i) + i * 3, i ? 0.24 : 0.36, { });
        }
        for (const jump of rt.jumps) if (jump.age > 0 && jump.age < 1) paint.sprite('fish-' + jump.kind, jump.x + jump.long * jump.age, water + 34 - jump.high * Math.sin(Math.PI * jump.age), 0.38 * size, { py: 0.5, flip: true, turn: -0.95 * Math.cos(Math.PI * jump.age) });
        // Lotus: open by day, closed at night.
        const open = night ? 0 : rt.hour < 7.2 || rt.hour > 18.2 ? 1 : 2, gap = 178;
        for (let i = 0; i * gap < W + gap; i++) {
            const lx = (i + 0.2 + 0.6 * hash(i + 60)) * gap, stage = open === 0 ? 0 : hash(i + 61) < 0.22 ? open - 1 : open, sway = 0.05 * Math.sin(t * 0.9 + i * 1.7);
            if (hash(i + 62) < 0.45) paint.sprite('pads', lx + 62, HIGH - 14 - 16 * hash(i + 63), 0.44, { py: 0.5, alpha: 0.95 });
            paint.stalk('lotus-' + stage, lx, HIGH + 34 + 22 * hash(i + 64), (0.42 + 0.12 * hash(i + 65)) * (stage === 0 ? 1.15 : 1), sway);
        }
        if (wide) paint.stalk('grass', rt.frame.left + 6, HIGH + 26, 0.62, 0.05 * Math.sin(t * 0.8), { color: [0.9, 0.96, 0.9] });
        if (wide) paint.sprite('frog', rt.frame.left + 78 + (rt.place.roomy ? rt.frame.strip * 0.55 : 90), HIGH - 6 - (t % 13 < 0.4 ? 26 * Math.sin((t % 13) / 0.4 * Math.PI) : 0), 0.40, { });
        void ground;
    }
    function company(rt) {
        const { paint, night, frame: { W }, place: { ground, scribe, sphinx } } = rt, t = rt.now;
        for (const guest of rt.guests) {
            const { x, y, age } = guest;
            if (guest.kind === 'scarab') {
                const roll = x * 0.02;
                paint.sprite('scarab', x, ground + 3 + Math.abs(Math.sin(age * 7)) * -1.6, 0.27, { turn: 0.03 * Math.sin(age * 7) });
                paint.sprite('sun', x + 47, ground - 20, 0.19, { py: 0.5, turn: roll, gold: 1 });
            }
            if (guest.kind === 'flock') [[0, 0], [-62, 26], [-66, -22], [-128, 48], [-134, -42]].forEach(([dx, dy], i) => bird(rt, x + dx, y + dy + 5 * Math.sin(age * 1.4 + i), 0.36, age * 8.5 + i * 1.7));
            if (guest.kind === 'dragonfly') paint.sprite('dragonfly', x + 26 * Math.sin(age * 1.7), y + 18 * Math.sin(age * 2.9), 0.24, { py: 0.5, turn: 0.14 * Math.sin(age * 2.1), stretch: 0.96 + 0.05 * Math.sin(age * 44) });
            if (guest.kind === 'winged') paint.sprite('winged', x, y + 14 * Math.sin(age * 1.2), 0.40, { py: 0.5, gold: 1, turn: 0.05 * Math.sin(age * 1.6), stretch: 0.90 + 0.10 * Math.cos(age * 6), glow: night ? 0.2 : 0 });
            if (guest.kind === 'hoopoe' || guest.kind === 'owl' || guest.kind === 'hawk') {
                const come = smooth(0, 1.1, age) * smooth(guest.long, guest.long - 1.1, age), high = guest.kind !== 'hoopoe', perch = high ? [sphinx.x + 72 * sphinx.size, ground - 128 * sphinx.size] : [scribe.x + 556 * scribe.size, ground - 336 * scribe.size];
                paint.sprite(guest.kind, perch[0] + (1 - come) * 260, perch[1] - (1 - come) * 210 - Math.abs(Math.sin(age * 9)) * 16 * (1 - come), 0.34, { py: high ? 0.99 : 0.82, flip: high ? age % 7 > 5 : false, alpha: smooth(0, 0.25, come) });
            }
        }
        // Fireflies over the thicket.
        if (night) for (let i = 0; i < 16; i++) {
            const u = hash(i + 500), v = hash(i + 540), x = W - rt.place.reeds * 1.25 * u + 24 * Math.sin(t * 0.5 + i * 2.1), y = ground - 30 - 330 * v + 20 * Math.sin(t * 0.7 + i), blink = Math.pow(Math.max(0, Math.sin(t * (0.7 + 0.5 * u) + i * 1.9)), 3);
            paint.sprite('glow', x, y, 0.22, { py: 0.5, color: [0.96, 0.92, 0.42], alpha: blink, glow: 1 });
            paint.sprite('glow', x, y, 0.07, { py: 0.5, color: [1, 1, 0.8], alpha: blink, glow: 1 });
        }
    }
    const bird = (rt, x, y, scale, beat, look) => rt.paint.sprite('ibis-' + (Math.floor(beat) % 8 + 8) % 8, x, y, scale, { px: 0.62, py: 0.5, ...look });
    function messenger(rt) {
        const { ibis } = rt;
        if (!ibis || !ibis.t) return;
        const home = ibis.way === 'home', size = 0.78 - 0.26 * ibis.t, beat = ibis.age * 9.5;
        rt.paint.sprite('roll', ibis.x - (home ? -14 : 14) * size, ibis.y + 74 * size + 3 * Math.sin(beat), 0.40 * size, { py: 0.5, turn: 0.10 * Math.sin(beat * 0.7), gold: 0 });
        bird(rt, ibis.x, ibis.y, size, beat, { flip: home, turn: home ? 0.10 : -0.16 * (1 - ibis.t) });
    }
    function seal(rt) {
        const one = rt.seal;
        if (!one) return;
        const down = 0.34, t = one.age, press = clamp(t / down, 0, 1), lift = smooth(0.52, 1.05, t);
        if (one.pressed) {
            const flash = Math.exp(-(t - down) * 2.6);
            rt.paint.sprite('glow', one.x, one.y, 2.4 + 1.6 * (1 - flash), { py: 0.5, color: [1, 0.78, 0.32], alpha: flash * 0.75, glow: 1 });
            rt.paint.sprite('stamp', one.x, one.y, 0.56, { py: 0.5, turn: one.turn, wet: Math.exp(-(t - down) * 0.5), alpha: 0.95, color: mix([1, 1, 1], [1.25, 1.1, 1.1], rt.light.nut) });
        }
        if (lift < 1) rt.paint.sprite('seal', one.x, one.y + 38 - 210 * (1 - press * press) - 230 * lift, 0.62 * (1 + 0.10 * (1 - press) + 0.12 * lift), { gold: 1, turn: one.turn * 0.5 - 0.12 * (1 - press), alpha: smooth(0, 0.25, press) * (1 - lift) });
    }
    function splashes(rt) {
        for (const blot of rt.blots) {
            const t = clamp(blot.age * 6, 0, 1), left = clamp((blot.life - blot.age) / 2.6, 0, 1);
            for (const [name, dx, dy, s] of [['blot-0', 0, 0, 1.72], ['blot-1', 0.12, 0.05, 1.9], ['blot-2', 0.9, -0.7, 1.1]]) rt.paint.sprite(name, blot.x + dx * blot.size, blot.y + dy * blot.size, blot.size / 100 * s * (0.4 + 0.6 * t), { py: 0.5, turn: blot.seed, color: BLACK, alpha: left * 0.94, wet: left });
        }
    }

    function draw(rt) {
        const { paint, light, frame: { W }, place } = rt;
        paint.begin({ time: rt.now, light });
        heaven(rt);
        rt.script.draw(paint, y => nightAt(rt, y), { INK, OCHRE });
        land(rt);
        thicket(rt, false);
        for (const one of rt.bearers) bearer(rt, one);
        gifts(rt);
        thicket(rt, true);
        lamp(rt);
        scribe(rt);
        pet(rt);
        river(rt);
        company(rt);
        seal(rt);
        splashes(rt);
        messenger(rt);
        rt.script.pen(paint);
        const at = lampAt(rt), k = place.scribe.size / 0.75, flick = 0.95 + 0.05 * Math.sin(rt.now * 11) + 0.03 * Math.sin(rt.now * 17.3), lamps = light.lamps > 0.02 ? [[at[0] - 43 * k, at[1] - 76 * k, 340, light.lamps * flick], ...rt.boats.map(boat => [boat.x - 88, place.water + 14, 120, light.lamps * 0.75])] : [];
        for (const gift of rt.gifts) if (gift.kind === 4 && !gift.hidden && !gift.gone && lamps.length && lamps.length < 5) lamps.push([gift.x, gift.y - 60, 170, 0.6 * light.lamps]);
        paint.finish({
            uLamp: lamps.slice(0, 5), uNight: light.nut, uShown: rt.still ? 1 : rt.shown, uShine: rt.shine, uPointer: rt.pointer.slice(0, 3), uSweep: rt.sweep * (W * 0.86 + 900) - 200,
            uBlot: rt.blots.map(blot => [blot.x, blot.y, blot.size * (1 - Math.exp(-blot.age * 2.6)) * (1 + 0.03 * blot.age), clamp(1 - blot.age / blot.life, 0, 1)])
        });
    }

    /* With reduced motion one composed picture, painted again when the size, the chat column or the hour changes. */
    function still(rt) {
        rt.now = 3; rt.shown = 1; rt.hand = 1; rt.sweep = -1; daylight(rt);
        rt.boats.forEach((boat, i) => { boat.x = rt.frame.W * [0.17, 0.80, 0.50][i]; });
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
    /* The chat column moves when a drawer opens or the first message arrives; the painting makes room. */
    function follow(rt) {
        const seen = frameOf(), was = rt.frame;
        if (Math.abs(seen.left - was.left) + Math.abs(seen.lane[0] - was.lane[0]) + Math.abs(seen.W - was.W) + (seen.wide ? 0 : Math.abs(seen.composer - was.composer)) > 6) resize();
    }
    function frame(time) {
        const rt = runtime;
        if (!rt) return;
        rt.raf = requestAnimationFrame(frame);
        const since = time - rt.last;
        if (since < 1000 / LADDER[rt.level].fps - 4) return;
        rt.last = time;
        if (rt.now > rt.followAt) { rt.followAt = rt.now + 0.5; follow(rt); }
        rt.shown += Math.max(0, since / 1000 - 0.05) / 2.6;          // the picture appears in real time, also where few frames are shown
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
        const [data, sheet, atlas] = await Promise.all([file('world.json', 'json'), picture('sheet.webp'), picture('atlas.webp')]);
        alive();
        rt.paint = AuraPapyrusWorld.create(rt.gl, data, { sheet, atlas });
        sheet.close(); atlas.close();
        await rt.paint.compile();
        alive();
        rt.script = AuraPapyrusScript(rt.paint.size);
        rt.ready = true;
        rt.frame = frameOf();
        resize();
        rt.script.fill();
        if (rt.busy) rt.script.begin(lastWords(false));
        if (rt.still) { still(rt); rt.watch = setInterval(() => { if (Math.abs(clockOf(new Date()) - rt.seen) > 0.2) { rt.seen = clockOf(new Date()); still(rt); } else follow(rt); }, 1500); }
        else { step(rt, 0.016); draw(rt); }
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.AuraPapyrusWorld || !window.AuraPapyrusScript || root.dataset.theme !== 'papyrus' || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'papyrus-scene';
        canvas.setAttribute('aria-hidden', 'true');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: motion.matches });
        if (!gl) { fallback(); return; }
        const bus = window.AuraChatActivity;
        const rt = {
            canvas, gl, still: motion.matches, level: 0, ready: false, lost: false, raf: 0, last: 0, now: 0, seen: clockOf(new Date()), clock: null, lightAt: 0, followAt: 0, typedAt: -9, quiet: 0, cost: null,
            busy: !!(bus && bus.snapshot && bus.snapshot().busy), shown: 0, lively: 0, gust: 0.7, shine: 0, sweep: -0.35, flow: 0, hand: 0, place: {}, pointer: [0, 0, 0, 0, 0, 0],
            face: { name: 'laugh', until: 1.6 }, spilt: null, ibis: null, seal: null, blots: [], bearers: [], gifts: [], next: 0, guests: [], lastGuest: null, nextGuest: 9, nextYawn: 14, yawn: -9, nextFrog: 12, nextJump: 6, jumps: [], dips: [],
            cat: { x: null, home: 0, goal: 0, stride: 0, flip: false, asleep: false, mood: { name: 'sit', until: 0 }, jump: -9, nextAt: 6 },
            boats: [0, 1, 2].map(i => ({ kind: i, x: 330 + i * 690, speed: 15 + 4 * i })), fish: [0, 1, 2, 0, 1, 2, 1].map((kind, i) => ({ kind, x: 120 + i * 290, deep: 62 + 64 * hash(i + 33), speed: (hash(i + 7) > 0.5 ? 1 : -1) * (16 + 22 * hash(i + 8)) })),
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
            console.warn('[AuraGo] Papyrus scene unavailable, showing the still picture', error);
            stop();
            fallback();
        });
    }
    /* The still picture is only fetched where the scene cannot be painted. */
    function poster() { root.style.setProperty('--papy-poster', 'url("' + asset(PATH + 'poster.webp') + '")'); }
    function fallback() { failed = true; poster(); }
    function sync() {
        if (root.dataset.theme !== 'papyrus') { stop(); failed = false; root.style.removeProperty('--papy-poster'); return; }
        if (runtime && runtime.still !== motion.matches) stop();
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.lost && !runtime.still && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }

    /* For tests and for making the still picture: runs the painting by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.clock !== undefined) { rt.clock = options.clock; daylight(rt); rt.script.fill(); }
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.shown !== undefined) rt.shown = options.shown;
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.text) rt.script.begin(options.text);
            if (options.tool) tool({ state: options.tool });
            if (options.visit) Object.assign(visit(rt, options.visit), options.guest || {});
            if (options.typing) rt.typedAt = rt.now;
            if (options.quiet !== undefined) rt.quiet = options.quiet;
            if (options.pointer) Object.assign(rt.pointer, [options.pointer[0], options.pointer[1], 1, 9, options.pointer[0], options.pointer[1]]);
            for (let left = options.seconds || 0; left > 0; left -= 0.033) step(rt, Math.min(left, 0.033));
            if (options.sweep !== undefined) rt.sweep = options.sweep;
            if (rt.still) still(rt); else draw(rt);
        }
        return { level: rt.level, still: rt.still, busy: rt.busy, lively: rt.lively, pose: rt.pose, night: rt.night, hour: rt.hour, sun: rt.sun, cost: rt.cost, shown: rt.shown, frame: rt.frame, place: rt.place, blots: rt.blots.length, sealed: !!(rt.seal && rt.seal.pressed), ibis: rt.ibis && rt.ibis.way,
            bearers: rt.bearers.map(one => one.task), gifts: rt.gifts.filter(gift => !gift.gone && !gift.hidden).length, guests: rt.guests.map(guest => guest.kind), script: rt.script.state(), cat: { x: rt.cat.x, asleep: rt.cat.asleep, mood: rt.cat.mood.name } };
    }

    window.AuraGoPapyrus = { start, stop, sync, debug };
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('aurago:themechange', sync);
    window.addEventListener('aurago:chat-activity', activity);
    window.addEventListener('resize', resize);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('pointermove', event => { const rt = runtime; if (rt && rt.ready) { rt.pointer[3] = 2.5; rt.pointer[4] = event.clientX / rt.frame.unit; rt.pointer[5] = event.clientY / rt.frame.unit; } }, { passive: true });
    document.addEventListener('input', event => { if (runtime && event.target && event.target.id === 'user-input') runtime.typedAt = runtime.now; }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
