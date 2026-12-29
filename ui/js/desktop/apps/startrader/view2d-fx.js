/* StarTrader view2d-fx: tactical shots, beams, missile trails, event sprites and the hyperspace transition for view2d. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MAX_SPRITES = 48;
    const MAX_SPARKS = 160;
    const MAX_BOLTS = 256;
    const TRAIL_POINTS = 18;
    const TRAIL_KEEP_MS = 400;
    const MIN_PIC = 2;
    const MIN_PROP_PX = 11;
    const TORPEDO_SCALE = 1.6;
    const CAPSULE_PX = 18;
    const SIZE_RADIUS = { 1: 9, 2: 18, 3: 32, 4: 48, small: 9, medium: 18, large: 32 };
    const FX_DEFAULT = {
        particles: 'fx-particles', debris: 'fx-debris', small: 'fx-explosion-a', large: 'fx-explosion-b',
        spark: 0, streak: 1, glow: 2, shieldArc: 3, impact: 4, smokeA: 5, smokeB: 6, warp: 7, flare: 8,
        explosionFrames: 16, debrisFrames: 9
    };

    function fxMap() {
        return (ST.art && ST.art.FX) || FX_DEFAULT;
    }

    function rand(a, b) {
        return a + Math.random() * (b - a);
    }

    function hullRadius(hullId) {
        const h = ST.hulls && typeof ST.hulls.get === 'function' ? ST.hulls.get(hullId) : null;
        return h && Number.isFinite(h.radius) ? h.radius : null;
    }

    function findEnt(sim, id) {
        if (!sim || !sim.ents) return null;
        for (let i = 0; i < sim.ents.length; i++) if (sim.ents[i].id === id) return sim.ents[i];
        return null;
    }

    function lighten(hex, t) {
        const u = ST.util;
        return u && typeof u.mixHex === 'function' && typeof hex === 'string' && hex.charAt(0) === '#' ? u.mixHex(hex, '#ffffff', t) : '#ffffff';
    }

    // Top picture of a small prop at `mult` times its real size (one metre = one world unit, as in the 3D view); false while it
    // loads and when it would be smaller than MIN_PIC pixels, so the caller keeps its marker.
    function propPic(ctx, id, sx, sy, mult, angle, cam) {
        const P = ST.propArt;
        const inf = P && typeof P.info === 'function' ? P.info(id) : null;
        if (!inf || !inf.top) return false;
        const k = mult * cam.zoom;
        if (Math.max(inf.length, inf.width) * k < MIN_PIC) return false;
        // a small prop keeps a readable size (MIN_PROP_PX along its length) until the view is zoomed too far out for any picture
        return P.draw(ctx, id, sx, sy, { length: Math.max(MIN_PROP_PX, inf.length * k), angle: angle }) === true;
    }

    function weaponColor(item) {
        const it = ST.equipment && typeof ST.equipment.get === 'function' ? ST.equipment.get(item) : null;
        return (it && it.weapon && it.weapon.color) || '#6fe3ff';
    }

    function create(opts) {
        const o = opts || {};
        const sprites = [];
        const sparks = [];
        const trails = new Map();
        const colours = [];
        let lastTick = -1;
        let hyperRec = null;
        let puffBudget = 0;
        let death = null;           // { ev, t0 }: the player's death event with the wreck's last velocity, for the escape capsule

        function reduced() {
            try {
                return !!(o.reduced && o.reduced());
            } catch (e) {
                return false;
            }
        }

        function addSprite(s) {
            if (sprites.length >= MAX_SPRITES) sprites.shift();
            sprites.push(s);
        }

        function addSpark(s) {
            if (sparks.length >= MAX_SPARKS) sparks.shift();
            sparks.push(s);
        }

        function posOf(sim, cam, id) {
            const e = findEnt(sim, id);
            if (e) return { x: e.x, y: e.y, r: hullRadius(e.hull) || 12 };
            const c = cam.last ? cam.last(id) : null;
            return c ? { x: c.x, y: c.y, r: c.radius || 12 } : null;
        }

        // ---- events ---------------------------------------------------------------------------------------------
        function explode(ev, sim, cam, now) {
            const FX = fxMap();
            const cached = cam.last && Number.isFinite(ev.id) ? cam.last(ev.id) : null;
            let r = cached && cached.radius > 0 ? cached.radius : hullRadius(ev.hull);
            if (!r) r = SIZE_RADIUS[ev.size] || 12;
            // one rule for both views: the large picture from a hull radius of 20, at 4.5 (large) or 3.5 times the radius
            const A = ST.shipArt;
            const blast = A && typeof A.blastOf === 'function' ? A.blastOf(r) : { big: r >= 20, scale: r >= 20 ? 4.5 : 3.5 };
            addSprite({
                kind: 'sheet', sheet: blast.big ? FX.large : FX.small, frame: 0, frames: FX.explosionFrames, x: ev.x, y: ev.y,
                size: blast.scale * r, t0: now, dur: 900, add: false, color: '#ffb347'
            });
            addSprite({ kind: 'flash', x: ev.x, y: ev.y, size: 4.4 * r, t0: now, dur: 180, alpha: reduced() ? 0.25 : 0.6, color: '#fff2d0' });
            if (r >= 14) {
                const n = 4 + Math.floor(Math.random() * 5);
                for (let i = 0; i < n; i++) {
                    const a = rand(0, Math.PI * 2);
                    const sp = rand(0.6, 2.2) * r;
                    addSprite({
                        kind: 'sheet', sheet: FX.debris, frame: Math.floor(Math.random() * FX.debrisFrames), frames: 1,
                        x: ev.x, y: ev.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: rand(0.35, 0.7) * r,
                        t0: now, dur: 1600, rot: rand(0, 6.28), spin: rand(-4, 4), fade: true, add: false, color: '#9a8f86'
                    });
                }
            }
        }

        function hit(ev, now) {
            const FX = fxMap();
            addSprite({ kind: 'sheet', sheet: FX.particles, frame: FX.impact, frames: 1, x: ev.x, y: ev.y, size: 24, t0: now, dur: 120, add: true, color: '#ffe9b0' });
            const col = ev.shield === true ? '#8fd8ff' : '#ffd27a';
            for (let i = 0; i < 6; i++) {
                const a = rand(0, Math.PI * 2);
                const sp = rand(40, 150);
                addSpark({
                    x: ev.x, y: ev.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t0: now, life: 250,
                    frame: i % 2 ? FX.streak : FX.spark, color: col, size: rand(5, 9)
                });
            }
        }

        function events(list, sim, cam) {
            if (!list || !list.length) return;
            const FX = fxMap();
            const now = cam.now || 0;
            for (let i = 0; i < list.length; i++) {
                const ev = list[i];
                if (!ev || typeof ev !== 'object') continue;
                try {
                    switch (ev.type) {
                    case 'explode':
                        if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) explode(ev, sim, cam, now);
                        break;
                    case 'death':
                        if (ev.pod && Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
                            const wreck = findEnt(sim, ev.id);
                            death = {
                                ev: {
                                    pod: true, x: ev.x, y: ev.y, vx: Number.isFinite(ev.vx) ? ev.vx : (wreck ? wreck.vx : 0),
                                    vy: Number.isFinite(ev.vy) ? ev.vy : (wreck ? wreck.vy : 0),
                                    // the ship's heading at the moment of death (ev.heading), else the wreck's
                                    heading: Number.isFinite(ev.heading) ? ev.heading : (wreck && Number.isFinite(wreck.heading) ? wreck.heading : 0)
                                },
                                t0: now
                            };
                        }
                        break;
                    case 'blast':
                        if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
                            const r = Number.isFinite(ev.r) && ev.r > 0 ? ev.r : 30;
                            addSprite({ kind: 'sheet', sheet: FX.small, frame: 0, frames: FX.explosionFrames, x: ev.x, y: ev.y, size: 2.4 * r, t0: now, dur: 650, add: false, color: '#ffb347' });
                        }
                        break;
                    case 'pulse':
                        if (ev.state === 'start') {
                            addSprite({ kind: 'ring', x: ev.x, y: ev.y, r0: 12, r1: ST.simWeapons.PULSE.reach, t0: now, dur: 360, color: '#67fff2', follow: ev.id });
                        } else {
                            addSprite({ kind: 'sheet', sheet: FX.particles, frame: FX.glow, frames: 1, x: ev.x, y: ev.y, size: 44, t0: now, dur: 240, add: true, tint: '#63fff6', color: '#63fff6' });
                        }
                        break;
                    case 'hit':
                        if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) hit(ev, now);
                        break;
                    case 'shield': {
                        // {id, state, x, y}: the ship (followed while the effect lives) or, when it is gone, the event's own place
                        const p = posOf(sim, cam, ev.id) || (Number.isFinite(ev.x) && Number.isFinite(ev.y) ? { x: ev.x, y: ev.y, r: 12 } : null);
                        if (!p) break;
                        if (ev.state === 'down') {
                            addSprite({ kind: 'ring', x: p.x, y: p.y, r0: p.r, r1: 1.8 * p.r, t0: now, dur: 400, color: '#8fd8ff', follow: ev.id });
                        } else {
                            addSprite({ kind: 'sheet', sheet: FX.particles, frame: FX.shieldArc, frames: 1, x: p.x, y: p.y, size: 2.6 * p.r, t0: now, dur: 300, add: true, color: '#8fd8ff', follow: ev.id });
                        }
                        break;
                    }
                    case 'scoop':
                        if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
                            addSprite({ kind: 'sheet', sheet: FX.particles, frame: FX.glow, frames: 1, x: ev.x, y: ev.y, size: 18, t0: now, dur: 300, add: true, tint: '#c9b8ff', color: '#c9b8ff' });
                        }
                        break;
                    case 'travel':
                        // the quick travel streaks: the lighter variant of the jump tunnel
                        if (ev.state === 'travel') hyper('start', { duration: 1900, light: true });
                        break;
                    case 'jumpin':
                    case 'jumpout':
                        if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
                            const c = cam.last && Number.isFinite(ev.id) ? cam.last(ev.id) : null;
                            const r = c && c.radius > 0 ? c.radius : 12;
                            addSprite({ kind: 'sheet', sheet: FX.particles, frame: FX.warp, frames: 1, x: ev.x, y: ev.y, size: 6 * r, t0: now, dur: 500, add: true, color: '#cfe8ff' });
                        }
                        break;
                    default:
                        break;
                    }
                } catch (err) {
                    if (root.console && root.console.warn) root.console.warn('StarTrader view2d-fx event failed', err);
                }
            }
        }

        // ---- sprites and sparks ---------------------------------------------------------------------------------
        function circleFallback(ctx, s, sx, sy, px, p) {
            ctx.globalAlpha = Math.max(0, (1 - p) * 0.8);
            ctx.fillStyle = s.color || '#ffb347';
            ctx.beginPath();
            ctx.arc(sx, sy, Math.max(1, px * (0.1 + 0.4 * p)), 0, Math.PI * 2);
            ctx.fill();
            if (s.frames > 1) {
                ctx.globalAlpha = Math.max(0, (1 - p) * 0.6);
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(sx, sy, Math.max(1, px * (0.04 + 0.18 * p)), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // The escape capsule leaves the wreck on the path ST.propArt.capsule gives (the 3D view uses the same helper): the
        // capsule picture at no less than CAPSULE_PX pixels, a thruster glow behind it and a ring around it.
        function drawCapsule(ctx, cam, now) {
            const P = ST.propArt;
            if (!death || !P || typeof P.capsule !== 'function') return;
            const t = (now - death.t0) / 1000;
            const c = P.capsule(death.ev, t);
            if (!c) {
                if (t > 0) death = null;
                return;
            }
            const sc = cam.toScreen(c.x, c.y);
            if (sc[0] < -40 || sc[0] > cam.W + 40 || sc[1] < -40 || sc[1] > cam.H + 40) return;
            const inf = typeof P.info === 'function' ? P.info('escape-pod') : null;
            const len = Math.max(CAPSULE_PX, (inf ? inf.length : 3.2) * cam.zoom);
            const dx = Math.cos(c.angle);
            const dy = -Math.sin(c.angle);
            const fade = Math.min(1, Math.max(0, (P.CAPSULE_SECONDS - t) / 0.3));
            ctx.save();
            ctx.globalAlpha = fade;
            ctx.globalCompositeOperation = 'lighter';
            const gx = sc[0] - dx * len * 0.55;
            const gy = sc[1] - dy * len * 0.55;
            const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, len * 0.9);
            g.addColorStop(0, 'rgba(255,230,170,0.95)');
            g.addColorStop(0.4, 'rgba(255,150,60,0.45)');
            g.addColorStop(1, 'rgba(255,110,40,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(gx, gy, len * 0.9, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            ctx.restore();
            ctx.globalAlpha = fade;
            const real = P.draw(ctx, 'escape-pod', sc[0], sc[1], { length: len, angle: Math.PI / 2 - c.angle }) === true;
            if (!real) {
                ctx.fillStyle = '#ffe9c4';
                ctx.beginPath();
                ctx.moveTo(sc[0] + dx * len * 0.5, sc[1] + dy * len * 0.5);
                ctx.lineTo(sc[0] - dx * len * 0.4 - dy * len * 0.3, sc[1] - dy * len * 0.4 + dx * len * 0.3);
                ctx.lineTo(sc[0] - dx * len * 0.4 + dy * len * 0.3, sc[1] - dy * len * 0.4 - dx * len * 0.3);
                ctx.closePath();
                ctx.fill();
            }
            ctx.globalAlpha = fade * 0.6;
            ctx.strokeStyle = '#ffe9c4';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sc[0], sc[1], len * (0.9 + 0.6 * (t % 0.5) / 0.5), 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        function draw(ctx, cam, frame) {
            const now = frame.now;
            const art = ST.art;
            for (let i = sprites.length - 1; i >= 0; i--) if (now - sprites[i].t0 >= sprites[i].dur) sprites.splice(i, 1);
            for (let i = sparks.length - 1; i >= 0; i--) if (now - sparks[i].t0 >= sparks[i].life) sparks.splice(i, 1);
            const W = cam.W;
            const H = cam.H;
            for (let i = 0; i < sprites.length; i++) {
                const s = sprites[i];
                const age = (now - s.t0) / 1000;
                const p = Math.min(1, (now - s.t0) / s.dur);
                let wx = s.x + (s.vx || 0) * age;
                let wy = s.y + (s.vy || 0) * age;
                if (s.follow) {
                    const c = cam.last ? cam.last(s.follow) : null;
                    if (c) {
                        wx = c.x;
                        wy = c.y;
                    }
                }
                const sc = cam.toScreen(wx, wy);
                const sx = sc[0];
                const sy = sc[1];
                if (s.kind === 'ring') {
                    const rpx = (s.r0 + (s.r1 - s.r0) * p) * cam.zoom;
                    if (sx + rpx < 0 || sx - rpx > W || sy + rpx < 0 || sy - rpx > H) continue;
                    ctx.globalAlpha = Math.max(0, 1 - p);
                    ctx.strokeStyle = s.color;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.arc(sx, sy, Math.max(1, rpx), 0, Math.PI * 2);
                    ctx.stroke();
                    continue;
                }
                const px = Math.max(2, s.size * cam.zoom);
                if (sx + px < 0 || sx - px > W || sy + px < 0 || sy - px > H) continue;
                if (s.kind === 'flash') {
                    // a soft burst of light, not a hard disc
                    const fg = ctx.createRadialGradient(sx, sy, 0, sx, sy, px / 2);
                    fg.addColorStop(0, s.color);
                    fg.addColorStop(0.35, s.color);
                    fg.addColorStop(1, 'rgba(255,170,90,0)');
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.globalAlpha = Math.max(0, (s.alpha || 0.5) * (1 - p));
                    ctx.fillStyle = fg;
                    ctx.beginPath();
                    ctx.arc(sx, sy, px / 2, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.globalCompositeOperation = 'source-over';
                    continue;
                }
                const idx = s.frames > 1 ? Math.min(s.frames - 1, Math.floor(p * s.frames)) : s.frame;
                ctx.globalCompositeOperation = s.add ? 'lighter' : 'source-over';
                const alpha = s.fade ? 1 - p : 1;
                let ok = false;
                if (art && typeof art.draw === 'function') {
                    ok = art.draw(ctx, s.sheet, idx, sx - px / 2, sy - px / 2, px, px,
                        { alpha, rot: (s.rot || 0) + (s.spin || 0) * age, tint: s.tint || null, fallback: 'none' }) === true;
                }
                if (!ok) {
                    ctx.globalCompositeOperation = s.add ? 'lighter' : 'source-over';
                    circleFallback(ctx, s, sx, sy, px, p);
                }
            }
            drawCapsule(ctx, cam, now);
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < sparks.length; i++) {
                const s = sparks[i];
                const age = (now - s.t0) / 1000;
                const p = (now - s.t0) / s.life;
                const sc = cam.toScreen(s.x + s.vx * age, s.y + s.vy * age);
                const px = Math.max(2, s.size * cam.zoom);
                if (sc[0] < -px || sc[0] > W + px || sc[1] < -px || sc[1] > H + px) continue;
                let ok = false;
                if (art && typeof art.draw === 'function') {
                    const FX = fxMap();
                    ok = art.draw(ctx, FX.particles, s.frame, sc[0] - px / 2, sc[1] - px / 2, px, px,
                        { alpha: 1 - p, rot: Math.atan2(-s.vy, s.vx), tint: null, fallback: 'none' }) === true;
                }
                if (!ok) {
                    ctx.globalAlpha = Math.max(0, 1 - p);
                    ctx.strokeStyle = s.color;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(sc[0], sc[1]);
                    ctx.lineTo(sc[0] - s.vx * 0.04 * cam.zoom, sc[1] + s.vy * 0.04 * cam.zoom);
                    ctx.stroke();
                }
            }
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            return sprites.length;
        }

        // ---- shots ----------------------------------------------------------------------------------------------
        function drawBolts(ctx, shots, cam, back) {
            let drawn = 0;
            colours.length = 0;
            let count = 0;
            for (let i = 0; i < shots.length && count < MAX_BOLTS; i++) {
                const s = shots[i];
                if (s.kind !== 'bolt') continue;
                count++;
                const c = s.color || '#ffd27a';
                if (colours.indexOf(c) < 0) colours.push(c);
            }
            if (!count) return 0;
            ctx.globalCompositeOperation = 'lighter';
            for (let ci = 0; ci < colours.length; ci++) {
                ctx.beginPath();
                let n = 0;
                for (let i = 0; i < shots.length && n < MAX_BOLTS; i++) {
                    const s = shots[i];
                    if (s.kind !== 'bolt') continue;
                    n++;
                    if ((s.color || '#ffd27a') !== colours[ci]) continue;
                    const sc = cam.toScreen(s.x - s.vx * back, s.y - s.vy * back);
                    if (sc[0] < -40 || sc[0] > cam.W + 40 || sc[1] < -40 || sc[1] > cam.H + 40) continue;
                    const sp = Math.hypot(s.vx, s.vy) || 1;
                    const len = Math.max(4, 0.035 * sp * cam.zoom);
                    const ux = s.vx / sp;
                    const uy = s.vy / sp;
                    ctx.moveTo(sc[0], sc[1]);
                    ctx.lineTo(sc[0] - ux * len, sc[1] + uy * len);
                    drawn++;
                }
                ctx.strokeStyle = colours[ci];
                ctx.lineCap = 'round';
                ctx.lineWidth = 5;
                ctx.globalAlpha = 0.25;
                ctx.stroke();
                ctx.lineWidth = 1.6;
                ctx.globalAlpha = 1;
                ctx.stroke();
            }
            ctx.globalCompositeOperation = 'source-over';
            return drawn;
        }

        function drawBeams(ctx, sim, cam, frame, back) {
            let drawn = 0;
            const ents = sim.ents || [];
            for (let i = 0; i < ents.length; i++) {
                const e = ents[i];
                if (!e.mounts) continue;
                for (let j = 0; j < e.mounts.length; j++) {
                    const m = e.mounts[j];
                    if (!m || !(m.beam > 0) || !Number.isFinite(m.beam)) continue;
                    const ex = e.x - (e.vx || 0) * back;
                    const ey = e.y - (e.vy || 0) * back;
                    const h = e.heading || 0;
                    const fwd = m.hp ? m.hp[0] : 0;
                    const left = m.hp ? m.hp[1] : 0;
                    const ox = ex + fwd * Math.cos(h) - left * Math.sin(h);
                    const oy = ey + fwd * Math.sin(h) + left * Math.cos(h);
                    const dir = Number.isFinite(m.beamDir) ? m.beamDir : h;
                    const a = cam.toScreen(ox, oy);
                    const b = cam.toScreen(ox + Math.cos(dir) * m.beam, oy + Math.sin(dir) * m.beam);
                    if ((a[0] < -50 && b[0] < -50) || (a[0] > cam.W + 50 && b[0] > cam.W + 50) ||
                        (a[1] < -50 && b[1] < -50) || (a[1] > cam.H + 50 && b[1] > cam.H + 50)) continue;
                    const col = weaponColor(m.item);
                    const flick = 0.9 + 0.1 * Math.sin(frame.now / 37 + e.id * 1.7);
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(a[0], a[1]);
                    ctx.lineTo(b[0], b[1]);
                    ctx.strokeStyle = col;
                    ctx.lineWidth = 9;
                    ctx.globalAlpha = 0.28 * flick;
                    ctx.stroke();
                    ctx.strokeStyle = lighten(col, 0.65);
                    ctx.lineWidth = 3;
                    ctx.globalAlpha = flick;
                    ctx.stroke();
                    drawn++;
                }
            }
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            return drawn;
        }

        function sampleTrails(sim, shots, now, quality) {
            if (quality === 'low') {
                if (trails.size) trails.clear();
                return;
            }
            const advance = sim.tick !== lastTick;
            lastTick = sim.tick;
            const live = new Set();
            for (let i = 0; i < shots.length; i++) {
                const s = shots[i];
                if (s.kind !== 'missile') continue;
                live.add(s.id);
                let t = trails.get(s.id);
                if (!t) {
                    t = { pts: [], gone: 0, color: s.color || '#ffd27a' };
                    trails.set(s.id, t);
                }
                t.gone = 0;
                if (advance || !t.pts.length) {
                    t.pts.push(s.x, s.y);
                    if (t.pts.length > TRAIL_POINTS * 2) t.pts.splice(0, 2);
                }
            }
            trails.forEach((t, id) => {
                if (live.has(id)) return;
                if (!t.gone) t.gone = now;
                else if (now - t.gone > TRAIL_KEEP_MS) trails.delete(id);
            });
        }

        function drawTrails(ctx, cam, now) {
            const FX = fxMap();
            const art = ST.art;
            trails.forEach((t) => {
                const n = t.pts.length / 2;
                if (n < 2) return;
                const fade = t.gone ? Math.max(0, 1 - (now - t.gone) / TRAIL_KEEP_MS) : 1;
                ctx.strokeStyle = t.color;
                ctx.lineCap = 'round';
                for (let band = 0; band < 3; band++) {
                    const from = Math.floor((n - 1) * band / 3);
                    const to = Math.min(n - 1, Math.floor((n - 1) * (band + 1) / 3) + 1);
                    ctx.beginPath();
                    for (let k = from; k <= to; k++) {
                        const sc = cam.toScreen(t.pts[k * 2], t.pts[k * 2 + 1]);
                        if (k === from) ctx.moveTo(sc[0], sc[1]);
                        else ctx.lineTo(sc[0], sc[1]);
                    }
                    ctx.globalAlpha = fade * (0.15 + 0.3 * band);
                    ctx.lineWidth = 1 + band * 0.7;
                    ctx.stroke();
                }
                if (art && puffBudget > 0) {
                    for (let k = 0; k < n - 1 && puffBudget > 0; k += 3) {
                        const sc = cam.toScreen(t.pts[k * 2], t.pts[k * 2 + 1]);
                        const px = Math.max(2, 6 * cam.zoom);
                        puffBudget--;
                        art.draw(ctx, FX.particles, FX.smokeA, sc[0] - px / 2, sc[1] - px / 2, px, px, { alpha: 0.3 * fade, fallback: 'none' });
                    }
                }
            });
            ctx.globalAlpha = 1;
        }

        function shots(ctx, sim, cam, frame) {
            if (!sim) return 0;
            const back = (1 - (Number.isFinite(frame.alpha) ? frame.alpha : 1)) / 60;
            const list = sim.shots || [];
            let drawn = drawBolts(ctx, list, cam, back);
            drawn += drawBeams(ctx, sim, cam, frame, back);
            puffBudget = 30;
            sampleTrails(sim, list, frame.now, cam.quality);
            if (cam.quality !== 'low') drawTrails(ctx, cam, frame.now);
            // missiles and mines share one batched fill each
            let any = false;
            ctx.beginPath();
            for (let i = 0; i < list.length; i++) {
                const s = list[i];
                if (s.kind !== 'missile') continue;
                const sc = cam.toScreen(s.x - s.vx * back, s.y - s.vy * back);
                if (sc[0] < -20 || sc[0] > cam.W + 20 || sc[1] < -20 || sc[1] > cam.H + 20) continue;
                const speed = Math.hypot(s.vx || 0, s.vy || 0);
                const dir = speed > 1 ? Math.atan2(s.vy, s.vx) : s.heading || 0;
                if (propPic(ctx, 'missile', sc[0], sc[1], s.item === 'torpedo' ? TORPEDO_SCALE : 1, Math.PI / 2 - dir, cam)) {
                    drawn++;
                    continue;
                }
                const len = Math.max(4, 8 * cam.zoom);
                const c = Math.cos(s.heading);
                const sn = Math.sin(s.heading);
                const nx = c;
                const ny = -sn;
                ctx.moveTo(sc[0] + nx * len, sc[1] + ny * len);
                ctx.lineTo(sc[0] - nx * len * 0.7 - ny * len * 0.5, sc[1] - ny * len * 0.7 + nx * len * 0.5);
                ctx.lineTo(sc[0] - nx * len * 0.7 + ny * len * 0.5, sc[1] - ny * len * 0.7 - nx * len * 0.5);
                ctx.closePath();
                any = true;
                drawn++;
            }
            if (any) {
                ctx.fillStyle = '#ffe9c4';
                ctx.fill();
            }
            any = false;
            const blink = Math.floor(frame.now / 250) % 2 === 0;
            ctx.beginPath();
            for (let i = 0; i < list.length; i++) {
                const s = list[i];
                if (s.kind !== 'mine') continue;
                const sc = cam.toScreen(s.x, s.y);
                if (sc[0] < -20 || sc[0] > cam.W + 20 || sc[1] < -20 || sc[1] > cam.H + 20) continue;
                if (propPic(ctx, 'mine', sc[0], sc[1], 1, 0, cam)) {
                    drawn++;
                    continue;
                }
                const r = Math.max(2.5, 5 * cam.zoom);
                ctx.moveTo(sc[0] + r, sc[1]);
                ctx.arc(sc[0], sc[1], r, 0, Math.PI * 2);
                any = true;
                drawn++;
            }
            if (any) {
                ctx.globalAlpha = blink ? 1 : 0.35;
                ctx.fillStyle = blink ? '#ff5b45' : '#a8453a';
                ctx.fill();
                ctx.globalAlpha = 1;
            }
            const pods = sim.pods || [];
            any = false;
            ctx.beginPath();
            const spin = frame.now / 700;
            for (let i = 0; i < pods.length; i++) {
                const p = pods[i];
                if (p.life < 10 && Math.floor(frame.now / 200) % 2 === 1) continue;
                const sc = cam.toScreen(p.x - (p.vx || 0) * back, p.y - (p.vy || 0) * back);
                if (sc[0] < -20 || sc[0] > cam.W + 20 || sc[1] < -20 || sc[1] > cam.H + 20) continue;
                if (propPic(ctx, 'pod', sc[0], sc[1], 1, (cam.reduced ? 0 : frame.now / 1000 * 0.8) + p.id, cam)) {
                    drawn++;
                    continue;
                }
                const r = Math.max(2.5, 6 * cam.zoom);
                for (let k = 0; k < 4; k++) {
                    const a = spin + p.id + k * Math.PI / 2 + Math.PI / 4;
                    const x = sc[0] + Math.cos(a) * r * 1.41;
                    const y = sc[1] + Math.sin(a) * r * 1.41;
                    if (k === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.closePath();
                any = true;
                drawn++;
            }
            if (any) {
                ctx.fillStyle = '#c9b8ff';
                ctx.strokeStyle = '#4a3a80';
                ctx.lineWidth = 1;
                ctx.fill();
                ctx.stroke();
            }
            return drawn;
        }

        // ---- hyperspace -----------------------------------------------------------------------------------------
        function hyper(mode, hopts) {
            if (mode === 'start') {
                const h = hopts || {};
                const pal = h.palette || {};
                hyperRec = {
                    palette: [pal.a || '#6fb6ff', pal.b || '#ffb347', pal.c || '#ff7a4a', '#ffffff'],
                    sky: pal.sky || '#05060d', dur: Math.max(200, Number(h.duration) || 3000), t0: null,
                    streaks: null, grad: null, gradKey: '', light: !!h.light
                };
            } else {
                hyperRec = null;
            }
        }

        function makeStreaks(n) {
            const out = [];
            for (let i = 0; i < n; i++) {
                out.push({ a: rand(0, Math.PI * 2), r0: rand(0.02, 0.4), speed: rand(0.6, 1.7), len: rand(0.2, 0.9), col: i % 4 });
            }
            return out;
        }

        function drawHyper(ctx, cam, frame) {
            const h = hyperRec;
            if (!h) return false;
            if (h.t0 === null) h.t0 = frame.now;
            const p = (frame.now - h.t0) / h.dur;
            if (p >= 1) {
                hyperRec = null;
                return false;
            }
            const W = cam.W;
            const H = cam.H;
            const cx = W / 2;
            const cy = H / 2;
            const maxR = Math.hypot(W, H) / 2;
            const red = !!cam.reduced;
            const key = W + 'x' + H;
            if (h.gradKey !== key) {
                const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
                g.addColorStop(0, h.palette[1]);
                g.addColorStop(0.35, h.palette[0]);
                g.addColorStop(1, h.sky);
                h.grad = g;
                h.gradKey = key;
            }
            if (red) {
                // reduced motion: a soft colour wash that comes and goes, the ship and the sky stay readable through it
                ctx.globalAlpha = 0.7 * (p < 0.5 ? p * 2 : (1 - p) * 2) * (h.light ? 0.4 : 1);
                ctx.fillStyle = h.grad;
                ctx.fillRect(0, 0, W, H);
                const flash = p > 0.85 ? 0.25 * (1 - (p - 0.85) / 0.15) : 0;
                if (flash > 0) {
                    ctx.globalAlpha = flash;
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, W, H);
                }
                ctx.globalAlpha = 1;
                return true;
            }
            if (!h.streaks) h.streaks = makeStreaks(cam.quality === 'low' ? 120 : 240);
            const back = p < 0.25 ? p / 0.25 : 1;
            const tail = p > 0.85 ? 1 - (p - 0.85) / 0.15 : 1;
            const lt = h.light ? 0.45 : 1;
            ctx.globalAlpha = Math.min(1, back * back) * tail * lt;
            ctx.fillStyle = h.grad;
            ctx.fillRect(0, 0, W, H);
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';
            for (let c = 0; c < 4; c++) {
                ctx.beginPath();
                for (let i = 0; i < h.streaks.length; i++) {
                    const s = h.streaks[i];
                    if (s.col !== c) continue;
                    let head;
                    let len;
                    if (p < 0.25) {
                        const u = p / 0.25;
                        head = (s.r0 + Math.pow(u, 1.6) * s.speed * 0.9) * maxR;
                        len = s.len * u * 0.35 * maxR;
                    } else {
                        const v = (p - 0.25) / 0.6;
                        head = (((s.r0 + s.speed * Math.max(0, v) * 2.4) % 1.1)) * maxR;
                        len = (0.12 + s.len * 0.4) * maxR;
                    }
                    const tailR = Math.max(0, head - len);
                    const ca = Math.cos(s.a);
                    const sa = Math.sin(s.a);
                    ctx.moveTo(cx + ca * tailR, cy + sa * tailR);
                    ctx.lineTo(cx + ca * head, cy + sa * head);
                }
                ctx.strokeStyle = h.palette[c];
                ctx.lineWidth = c === 3 ? 1.2 : 2.2;
                ctx.globalAlpha = (c === 3 ? 0.6 : 0.85) * tail * Math.min(1, 0.3 + back) * (h.light ? 0.8 : 1);
                ctx.stroke();
            }
            ctx.globalCompositeOperation = 'source-over';
            if (p > 0.85) {
                ctx.globalAlpha = (1 - (p - 0.85) / 0.15) * (h.light ? 0.3 : 1);
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, W, H);
            }
            ctx.globalAlpha = 1;
            return true;
        }

        function counts() {
            return { sprites: sprites.length, sparks: sparks.length, trails: trails.size };
        }

        function clear() {
            death = null;
            sprites.length = 0;
            sparks.length = 0;
            trails.clear();
            hyperRec = null;
            lastTick = -1;
        }

        return { events, shots, draw, hyper, drawHyper, counts, clear };
    }

    ST.view2dFx = { create };
})(typeof window !== 'undefined' ? window : globalThis);
