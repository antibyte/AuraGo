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
    const TILE = 1024;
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
        const stat = { bodies: 0, spheres: 0 };
        let sys = null;
        let W = 1;
        let H = 1;
        let camX = 0;
        let camY = 0;

        function nebula(c, x, y, r, color, alpha) {
            for (let ox = -1; ox <= 1; ox++) {
                for (let oy = -1; oy <= 1; oy++) {
                    const cx = x + ox * TILE;
                    const cy = y + oy * TILE;
                    if (cx + r < 0 || cx - r > TILE || cy + r < 0 || cy - r > TILE) continue;
                    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
                    g.addColorStop(0, color);
                    g.addColorStop(1, 'rgba(0,0,0,0)');
                    c.globalAlpha = alpha;
                    c.fillStyle = g;
                    c.fillRect(cx - r, cy - r, r * 2, r * 2);
                }
            }
            c.globalAlpha = 1;
        }

        function buildGround(rng, pal) {
            const far = mkCanvas(TILE, TILE);
            const fc = far.getContext('2d');
            const cols = [pal.a, pal.b, pal.c];
            for (let i = 0; i < 8; i++) nebula(fc, rng.range(0, TILE), rng.range(0, TILE), rng.range(160, 420), cols[i % 3], rng.range(0.06, 0.14));
            for (let i = 0; i < 700; i++) {
                fc.globalAlpha = rng.range(0.35, 0.9);
                fc.fillStyle = '#ffffff';
                const s = rng.range(0.5, 1.2);
                fc.fillRect(rng.range(0, TILE), rng.range(0, TILE), s, s);
            }
            fc.globalAlpha = 1;
            const near = mkCanvas(TILE, TILE);
            const nc = near.getContext('2d');
            const sc = ['#fff4ea', '#cad7ff', '#ffd2a1'];
            for (let i = 0; i < 220; i++) {
                nc.fillStyle = sc[rng.int(3)];
                nc.globalAlpha = rng.range(0.55, 1);
                const s = rng.range(1, 2);
                nc.fillRect(rng.range(0, TILE), rng.range(0, TILE), s, s);
            }
            nc.globalAlpha = 1;
            return { far, near };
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
            const ground = buildGround(rng, pal);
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
            wanted.forEach((w) => {
                if (ST.planetArt && ST.planetArt.request) ST.planetArt.request(w.body, 512, env.signal).catch(() => {});
            });
            sys = {
                key, systemId, pal, ground, belt, beltSeed: { seed: seed, g: g, s: s }, beltGen: null, bodies, system,
                starClass: (system && system.star && system.star.cls) || 'G', starR: (system && system.star && system.star.radius) || 400
            };
            warmProps(bodies);
            return true;
        }

        // Ask for the prop pictures this system will show before they are needed, so they do not pop in while flying:
        // the station models of its docks, the gate, the belt's rocks and the small props of a fight.
        function warmProps(list) {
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

        function drawTile(tile, par) {
            const S = Math.max(TILE, Math.ceil(Math.max(W, H)));
            const ox = -mod(camX * cam.zoom * par, S);
            const oy = -mod(-camY * cam.zoom * par, S);
            for (let x = ox; x < W; x += S) for (let y = oy; y < H; y += S) ctx.drawImage(tile, x, y, S, S);
        }

        function layerGround() {
            ctx.globalAlpha = 1;
            ctx.fillStyle = (sys && sys.pal.sky) || '#05060d';
            ctx.fillRect(0, 0, W, H);
            if (!sys) return;
            drawTile(sys.ground.far, 0.02);
            if (cam.quality !== 'low') drawTile(sys.ground.near, 0.06);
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

        function ringVisible(sx, sy, rpx) {
            const dx = Math.max(0, -sx, sx - W);
            const dy = Math.max(0, -sy, sy - H);
            const dmin = Math.hypot(dx, dy);
            const dmax = Math.hypot(Math.max(sx, W - sx), Math.max(sy, H - sy));
            return rpx >= dmin - 1 && rpx <= dmax + 1;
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
            ctx.strokeStyle = 'rgba(255,255,255,0.06)';
            ctx.beginPath();
            [sys.belt.r0, sys.belt.r1].forEach((r) => {
                const rpx = r * cam.zoom;
                if (rpx < 2 || !ringVisible(c0[0], c0[1], rpx)) return;
                ctx.moveTo(c0[0] + rpx, c0[1]);
                ctx.arc(c0[0], c0[1], rpx, 0, Math.PI * 2);
            });
            ctx.stroke();
            drawBeltRocks(c0);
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
            const seen = [];
            for (let c = 0; c < cells.length; c++) {
                const list = gen.rocks(cells[c]);
                for (let i = 0; i < list.length; i++) {
                    const rk = list[i];
                    if (rk.keep >= share) continue;
                    const len = 2 * rk.r * cam.zoom;
                    const sx = c0[0] + rk.x * cam.zoom;
                    const sy = c0[1] - rk.y * cam.zoom;
                    if (sx < -len - 3 || sx > W + len + 3 || sy < -len - 3 || sy > H + len + 3) continue;
                    seen.push({ rk, sx, sy, len, d: Math.hypot(rk.x - camX, rk.y - camY) });
                }
            }
            if (seen.length > cap) {
                seen.sort((a, b) => a.rk.keep - b.rk.keep || a.d - b.d);
                seen.length = cap;
            }
            ctx.beginPath();
            for (let i = 0; i < seen.length; i++) {
                const o = seen[i];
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
            ctx.font = '11px "Share Tech Mono", monospace';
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
                    if (ST.planetArt.sphere(ctx, b.body, s[0], s[1], r, { light }) === true) spheres++;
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
                    ctx.globalAlpha = 0.6;
                    ctx.fillStyle = '#e8dcc0';
                    ctx.fillText(b.body.name, s[0], s[1] + r + 14);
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
            stats: () => stat,
            reset() {
                sys = null;
            }
        };
    }

    ST.view2dScene = { create };
})(typeof window !== 'undefined' ? window : globalThis);
