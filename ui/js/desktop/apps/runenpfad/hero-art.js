/* Runenpfad hero art: clip choice and drawing of the painted hero sheets (move, action, trav). Canvas-facing, optional at runtime. */
(function (root) {
    'use strict';

    const HERO_H = 62;          // idle frame height in world px (feet to head)
    const HANG_TOP = 8;         // source px between the content top and the gripping hands
    const TAKEOFF_S = 0.08;
    const LAND_S = 0.09;
    const SLAM_S = 0.2;
    const DEATH_FREEZE = 0.12;
    const LEDGE_UP_S = 0.25;
    const BLINK_S = 0.16;
    const CHARGE_SHOW = 0.18;
    const WALL_DUST_S = 0.06;
    const GRIP_UP = 40;         // rope grip above the feet, as the old pack sprite used it

    function clamp(v, lo, hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function sheetsFor(heroId) {
        const base = 'hero-' + heroId + '-';
        return [base + 'move', base + 'action', base + 'trav'];
    }

    // Constant scale per hero: HERO_H over the median trimmed height of its idle frames, so crouch and arms-up frames keep their own size.
    function scaleFor(atlas, heroId) {
        const clip = atlas && atlas.clips && atlas.clips['hero-' + heroId + '-move.idle'];
        if (!clip) return HERO_H / 200;
        const hs = clip.frames.map(function (i) { return clip.sheet.frames[i] ? clip.sheet.frames[i][3] : 0; }).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
        if (!hs.length) return HERO_H / 200;
        const mid = hs.length >> 1;
        const med = hs.length % 2 ? hs[mid] : (hs[mid - 1] + hs[mid]) / 2;
        return HERO_H / med;
    }

    // Picks the atlas clip for the hero. `st` is the view-side state (now, clock, key, jumpAt, landAt, slamAt, climbClock); clock restarts when the clip key changes.
    function clipFor(sim, st) {
        const p = sim.player;
        const a = p.animState || 'idle';
        const P = 'hero-' + sim.heroId + '-';
        let sheet = 'move';
        let name = 'idle';
        let time = null;
        let hold = false;
        let anchor = 'feet';
        let noFlip = false;
        let rate = 1;
        let face = p.facing < 0 ? -1 : 1;
        const now = st.now || 0;
        if (a === 'death') { sheet = 'action'; name = 'death'; hold = true; }
        else if (a === 'victory') { sheet = 'trav'; name = 'victory'; }
        else if (a === 'hurt') { sheet = 'action'; name = 'hurt'; }
        else if (a === 'blink') { sheet = 'action'; name = 'special_b'; }
        else if (a === 'ledge_up' || a === 'ledge') {
            sheet = 'trav';
            name = a;
            anchor = a;
            if (p.ledge && p.ledge.side) face = p.ledge.side < 0 ? -1 : 1;
        } else if (a === 'swing') {
            sheet = 'trav';
            name = p.swing && Math.abs(p.swing.angle || 0) > 0.25 ? 'hang_swing' : 'hang';
            anchor = 'hands';
        } else if (a === 'climb') {
            sheet = 'trav';
            name = p.climbKind === 'rope' ? 'rope' : 'ladder';
            noFlip = true;
            time = st.climbClock || 0;
        } else if (a === 'walljump') { sheet = 'trav'; name = 'walljump'; }
        else if (a === 'wall') {
            sheet = 'trav';
            name = 'wall';
            if (p.wall) face = -p.wall;
        } else if (a === 'release' || a === 'charge') { sheet = 'action'; name = a; }
        else if (p.slamActive) { sheet = 'action'; name = 'special_a'; }
        else if (now - (st.slamAt === undefined ? -9 : st.slamAt) < SLAM_S) { sheet = 'action'; name = 'special_b'; }
        else if (a === 'attack') { sheet = 'action'; name = 'attack'; time = p.animTime || 0; }
        else if (p.dashTimer > 0) { sheet = 'action'; name = 'special'; }
        else if (!p.onGround) {
            name = now - (st.jumpAt === undefined ? -9 : st.jumpAt) < TAKEOFF_S ? 'takeoff' : (p.vy < -120 ? 'rise' : (p.vy > 120 ? 'fall' : 'apex'));
        } else if (p.skidTimer > 0) name = 'skid';
        else if (now - (st.landAt === undefined ? -9 : st.landAt) < LAND_S) name = 'land';
        else if (a === 'run' || a === 'walk') {
            name = a;
            rate = clamp(Math.abs(p.vx || 0) / ((sim.stats && sim.stats.speed) || 250), 0.6, 1.5);
        }
        const clip = P + sheet + '.' + name;
        const key = clip;
        if (st.key !== key) {
            st.key = key;
            st.clock = 0;
        }
        if (time === null) time = name === 'death' ? Math.max(0, (st.clock || 0) - DEATH_FREEZE) : (st.clock || 0);
        return { clip: clip, time: time, hold: hold, key: key, anchor: anchor, rate: rate, face: face, flip: noFlip ? false : face < 0 };
    }

    function create(h) {
        const getArt = h && typeof h.getArt === 'function' ? h.getArt : function () { return null; };
        const dust = h && typeof h.dust === 'function' ? h.dust : null;
        const O = { scale: 0, flip: false, alpha: 1, composite: '', rotation: 0, flash: 0, tint: '', tintAmount: 0.55, height: 0 };
        const st = { now: 0, clock: 0, key: '', climbClock: 100, stepped: -1, rate: 1, dustT: 0, blink: null, last: { clip: '', time: 0, flip: false } };
        const asked = {};

        function Art() { return root.RunenpfadArt; }

        function ensure(heroId) {
            const atlas = getArt();
            const A = Art();
            if (!atlas || !A || asked[heroId] === atlas) return;
            asked[heroId] = atlas;
            sheetsFor(heroId).forEach(function (id) { A.loadSheet(atlas, id); });
        }

        function ready(heroId) {
            const atlas = getArt();
            return !!atlas && sheetsFor(heroId).every(function (id) { return !!(atlas.sheets && atlas.sheets[id]); });
        }

        function tick(sim, view) {
            if (st.stepped === view.nowSec) return;
            st.stepped = view.nowSec;
            const dt = clamp(view.dt || 1 / 60, 0, 0.05);
            st.now += dt;
            st.clock += dt * st.rate;
            const p = sim.player;
            if (p.animState === 'climb' && p.climbDir) {
                st.climbClock += (p.climbDir === 1 ? -1 : 1) * dt;
                if (st.climbClock < 0) st.climbClock += 100;
            }
            if (p.animState === 'wall') {
                st.dustT -= dt;
                if (st.dustT <= 0) {
                    st.dustT = WALL_DUST_S;
                    const side = p.wall || -(p.facing < 0 ? -1 : 1);
                    if (dust && !view.reducedMotion) dust(p.x + side * 12, p.y - 6 - Math.random() * 14, -side * 18, 10 + Math.random() * 24, 3 + Math.random() * 2);
                }
            } else st.dustT = 0;
        }

        // Offset from the feet pivot to a pivot that puts the gripping hands at the anchor (content top lies HANG_TOP source px above them).
        function handsOffset(atlas, clip, time, sc) {
            const c = atlas.clips[clip];
            const f = c && c.sheet.frames[Art().frameAt(atlas, clip, time)];
            return f ? -(f[5] + HANG_TOP) * sc : 0;
        }

        function aura(ctx, sim, view, atlas) {
            const p = sim.player;
            if (!(p.charge >= CHARGE_SHOW) || !atlas.clips['fx-charge.aura']) return;
            const pulse = view.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(st.now * 22);
            O.scale = 0; O.height = p.chargeFull ? 104 : 88; O.flip = false; O.rotation = 0; O.flash = 0; O.tint = ''; O.composite = 'lighter';
            O.alpha = p.chargeFull ? 0.9 : 0.5;
            Art().draw(ctx, atlas, 'fx-charge.aura', st.now, p.x, p.y - 30, O);
            if (p.chargeFull) {
                O.tint = '#ffffff'; O.tintAmount = 0.8; O.alpha = 0.18 + 0.3 * pulse; O.height = 118;
                Art().draw(ctx, atlas, 'fx-charge.aura', st.now, p.x, p.y - 30, O);
                O.tint = ''; O.tintAmount = 0.55;
            }
        }

        const keyColours = ['#ffe897', '#95eaff', '#ffc87d', '#a8fff7', '#ffbc73', '#fff2bf'];
        function frame(ctx, atlas, clip, time, x, y, sc, flip, alpha, flash, composite, tint) {
            O.scale = sc; O.height = 0; O.flip = flip; O.alpha = alpha; O.flash = flash; O.rotation = 0;
            O.composite = composite || ''; O.tint = tint || ''; O.tintAmount = 0.6;
            return Art().draw(ctx, atlas, clip, time, x, y, O);
        }

        // vis: { x (feet x override), sx, sy, tilt, alpha, flash } from the actor layer. Returns false when the sheets are not loaded.
        function draw(ctx, sim, view, vis) {
            tick(sim, view);
            const heroId = sim.heroId;
            const atlas = getArt();
            if (!atlas || !Art() || !ready(heroId)) { ensure(heroId); return false; }
            const v = vis || {};
            const p = sim.player;
            const r = clipFor(sim, st);
            st.rate = r.rate;
            const sc = scaleFor(atlas, heroId);
            const alpha = v.alpha == null ? 1 : v.alpha;
            const flash = v.flash || 0;
            const x = typeof v.x === 'number' ? v.x : p.x;
            aura(ctx, sim, view, atlas);
            O.rim = '';
            const bl = st.blink;
            if (bl && st.now - bl.at < BLINK_S && !view.reducedMotion) {
                const k = (st.now - bl.at) / BLINK_S;
                frame(ctx, atlas, 'hero-' + heroId + '-action.special_a', 0, bl.x0, bl.y0, sc, bl.dir < 0, (1 - k) * 0.85, 0, 'lighter', '#c4b5fd');
            }
            let ok;
            O.rim = keyColours[sim.stage?.worldIndex];
            if (r.anchor === 'feet') {
                ctx.save();
                ctx.translate(x, p.y);
                if (v.tilt) ctx.rotate(v.tilt);
                ctx.scale(v.sx || 1, v.sy || 1);
                ok = frame(ctx, atlas, r.clip, r.time, 0, 0, sc, r.flip, alpha, flash);
                ctx.restore();
            } else {
                const off = handsOffset(atlas, r.clip, r.time, sc);
                const T = (sim.stage && sim.stage.tileSize) || 48;
                ctx.save();
                if (r.anchor === 'hands') {
                    const sw = p.swing || {};
                    const ang = sw.bodyAngle != null ? sw.bodyAngle : (sw.angle || 0) * 0.8;
                    ctx.translate(p.x, p.y - GRIP_UP);
                    ctx.rotate(-ang);
                    ok = frame(ctx, atlas, r.clip, r.time, 0, off, sc, r.flip, alpha, flash);
                } else {
                    const ty = p.ledge && p.ledge.ty !== undefined ? p.ledge.ty * T : p.y - p.h;
                    const handsY = ty + off;
                    const u = r.anchor === 'ledge_up' ? clamp(st.clock / LEDGE_UP_S, 0, 1) : 0;
                    ok = frame(ctx, atlas, r.clip, r.time, p.x, handsY + (ty - handsY) * u, sc, r.flip, alpha, flash);
                }
                ctx.restore();
            }
            O.rim = '';
            if (ok) { st.last.clip = r.clip; st.last.time = r.time; st.last.flip = r.flip; st.last.sc = sc; }
            return !!ok;
        }

        // Dash afterimage from the frame the last draw() used; g = { x, y, f, ha: {clip, time, flip, sc}, life }.
        function ghost(ctx, g) {
            const atlas = getArt();
            if (!g.ha || !atlas || !Art()) return false;
            return !!frame(ctx, atlas, g.ha.clip, g.ha.time, g.x, g.y, g.ha.sc, g.ha.flip, clamp(g.life * 1.3, 0, 1), 0.6, 'lighter');
        }

        function onEvent(ev) {
            const d = ev.detail || {};
            if (ev.type === 'jump') st.jumpAt = st.now;
            else if (ev.type === 'land') st.landAt = st.now;
            else if (ev.type === 'slam_land') st.slamAt = st.now;
            else if (ev.type === 'blink' && typeof d.x0 === 'number') st.blink = { x0: d.x0, y0: d.y0, dir: d.dir < 0 ? -1 : 1, at: st.now };
        }

        return { ensure: ensure, ready: ready, draw: draw, ghost: ghost, onEvent: onEvent, last: function () { return st.last; }, state: st };
    }

    root.RunenpfadHeroArt = { HERO_H: HERO_H, sheetsFor: sheetsFor, scaleFor: scaleFor, clipFor: clipFor, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
