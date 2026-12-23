/* StarTrader view2d: the tactical top-down canvas view of the running Sim (camera, layers, picking, hyperspace, governor). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // Zoom ladder in pixels per world unit, a factor of 1.41 per step through 1: 0.0156 shows the whole inner system (about
    // 80 000 units across at 1280 px), 8 is a dogfight close-up (a 9-unit hull fills 144 px).
    const Z = [0.015625, 0.022097, 0.03125, 0.044194, 0.0625, 0.088388, 0.125, 0.176777, 0.25, 0.353553, 0.5, 0.707107, 1, 1.414214, 2, 2.828427, 4, 5.656854, 8];
    const Z_DEFAULT = 15;
    // The default zoom shows the player's own ship about SHIP_PX pixels long (at 800 px of the shorter screen side): a small
    // hull a little shorter, a big one a little longer (SHIP_REF is the hull length in world units that gets exactly SHIP_PX),
    // and never more than SHIP_MAX_FRAC of the shorter screen side, so a capital ship still fits.
    const SHIP_PX = 90;
    const SHIP_REF = 22;
    const SHIP_MAX_FRAC = 0.3;
    const CAPS = { low: 1, medium: 1.5, high: 2, ultra: 2, auto: 2 };
    const CACHE_MS = 5000;
    // Combat zoom: with the zoom left to the game, the view eases out until the lock and the nearest attacker sit within COMBAT_ROOM of
    // the shorter screen side (weapons reach 380 to 900 units, a hunter keeps 1450), never below COMBAT_FLOOR pixels per unit.
    const COMBAT_REACH = 1600;
    const COMBAT_FLOOR = 0.18;
    const COMBAT_ROOM = 0.32;
    const COMBAT_LEAD = 0.08;      // the camera leads the ship less in a fight (the normal lead is 0.25)
    const COMBAT_HOLD = 2.0;       // seconds the zoom stays out after the last attacker is gone
    const COMBAT_BACK = 1.25;      // hysteresis: the view only zooms back in when the room is 25 percent larger
    const DIG_REACH = 900;         // a locked rock this near, or any rock at DIG_NEAR, opens the view the same way
    const DIG_NEAR = 420;
    const DIG_FLOOR = 0.5;
    const WHALE_NEAR = 640;
    const PORT_BIG = 200;          // from this radius on a port is a planet: a good part of its disc is enough

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function nowMs() {
        const p = root.performance;
        return p && typeof p.now === 'function' ? p.now() : 0;
    }

    function hullOf(id) {
        return ST.hulls && typeof ST.hulls.get === 'function' ? ST.hulls.get(id) : null;
    }

    function findEnt(sim, id) {
        const ents = sim.ents;
        for (let i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i];
        return null;
    }

    // Interpolated position: cur - v * (1/60) * (1 - alpha), the same rule as the 3D view.
    function drawnPos(e, alpha) {
        const b = (1 - alpha) / 60;
        return [e.x - (e.vx || 0) * b, e.y - (e.vy || 0) * b];
    }

    function create(opts) {
        const o = opts || {};
        const host = o.host;
        // The number format of the game (the one the HUD reads distances with): the caller's own, else one made for the language of the window.
        const distFmt = () => {
            if (o.fmt && typeof o.fmt.num === 'function') return o.fmt;
            try {
                const holder = host && typeof host.closest === 'function' ? host.closest('[lang]') : null;
                const lang = (holder && holder.getAttribute('lang')) || 'en';
                return ST.kit && ST.kit.format && ST.kit.format.create ? ST.kit.format.create(lang, (k) => k) : null;
            } catch (e) { return null; }
        };
        const ac = new AbortController();
        const kitEl = ST.kit && typeof ST.kit.el === 'function' ? ST.kit.el : null;
        const canvas = kitEl ? kitEl('canvas', { className: 'stt-view-canvas stt-view2d' }) : root.document.createElement('canvas');
        if (!kitEl) canvas.className = 'stt-view-canvas stt-view2d';
        if (typeof o.t === 'function') {
            canvas.setAttribute('role', 'img');
            canvas.setAttribute('aria-label', o.t('startrader.view.canvas'));
        }
        const ctx = canvas.getContext('2d');
        const fx = ST.view2dFx && ST.view2dFx.create ? ST.view2dFx.create({ reduced: isReduced }) : null;
        const last = new Map();
        const failed = {};
        const ptr = { x: 0, y: 0, t: -1e9 };
        const R = { sim: null, now: 0, alpha: 1, port: null };
        const shown = { shots: 0, fx: 0 };

        let W = 1;
        let H = 1;
        let devDpr = Number(root.devicePixelRatio) || 1;
        let gov = 2;
        let dpr = 1;
        let quality = 'auto';
        let optReduced = false;
        // the ladder of this view: Z with the entry nearest to the hull's default zoom replaced by that exact zoom
        let zl = Z.slice();
        let zi = Z_DEFAULT;
        let lz = Math.log(Z[Z_DEFAULT]);
        let camX = 0;
        let camY = 0;
        let snap = true;
        let lastSim = null;
        let zoomSim = null;
        let zoomTouched = false;
        let cz = 0;                 // the combat zoom (pixels per unit), 0 while none
        let czHold = 0;
        let digging = false;        // the wide view is for a rock, not for a fight
        let returning = false;      // easing back from a fight: slower than the zoom out
        // what the captain flies to stays in the picture (ST.propArt.follower): how much of that framing is in force, and its offset from the ship
        const follow = ST.propArt && typeof ST.propArt.follower === 'function' ? ST.propArt.follower() : null;
        let held = 0;
        let cutAge = 0;             // seconds since the picture jumped to a new place: the camera rests for a beat before it moves
        let offX = 0;
        let offY = 0;
        let lastAlpha = 1;
        let ema = 0;
        let slow = 0;
        let fast = 0;
        let hyperRec = null;
        let disposed = false;

        function isReduced() {
            try {
                return optReduced || !!(o.reduced && o.reduced());
            } catch (e) {
                return optReduced;
            }
        }

        function setting(name) {
            try {
                const s = o.settings && o.settings();
                return s ? s[name] : undefined;
            } catch (e) {
                return undefined;
            }
        }

        function q() {
            return quality === 'auto' ? 'high' : quality;
        }

        function warnOnce(name, e) {
            if (failed[name]) return;
            failed[name] = true;
            if (root.console && root.console.warn) root.console.warn('StarTrader view2d: ' + name + ' failed', e);
        }

        function layer(name, fn) {
            try {
                fn();
            } catch (e) {
                warnOnce(name, e);
            }
        }

        // ---- canvas size and quality ----------------------------------------------------------------------------
        function applySize() {
            const d = Math.max(0.5, Math.min(devDpr, CAPS[quality] || 2, gov));
            const bw = Math.max(1, Math.round(W * d));
            const bh = Math.max(1, Math.round(H * d));
            dpr = d;
            if (canvas.width !== bw) canvas.width = bw;
            if (canvas.height !== bh) canvas.height = bh;
            canvas.style.width = W + 'px';
            canvas.style.height = H + 'px';
        }

        function resize(w, h, d) {
            W = Math.max(1, Number(w) || 1);
            H = Math.max(1, Number(h) || 1);
            if (Number.isFinite(d) && d > 0) devDpr = d;
            applySize();
            // an untouched zoom keeps the ship the same size on another screen size
            if (!zoomTouched && lastSim) zi = defaultZoomIndex(lastSim);
        }

        function setQuality(v) {
            quality = CAPS[v] ? v : 'auto';
            gov = CAPS[quality];
            applySize();
        }

        // ---- camera -----------------------------------------------------------------------------------------------
        const cam = {
            x: 0, y: 0, zoom: Z[Z_DEFAULT], W: 1, H: 1, dpr: 1, quality: 'high', reduced: false, now: 0,
            toScreen(x, y) {
                return [W / 2 + (x - camX) * cam.zoom, H / 2 - (y - camY) * cam.zoom];
            },
            last(id) {
                return last.get(id) || null;
            }
        };
        // The scene and ship layers live in their own files; without them the view still shows the bare ground.
        const noop = () => {};
        const scene = ST.view2dScene ? ST.view2dScene.create({ ctx, cam, R, signal: ac.signal }) : {
            build: () => false, ground: noop, star: noop, orbits: noop, bodies: noop, jumpRings: noop, stats: () => ({ bodies: 0, spheres: 0 }), reset: noop
        };
        const ships = ST.view2dShips ? ST.view2dShips.create({ ctx, cam, R, ptr, t: o.t, fmt: distFmt(), setting, settings: o.settings }) : {
            ships: noop, brackets: noop, noteHits: noop, radiusOf: () => 20, stats: () => ({ ships: 0, sprites: 0 }), reset: noop
        };
        // rocks, the whale and lairs: the picture is complete without them
        const wonders = ST.view2dWonders && ST.view2dWonders.create ? ST.view2dWonders.create({ ctx, cam, R }) : null;

        function screenToWorld(px, py) {
            return { x: camX + (px - W / 2) / cam.zoom, y: camY - (py - H / 2) / cam.zoom };
        }

        function worldToScreen(x, y) {
            const s = cam.toScreen(x, y);
            return { x: s[0], y: s[1] };
        }

        function project(x, y) {
            const s = cam.toScreen(x, y);
            const dx = s[0] - W / 2;
            const dy = s[1] - H / 2;
            const l = Math.hypot(dx, dy) || 1;
            return {
                x: s[0], y: s[1], visible: true, onScreen: s[0] >= 0 && s[0] <= W && s[1] >= 0 && s[1] <= H,
                dirX: dx / l, dirY: dy / l, scale: cam.zoom
            };
        }

        // The combat zoom: eases the view out, never below COMBAT_FLOOR, until the locked target and the nearest attacker fit.
        function combatZoom(sim, p, base, dt) {
            let d = 0;
            const tg = sim.target ? findEnt(sim, sim.target) : null;
            if (tg && !tg.cloaked) {
                const td = Math.hypot(tg.x - p.x, tg.y - p.y);
                if (td <= COMBAT_REACH) d = td;
            }
            const M = ST.viewMarks;
            const en = M && !sim.end ? M.engaged(sim, COMBAT_REACH) : [];
            if (en.length) d = Math.max(d, en[0].d);
            const rock = d > 0 || sim.end ? 0 : rockGap(sim, p) || whaleGap(sim, p);
            if (d > 0 || rock > 0) {
                digging = !(d > 0);
                const want = clamp(COMBAT_ROOM * Math.min(W, H) / (d || rock), Math.min(base, digging ? DIG_FLOOR : COMBAT_FLOOR), base);
                if (!(cz > 0) || want < cz) cz = want;
                else if (want > cz * COMBAT_BACK) cz = Math.min(base, want / 1.1);
                czHold = COMBAT_HOLD;
                returning = false;
            } else if (cz > 0) {
                czHold -= dt;
                if (czHold <= 0) {
                    cz = 0;
                    returning = true;
                }
            }
            return cz > 0 ? Math.min(base, cz) : base;
        }

        // How far away the locked rock is, or else the nearest one the captain works on; 0 without one.
        function rockGap(sim, p) {
            const rocks = sim.field && sim.field.rocks;
            let best = 0;
            for (let i = 0; rocks && i < rocks.length; i++) {
                const d = Math.hypot(rocks[i].x - p.x, rocks[i].y - p.y);
                if (rocks[i].id === sim.rockTarget && d <= DIG_REACH) return Math.max(d, 60);
                if (d <= DIG_NEAR && (!best || d < best)) best = Math.max(d, 60);
            }
            return best;
        }

        // The whale passes near by: the view opens until it fits, 0 without one.
        function whaleGap(sim, p) {
            const w = ST.propArt && typeof ST.propArt.whale === 'function' ? ST.propArt.whale(sim, R.world) : null;
            const d = w ? Math.hypot(w.x - p.x, w.y - p.y) : Infinity;
            return d <= WHALE_NEAR ? Math.max(d, 150) + 30 : 0;
        }

        // The picture that holds both the ship and what it flies to (f, from ST.propArt.follower), inside the part the HUD leaves free:
        // the zoom, never closer than base, and the way from the ship to the middle of the picture. With a zoom of the player's own only the middle moves.
        function framing(f, pos, base) {
            const hud = ST.viewMarks ? ST.viewMarks.hudZoom(o.settings && o.settings()) : 1;
            const y0 = R.port ? clamp(0.21 * H, 104, 180) + 44 * hud : Math.min(74 * hud, H * 0.2);       // the landing prompt hangs in the middle
            const y1 = H - Math.min(108 * hud, H * 0.3);
            const fw = W - 100;
            const fh = y1 - y0;
            const dx = f.x - pos[0];
            const dy = f.y - pos[1];
            const d = Math.hypot(dx, dy) || 1;
            const place = f.kind === 'field' || f.kind === 'lair';
            const big = !place && f.r > PORT_BIG;
            const reach = place ? d : big ? Math.max(0, d - 0.35 * f.r) : d + 0.7 * f.r;
            const qx = dx / d * reach;
            const qy = dy / d * reach;
            const room = 64;        // the ship itself needs some air around it
            let z = base;
            if (!zoomTouched) {
                z = Math.min(z, Math.max(80, fw - room) / Math.max(1, Math.abs(qx)), Math.max(80, fh - room) / Math.max(1, Math.abs(qy)));
                if (!place) z = Math.min(z, (big ? 0.8 : 0.42) * Math.min(fw, fh) / f.r);
            }
            const lim = (v, half) => clamp(v / 2 * z, -half, half) / z;
            return { zoom: z, x: lim(qx, fw / 2 - room / 2), y: lim(qy, fh / 2 - room / 2) + ((y0 + y1) / 2 - H / 2) / z };
        }

        function updateCamera(sim, dt, alpha, world) {
            const reduced = isReduced();
            const p = findEnt(sim, sim.playerId);
            R.world = world;
            let target = zl[zi];
            if (sim.cruise) target = Math.min(target, 0.25);
            else if (!zoomTouched && p) {
                target = combatZoom(sim, p, target, dt);
                if (sim.janus && sim.janus.active) target = Math.min(target, Math.min(W, H) / 850);
            }
            if (sim.cruise || zoomTouched || !p || sim.end) {
                if (cz > 0 && !zoomTouched) returning = true;   // the slow return is for the game's own zoom, never for the player's keys
                cz = 0;
            }
            const f = follow && p ? follow(sim, world, R.now / 1000) : null;
            R.port = follow ? follow.port : null;
            cutAge = snap ? 0 : cutAge + dt;
            const frame = f && cutAge > 0.25 && !(cz > 0) ? framing(f, drawnPos(p, alpha), target) : null;
            if (frame) {
                target = frame.zoom;
                const k = reduced || snap || held < 0.02 ? 1 : 1 - Math.exp(-dt / 0.3);
                offX += (frame.x - offX) * k;
                offY += (frame.y - offY) * k;
            } else if (held > 0.5 && !zoomTouched && !(cz > 0)) returning = true;
            held = reduced || snap ? (frame ? 1 : 0) : held + ((frame ? 1 : 0) - held) * (1 - Math.exp(-dt / 0.35));
            const lt = Math.log(target);
            lz = reduced || snap ? lt : lz + (lt - lz) * (1 - Math.exp(-dt / (returning ? 0.6 : frame ? 0.4 : 0.18)));
            if (returning && Math.abs(lz - lt) < 1e-3) returning = false;
            cam.zoom = Math.abs(lz - lt) < 1e-6 ? target : Math.exp(lz);
            if (!p) return;
            const pos = drawnPos(p, alpha);
            let tx = pos[0];
            let ty = pos[1];
            if (!reduced) {
                const reach = (cz > 0 ? COMBAT_LEAD : 0.25) * Math.min(W, H) / cam.zoom;
                let lx = (p.vx || 0) * 0.35;
                let ly = (p.vy || 0) * 0.35;
                const l = Math.hypot(lx, ly);
                if (l > reach) {
                    lx *= reach / l;
                    ly *= reach / l;
                }
                tx += lx;
                ty += ly;
            }
            if (held > 0.001) {
                tx += (pos[0] + offX - tx) * held;
                ty += (pos[1] + offY - ty) * held;
            }
            if (reduced || snap) {
                camX = tx;
                camY = ty;
                snap = false;
            } else {
                const k = 1 - Math.exp(-dt / 0.12);
                camX += (tx - camX) * k;
                camY += (ty - camY) * k;
            }
        }

        // The ladder step at which the player's hull is about SHIP_PX pixels long on this screen.
        function defaultZoomIndex(sim) {
            const p = sim ? findEnt(sim, sim.playerId) : null;
            const h = p ? hullOf(p.hull) : null;
            const len = h && h.radius > 0 ? 2 * h.radius : 0;
            const fixed = Number(o.zoom);
            if (!(len > 0) && !(fixed > 0)) return Z_DEFAULT;
            const side = Math.min(W, H);
            let px = SHIP_PX * clamp(Math.pow(len / SHIP_REF, 0.26), 0.85, 1.35) * clamp(side / 800, 0.6, 1.5);
            px = Math.min(px, SHIP_MAX_FRAC * side);
            const want = fixed > 0 ? fixed : px / len;
            let best = Z_DEFAULT;
            let bestD = 1e9;
            for (let i = 0; i < Z.length; i++) {
                const d = Math.abs(Math.log(Z[i] / want));
                if (d < bestD) {
                    bestD = d;
                    best = i;
                }
            }
            zl = Z.slice();
            zl[best] = want;
            return best;
        }

        function camera(cmd) {
            if (cmd === 'reset') {
                zoomTouched = false;
                zi = defaultZoomIndex(lastSim);
            } else if (cmd === 'zoom_in' || cmd === 'zoom_out' || (typeof cmd === 'number' && cmd >= 0 && cmd < zl.length)) {
                zoomTouched = true;
                if (cmd === 'zoom_in') zi = Math.min(zl.length - 1, zi + 1);
                else if (cmd === 'zoom_out') zi = Math.max(0, zi - 1);
                else zi = Math.floor(cmd);
            }
            return Promise.resolve();
        }

        // ---- system ---------------------------------------------------------------------------------------------
        function enter(world, sim) {
            if (!scene.build(world, sim)) return;
            snap = true;
            last.clear();
            ships.reset();
            if (fx) fx.clear();
            if (wonders) wonders.reset();
        }

        function setSystem(spec) {
            try {
                if (spec && spec.sim && spec.world) enter(spec.world, spec.sim);
            } catch (e) {
                warnOnce('setSystem', e);
            }
            return Promise.resolve();
        }

        function refreshCache(sim, now) {
            for (let i = 0; i < sim.ents.length; i++) {
                const e = sim.ents[i];
                const h = hullOf(e.hull);
                let rec = last.get(e.id);
                if (!rec) {
                    rec = {};
                    last.set(e.id, rec);
                }
                rec.hull = e.hull;
                rec.name = e.name || '';
                rec.radius = h && h.radius ? h.radius : 0;
                rec.x = e.x;
                rec.y = e.y;
                rec.seen = now;
            }
            last.forEach((rec, id) => { if (now - rec.seen > CACHE_MS) last.delete(id); });
        }

        // ---- budget governor ------------------------------------------------------------------------------------
        function govern(ms) {
            ema = ema === 0 ? ms : ema + (ms - ema) * 0.1;
            if (quality !== 'auto') return;
            if (ema > 4) {
                slow++;
                fast = 0;
            } else if (ema < 2.5) {
                fast++;
                slow = 0;
            } else {
                slow = 0;
                fast = 0;
            }
            if (slow >= 120 && gov > 1) {
                gov = Math.max(1, gov - 0.25);
                slow = 0;
                applySize();
            } else if (fast >= 600 && gov < CAPS.auto) {
                gov = Math.min(CAPS.auto, gov + 0.25);
                fast = 0;
                applySize();
            }
        }

        // ---- frame ----------------------------------------------------------------------------------------------
        function render(frame) {
            if (disposed || !frame) return;
            const t0 = nowMs();
            try {
                const sim = frame.sim || null;
                const now = Number.isFinite(frame.now) ? frame.now : t0;
                const dt = clamp(Number(frame.dt) || 0, 0, 0.25);
                const alpha = Number.isFinite(frame.alpha) ? clamp(frame.alpha, 0, 1) : 1;
                R.sim = sim;
                R.now = now;
                R.alpha = alpha;
                if (sim && frame.world) {
                    layer('system', () => enter(frame.world, sim));
                    if (sim !== zoomSim) {
                        // a new flight (launch, jump, another ship): the default zoom of the player's hull, no easing, unless
                        // the player chose a zoom of their own (the reset key hands the choice back)
                        zoomSim = sim;
                        cz = 0;
                        czHold = 0;
                        held = 0;
                        returning = false;
                        if (!zoomTouched) zi = defaultZoomIndex(sim);
                        snap = true;
                    }
                    refreshCache(sim, now);
                    updateCamera(sim, dt, alpha, frame.world);
                    lastSim = sim;
                    lastAlpha = alpha;
                }
                cam.x = camX;
                cam.y = camY;
                cam.W = W;
                cam.H = H;
                cam.dpr = dpr;
                cam.quality = q();
                cam.reduced = isReduced();
                cam.now = now;
                const events = frame.events || [];
                if (sim) {
                    layer('events', () => {
                        ships.noteHits(events, sim, now);
                        const more = wonders ? wonders.events(events) : [];
                        if (fx) fx.events(more.length ? events.concat(more) : events, sim, cam);
                    });
                }
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.globalAlpha = 1;
                ctx.globalCompositeOperation = 'source-over';
                ctx.setLineDash([]);
                layer('ground', scene.ground);
                shown.shots = 0;
                shown.fx = 0;
                if (sim) {
                    layer('star', scene.star);
                    layer('orbits', scene.orbits);
                    layer('bodies', scene.bodies);
                    layer('jumpRings', scene.jumpRings);
                    if (sim.janus && ST.propArt && ST.propArt.guidance) layer('relay', () => ST.propArt.guidance(ctx, cam, sim));
                    if (wonders) layer('wonders', () => wonders.under(frame.world));
                    if (fx) layer('shots', () => { shown.shots = fx.shots(ctx, sim, cam, frame); });
                    layer('ships', ships.ships);
                    if (fx) layer('fx', () => { shown.fx = fx.draw(ctx, cam, frame); });
                    if (wonders) layer('wondersOver', wonders.over);
                    layer('brackets', ships.brackets);
                    if (sim.janus && sim.janus.active && ST.propArt && ST.propArt.bearing) {
                        const gate = sim.janus.gates[sim.janus.next];
                        ST.propArt.bearing(ctx, sim, W, H, ...cam.toScreen(gate.x, gate.y), false);
                    }
                }
                if (fx) layer('hyper', () => { fx.drawHyper(ctx, cam, frame); });
                ctx.globalAlpha = 1;
            } catch (e) {
                warnOnce('render', e);
            }
            govern(nowMs() - t0);
        }

        // ---- picking and projection -----------------------------------------------------------------------------
        function pick(px, py) {
            const sim = lastSim;
            if (!sim) return null;
            let best = null;
            let bestD = 1e18;
            for (let i = 0; i < sim.ents.length; i++) {
                const e = sim.ents[i];
                if (e.cloaked || e.id === sim.playerId) continue;      // the player's own ship is never in the way
                const r = ships.radiusOf(e);
                const p = drawnPos(e, lastAlpha);
                const s = cam.toScreen(p[0], p[1]);
                const d = Math.hypot(s[0] - px, s[1] - py);
                if (d <= Math.max(12, r * cam.zoom) && d < bestD) {
                    bestD = d;
                    best = { kind: 'ent', id: e.id };
                }
            }
            if (best) return best;
            const pods = sim.pods || [];
            for (let i = 0; i < pods.length; i++) {
                const s = cam.toScreen(pods[i].x, pods[i].y);
                const d = Math.hypot(s[0] - px, s[1] - py);
                if (d <= Math.max(10, 6 * cam.zoom) && d < bestD) {
                    bestD = d;
                    best = { kind: 'pod', id: pods[i].id };
                }
            }
            if (best) return best;
            for (let i = 0; i < sim.bodies.length; i++) {
                const b = sim.bodies[i];
                if (b.kind === 'star') continue;
                const s = cam.toScreen(b.x, b.y);
                const d = Math.hypot(s[0] - px, s[1] - py);
                if (d <= Math.max(6, (b.r || 0) * cam.zoom) && d < bestD) {
                    bestD = d;
                    best = { kind: 'body', id: b.id };
                }
            }
            return best;
        }

        function projectEnt(id) {
            if (!lastSim) return null;
            const e = findEnt(lastSim, id);
            if (!e) return null;
            const p = drawnPos(e, lastAlpha);
            return project(p[0], p[1]);
        }

        // ---- hyperspace -------------------------------------------------------------------------------------------
        function endHyper(rec) {
            if (!rec || rec.done) return;
            rec.done = true;
            if (rec.t1) root.clearTimeout(rec.t1);
            if (rec.t2) root.clearTimeout(rec.t2);
            if (hyperRec === rec) hyperRec = null;
            if (fx) fx.hyper('stop');
            if (typeof o.t === 'function') canvas.setAttribute('aria-label', o.t('startrader.view.canvas'));
            rec.resolve();
        }

        function hyper(h) {
            const spec = h || {};
            if (hyperRec) endHyper(hyperRec);
            const secs = Number.isFinite(spec.duration) && spec.duration > 0 ? spec.duration : 3;
            return new Promise((resolve) => {
                if (disposed) {
                    resolve();
                    return;
                }
                const rec = { resolve, done: false, t1: 0, t2: 0 };
                hyperRec = rec;
                if (fx) fx.hyper('start', { palette: spec.palette, duration: secs * 1000 });
                if (typeof o.t === 'function') canvas.setAttribute('aria-label', o.t('startrader.view.hyper'));
                let midDone = null;
                let timeUp = false;
                const finish = () => {
                    if (timeUp && midDone) midDone.then(() => endHyper(rec));
                };
                rec.t1 = root.setTimeout(() => {
                    let r;
                    try {
                        r = typeof spec.mid === 'function' ? spec.mid() : null;
                    } catch (e) {
                        warnOnce('hyperMid', e);
                    }
                    midDone = Promise.resolve(r).catch((e) => { warnOnce('hyperMid', e); });
                    finish();
                }, secs * 500);
                rec.t2 = root.setTimeout(() => {
                    timeUp = true;
                    if (!midDone) midDone = Promise.resolve();
                    finish();
                }, secs * 1000);
            });
        }

        function stats() {
            const a = scene.stats();
            const b = ships.stats();
            return {
                kind: '2d', ms: ema, dpr, zoom: cam.zoom, combat: cz > 0 && !digging, drawn: { ships: b.ships, shots: shown.shots, bodies: a.bodies, fx: shown.fx },
                spheres: a.spheres, sprites: b.sprites, skyPending: !!a.skyPending, wonders: wonders ? Object.assign({}, wonders.stats()) : null
            };
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            ac.abort();
            if (hyperRec) endHyper(hyperRec);
            if (fx) fx.clear();
            if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
            last.clear();
            ships.reset();
            scene.reset();
            if (wonders) wonders.reset();
            lastSim = null;
            zoomSim = null;
        }

        // ---- setup ------------------------------------------------------------------------------------------------
        zi = defaultZoomIndex(null);
        lz = Math.log(zl[zi]);
        cam.zoom = zl[zi];
        const initial = setting('quality');
        if (CAPS[initial]) quality = initial;
        gov = CAPS[quality];
        if (host && typeof host.appendChild === 'function') host.appendChild(canvas);
        if (typeof canvas.addEventListener === 'function') {
            canvas.addEventListener('pointermove', (ev) => {
                const r = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
                ptr.x = ev.clientX - r.left;
                ptr.y = ev.clientY - r.top;
                ptr.t = nowMs();
            }, { signal: ac.signal });
        }
        if (o.signal) {
            if (o.signal.aborted) dispose();
            else o.signal.addEventListener('abort', dispose, { once: true, signal: ac.signal });
        }
        applySize();

        return {
            kind: '2d', canvas, setSystem, render, resize, setQuality,
            setOptions(opt) {
                if (opt && typeof opt.reducedMotion === 'boolean') optReduced = opt.reducedMotion;
            },
            hyper, camera, pick, project, projectEnt, screenToWorld, stats, dispose, worldToScreen
        };
    }

    ST.view2d = { create };
})(typeof window !== 'undefined' ? window : globalThis);
