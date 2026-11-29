/* StarTrader map-view-system: system mode of the star map (data, body layout, drawing and picking). The universe mode lives in map-view-universe.js. Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TWO_PI = Math.PI * 2;
    const FONT = '11px "Share Tech Mono", monospace';
    const SHADE = 'rgba(6,10,24,0.78)';
    const ZONE_RADIUS = 2500;
    const DOCK_RING = 400;
    const GATE_MAX = 19800;
    const DOCK_COLOR = '#f2a93b';
    const SHIP_PX = 26;

    function clamp(v, lo, hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function safe(fn, fallback) {
        try {
            return fn();
        } catch (e) {
            return fallback;
        }
    }

    // ---- system mode: data ------------------------------------------------------------------------------

    function systemData(world, target, sim) {
        const g = target.g;
        const s = target.s;
        const system = ST.galaxy.system(world.seed, g, s);
        if (!system) return null;
        const galaxy = ST.galaxy.galaxy(world.seed, g);
        const live = !!(sim && sim.g === g && sim.s === s && Array.isArray(sim.bodies));
        const simBody = {};
        if (live) sim.bodies.forEach(function (b) { simBody[b.id] = b; });
        let maxOrbit = system.belt ? system.belt.r1 : 0;
        const bodies = system.bodies.map(function (body) {
            const sb = simBody[body.id];
            const x = sb ? sb.x : body.orbit * Math.cos(body.angle);
            const y = sb ? sb.y : body.orbit * Math.sin(body.angle);
            maxOrbit = Math.max(maxOrbit, Math.hypot(x, y));
            return { body: body, x: x, y: y, r: body.radius, dock: body.dock };
        });
        let gate = null;
        if (system.gate) {
            const sb = simBody[system.id + '-gate'];
            const info = galaxy && ST.routes ? ST.routes.gateOf(galaxy, s) : null;
            if (sb) {
                gate = { x: sb.x, y: sb.y, toG: info ? info.toG : null };
            } else if (info) {
                const rr = Math.min(GATE_MAX, maxOrbit + 2000);
                gate = { x: rr * Math.cos(info.angle), y: rr * Math.sin(info.angle), toG: info.toG };
            }
        }
        const bodyPos = {};
        bodies.forEach(function (b) { bodyPos[b.body.id] = [b.x, b.y]; });
        const extent = maxOrbit + 3000;
        const rng = ST.rng.stream(world.seed, 'mapstars', g, s);
        const specks = [];
        for (let i = 0; i < 90; i++) specks.push({ u: rng.next(), v: rng.next(), a: 0.15 + rng.next() * 0.5, r: 0.4 + rng.next() * 0.9 });

        const data = {
            mode: 'system', g: g, s: s, system: system, galaxy: galaxy, bodies: bodies, bodyPos: bodyPos, gate: gate, live: live,
            bounds: { x0: -extent, y0: -extent, x1: extent, y1: extent }, specks: specks, contacts: [], player: null, lay: null
        };
        if (live && ST.sim) {
            const list = safe(function () { return ST.sim.contacts(sim); }, []) || [];
            list.forEach(function (c) {
                if (c.kind !== 'ship') return;
                const ent = safe(function () { return ST.sim.ent(sim, c.id); }, null);
                data.contacts.push({ id: c.id, x: c.x, y: c.y, stance: c.stance || 'neutral', heading: ent ? ent.heading : 0, name: c.name });
            });
            const me = safe(function () { return ST.sim.player(sim); }, null);
            if (me) data.player = { x: me.x, y: me.y, heading: me.heading, hull: me.hull || null, livery: me.livery || null };
            const nav = sim.nav;
            if (nav && nav.kind) {
                const at = nav.kind === 'body' && bodyPos[nav.id] ? bodyPos[nav.id] : (Number.isFinite(nav.x) && Number.isFinite(nav.y) && (nav.x || nav.y) ? [nav.x, nav.y] : null);
                if (at) data.nav = { x: at[0], y: at[1], id: nav.id || null };
            }
        }
        return data;
    }

    // ---- system mode: body layout -------------------------------------------------------------------------
    // Every body is drawn at a size a player can read, not at its true size: rocky worlds and giants as 40 to 56 px spheres, moons
    // and stations smaller. Where the true positions would overlap (a moon or a station beside its giant at a far zoom), the
    // child is shown just beside its parent, in its true direction, and spheres that would touch shrink a little.

    function nominalR(body) {
        const rad = Number(body.radius) || 400;
        if (body.kind === 'station') return 14;
        if (body.kind === 'asteroid') return 12;
        if (typeof body.parent === 'number' && body.parent >= 0) return 9 + clamp((rad - 300) / 120, 0, 1) * 4;
        return 20 + clamp((rad - 300) / 600, 0, 1) * 8;
    }

    function layoutOf(data, cam, w, h) {
        const key = w + 'x' + h + '|' + cam.cx + '|' + cam.cy + '|' + cam.zoom;
        if (data.lay && data.lay.key === key) return data.lay;
        const M = ST.mapMath;
        const z = cam.zoom;
        // the drawn sizes follow the zoom a little and the size of the frame a lot (a small chart gets smaller spheres)
        const f = clamp(Math.sqrt(z / cam.z0), 0.85, 2) * clamp(Math.min(w, h) / 440, 0.5, 1.1);
        const star = M.toScreen(cam, 'system', w, h, 0, 0);
        const items = data.bodies.map(function (b, idx) {
            const p = M.toScreen(cam, 'system', w, h, b.x, b.y);
            return { b: b, idx: idx, id: b.body.id, p: p, r: clamp(Math.max(nominalR(b.body) * f, b.r * z), 3, 2000), true_: [p[0], p[1]], moved: false, flex: b.r * z < nominalR(b.body) * f };
        });
        const byI = {};
        items.forEach(function (it) { byI[it.b.body.i] = it; });
        const isChild = function (it) { return typeof it.b.body.parent === 'number' && it.b.body.parent >= 0 && !!byI[it.b.body.parent]; };
        // spheres that would touch: both shrink (never below 55 percent)
        for (let i = 0; i < items.length; i++) {
            for (let j = i + 1; j < items.length; j++) {
                const a = items[i];
                const b = items[j];
                if (!a.flex || !b.flex || isChild(a) || isChild(b)) continue;
                const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]);
                const need = a.r + b.r + 3;
                if (d < need) {
                    const k = Math.max(0.55, (d - 3) / (a.r + b.r));
                    a.r = Math.max(a.r * k, nominalR(a.b.body) * f * 0.55);
                    b.r = Math.max(b.r * k, nominalR(b.b.body) * f * 0.55);
                }
            }
        }
        // a moon or a station beside its giant is shown clear of it
        items.forEach(function (it) {
            if (!isChild(it)) return;
            const par = byI[it.b.body.parent];
            let dx = it.p[0] - par.p[0];
            let dy = it.p[1] - par.p[1];
            const d = Math.hypot(dx, dy);
            const need = par.r * (par.b.body.rings ? 1.4 : 1) + it.r * 1.25 + 8;
            if (d < need) {
                if (d < 0.5) {
                    dx = 1;
                    dy = 0;
                } else {
                    dx /= d;
                    dy /= d;
                }
                it.p = [par.p[0] + dx * need, par.p[1] + dy * need];
                it.moved = true;
            }
        });
        // a free station is never drawn on the asteroid belt
        const belt = data.system.belt;
        if (belt) {
            const b0 = belt.r0 * z;
            const b1 = belt.r1 * z;
            items.forEach(function (it) {
                // a mining rig (a docked rock) is a station too: its icon and ring leave the band
                if (it.b.body.kind !== 'station' && !(it.b.body.kind === 'asteroid' && it.b.dock)) return;
                const dx = it.p[0] - star[0];
                const dy = it.p[1] - star[1];
                const d = Math.hypot(dx, dy) || 1;
                // the dock ring (1.25 r + 5) and the halo of the icon stay clear of the dotted band as well
                const pad = it.r * 1.25 + 12;
                if (d + pad > b0 && d - pad < b1) {
                    const to = (d - b0) < (b1 - d) ? b0 - pad : b1 + pad;
                    it.p = [star[0] + dx / d * to, star[1] + dy / d * to];
                    it.moved = true;
                }
            });
        }
        // a station never sits on another body's disc or ring: it moves to the nearest free spot around its parent (or where it is)
        const stationLike = function (it) { return it.b.body.kind === 'station' || (it.b.body.kind === 'asteroid' && it.b.dock); };
        const discR = function (o) { return o.r * (o.b.body.rings ? 2.1 : 1); };
        const b0s = belt ? belt.r0 * z : 0;
        const b1s = belt ? belt.r1 * z : 0;
        items.forEach(function (it) {
            if (!stationLike(it)) return;
            const mine = it.r * 1.25 + 6;
            const hits = function (x, y) {
                for (let i = 0; i < items.length; i++) {
                    const o = items[i];
                    if (o === it) continue;
                    if (Math.hypot(x - o.p[0], y - o.p[1]) < discR(o) + mine + (stationLike(o) ? it.r * 0.4 : 0)) return true;
                }
                if (Math.hypot(x - star[0], y - star[1]) < mine + 14) return true;
                if (belt) {
                    const d = Math.hypot(x - star[0], y - star[1]);
                    if (d + mine + 6 > b0s && d - mine - 6 < b1s) return true;
                }
                return false;
            };
            if (!hits(it.p[0], it.p[1])) return;
            const par = isChild(it) ? byI[it.b.body.parent] : null;
            const cx = par ? par.p[0] : it.p[0];
            const cy = par ? par.p[1] : it.p[1];
            const base = par ? par.r * (par.b.body.rings ? 2.1 : 1) + mine + 2 : mine + 6;
            const away = Math.atan2(cy - star[1], cx - star[0]);
            for (let k = 0; k < 4; k++) {
                for (let a = 0; a < 12; a++) {
                    const ang = away + (a % 2 ? 1 : -1) * Math.ceil(a / 2) * Math.PI / 6;
                    const x = cx + Math.cos(ang) * (base + k * 10);
                    const y = cy + Math.sin(ang) * (base + k * 10);
                    if (!hits(x, y)) {
                        it.p = [x, y];
                        it.moved = true;
                        return;
                    }
                }
            }
        });
        const byId = {};
        items.forEach(function (it) { byId[it.id] = it; });
        data.lay = { key: key, items: items, byId: byId, star: star };
        return data.lay;
    }

    // ---- system mode: drawing ---------------------------------------------------------------------------

    function arrow(c2d, x, y, heading, size, fill) {
        const a = -heading;
        c2d.save();
        c2d.translate(x, y);
        c2d.rotate(a);
        c2d.fillStyle = fill;
        c2d.beginPath();
        c2d.moveTo(size, 0);
        c2d.lineTo(-size * 0.7, size * 0.65);
        c2d.lineTo(-size * 0.35, 0);
        c2d.lineTo(-size * 0.7, -size * 0.65);
        c2d.closePath();
        c2d.fill();
        c2d.restore();
    }

    function stationGlyph(c2d, x, y, size, color) {
        c2d.save();
        c2d.strokeStyle = color;
        c2d.fillStyle = color;
        c2d.lineWidth = 1.4;
        c2d.beginPath();
        c2d.arc(x, y, size, 0, TWO_PI);
        c2d.stroke();
        c2d.fillRect(x - size * 0.35, y - size * 0.35, size * 0.7, size * 0.7);
        c2d.beginPath();
        c2d.moveTo(x - size * 1.5, y);
        c2d.lineTo(x - size, y);
        c2d.moveTo(x + size, y);
        c2d.lineTo(x + size * 1.5, y);
        c2d.stroke();
        c2d.restore();
    }

    // The station's top picture of the model pack (ST.propArt picks the model of the dock); false when it is not ready.
    function stationPicture(c2d, look, body, x, y, length) {
        const art = look.propArt;
        if (!art || typeof art.stationProp !== 'function' || typeof art.draw !== 'function') return false;
        return safe(function () {
            const id = art.stationProp(body);
            return art.draw(c2d, id, x, y, { length: length }) === true;
        }, false);
    }

    // The player's ship: a small top picture of its hull, turned to its heading (world angle, counter-clockwise from +x); the
    // flat chevron stands in while the picture is not there.
    function shipMarker(c2d, look, hull, livery, x, y, heading, px) {
        c2d.save();
        c2d.globalAlpha = 0.32;
        const glow = c2d.createRadialGradient(x, y, 0, x, y, px * 0.8);
        glow.addColorStop(0, ST.mapMath.rgba(look.accent, 0.9));
        glow.addColorStop(1, ST.mapMath.rgba(look.accent, 0));
        c2d.fillStyle = glow;
        c2d.fillRect(x - px, y - px, px * 2, px * 2);
        c2d.restore();
        const art = look.shipArt;
        let real = false;
        if (art && hull && typeof art.info === 'function' && typeof art.draw === 'function') {
            real = safe(function () {
                const inf = art.info(hull, 'top');
                if (!inf || inf.fallback) return false;
                return art.draw(c2d, hull, 'top', livery || null, x, y, { rot: Math.PI / 2 - heading, length: px }) === true;
            }, false);
        }
        if (!real) {
            c2d.save();
            c2d.strokeStyle = 'rgba(6,10,24,0.9)';
            c2d.lineWidth = 2;
            c2d.lineJoin = 'round';
            arrow(c2d, x, y, heading, px * 0.34, look.accent);
            c2d.restore();
        }
    }

    function drawSystem(c2d, cam, w, h, data, look) {
        const M = ST.mapMath;
        const system = data.system;
        const z = cam.zoom;
        const P = function (x, y) { return M.toScreen(cam, 'system', w, h, x, y); };
        const star = P(0, 0);
        const starColor = system.star.color || '#fff4ea';
        const ink = look.ink;
        const accent = look.accent;
        const world = look.world;
        const lay = layoutOf(data, cam, w, h);

        M.backdrop(c2d, cam, w, h, {}, '', ST.util.mixHex('#04060c', starColor, 0.07), 0, 0);
        // the star's warm wash over the dark chart: the system reads as lit by its sun, not as a bare diagram
        const wash = c2d.createRadialGradient(star[0], star[1], 0, star[0], star[1], Math.max(w, h) * 0.62);
        wash.addColorStop(0, M.rgba(starColor, 0.2));
        wash.addColorStop(0.45, M.rgba(starColor, 0.07));
        wash.addColorStop(1, M.rgba(starColor, 0));
        c2d.fillStyle = wash;
        c2d.fillRect(0, 0, w, h);
        c2d.save();
        c2d.fillStyle = ink;
        const px = -(cam.cx * z) * 0.02;
        const py = (cam.cy * z) * 0.02;
        data.specks.forEach(function (sp) {
            const x = ((sp.u * w + px) % w + w) % w;
            const y = ((sp.v * h + py) % h + h) % h;
            c2d.globalAlpha = sp.a;
            c2d.beginPath();
            c2d.arc(x, y, sp.r, 0, TWO_PI);
            c2d.fill();
        });
        c2d.restore();

        // no-jump zones
        const zone = ZONE_RADIUS * z;
        c2d.save();
        c2d.fillStyle = ink;
        c2d.globalAlpha = 0.06;
        c2d.beginPath();
        c2d.moveTo(star[0] + zone, star[1]);
        c2d.arc(star[0], star[1], zone, 0, TWO_PI);
        lay.items.forEach(function (it) {
            c2d.moveTo(it.p[0] + zone, it.p[1]);
            c2d.arc(it.p[0], it.p[1], zone, 0, TWO_PI);
        });
        c2d.fill();
        c2d.globalAlpha = 0.14;
        c2d.strokeStyle = ink;
        c2d.setLineDash([3, 6]);
        c2d.lineWidth = 1;
        c2d.stroke();
        c2d.restore();
        // orbits and belt
        c2d.save();
        c2d.strokeStyle = ink;
        c2d.globalAlpha = 0.25;
        c2d.lineWidth = 1;
        const seen = new Set();
        const orbitPx = [];
        data.bodies.forEach(function (b) {
            const orbit = Math.round(Math.hypot(b.x, b.y));
            if (seen.has(orbit) || orbit < 1) return;
            seen.add(orbit);
            orbitPx.push(orbit * z);
            c2d.beginPath();
            c2d.arc(star[0], star[1], orbit * z, 0, TWO_PI);
            c2d.stroke();
        });
        c2d.restore();
        const band = system.belt ? [system.belt.r0 * z, system.belt.r1 * z] : null;
        if (system.belt) {
            const mid = (system.belt.r0 + system.belt.r1) / 2 * z;
            const width = Math.max(2, (system.belt.r1 - system.belt.r0) * z);
            c2d.save();
            c2d.strokeStyle = ink;
            c2d.globalAlpha = 0.07;
            c2d.lineWidth = width;
            c2d.beginPath();
            c2d.arc(star[0], star[1], mid, 0, TWO_PI);
            c2d.stroke();
            c2d.globalAlpha = 0.38;
            c2d.setLineDash([1.2, 3.8]);
            c2d.stroke();
            c2d.restore();
        }

        // star
        const sr = Math.max(6, system.star.radius * z);
        const glow = c2d.createRadialGradient(star[0], star[1], 0, star[0], star[1], sr * 2.6);
        glow.addColorStop(0, M.rgba(starColor, 0.95));
        glow.addColorStop(0.38, M.rgba(starColor, 0.5));
        glow.addColorStop(1, M.rgba(starColor, 0));
        c2d.fillStyle = glow;
        c2d.fillRect(star[0] - sr * 2.6, star[1] - sr * 2.6, sr * 5.2, sr * 5.2);
        c2d.fillStyle = starColor;
        c2d.beginPath();
        c2d.arc(star[0], star[1], sr * 0.55, 0, TWO_PI);
        c2d.fill();
        if (system.star.binary) {
            c2d.beginPath();
            c2d.arc(star[0] + sr * 1.05, star[1] - sr * 0.3, sr * 0.3, 0, TWO_PI);
            c2d.fill();
        }

        // bodies: lit spheres from the planet pictures, stations from the model pack
        const names = [];
        lay.items.forEach(function (it) {
            const p = it.p;
            const r = it.r;
            const body = it.b.body;
            if (p[0] < -120 || p[1] < -120 || p[0] > w + 120 || p[1] > h + 120) return;
            const light = Math.atan2(star[1] - p[1], star[0] - p[0]);
            const ringR = Math.max(r + 4, (it.b.r + DOCK_RING) * z);
            if (it.b.dock) {
                c2d.save();
                c2d.strokeStyle = DOCK_COLOR;
                c2d.globalAlpha = 0.8;
                c2d.lineWidth = 1.3;
                c2d.beginPath();
                c2d.arc(p[0], p[1], ringR, 0, TWO_PI);
                c2d.stroke();
                c2d.restore();
            }
            if (body.kind === 'station') {
                if (!stationPicture(c2d, look, body, p[0], p[1], r * 2.3)) stationGlyph(c2d, p[0], p[1], Math.max(4, r * 0.55), accent);
            } else if (body.kind === 'asteroid' && it.b.dock && stationPicture(c2d, look, body, p[0], p[1], r * 2.6)) {
                // the mining rig brings its own rock
            } else if (look.planetArt) {
                safe(function () { look.planetArt.sphere(c2d, body, p[0], p[1], r, { light: light }); }, false);
            } else {
                c2d.fillStyle = ink;
                c2d.beginPath();
                c2d.arc(p[0], p[1], r, 0, TWO_PI);
                c2d.fill();
            }
            names.push({ it: it, b: it.b, p: p, r: r, ringR: it.b.dock ? ringR : 0 });
        });

        // gate
        if (data.gate) {
            const p = P(data.gate.x, data.gate.y);
            c2d.save();
            c2d.strokeStyle = ink;
            c2d.lineWidth = 2;
            c2d.beginPath();
            c2d.arc(p[0], p[1], 10, 0, TWO_PI);
            c2d.stroke();
            c2d.beginPath();
            c2d.arc(p[0], p[1], 5, 0, TWO_PI);
            c2d.stroke();
            for (let i = 0; i < 4; i++) {
                const a = i * Math.PI / 2 + Math.PI / 4;
                c2d.moveTo(p[0] + Math.cos(a) * 10, p[1] + Math.sin(a) * 10);
                c2d.lineTo(p[0] + Math.cos(a) * 15, p[1] + Math.sin(a) * 15);
            }
            c2d.stroke();
            c2d.restore();
        }

        // the nav target of the flight: a diamond, and a dashed line from the ship
        if (data.nav) {
            const navIt = data.nav.id ? lay.byId[data.nav.id] : null;
            const p = navIt ? navIt.p : P(data.nav.x, data.nav.y);
            c2d.save();
            if (data.player) {
                const from = P(data.player.x, data.player.y);
                c2d.strokeStyle = accent;
                c2d.globalAlpha = 0.55;
                c2d.lineWidth = 1.2;
                c2d.setLineDash([5, 5]);
                c2d.beginPath();
                c2d.moveTo(from[0], from[1]);
                c2d.lineTo(p[0], p[1]);
                c2d.stroke();
                c2d.setLineDash([]);
            }
            const rr = navIt ? navIt.r + 9 : 9;
            c2d.globalAlpha = 1;
            c2d.strokeStyle = accent;
            c2d.lineWidth = 2;
            c2d.beginPath();
            c2d.moveTo(p[0], p[1] - rr);
            c2d.lineTo(p[0] + rr, p[1]);
            c2d.lineTo(p[0], p[1] + rr);
            c2d.lineTo(p[0] - rr, p[1]);
            c2d.closePath();
            c2d.stroke();
            c2d.restore();
        }

        // traffic
        data.contacts.forEach(function (c) {
            const p = P(c.x, c.y);
            arrow(c2d, p[0], p[1], c.heading, 5, M.STANCE[c.stance] || M.STANCE.neutral);
        });
        // the player: in flight at the ship's place, docked beside the port's body (outward, heading along the orbit)
        let shipAt = null;
        const ownShip = world.player && world.player.ship ? world.player.ship : null;
        if (data.player) {
            const p = P(data.player.x, data.player.y);
            shipAt = { x: p[0], y: p[1] };
            shipMarker(c2d, look, data.player.hull || (ownShip && ownShip.hull), data.player.livery || (ownShip && ownShip.livery), p[0], p[1], data.player.heading || 0, SHIP_PX);
        } else if (world.loc.dock && world.loc.g === data.g && world.loc.s === data.s && lay.byId[world.loc.dock]) {
            const it = lay.byId[world.loc.dock];
            let ux = it.p[0] - star[0];
            let uy = it.p[1] - star[1];
            const ul = Math.hypot(ux, uy);
            if (ul < 1) {
                ux = 1;
                uy = 0;
            } else {
                ux /= ul;
                uy /= ul;
            }
            const off = it.r * (it.b.body.rings ? 1.7 : 1.15) + SHIP_PX * 0.62 + 4;
            const bx = it.p[0] + ux * off;
            const by = it.p[1] + uy * off;
            const bump = look.motion ? 1 + 0.06 * Math.sin(look.time * TWO_PI) : 1;
            shipAt = { x: bx, y: by };
            shipMarker(c2d, look, ownShip && ownShip.hull, ownShip && ownShip.livery, bx, by, Math.atan2(-uy, ux) + Math.PI / 2, SHIP_PX * bump);
        }

        // marks
        function ringAt(pick, width, color, extra) {
            if (!pick || pick.g !== data.g) return;
            let p = null;
            let rr = 8;
            if (pick.kind === 'body' && lay.byId[pick.bodyId]) {
                const it = lay.byId[pick.bodyId];
                p = it.p;
                rr = Math.max(8, it.r * (it.b.body.kind === 'station' ? 1.25 : 1) + 5);
            } else if (pick.kind === 'ship') {
                const c = data.contacts.find(function (e) { return e.id === pick.entId; });
                if (c) p = P(c.x, c.y);
            } else if (pick.kind === 'gate' && data.gate) {
                p = P(data.gate.x, data.gate.y);
                rr = 15;
            } else if (pick.kind === 'system') {
                p = star;
                rr = sr * 0.9;
            }
            if (!p) return;
            c2d.save();
            c2d.strokeStyle = color;
            c2d.lineWidth = width;
            c2d.beginPath();
            c2d.arc(p[0], p[1], rr + extra, 0, TWO_PI);
            c2d.stroke();
            c2d.restore();
        }
        ringAt(look.hover, 1, ink, 3);
        ringAt(look.sel, 2, accent, 5);

        drawNames(c2d, cam, w, h, data, look, { lay: lay, names: names, star: star, sr: sr, zone: zone, band: band, orbitPx: orbitPx, shipAt: shipAt });
        M.vignette(c2d, w, h);
    }

    // Names: one placement pass for every body (the worlds list names all of them), station and the star. Icons, dock rings, the
    // belt band and other labels are avoided; the orbit lines are avoided too while a free spot exists.
    function drawNames(c2d, cam, w, h, data, look, o) {
        const M = ST.mapMath;
        const z = cam.zoom;
        const star = o.star;
        const sr = o.sr;
        const accent = look.accent;
        const ink = look.ink;
        const placer = M.placer(w, h);
        c2d.font = FONT;
        c2d.textBaseline = 'alphabetic';
        c2d.textAlign = 'left';
        const rings = [];
        o.names.forEach(function (e) {
            const ih = e.r * (e.b.body.kind === 'station' ? 1.3 : (e.b.body.rings ? 2.4 : 1)) + 2;
            e.ih = ih;
            placer.block(e.p[0] - ih, e.p[1] - ih, ih * 2, ih * 2);
            if (e.ringR) rings.push([e.b.body.id, e.p[0], e.p[1], e.ringR]);
        });
        placer.block(star[0] - sr * 1.2, star[1] - sr * 1.2, sr * 2.4, sr * 2.4);
        if (data.gate) {
            const gp = M.toScreen(cam, 'system', w, h, data.gate.x, data.gate.y);
            placer.block(gp[0] - 17, gp[1] - 17, 34, 34);
        }
        if (o.shipAt) placer.block(o.shipAt.x - SHIP_PX * 0.7, o.shipAt.y - SHIP_PX * 0.7, SHIP_PX * 1.4, SHIP_PX * 1.4);
        if (data.nav) {
            const np = M.toScreen(cam, 'system', w, h, data.nav.x, data.nav.y);
            placer.block(np[0] - 15, np[1] - 15, 30, 30);
        }
        const wanted = o.names.slice().sort(function (a, b) {
            const rank = function (e) {
                const id = e.b.body.id;
                if ((look.sel && look.sel.bodyId === id) || (look.hover && look.hover.bodyId === id)) return 0;
                return e.b.dock ? 1 : 2;
            };
            return rank(a) - rank(b);
        });
        const band = o.band;
        wanted.forEach(function (e) {
            const text = e.b.body.name;
            const tw = c2d.measureText(text).width;
            const reach = Math.max(e.ih, e.ringR) + 5;
            const id = e.b.body.id;
            let ux = e.p[0] - star[0];
            let uy = e.p[1] - star[1];
            const ul = Math.hypot(ux, uy) || 1;
            ux /= ul;
            uy /= ul;
            const spots = [];
            [0, 14, 28].forEach(function (extra) {
                const rr = reach + extra;
                const cx = e.p[0] + ux * (rr + (tw / 2) * Math.abs(ux));
                const cy = e.p[1] + uy * (rr + 7 * Math.abs(uy));
                spots.push([e.p[0] + rr, e.p[1] + 4], [e.p[0] - rr - tw, e.p[1] + 4],
                    [e.p[0] - tw / 2, e.p[1] + rr + 11], [e.p[0] - tw / 2, e.p[1] - rr - 3],
                    [e.p[0] + rr * 0.75, e.p[1] + rr * 0.75 + 12], [e.p[0] - rr * 0.75 - tw, e.p[1] + rr * 0.75 + 12],
                    [e.p[0] + rr * 0.75, e.p[1] - rr * 0.75 - 2], [e.p[0] - rr * 0.75 - tw, e.p[1] - rr * 0.75 - 2],
                    [cx - tw / 2, cy + 4]);
            });
            const clearRings = function (x, y, bw, bh) {
                for (let i = 0; i < rings.length; i++) {
                    if (rings[i][0] !== id && M.rectCrossesCircle(x, y, bw, bh, rings[i][1], rings[i][2], rings[i][3])) return true;
                }
                return false;
            };
            const onBand = function (x, y, bw, bh) {
                return !!band && M.rectHitsBand(x - 3, y - 3, bw + 6, bh + 6, star[0], star[1], band[0], band[1]);
            };
            const onOrbit = function (x, y, bw, bh) {
                for (let i = 0; i < o.orbitPx.length; i++) {
                    if (M.rectCrossesCircle(x, y, bw, bh, star[0], star[1], o.orbitPx[i])) return true;
                }
                return false;
            };
            // the thin line back to the body (drawn when the name stands away from it) must not run over the dotted band either
            const leaderOnBand = function (x, y, bw) {
                if (!band) return false;
                const lbx = clamp(e.p[0], x - 2, x + bw + 2);
                const lby = clamp(e.p[1], y - 11, y + 3);
                const lg = Math.hypot(lbx - e.p[0], lby - e.p[1]);
                if (lg <= e.ih + 14) return false;
                for (let k = 0; k <= 10; k++) {
                    const t = k / 10;
                    if (t * lg < e.ih + 3) continue;
                    const d = Math.hypot(e.p[0] + (lbx - e.p[0]) * t - star[0], e.p[1] + (lby - e.p[1]) * t - star[1]);
                    if (d > band[0] - 1 && d < band[1] + 1) return true;
                }
                return false;
            };
            // the near spots first without an orbit line under the text, then every spot with only rings and band kept clear
            const at = placer.place(spots.slice(0, 18), tw, 14, function (x, y, bw, bh) { return clearRings(x, y, bw, bh) || onBand(x, y, bw, bh) || onOrbit(x, y, bw, bh) || leaderOnBand(x, y, bw); }) ||
                placer.place(spots, tw, 14, function (x, y, bw, bh) { return clearRings(x, y, bw, bh) || onBand(x, y, bw, bh) || leaderOnBand(x, y, bw); }) ||
                placer.place(spots, tw, 14, function (x, y, bw, bh) { return clearRings(x, y, bw, bh) || onBand(x, y, bw, bh); });
            if (!at) return;
            // a name that had to move away from its body gets a thin line back to it
            const bx = clamp(e.p[0], at.x - 2, at.x + tw + 2);
            const by = clamp(e.p[1], at.y - 11, at.y + 3);
            const gap = Math.hypot(bx - e.p[0], by - e.p[1]);
            if (gap > e.ih + 14) {
                const lx = (bx - e.p[0]) / gap;
                const ly = (by - e.p[1]) / gap;
                c2d.save();
                c2d.strokeStyle = e.b.dock ? accent : ink;
                c2d.globalAlpha = 0.5;
                c2d.lineWidth = 1;
                c2d.beginPath();
                c2d.moveTo(e.p[0] + lx * (e.ih + 1), e.p[1] + ly * (e.ih + 1));
                c2d.lineTo(bx - lx * 2, by - ly * 2);
                c2d.stroke();
                c2d.restore();
            }
            M.outlined(c2d, text, at.x, at.y, e.b.dock ? accent : ink, SHADE);
        });
        const zoneLabel = look.labels && look.labels['startrader.map.jump_zone'];
        if (zoneLabel && o.zone > 24) {
            const zw = c2d.measureText(zoneLabel).width;
            if (placer.tryPlace(star[0] - zw / 2 - 2, star[1] - o.zone - 17, zw + 4, 14)) {
                c2d.save();
                c2d.globalAlpha = 0.7;
                M.outlined(c2d, zoneLabel, star[0] - zw / 2, star[1] - o.zone - 6, look.dim, SHADE);
                c2d.restore();
            }
        }
        const starName = data.system.name;
        const stw = c2d.measureText(starName).width;
        const sat = placer.place([[star[0] - stw / 2, star[1] + sr * 1.3 + 13], [star[0] - stw / 2, star[1] - sr * 1.3 - 3],
            [star[0] + sr * 1.3 + 3, star[1] + 4], [star[0] - sr * 1.3 - 3 - stw, star[1] + 4]], stw, 14, function (x, y, bw, bh) {
            for (let i = 0; i < rings.length; i++) if (M.rectCrossesCircle(x, y, bw, bh, rings[i][1], rings[i][2], rings[i][3])) return true;
            return false;
        });
        if (sat) M.outlined(c2d, starName, sat.x, sat.y, look.ink, SHADE);
    }

    function systemPoints(data, cam, w, h) {
        const M = ST.mapMath;
        const lay = layoutOf(data, cam, w, h);
        const out = [];
        data.contacts.forEach(function (c) {
            const p = M.toScreen(cam, 'system', w, h, c.x, c.y);
            out.push({ kind: 'ship', g: data.g, s: data.s, entId: c.id, sx: p[0], sy: p[1] });
        });
        lay.items.forEach(function (it) {
            out.push({ kind: 'body', g: data.g, s: data.s, bodyId: it.id, sx: it.p[0], sy: it.p[1], hitR: it.r + 2 });
        });
        if (data.gate) {
            const p = M.toScreen(cam, 'system', w, h, data.gate.x, data.gate.y);
            out.push({ kind: 'gate', g: data.g, s: data.s, sx: p[0], sy: p[1] });
        }
        const sp = M.toScreen(cam, 'system', w, h, 0, 0);
        out.push({ kind: 'system', g: data.g, s: data.s, sx: sp[0], sy: sp[1], hitR: Math.max(6, data.system.star.radius * cam.zoom) });
        return out;
    }

    function systemLocate(data, t) {
        if (t.bodyId && data.bodyPos[t.bodyId]) return data.bodyPos[t.bodyId];
        if (t.home) return data.player ? [data.player.x, data.player.y] : [0, 0];
        return null;
    }

    ST.mapViewModes = ST.mapViewModes || {};
    ST.mapViewModes.system = {
        bounds: function (data) { return data.bounds; },
        data: systemData,
        draw: drawSystem,
        points: systemPoints,
        locate: systemLocate,
        layout: layoutOf
    };
})(typeof window !== 'undefined' ? window : globalThis);
