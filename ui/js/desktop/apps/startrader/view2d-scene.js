/* StarTrader view2d-scene: ground tiles, star, orbits, belt, bodies and jump rings of the tactical view. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ROCKS = { low: 200, medium: 400, high: 600, ultra: 600 };
    const DOT = {
        terran: '#4f7f3a', ocean: '#1b6bb0', desert: '#c98a4b', jungle: '#2f7a33', ice: '#c4d8e8', tundra: '#8a8670',
        lava: '#d0501e', barren: '#77716a', toxic: '#8fa21e', gasgiant: '#c99a5b', city: '#5d5870', station: '#b9b2a3',
        asteroid: '#7a756e'
    };
    const NO_TEXTURE = { star: true, gate: true, station: true, asteroid: true };
    const MIN_PIC = 6;
    const GATE_R = 160;
    const DOCK_ROCK = 'station-dock';
    const BUOY_COLOR = '#6fb6ff';

    function mod(v, m) {
        return ((v % m) + m) % m;
    }

    function mkCanvas(w, h) {
        const c = root.document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    }

    // env = { ctx, cam, R, signal }: cam carries x, y, zoom, W, H, quality for the current frame, R the sim of the frame.
    function create(env) {
        const ctx = env.ctx;
        const cam = env.cam;
        const R = env.R;
        const glowCache = new Map();
        const sky = ST.view2dSky && ST.view2dSky.create ? ST.view2dSky.create({ ctx, cam, R }) : null;
        const stat = { bodies: 0, spheres: 0 };
        let sys = null;
        const beltSeen = [];
        let surfaceCtl = null; // aborts the surface renders of the system just left
        let fineAsked = {}; // planets of this system whose fine surface was asked for
        let W = 1;
        let H = 1;
        let camX = 0;
        let camY = 0;

        function layerGround() {
            if (sky) {
                sky.draw(sys && sys.ground, (sys && sys.pal && sys.pal.sky) || '#02030a');
                return;
            }
            ctx.globalAlpha = 1;
            ctx.fillStyle = (sys && sys.pal && sys.pal.sky) || '#05060d';
            ctx.fillRect(0, 0, W, H);
        }

        // The livery of the dock's owner: a clan for a haven, else the faction that holds the system.
        function ownerLivery(world, sim, body) {
            try {
                let key = body.dock && body.dock.clan ? body.dock.clan : null;
                if (!key && ST.diplomacy && ST.world && ST.world.diplo) key = ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world, sim.g), sim.s);
                const f = key && ST.factions ? ST.factions.get(world.seed, key) : null;
                return f && ST.factions.livery ? ST.factions.livery(f) : null;
            } catch (e) {
                return null;
            }
        }

        function build(world, sim) {
            const g = sim.g;
            const s = sim.s;
            const key = g + '-' + s;
            if (sys && sys.key === key) return false;
            const seed = world.seed;
            const systemId = 'g' + g + '-s' + s;
            let pal = { a: '#3a5fa8', b: '#a8542a', c: '#6a3a8a', sky: '#05060d' };
            let system = null;
            try {
                const gal = ST.galaxy.galaxy(seed, g);
                if (gal && gal.palette) pal = Object.assign({}, pal, gal.palette);
                system = ST.galaxy.system(seed, g, s);
            } catch (e) { /* the sky falls back to the default palette */ }
            const rng = ST.rng.stream(seed, 'v2d-sky', systemId);
            // the sky is baked in slices over the next frames: until it is ready the picture of the system just left (or a coarse
            // preview of this one) stays on screen, so a jump never stalls a frame
            if (sys && sys.job) sys.job.cancel();
            let ground = null;
            let job = null;
            try {
                if (sky && typeof sky.buildSliced === 'function') {
                    const kept = sys && sys.ground ? sys.ground : null;
                    job = sky.buildSliced(rng, pal, cam.quality, (g) => {
                        if (sys && sys.key === key) {
                            sys.ground = g;
                            sys.job = null;
                        }
                    }, !kept, { seed, g });
                    ground = kept || job.preview;
                } else {
                    ground = sky ? sky.build(rng, pal, cam.quality) : null;
                }
            } catch (e) {
                // the sky is only a backdrop: without it the bare sky colour stays and the system is built once all the same
                if (root.console && root.console.warn) root.console.warn('StarTrader view2d: sky failed', e);
            }
            const info = sim.info || {};
            const belt = info.belt || (system && system.belt) || null;
            const bodies = [];
            const wanted = [];
            const me = sim.ents && sim.ents[0];
            const px = me ? me.x : 0;
            const py = me ? me.y : 0;
            const byId = {};
            for (let i = 0; i < sim.bodies.length; i++) byId[sim.bodies[i].id] = sim.bodies[i];
            for (let i = 0; i < sim.bodies.length; i++) {
                const sb = sim.bodies[i];
                let body = null;
                if (sb.kind !== 'star' && sb.kind !== 'gate') {
                    try {
                        body = ST.galaxy.body(seed, sb.id);
                    } catch (e) { /* stub body below */ }
                    if (!body) body = { id: sb.id, kind: sb.kind, seed: ST.rng.hash32(String(sb.id)), name: '', rings: false, dock: null };
                }
                let shape = null;
                let rockAngle = 0;
                if (sb.kind === 'asteroid') {
                    const sr = ST.rng.stream(body.seed, 'v2d-rock');
                    shape = [];
                    for (let k = 0; k < 9; k++) shape.push(sr.range(0.78, 1.12));
                    rockAngle = sr.range(0, Math.PI * 2);
                }
                let center = { x: 0, y: 0 };
                if (body && body.parent !== null && body.parent !== undefined && body.parent !== -1) {
                    const pid = typeof body.parent === 'number' ? systemId + '-b' + body.parent : body.parent;
                    if (byId[pid]) center = byId[pid];
                }
                bodies.push({ sb, body, shape, rockAngle, ox: center.x, oy: center.y, livery: body && (sb.kind === 'station' || sb.kind === 'asteroid') ? ownerLivery(world, sim, body) : null });
                if (body && !NO_TEXTURE[sb.kind]) wanted.push({ body, d: Math.hypot(sb.x - px, sb.y - py) });
            }
            // the surfaces are made one after the other: the planet nearest to the player first
            wanted.sort((a, b) => a.d - b.d);
            if (surfaceCtl) surfaceCtl.abort();
            surfaceCtl = typeof root.AbortController === 'function' ? new root.AbortController() : null;
            const sig = surfaceCtl ? surfaceCtl.signal : env.signal;
            fineAsked = {};
            wanted.forEach((w) => {
                if (ST.planetArt && ST.planetArt.request) ST.planetArt.request(w.body, 512, sig).catch(() => {});
            });
            if (wanted.length) fineSurface(wanted[0].body);
            sys = {
                key, systemId, pal, ground, job, belt, beltSeed: { seed: seed, g: g, s: s }, beltGen: null, bodies, system,
                binary: !!(system && system.star && system.star.binary),
                starClass: (system && system.star && system.star.cls) || 'G', starR: (system && system.star && system.star.radius) || 400
            };
            warmProps(bodies, sim, world);
            return true;
        }

        // The finer surface of a planet that fills the picture; it is made after all others and dropped with the system.
        function fineSurface(body) {
            if (cam.quality === 'low' || !ST.planetArt || !ST.planetArt.request || !surfaceCtl || fineAsked[body.id]) return;
            fineAsked[body.id] = true;
            ST.planetArt.request(body, 1024, surfaceCtl.signal).catch(() => {});
        }

        // Ask for the prop pictures this system will show before they are needed, so they do not pop in while flying:
        // the station models of its docks, the gate, the belt's rocks, the small props of a fight, mining rocks, the whale and the things round a lair.
        function warmProps(list, sim, world) {
            const P = ST.propArt;
            if (!P || typeof P.sprite !== 'function') return;
            const ids = ['pod', 'mine', 'missile', 'escape-pod'];
            let belt = false;
            list.forEach((b) => {
                if (b.sb.kind === 'gate') ids.push('gate', 'buoy');
                else if (b.sb.kind === 'station' || b.sb.kind === 'asteroid') {
                    if (typeof P.stationProp === 'function') ids.push(P.stationProp(b.body));
                    if (b.sb.kind === 'asteroid') ids.push(P.rockNode(0));
                }
            });
            if (sys && sys.belt) belt = true;
            if (belt && typeof P.rockNode === 'function') for (let i = 0; i < 3; i++) ids.push(P.rockNode(i));
            if (P.rockLook && sim.field) sim.field.rocks.forEach((k) => ids.push(P.rockLook(k).prop));
            if (P.whale && P.whale(sim, world)) ids.push('whale');
            const nest = P.lairNest ? P.lairNest(sim) : null;
            if (nest) nest.pieces.forEach((p) => ids.push(p.node || p.prop));
            ids.forEach((id) => {
                try {
                    P.sprite(id, null);
                } catch (e) { /* a picture that cannot load is drawn as a marker */ }
            });
        }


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

        // The companion of a double star (the rule of all three pictures of a system): a disc of 0.6 times the star's radius
        // whose centre lies 2.5 star radii from the star's centre in the +x direction, in the star's colour darkened by a fifth.
        function drawCompanion(x, y, r, color) {
            const U = ST.util;
            const tone = U && U.shadeHex ? U.shadeHex(color, -0.2) : color;
            const c = cam.toScreen(x + 2.5 * r, y);
            const rp = Math.max(1.5, 0.6 * r * cam.zoom);
            const gs = Math.min(1024, 4 * rp);
            if (c[0] + gs < 0 || c[0] - gs > W || c[1] + gs < 0 || c[1] - gs > H) return;
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.5;
            ctx.drawImage(colorGlow(glowCache, tone, 256), c[0] - gs, c[1] - gs, gs * 2, gs * 2);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            if (rp < 4) {
                ctx.fillStyle = tone;
            } else {
                const hot = U && U.mixHex ? U.mixHex(tone, '#ffffff', 0.55) : tone;
                const g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], rp);
                g.addColorStop(0, hot);
                g.addColorStop(0.7, tone);
                g.addColorStop(1, U && U.shadeHex ? U.shadeHex(tone, -0.3) : tone);
                ctx.fillStyle = g;
            }
            ctx.beginPath();
            ctx.arc(c[0], c[1], rp, 0, Math.PI * 2);
            ctx.fill();
        }

        // The star: a corona that breathes, a disc painted from a hot centre to a darker, redder limb, and soft granules.
        function layerStar() {
            if (!sys) return;
            const sim = R.sim;
            let sb = null;
            for (let i = 0; i < sim.bodies.length; i++) if (sim.bodies[i].kind === 'star') sb = sim.bodies[i];
            const x = sb ? sb.x : 0;
            const y = sb ? sb.y : 0;
            const r = sb && sb.r > 0 ? sb.r : sys.starR;
            const color = ST.planetArt && ST.planetArt.starColor ? ST.planetArt.starColor(sys.starClass) : '#fff4ea';
            const s = cam.toScreen(x, y);
            const size = Math.min(2048, 6 * r * cam.zoom);
            if (size < 4 || s[0] + size < 0 || s[0] - size > W || s[1] + size < 0 || s[1] - size > H) return;
            const pulse = cam.reduced ? 1 : 1 + 0.04 * Math.sin(R.now / 1900);
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.9;
            ctx.drawImage(colorGlow(glowCache, color, 256), s[0] - size * pulse / 2, s[1] - size * pulse / 2, size * pulse, size * pulse);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            const rpx = Math.max(2, r * cam.zoom);
            if (sys.binary) drawCompanion(x, y, r, color);
            if (rpx < 6) {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(s[0], s[1], rpx, 0, Math.PI * 2);
                ctx.fill();
                return;
            }
            const U = ST.util;
            const hot = U && U.mixHex ? U.mixHex(color, '#ffffff', 0.78) : '#ffffff';
            const rim = U && U.mixHex ? U.mixHex(color, '#a02800', 0.38) : color;
            const g = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], rpx);
            g.addColorStop(0, hot);
            g.addColorStop(0.55, color);
            g.addColorStop(0.9, rim);
            g.addColorStop(1, U && U.shadeHex ? U.shadeHex(rim, -0.35) : rim);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(s[0], s[1], rpx, 0, Math.PI * 2);
            ctx.fill();
            // granules: a few darker and brighter patches that drift slowly across the disc
            if (rpx >= 24 && cam.quality !== 'low') {
                ctx.save();
                ctx.beginPath();
                ctx.arc(s[0], s[1], rpx, 0, Math.PI * 2);
                ctx.clip();
                const t = cam.reduced ? 0 : R.now / 9000;
                for (let i = 0; i < 14; i++) {
                    const a = i * 2.399 + t * (0.4 + (i % 3) * 0.2);
                    const d = rpx * (0.15 + 0.7 * ((i * 0.618) % 1));
                    const gx = s[0] + Math.cos(a) * d;
                    const gy = s[1] + Math.sin(a) * d;
                    const gr = rpx * (0.1 + 0.08 * (i % 4));
                    const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
                    gg.addColorStop(0, i % 2 ? 'rgba(255,255,230,0.22)' : 'rgba(120,40,0,0.2)');
                    gg.addColorStop(1, 'rgba(0,0,0,0)');
                    ctx.fillStyle = gg;
                    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
                }
                ctx.restore();
            }
        }

        function ringVisible(sx, sy, rpx, half) {
            const dx = Math.max(0, -sx, sx - W);
            const dy = Math.max(0, -sy, sy - H);
            const dmin = Math.hypot(dx, dy);
            const dmax = Math.hypot(Math.max(sx, W - sx), Math.max(sy, H - sy));
            const w = half || 0;
            return rpx + w >= dmin - 1 && rpx - w <= dmax + 1;
        }

        function layerOrbits() {
            if (!sys) return;
            ctx.strokeStyle = 'rgba(255,255,255,0.07)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            sys.bodies.forEach((b) => {
                if (!b.body || b.sb.kind === 'gate') return;
                const r = Math.hypot(b.sb.x - b.ox, b.sb.y - b.oy);
                const s = cam.toScreen(b.ox, b.oy);
                const rpx = r * cam.zoom;
                if (rpx < 2 || !ringVisible(s[0], s[1], rpx)) return;
                ctx.moveTo(s[0] + rpx, s[1]);
                ctx.arc(s[0], s[1], rpx, 0, Math.PI * 2);
            });
            ctx.stroke();
            if (!sys.belt) return;
            const c0 = cam.toScreen(0, 0);
            drawBeltDust(c0, sys.belt.r0 * cam.zoom, sys.belt.r1 * cam.zoom);
            drawBeltRocks(c0);
        }

        // The dust of the belt: one wide soft ring under the rocks, with a few lanes like the ones of the 3D view. It gets thinner
        // where the ring is wider than the window, or it would lie over the whole sky like a grey veil.
        function drawBeltDust(c0, r0, r1) {
            const w = r1 - r0;
            if (r1 < 3 || !ringVisible(c0[0], c0[1], (r0 + r1) / 2, w / 2)) return;
            const g = ctx.createRadialGradient(c0[0], c0[1], r0, c0[0], c0[1], r1);
            const k = 0.15 * Math.max(0.45, Math.min(1, 420 / w));
            for (let i = 0; i <= 24; i++) {
                const t = i / 24;
                const lanes = 0.72 + 0.18 * Math.sin(t * 17 + 0.6) + 0.10 * Math.sin(t * 41 + 2);
                g.addColorStop(t, 'rgba(178,146,112,' + (k * Math.pow(Math.sin(Math.PI * t), 1.3) * lanes).toFixed(4) + ')');
            }
            ctx.fillStyle = g;                      // filled, not stroked: a stroke this wide shows a seam along its middle
            ctx.beginPath();
            ctx.arc(c0[0], c0[1], r1, 0, Math.PI * 2);
            ctx.arc(c0[0], c0[1], r0, 0, Math.PI * 2, true);
            ctx.fill();
        }

        // The belt's rocks are the ones the 3D view shows (ST.propArt.belt): the cells around the camera, the quality tier's
        // share of each cell (largest rocks first), at most ROCKS[quality] pictures or dots per frame, lowest keep rank first.
        function drawBeltRocks(c0) {
            const P = ST.propArt;
            if (!sys.beltGen && P && typeof P.belt === 'function') sys.beltGen = P.belt({ belt: sys.belt }, sys.beltSeed);
            const gen = sys.beltGen;
            if (!gen) return;
            const share = typeof P.beltShare === 'function' ? P.beltShare(cam.quality) : 1;
            const cap = typeof P.beltBudget === 'function' ? P.beltBudget(cam.quality) : (ROCKS[cam.quality] || 600);
            const clock = cam.reduced || cam.quality === 'low' || !Number.isFinite(R.sim.t) ? 0 : R.sim.t;
            const cells = gen.cellsNear(camX, camY, Math.hypot(W, H) / 2 / cam.zoom + 100);
            // the records of the visible rocks are reused from frame to frame: no allocation while flying through the belt
            const seen = beltSeen;
            let n = 0;
            for (let c = 0; c < cells.length; c++) {
                const list = gen.rocks(cells[c]);
                for (let i = 0; i < list.length; i++) {
                    const rk = list[i];
                    if (rk.keep >= share) continue;
                    const len = 2 * rk.r * cam.zoom;
                    const sx = c0[0] + rk.x * cam.zoom;
                    const sy = c0[1] - rk.y * cam.zoom;
                    if (sx < -len - 3 || sx > W + len + 3 || sy < -len - 3 || sy > H + len + 3) continue;
                    let o = seen[n];
                    if (!o) {
                        o = {};
                        seen[n] = o;
                    }
                    n++;
                    o.rk = rk;
                    o.sx = sx;
                    o.sy = sy;
                    o.len = len;
                    o.d = Math.hypot(rk.x - camX, rk.y - camY);
                }
            }
            // only a binding budget needs the order of the keep ranks
            let list = seen;
            if (n > cap) {
                list = seen.slice(0, n).sort((a, b) => a.rk.keep - b.rk.keep || a.d - b.d);
                n = cap;
            }
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
                const o = list[i];
                const yaw = o.rk.rot + o.rk.spin * clock;
                if (o.len >= MIN_PIC && P.draw(ctx, o.rk.node, o.sx, o.sy, { length: o.len, angle: P.topAngle(yaw) })) continue;
                const sz = Math.max(1, Math.min(3, o.len));
                ctx.rect(o.sx, o.sy, sz, sz);
            }
            ctx.fillStyle = 'rgba(176,166,148,0.75)';
            ctx.fill();
        }

        function drawStation(b, s, r) {
            ctx.strokeStyle = '#b9b2a3';
            ctx.lineWidth = Math.max(1, r * 0.12);
            ctx.beginPath();
            ctx.arc(s[0], s[1], r, 0, Math.PI * 2);
            ctx.moveTo(s[0] + r * 0.55, s[1]);
            ctx.arc(s[0], s[1], r * 0.55, 0, Math.PI * 2);
            for (let k = 0; k < 6; k++) {
                const a = k * Math.PI / 3 + 0.3;
                ctx.moveTo(s[0] + Math.cos(a) * r * 0.55, s[1] + Math.sin(a) * r * 0.55);
                ctx.lineTo(s[0] + Math.cos(a) * r, s[1] + Math.sin(a) * r);
            }
            ctx.stroke();
            ctx.fillStyle = '#ffcf7a';
            for (let k = 0; k < 6; k++) {
                const a = k * Math.PI / 3 + 0.3;
                ctx.fillRect(s[0] + Math.cos(a) * r - 1, s[1] + Math.sin(a) * r - 1, 2, 2);
            }
        }

        function drawRock(b, s, r) {
            ctx.beginPath();
            for (let k = 0; k < 9; k++) {
                const a = k * Math.PI * 2 / 9;
                const rr = r * (b.shape ? b.shape[k] : 1);
                const x = s[0] + Math.cos(a) * rr;
                const y = s[1] + Math.sin(a) * rr;
                if (k === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.fillStyle = '#b9b2a3';
            ctx.fill();
            ctx.fillStyle = '#ffcf7a';
            ctx.fillRect(s[0] - 1, s[1] - 1, 2, 2);
        }

        // Top picture of a prop whose radius is rWorld world units (the 3D view's scale: longest side = 2 * rWorld for a
        // station); false while it loads and when it would be smaller than MIN_PIC pixels.
        function propPic(id, s, rWorld, angle, livery) {
            const P = ST.propArt;
            const inf = P && typeof P.info === 'function' ? P.info(id) : null;
            if (!inf || !inf.top) return false;
            const k = rWorld / inf.radius * cam.zoom;
            if (Math.max(inf.length, inf.width) * k < MIN_PIC) return false;
            return P.draw(ctx, id, s[0], s[1], { length: inf.length * k, angle, livery }) === true;
        }

        function drawStationBody(b, s, r) {
            const P = ST.propArt;
            const id = P && typeof P.stationProp === 'function' ? P.stationProp(b.body) : null;
            if (!id || !propPic(id, s, b.sb.r || 100, 0, b.livery)) drawStation(b, s, r);
        }

        // A dock on a rock: the rock picture shows only under the plain dock model; the other models bring their own rock.
        function drawRockBody(b, s, r) {
            const P = ST.propArt;
            const sb = b.sb;
            const id = P && typeof P.stationProp === 'function' ? P.stationProp(b.body) : null;
            const rw = sb.r || 150;
            const withRock = id === DOCK_ROCK;
            let rockOk = true;
            if (withRock) {
                rockOk = propPic(P.rockNode(0), s, rw, b.rockAngle, null);
                if (!rockOk) drawRock(b, s, r);
            }
            const stOk = id ? propPic(id, s, withRock ? 0.75 * rw : rw, 0, b.livery) : false;
            if (!stOk) {
                if (!withRock) drawRock(b, s, r);
                else if (rockOk) drawStation(b, s, r * 0.55);
            }
        }

        function drawGate(sb, s, r) {
            const rw = sb.r > 0 ? sb.r : GATE_R;
            if (propPic('gate', s, rw, Math.PI / 2 - Math.atan2(sb.y, sb.x), null)) return;
            ctx.strokeStyle = '#6fe3ff';
            ctx.lineWidth = Math.max(1.5, r * 0.08);
            ctx.beginPath();
            ctx.arc(s[0], s[1], Math.max(3, r), 0, Math.PI * 2);
            ctx.stroke();
        }

        // Navigation buoys beside the gates (the same places as the 3D view): a blue dot that blinks (steady when motion is reduced).
        function drawBuoys() {
            const P = ST.propArt;
            const list = P && typeof P.buoys === 'function' ? P.buoys(R.sim) : null;
            if (!list || !list.length) return;
            const on = cam.reduced || Math.floor(R.now / 500) % 2 === 0;
            ctx.fillStyle = BUOY_COLOR;
            ctx.strokeStyle = BUOY_COLOR;
            ctx.lineWidth = 1;
            for (let i = 0; i < list.length; i++) {
                const s = cam.toScreen(list[i].x, list[i].y);
                if (s[0] < -12 || s[0] > W + 12 || s[1] < -12 || s[1] > H + 12) continue;
                ctx.globalAlpha = on ? 1 : 0.25;
                ctx.beginPath();
                ctx.arc(s[0], s[1], 2.5, 0, Math.PI * 2);
                ctx.fill();
                if (on) {
                    ctx.globalAlpha = 0.45;
                    ctx.beginPath();
                    ctx.arc(s[0], s[1], 5, 0, Math.PI * 2);
                    ctx.stroke();
                }
            }
            ctx.globalAlpha = 1;
        }

        function layerBodies() {
            if (!sys) return;
            const sim = R.sim;
            let n = 0;
            let spheres = 0;
            const nav = sim.nav;
            ctx.font = '13px "Share Tech Mono", monospace';
            ctx.textAlign = 'center';
            for (let i = 0; i < sys.bodies.length; i++) {
                const b = sys.bodies[i];
                const sb = b.sb;
                if (sb.kind === 'star') continue;
                const s = cam.toScreen(sb.x, sb.y);
                const r = (sb.kind === 'gate' ? Math.max(sb.r > 0 ? sb.r : GATE_R, 60) : sb.r || 0) * cam.zoom;
                if (s[0] + r < -40 || s[0] - r > W + 40 || s[1] + r < -40 || s[1] - r > H + 40) continue;
                n++;
                if (sb.kind === 'gate') {
                    drawGate(sb, s, r);
                    continue;
                }
                const kind = (b.body && b.body.kind) || sb.kind;
                if (r < 2) {
                    ctx.fillStyle = DOT[kind] || '#8a97b8';
                    ctx.beginPath();
                    ctx.arc(s[0], s[1], 1.6, 0, Math.PI * 2);
                    ctx.fill();
                } else if (kind === 'station') {
                    drawStationBody(b, s, r);
                } else if (kind === 'asteroid') {
                    drawRockBody(b, s, r);
                } else if (ST.planetArt && ST.planetArt.sphere) {
                    const light = Math.atan2(sb.y, -sb.x);
                    if (r * cam.dpr > 170) fineSurface(b.body);
                    if (ST.planetArt.sphere(ctx, b.body, s[0], s[1], r, { light, px: cam.dpr }) === true) spheres++;
                }
                if (nav && nav.kind === 'body' && nav.id === sb.id && sb.land > 0) {
                    ctx.setLineDash([6, 6]);
                    ctx.globalAlpha = 0.35;
                    ctx.strokeStyle = '#ffcf7a';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.arc(s[0], s[1], sb.land * cam.zoom, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.globalAlpha = 1;
                }
                if (b.body && b.body.name && cam.zoom >= 0.125 && r >= 5) {
                    ctx.globalAlpha = 0.92;
                    ctx.lineWidth = 3;
                    ctx.strokeStyle = 'rgba(6,8,18,0.8)';
                    // a body bigger than the window keeps its name inside the picture (and clear of the HUD corner), not under the frame
                    let lx = s[0];
                    let ly = s[1] + r + 16;
                    if ((ly > cam.H - 26 || lx < 60 || lx > cam.W - 60) && s[0] + r > 0 && s[0] - r < cam.W && s[1] + r > 0 && s[1] - r < cam.H) {
                        lx = Math.min(cam.W - 80, Math.max(80, lx));
                        ly = Math.min(cam.H - 30, Math.max(40, ly));
                        if (ly > cam.H - 150 && lx < 620) ly = cam.H - 168;
                        if (ly > cam.H - 190 && lx < 230) lx = 230;
                    }
                    ctx.strokeText(b.body.name, lx, ly);
                    ctx.fillStyle = '#fff0d2';
                    ctx.fillText(b.body.name, lx, ly);
                    ctx.globalAlpha = 1;
                }
            }
            ctx.textAlign = 'start';
            drawBuoys();
            stat.bodies = n;
            stat.spheres = spheres;
        }

        function layerJumpRings() {
            if (!sys) return;
            const sim = R.sim;
            if (!(cam.zoom <= 0.25 || sim.jump || (sim.nav && sim.nav.kind === 'jump'))) return;
            const C = ST.sim && ST.sim.C;
            const clear = C && Number.isFinite(C.JUMP_CLEAR) ? C.JUMP_CLEAR : 2500;
            ctx.setLineDash([10, 10]);
            ctx.strokeStyle = 'rgba(255,255,255,0.10)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let i = 0; i < sim.bodies.length; i++) {
                const b = sim.bodies[i];
                if (b.kind === 'gate') continue;
                const s = cam.toScreen(b.x, b.y);
                const rpx = ((b.r || 0) + clear) * cam.zoom;
                if (!ringVisible(s[0], s[1], rpx)) continue;
                ctx.moveTo(s[0] + rpx, s[1]);
                ctx.arc(s[0], s[1], rpx, 0, Math.PI * 2);
            }
            ctx.stroke();
            ctx.setLineDash([]);
            if (sim.nav && sim.nav.kind === 'jump' && Number.isFinite(sim.nav.x)) {
                const s = cam.toScreen(sim.nav.x, sim.nav.y);
                ctx.strokeStyle = '#6fe3ff';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(s[0], s[1] - 9);
                ctx.lineTo(s[0] + 9, s[1]);
                ctx.lineTo(s[0], s[1] + 9);
                ctx.lineTo(s[0] - 9, s[1]);
                ctx.closePath();
                ctx.stroke();
            }
        }

        function sync() {
            W = cam.W;
            H = cam.H;
            camX = cam.x;
            camY = cam.y;
        }

        function wrap(fn) {
            return () => {
                sync();
                fn();
            };
        }

        return {
            build: (world, sim) => build(world, sim),
            ground: wrap(layerGround),
            star: wrap(layerStar),
            orbits: wrap(layerOrbits),
            bodies: wrap(layerBodies),
            jumpRings: wrap(layerJumpRings),
            stats: () => {
                stat.skyPending = !!(sys && sys.job && sys.job.pending);
                return stat;
            },
            reset() {
                if (sys && sys.job) sys.job.cancel();
                if (surfaceCtl) surfaceCtl.abort();
                surfaceCtl = null;
                sys = null;
                if (sky) sky.reset();
            }
        };
    }

    ST.view2dScene = { create };
})(typeof window !== 'undefined' ? window : globalThis);
