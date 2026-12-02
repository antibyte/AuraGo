/* StarTrader view2d-ships: ships with engine glows, hit flashes and the target, navigation and aim brackets of the tactical view. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const STANCE_FALLBACK = { hostile: '#ff5b45', neutral: '#ffcf6e', friendly: '#64e0a0' };
    const DAMAGE_FALLBACK = { smoke: 0.5, heavy: 0.25 };
    const SMOKE_TINT = '#3a3531';          // hull smoke is charcoal soot, as in the 3D view (the atlas puff is pale grey)
    const GLOW_BUDGET = 60;
    const SMOKE_BUDGET = 24;
    const FLASH_MS = 120;
    const AIM_SHOW_MS = 3000;
    const NPC_MIN_PX = 14;          // other ships are drawn at least this long once the zoom is 0.15 or more
    const NPC_MIN_ZOOM = 0.15;
    const PLAYER_MIN_PX = 22;       // the player's ship stays a recognisable ship when the view is zoomed far out

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function mkCanvas(w, h) {
        const c = root.document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    }

    // The marker colour of a stance: one table for both views (ST.shipArt.stanceColor).
    function stanceColor(stance) {
        const A = ST.shipArt;
        if (A && typeof A.stanceColor === 'function') return A.stanceColor(stance);
        return STANCE_FALLBACK[stance] || STANCE_FALLBACK.neutral;
    }

    function hullOf(id) {
        return ST.hulls && typeof ST.hulls.get === 'function' ? ST.hulls.get(id) : null;
    }

    function findEnt(sim, id) {
        const ents = sim.ents;
        for (let i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i];
        return null;
    }

    function drawnPos(e, alpha) {
        const b = (1 - alpha) / 60;
        return [e.x - (e.vx || 0) * b, e.y - (e.vy || 0) * b];
    }

    // ---- ST.viewMarks: target brackets, hostile ticks and edge arrows, shared by the 2D view and the 3D marker overlay -----------
    // The caller supplies the projection (o.proj(x, y) -> { x, y, on }), so the same marks serve both views.
    const ENGAGE_R = 2500;          // an unlocked hostile counts as engaged inside this range (as sim.js massLocked/alertTarget)
    const THREAT_MAX = 4;           // threat arrows at the screen edge
    const TICK_MAX = 12;

    function hudZoom(settings) {
        const F = ST.flowLogic;
        const z = F && typeof F.textZoom === 'function' ? Number(F.textZoom(settings || {})) : 1;
        return z > 0 ? z : 1;
    }

    // Every ship that shoots at the player or is hostile and near: [{ e, d }], nearest first.
    function engaged(sim, maxD) {
        const out = [];
        const ents = sim && sim.ents;
        if (!ents) return out;
        const lim = maxD > 0 ? maxD : 6000;
        let p = null;
        for (let i = 0; i < ents.length; i++) if (ents[i].id === sim.playerId) { p = ents[i]; break; }
        if (!p) return out;
        for (let i = 0; i < ents.length; i++) {
            const e = ents[i];
            if (e === p || !(e.hp > 0) || e.disabled > 0 || e.cloaked || (e.flags && e.flags.derelict)) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d > lim) continue;
            const ai = e.ai;
            const attacking = !!ai && ai.target === sim.playerId && (ai.state === 'attack' || ai.state === 'pursue');
            if (attacking || (e.stance === 'hostile' && d <= ENGAGE_R)) out.push({ e, d });
        }
        out.sort((a, b) => a.d - b.d);
        return out;
    }

    // The distance as the HUD reads it: thousands separator and decimals of the language, "u" or "ku".
    function distText(d, t, fmt) {
        const nf = fmt && typeof fmt.num === 'function' ? fmt.num : null;
        const big = d >= 10000;
        const v = big ? d / 1000 : Math.round(d);
        const shown = nf ? nf(v, big ? 1 : 0) : (big ? v.toFixed(1) : String(v));
        return shown + (typeof t === 'function' ? ' ' + t(big ? 'startrader.view.unit_ku' : 'startrader.view.unit_u') : '');
    }

    // Where the edge marker of something off the screen sits: on the border, clear of the HUD corners (scaled by hud).
    function edgeAt(W, H, sx, sy, hud, avoid) {
        const k = hud > 0 ? hud : 1;
        const dx = sx - W / 2;
        const dy = sy - H / 2;
        const t = Math.min((W / 2 - 24) / (Math.abs(dx) || 1e-6), (H / 2 - 24) / (Math.abs(dy) || 1e-6));
        let px = W / 2 + dx * t;
        let py = H / 2 + dy * t;
        // keep clear of the HUD corners (radar and gauges bottom left, the target card bottom right)
        if (H > 360) {
            if (px < Math.min(430 * k, W * 0.36) && py > H - 190 * k) py = H - 190 * k;
            else if (px > W - Math.min(260 * k, W * 0.24) && py > H - 300 * k) py = H - 300 * k;
            // and of the top row (the navigation panel on the left, the flag chips on the right)
            const band = (W < 600 ? 112 : 78) * k;
            if (py < band && (px < W * 0.62 || px > W - 260 * k)) py = band;
        }
        // never on top of a rectangle to keep free (the player's own ship in the 3D view): out sideways, along the edge
        if (avoid && px > avoid.x0 && px < avoid.x1 && py > avoid.y0 && py < avoid.y1) px = px - avoid.x0 < avoid.x1 - px ? Math.max(12, avoid.x0) : Math.min(W - 12, avoid.x1);
        return { x: px, y: py, a: Math.atan2(dy, dx) };
    }

    // shape: 'arrow' (the locked target), 'diamond' (navigation) or 'threat' (a smaller filled arrow for an attacker)
    function edge(ctx, W, H, sx, sy, color, label, shape, hud, avoid) {
        const at = edgeAt(W, H, sx, sy, hud, avoid);
        const px = at.x;
        const py = at.y;
        const a = at.a;
        const big = shape === 'threat' ? 6 : 9;
        const back = shape === 'threat' ? 5.5 : 8;
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.beginPath();
        if (shape === 'diamond') {
            ctx.moveTo(px, py - 8);
            ctx.lineTo(px + 8, py);
            ctx.lineTo(px, py + 8);
            ctx.lineTo(px - 8, py);
            ctx.closePath();
            ctx.stroke();
        } else {
            ctx.moveTo(px + Math.cos(a) * big, py + Math.sin(a) * big);
            ctx.lineTo(px + Math.cos(a + 2.5) * back, py + Math.sin(a + 2.5) * back);
            ctx.lineTo(px + Math.cos(a - 2.5) * back, py + Math.sin(a - 2.5) * back);
            ctx.closePath();
            ctx.fill();
        }
        if (label) {
            ctx.textAlign = px > W / 2 ? 'right' : 'left';
            ctx.fillText(label, px + (px > W / 2 ? -12 : 12), py + 4);
            ctx.textAlign = 'start';
        }
        return at;
    }

    // The four corner brackets round a locked target at screen position (sx, sy), radius rr.
    function bracket(ctx, sx, sy, rr, color) {
        const L = Math.min(10, rr * 0.5);
        ctx.strokeStyle = color;
        ctx.beginPath();
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((c) => {
            ctx.moveTo(sx + c[0] * rr, sy + c[1] * (rr - L));
            ctx.lineTo(sx + c[0] * rr, sy + c[1] * rr);
            ctx.lineTo(sx + c[0] * (rr - L), sy + c[1] * rr);
        });
        ctx.stroke();
    }

    // The four corner marks (thinner and smaller than the target bracket) round each on-screen engaged ship, list = [{ x, y, rr, color }]: one path, one stroke.
    function tick(ctx, list) {
        if (!list.length) return;
        const L = 5;
        ctx.lineWidth = 2;
        ctx.strokeStyle = list[0].color;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        for (let i = 0; i < list.length && i < TICK_MAX; i++) {
            const m = list[i];
            [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((c) => {
                ctx.moveTo(m.x + c[0] * m.rr, m.y + c[1] * (m.rr - L));
                ctx.lineTo(m.x + c[0] * m.rr, m.y + c[1] * m.rr);
                ctx.lineTo(m.x + c[0] * (m.rr - L), m.y + c[1] * m.rr);
            });
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1.5;   // the aim and range rings drawn after the marks keep their own width
    }

    // All the marks of one frame. o = { W, H, sim, hud, t, fmt, from: [x, y], pos(e) -> [x, y], proj(x, y) -> { x, y, on },
    // scale(e) -> pixels per world unit, radius(e) -> world units, avoid: { x0, y0, x1, y1 } optional, a screen rectangle the edge markers keep out of }.
    function drawAll(ctx, o) {
        const sim = o.sim;
        const hud = o.hud > 0 ? o.hud : 1;
        ctx.lineWidth = 1.5;
        ctx.font = '12px "Share Tech Mono", monospace';
        const tg = sim.target ? sim.ents.find((e) => e.id === sim.target) : null;
        if (tg) {
            const tp = o.pos(tg);
            const color = stanceColor(tg.stance);
            const s = o.proj(tp[0], tp[1]);
            if (s.on) bracket(ctx, s.x, s.y, Math.max(o.radius(tg) * o.scale(tg) * 1.4, 10) + 6, color);
            else edge(ctx, o.W, o.H, s.x, s.y, color, distText(Math.hypot(tp[0] - o.from[0], tp[1] - o.from[1]), o.t, o.fmt), 'arrow', hud, o.avoid);
        }
        const nav = sim.nav;
        if (nav && nav.kind && Number.isFinite(nav.x) && Number.isFinite(nav.y)) {
            const s = o.proj(nav.x, nav.y);
            if (!s.on) edge(ctx, o.W, o.H, s.x, s.y, '#6fe3ff', distText(Math.hypot(nav.x - o.from[0], nav.y - o.from[1]), o.t, o.fmt), 'diamond', hud, o.avoid);
        }
        const color = stanceColor('hostile');
        const ticks = [];
        const placed = [];
        engaged(sim, 6000).forEach((m) => {
            if (m.e.id === sim.target) return;
            const ep = o.pos(m.e);
            const s = o.proj(ep[0], ep[1]);
            if (s.on) {
                ticks.push({ x: s.x, y: s.y, rr: Math.max(o.radius(m.e) * o.scale(m.e) * 1.2, 10) + 6, color });
            } else if (placed.length < THREAT_MAX) {
                // an attacker in the same direction as an earlier arrow adds nothing
                const at = edgeAt(o.W, o.H, s.x, s.y, hud, o.avoid);
                if (placed.some((q) => Math.hypot(q.x - at.x, q.y - at.y) < 18)) return;
                placed.push(edge(ctx, o.W, o.H, s.x, s.y, color, placed.length === 0 ? distText(m.d, o.t, o.fmt) : '', 'threat', hud, o.avoid));
            }
        });
        tick(ctx, ticks);
    }

    ST.viewMarks = { engaged, edge, bracket, tick, drawAll, hudZoom, distText, ENGAGE_R };

    // env = { ctx, cam, R, ptr, t, setting(name) }: cam carries x, y, zoom, W, H, quality of the frame, R the sim of the frame.
    function create(env) {
        const ctx = env.ctx;
        const cam = env.cam;
        const R = env.R;
        const glowCache = new Map();
        const flashAt = new Map();
        const order = [];
        const radii = new Map();
        const stat = { ships: 0, sprites: 0 };
        let W = 1;
        let H = 1;
        let camX = 0;
        let camY = 0;

        function colorGlow(map, color, size) {
            let g = map.get(color);
            if (!g) {
                g = mkCanvas(size, size);
                const c = g.getContext('2d');
                const gr = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
                gr.addColorStop(0, '#ffffff');
                gr.addColorStop(0.18, color);
                gr.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = gr;
                c.fillRect(0, 0, size, size);
                if (map.size > 24) map.delete(map.keys().next().value);
                map.set(color, g);
            }
            return g;
        }


        // A flame for the drive: bright at its root on the right, an ellipse fading toward the left (drawn along the ship's tail).
        function flameSprite(color) {
            const key = 'f' + color;
            let g = glowCache.get(key);
            if (!g) {
                g = mkCanvas(128, 48);
                const c = g.getContext('2d');
                c.translate(124, 24);
                c.scale(2.05, 0.8);
                const gr = c.createRadialGradient(0, 0, 0, 0, 0, 30);
                gr.addColorStop(0, '#ffffff');
                gr.addColorStop(0.18, color);
                gr.addColorStop(0.55, color.length === 7 ? color + '55' : color);
                gr.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = gr;
                c.fillRect(-62, -30, 92, 60);
                glowCache.set(key, g);
            }
            return g;
        }

        function isCruising(e) {
            if (e.id === R.sim.playerId && R.sim.cruise) return true;
            return !!(e.flags && e.flags.cruiseT > 0.5);
        }

        function drawGlows(e, radius, lenPx, ghost, budget) {
            const info = ST.shipArt && ST.shipArt.info ? ST.shipArt.info(e.hull, 'top') : null;
            const color = (e.livery && e.livery.glow) || '#ffb060';
            const glow = colorGlow(glowCache, color, 64);
            const thr = e.ctl && Number.isFinite(e.ctl.thrust) ? e.ctl.thrust : 0;
            const boost = e.ctl && e.ctl.boost ? 0.4 : 0;
            // a cruising ship burns as for a thrust of at least 0.8, with a plume 1.8 times as long (as in the 3D view)
            const cruise = isCruising(e);
            const thrNow = cruise ? Math.max(thr, 0.8) : thr;
            const f = 0.6 + 0.8 * Math.max(0, thrNow) + boost;
            const p = drawnPos(e, R.alpha);
            const h = e.heading || 0;
            const fx0 = Math.cos(h);
            const fy0 = Math.sin(h);
            let list;
            let k;
            if (info && info.engines && info.engines.length && info.length > 0) {
                list = info.engines;
                k = 2 * radius / info.length;
            } else {
                list = [[0, -radius, radius * 0.28]];
                k = 1;
            }
            let used = 0;
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = ghost ? 0.35 : 0.9;
            for (let i = 0; i < list.length && i < 3 && budget.n > 0; i++) {
                const u = list[i][0];
                const fw = list[i][1];
                const er = list[i][2] * k;
                const wx = p[0] + fx0 * fw * k + Math.sin(h) * u * k;
                const wy = p[1] + fy0 * fw * k - Math.cos(h) * u * k;
                const s = cam.toScreen(wx, wy);
                const size = Math.max(2, er * cam.zoom * f * 3);
                if (s[0] + size < 0 || s[0] - size > W || s[1] + size < 0 || s[1] - size > H) continue;
                ctx.drawImage(glow, s[0] - size / 2, s[1] - size / 2, size, size);
                const burn = Math.max(thrNow, boost > 0 ? 0.9 : 0);
                if (burn > 0.05 && size >= 8) {
                    const fl = size * (0.6 + 2.2 * burn) * (cruise ? 1.8 : 1);
                    ctx.save();
                    ctx.translate(s[0], s[1]);
                    ctx.rotate(-h);
                    ctx.globalAlpha = (ghost ? 0.35 : 0.85) * Math.min(1, burn + 0.2);
                    ctx.drawImage(flameSprite(color), -fl + size * 0.1, -size * 0.3, fl, size * 0.6);
                    ctx.restore();
                }
                budget.n--;
                used++;
            }
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            return used;
        }

        // Navigation lights of a ship drawn large enough to show them: red to port, green to starboard, a white strobe at the
        // tail. Their places come from the picture's own outline (ST.shipArt.lights), so they sit on the hull of every model.
        function drawNavLights(e, sx, sy, lenPx, rot, ghost, budget) {
            const A = ST.shipArt;
            if (!A || typeof A.lights !== 'function' || budget.n < 3) return;
            const spots = A.lights(e.hull);
            const inf = spots ? A.info(e.hull, 'top') : null;
            if (!inf || inf.fallback || !(inf.mpp > 0) || !(inf.length > 0)) return;
            const k = lenPx / inf.length * inf.mpp;
            const dw = inf.w * k;
            const dh = inf.h * k;
            const cr = Math.cos(rot);
            const sr = Math.sin(rot);
            const t = cam.reduced ? 0 : R.now / 1000;
            const size = clamp(lenPx * 0.07, 6, 18);
            const strobe = cam.reduced ? 0.5 : ((t * 0.8 + e.id * 0.37) % 1 < 0.1 ? 1 : 0);
            const list = [['port', '#ff3b2e', 0.85 + 0.15 * Math.sin(t * 2 + e.id)], ['star', '#3cff8a', 0.85 + 0.15 * Math.sin(t * 2 + e.id + 1)], ['tail', '#ffffff', strobe]];
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < list.length; i++) {
                const a = list[i][2] * (ghost ? 0.35 : 1);
                if (a <= 0.02) continue;
                const uv = spots[list[i][0]];
                const dx = (uv[0] - 0.5) * dw;
                const dy = (uv[1] - 0.5) * dh;
                const x = sx + dx * cr - dy * sr;
                const y = sy + dx * sr + dy * cr;
                ctx.globalAlpha = a;
                ctx.drawImage(colorGlow(glowCache, list[i][1], 64), x - size / 2, y - size / 2, size, size);
                budget.n--;
            }
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        }

        // A damaged ship trails smoke: 2 puffs under ST.shipArt.DAMAGE.smoke of its hull (half), 4 puffs and embers under
        // DAMAGE.heavy (a quarter); puffs drift astern and grow while they fade. A disabled ship shows sparks and ion
        // flicker instead. Pure function of the clock and the ship's id, so nothing is stored per ship.
        function drawDamage(e, sx, sy, lenPx, frac, budget) {
            const D = (ST.shipArt && ST.shipArt.DAMAGE) || DAMAGE_FALLBACK;
            const heavy = frac < D.heavy;
            const art = ST.art;
            const fx = (art && art.FX) || { particles: 'fx-particles', smokeA: 5, spark: 0 };
            const h = e.heading || 0;
            const dx = -Math.cos(h);
            const dy = Math.sin(h);
            const n = heavy ? 4 : 2;
            const t = cam.reduced ? 0.5 : R.now / 1000;
            for (let k = 0; k < n && budget.smoke > 0; k++) {
                budget.smoke--;
                const phase = (t * 0.9 + k / n + (e.id * 0.37)) % 1;
                const side = Math.sin(e.id * 13.1 + k * 5.7) * lenPx * 0.14;
                const back = lenPx * (0.1 + 0.9 * phase);
                const px = sx + dx * back - dy * side;
                const py = sy + dy * back + dx * side;
                const size = Math.max(4, lenPx * (0.22 + 0.4 * phase));
                const a = (1 - phase) * 0.75;
                let ok = false;
                if (art && typeof art.draw === 'function') {
                    ok = art.draw(ctx, fx.particles, fx.smokeA, px - size / 2, py - size / 2, size, size, { alpha: a, rot: phase * 3 + k, fallback: 'none', tint: SMOKE_TINT }) === true;
                }
                if (!ok) {
                    ctx.globalAlpha = a * 0.7;
                    ctx.fillStyle = '#6b625c';
                    ctx.beginPath();
                    ctx.arc(px, py, size * 0.4, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.globalAlpha = 1;
                }
                if (heavy && phase < 0.18 && !cam.reduced) {
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.globalAlpha = (1 - phase / 0.18) * 0.9;
                    ctx.fillStyle = '#ff9a3c';
                    ctx.beginPath();
                    ctx.arc(px, py, Math.max(1.5, lenPx * 0.05), 0, Math.PI * 2);
                    ctx.fill();
                    ctx.globalCompositeOperation = 'source-over';
                    ctx.globalAlpha = 1;
                }
            }
        }

        // A disabled ship: flickering blue ion arcs over the hull and a few orange sparks that jump from it.
        function drawDisabled(e, sx, sy, lenPx, budget) {
            if (budget.smoke <= 0) return;
            budget.smoke--;
            const t = cam.reduced ? 0.5 : R.now / 1000;
            ctx.globalCompositeOperation = 'lighter';
            for (let k = 0; k < 3; k++) {
                const ph = (t * (1.7 + k * 0.6) + e.id * 0.31 + k * 0.37) % 1;
                const a = Math.sin(e.id * 7.3 + k * 2.1) * Math.PI * 2;
                const rr = lenPx * (0.12 + 0.2 * ((k * 0.381 + e.id * 0.17) % 1));
                const x = sx + Math.cos(a) * rr;
                const y = sy + Math.sin(a) * rr;
                const on = cam.reduced ? 0.6 : ph < 0.35 ? 1 - ph / 0.35 : 0;
                if (on <= 0.02) continue;
                const size = Math.max(8, lenPx * 0.22);
                ctx.globalAlpha = on;
                ctx.drawImage(colorGlow(glowCache, '#6fc8ff', 64), x - size / 2, y - size / 2, size, size);
                if (!cam.reduced) {
                    const sp = Math.max(2, lenPx * 0.045);
                    ctx.globalAlpha = on;
                    ctx.fillStyle = '#ffb04a';
                    ctx.fillRect(x + Math.cos(a + ph * 6) * lenPx * 0.1 * ph - sp / 2, y + Math.sin(a + ph * 6) * lenPx * 0.1 * ph - sp / 2, sp, sp);
                }
            }
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        }

        // the turn of a wreck around its heading: the same angle as the 3D view at the same simulation time
        function wreckTurn(e) {
            const A = ST.shipArt;
            const t = R.sim && Number.isFinite(R.sim.t) ? R.sim.t : 0;
            return A && typeof A.wreckSpin === 'function' ? A.wreckSpin(e, t) : 0;
        }

        function radiusOf(e) {
            const h = hullOf(e.hull);
            return h && h.radius ? h.radius : (e.stats && e.stats.radius) || 20;
        }

        function sortShips(sim) {
            order.length = 0;
            radii.clear();
            for (let i = 0; i < sim.ents.length; i++) {
                const e = sim.ents[i];
                if (e.cloaked && e.id !== sim.playerId) continue;
                radii.set(e.id, radiusOf(e));
                order.push(e);
            }
            order.sort((a, b) => {
                if (a.id === sim.playerId) return 1;
                if (b.id === sim.playerId) return -1;
                return radii.get(b.id) - radii.get(a.id);
            });
        }

        function layerShips() {
            const sim = R.sim;
            const now = R.now;
            sortShips(sim);
            const budget = { n: GLOW_BUDGET, smoke: SMOKE_BUDGET };
            const glows = cam.quality !== 'low';
            let drawn = 0;
            let sprites = 0;
            for (let i = 0; i < order.length; i++) {
                const e = order[i];
                const isP = e.id === sim.playerId;
                const radius = radii.get(e.id);
                const p = drawnPos(e, R.alpha);
                const s = cam.toScreen(p[0], p[1]);
                const rawLen = 2 * radius * cam.zoom;
                let lenPx = rawLen;
                if (isP && lenPx < PLAYER_MIN_PX) lenPx = PLAYER_MIN_PX;
                // a ship of another captain stays a ship in a fight, with the zoom far out (not in the system overview)
                else if (!isP && cam.zoom >= NPC_MIN_ZOOM && lenPx < NPC_MIN_PX) lenPx = NPC_MIN_PX;
                const gLen = isP ? lenPx : rawLen;   // glows, lights and smoke follow the real size
                // the player's ship is gone once it has blown up; the explosion and the capsule take its place
                if (isP && sim.end && sim.end.kind === 'death') continue;
                const margin = Math.max(lenPx, 24);
                if (s[0] + margin < 0 || s[0] - margin > W || s[1] + margin < 0 || s[1] - margin > H) continue;
                drawn++;
                if (lenPx < 6 && !isP) {
                    ctx.fillStyle = stanceColor(e.stance);
                    ctx.beginPath();
                    ctx.arc(s[0], s[1], 1.5, 0, Math.PI * 2);
                    ctx.fill();
                    continue;
                }
                const ghost = e.cloaked && isP;
                let flash = 0;
                const fa = flashAt.get(e.id);
                if (fa !== undefined) {
                    flash = clamp(1 - (now - fa) / FLASH_MS, 0, 1);
                    if (flash <= 0) flashAt.delete(e.id);
                }
                if (ghost) ctx.globalAlpha = 0.35;
                let real = false;
                const derelict = !!(e.flags && e.flags.derelict);
                // a wreck wears the derelict's own picture, scaled to its hull length, and has no engine glow
                if (derelict && ST.propArt && ST.propArt.draw) {
                    real = ST.propArt.draw(ctx, 'derelict', s[0], s[1], { length: lenPx, angle: Math.PI / 2 - (e.heading || 0) - wreckTurn(e) }) === true;
                }
                if (!real && ST.shipArt && ST.shipArt.draw) {
                    real = ST.shipArt.draw(ctx, e.hull, 'top', e.livery || null, s[0], s[1],
                        { rot: Math.PI / 2 - (e.heading || 0), length: lenPx, flash }) === true;
                }
                if (real) sprites++;
                else {
                    ctx.fillStyle = stanceColor(e.stance);
                    ctx.beginPath();
                    ctx.arc(s[0], s[1], Math.max(2, lenPx * 0.22), 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.globalAlpha = 1;
                if (glows && gLen >= 12 && !e.disabled && !derelict) drawGlows(e, radius, lenPx, ghost, budget);
                if (real && glows && gLen >= 36 && !derelict) drawNavLights(e, s[0], s[1], lenPx, Math.PI / 2 - (e.heading || 0), ghost, budget);
                if (!derelict && gLen >= 14) {
                    if (e.disabled) drawDisabled(e, s[0], s[1], lenPx, budget);
                    else if (e.maxHp > 0 && e.hp > 0 && e.hp / e.maxHp < ((ST.shipArt && ST.shipArt.DAMAGE) || DAMAGE_FALLBACK).smoke) drawDamage(e, s[0], s[1], lenPx, e.hp / e.maxHp, budget);
                }
            }
            stat.ships = drawn;
            stat.sprites = sprites;
        }

        function layerBrackets() {
            const sim = R.sim;
            const p = findEnt(sim, sim.playerId);
            ctx.lineWidth = 1.5;
            ctx.font = '12px "Share Tech Mono", monospace';
            const pos = p ? drawnPos(p, R.alpha) : [camX, camY];
            ST.viewMarks.drawAll(ctx, {
                W, H, sim, hud: ST.viewMarks.hudZoom(env.settings && env.settings()), t: env.t, fmt: env.fmt, from: pos,
                pos: (e) => drawnPos(e, R.alpha),
                proj: (x, y) => {
                    const q = cam.toScreen(x, y);
                    return { x: q[0], y: q[1], on: q[0] >= 8 && q[0] <= W - 8 && q[1] >= 8 && q[1] <= H - 8 };
                },
                scale: () => cam.zoom,
                radius: (e) => radiusOf(e)
            });
            if (p && env.setting('controls') === 'mouse') {
                const s = cam.toScreen(pos[0], pos[1]);
                const ranges = { primary: 0, secondary: 0 };
                (p.mounts || []).forEach((m) => {
                    const it = ST.equipment && ST.equipment.get ? ST.equipment.get(m.item) : null;
                    if (it && it.weapon && ranges[m.slot] !== undefined && it.weapon.kind !== 'mine') {
                        ranges[m.slot] = Math.max(ranges[m.slot], it.weapon.range || 0);
                    }
                });
                ctx.setLineDash([4, 8]);
                ctx.strokeStyle = 'rgba(255,179,71,0.35)';
                ctx.beginPath();
                ['primary', 'secondary'].forEach((k) => {
                    if (ranges[k] > 0) {
                        const rpx = ranges[k] * cam.zoom;
                        ctx.moveTo(s[0] + rpx, s[1]);
                        ctx.arc(s[0], s[1], rpx, 0, Math.PI * 2);
                    }
                });
                ctx.stroke();
                ctx.setLineDash([]);
                if (R.now - env.ptr.t <= AIM_SHOW_MS) {
                    ctx.strokeStyle = '#ffe9c4';
                    ctx.beginPath();
                    ctx.arc(env.ptr.x, env.ptr.y, 8, 0, Math.PI * 2);
                    ctx.moveTo(env.ptr.x - 14, env.ptr.y);
                    ctx.lineTo(env.ptr.x - 4, env.ptr.y);
                    ctx.moveTo(env.ptr.x + 4, env.ptr.y);
                    ctx.lineTo(env.ptr.x + 14, env.ptr.y);
                    ctx.moveTo(env.ptr.x, env.ptr.y - 14);
                    ctx.lineTo(env.ptr.x, env.ptr.y - 4);
                    ctx.moveTo(env.ptr.x, env.ptr.y + 4);
                    ctx.lineTo(env.ptr.x, env.ptr.y + 14);
                    ctx.stroke();
                }
            }
        }


        function noteHits(events, sim, now) {
            for (let i = 0; i < events.length; i++) {
                const ev = events[i];
                if (!ev || ev.type !== 'hit' || !Number.isFinite(ev.x)) continue;
                let id = Number.isFinite(ev.target) && findEnt(sim, ev.target) ? ev.target : 0;
                if (!id) {
                    let best = 1e18;
                    for (let k = 0; k < sim.ents.length; k++) {
                        const e = sim.ents[k];
                        const h = hullOf(e.hull);
                        const r = h && h.radius ? h.radius : 20;
                        const d = Math.hypot(e.x - ev.x, e.y - ev.y);
                        if (d <= 2 * r && d < best) {
                            best = d;
                            id = e.id;
                        }
                    }
                }
                if (id) flashAt.set(id, now);
            }
        }

        function sync() {
            W = cam.W;
            H = cam.H;
            camX = cam.x;
            camY = cam.y;
        }

        return {
            ships() {
                sync();
                layerShips();
            },
            brackets() {
                sync();
                layerBrackets();
            },
            noteHits,
            radiusOf,
            stats: () => stat,
            reset() {
                flashAt.clear();
            }
        };
    }

    ST.view2dShips = { create };
})(typeof window !== 'undefined' ? window : globalThis);
