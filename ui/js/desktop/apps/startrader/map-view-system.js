/* StarTrader map-view-system: system and universe modes of the star map (data, drawing and picking). Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TWO_PI = Math.PI * 2;
    const FONT = '11px "Share Tech Mono", monospace';
    const FONT_SMALL = '10px "Share Tech Mono", monospace';
    const SHADE = 'rgba(6,10,24,0.78)';
    const ZONE_RADIUS = 2500;
    const DOCK_RING = 400;
    const GATE_MAX = 19800;
    const PAD_UNIVERSE = 60;
    const DOCK_COLOR = '#f2a93b';

    function clamp(v, lo, hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    // A body is never drawn smaller than a readable disc; gas giants stay the largest.
    function minDisc(body) {
        if (body.kind === 'gasgiant') return 8;
        if (body.kind === 'asteroid' || (typeof body.parent === 'number' && body.parent >= 0)) return 4;
        return 5.5;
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
            bounds: { x0: -extent, y0: -extent, x1: extent, y1: extent }, specks: specks, contacts: [], player: null
        };
        if (live && ST.sim) {
            const list = safe(function () { return ST.sim.contacts(sim); }, []) || [];
            list.forEach(function (c) {
                if (c.kind !== 'ship') return;
                const ent = safe(function () { return ST.sim.ent(sim, c.id); }, null);
                data.contacts.push({ id: c.id, x: c.x, y: c.y, stance: c.stance || 'neutral', heading: ent ? ent.heading : 0, name: c.name });
            });
            const me = safe(function () { return ST.sim.player(sim); }, null);
            if (me) data.player = { x: me.x, y: me.y, heading: me.heading };
            const nav = sim.nav;
            if (nav && nav.kind) {
                const at = nav.kind === 'body' && bodyPos[nav.id] ? bodyPos[nav.id] : (Number.isFinite(nav.x) && Number.isFinite(nav.y) && (nav.x || nav.y) ? [nav.x, nav.y] : null);
                if (at) data.nav = { x: at[0], y: at[1], id: nav.id || null };
            }
        }
        return data;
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
    function stationPicture(c2d, look, body, x, y, r) {
        const art = look.propArt;
        if (!art || typeof art.stationProp !== 'function' || typeof art.draw !== 'function') return false;
        return safe(function () {
            const id = art.stationProp(body);
            return art.draw(c2d, id, x, y, { length: clamp(r * 2 + 12, 22, 56) }) === true;
        }, false);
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
        data.bodies.forEach(function (b) {
            const p = P(b.x, b.y);
            c2d.moveTo(p[0] + zone, p[1]);
            c2d.arc(p[0], p[1], zone, 0, TWO_PI);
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
        data.bodies.forEach(function (b) {
            const orbit = Math.round(Math.hypot(b.x, b.y));
            if (seen.has(orbit) || orbit < 1) return;
            seen.add(orbit);
            c2d.beginPath();
            c2d.arc(star[0], star[1], orbit * z, 0, TWO_PI);
            c2d.stroke();
        });
        c2d.restore();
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

        // bodies
        const names = [];
        data.bodies.forEach(function (b) {
            const p = P(b.x, b.y);
            if (p[0] < -80 || p[1] < -80 || p[0] > w + 80 || p[1] > h + 80) return;
            const r = clamp(Math.max(minDisc(b.body), b.r * z), 3, 2000);
            const light = Math.atan2(star[1] - p[1], star[0] - p[0]);
            if (b.dock) {
                c2d.save();
                c2d.strokeStyle = DOCK_COLOR;
                c2d.globalAlpha = 0.8;
                c2d.lineWidth = 1.3;
                c2d.beginPath();
                c2d.arc(p[0], p[1], Math.max(r + 4, (b.r + DOCK_RING) * z), 0, TWO_PI);
                c2d.stroke();
                c2d.restore();
            }
            if (b.body.kind === 'station') {
                if (!stationPicture(c2d, look, b.body, p[0], p[1], r)) stationGlyph(c2d, p[0], p[1], Math.max(4, Math.min(r, 9)), accent);
            } else if (look.planetArt) {
                safe(function () { look.planetArt.sphere(c2d, b.body, p[0], p[1], r, { light: light }); }, false);
                if (b.body.kind === 'asteroid' && b.dock) stationPicture(c2d, look, b.body, p[0], p[1], r);
            } else {
                c2d.fillStyle = ink;
                c2d.beginPath();
                c2d.arc(p[0], p[1], r, 0, TWO_PI);
                c2d.fill();
            }
            names.push({ b: b, p: p, r: r });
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
            const p = P(data.nav.x, data.nav.y);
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
            const rr = Math.max(13, (data.bodyPos[data.nav.id] ? 13 : 9));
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
        if (data.player) {
            const p = P(data.player.x, data.player.y);
            c2d.save();
            c2d.strokeStyle = 'rgba(6,10,24,0.9)';
            c2d.lineWidth = 2;
            arrow(c2d, p[0], p[1], data.player.heading, 8, accent);
            c2d.restore();
        } else if (world.loc.dock && world.loc.g === data.g && world.loc.s === data.s && data.bodyPos[world.loc.dock]) {
            const pos = data.bodyPos[world.loc.dock];
            const p = P(pos[0], pos[1]);
            const bump = look.motion ? 1 + 0.18 * Math.sin(look.time * TWO_PI) : 1;
            c2d.save();
            c2d.fillStyle = accent;
            c2d.strokeStyle = '#10141c';
            c2d.beginPath();
            c2d.moveTo(p[0], p[1] - 14 + 6 * bump);
            c2d.lineTo(p[0] - 6, p[1] - 14 - 5 * bump);
            c2d.lineTo(p[0] + 6, p[1] - 14 - 5 * bump);
            c2d.closePath();
            c2d.fill();
            c2d.stroke();
            c2d.restore();
        }

        // marks
        function ringAt(pick, width, color, extra) {
            if (!pick || pick.g !== data.g) return;
            let p = null;
            let rr = 8;
            if (pick.kind === 'body' && data.bodyPos[pick.bodyId]) {
                const pos = data.bodyPos[pick.bodyId];
                p = P(pos[0], pos[1]);
                const b = data.bodies.find(function (e) { return e.body.id === pick.bodyId; });
                rr = Math.max(8, (b ? Math.max(minDisc(b.body), b.r * z) : 4) + 5);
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

        // names: one placement pass for every body, station and the star; icons, rings and other labels are avoided
        const placer = M.placer(w, h);
        c2d.font = FONT;
        c2d.textBaseline = 'alphabetic';
        c2d.textAlign = 'left';
        const rings = [];
        const iconHalf = function (e) {
            const pic = e.b.body.kind === 'station' || (e.b.body.kind === 'asteroid' && e.b.dock);
            return Math.max(e.r, pic ? clamp(e.r * 2 + 12, 22, 56) / 2 : 0) + 2;
        };
        names.forEach(function (e) {
            const ih = iconHalf(e);
            placer.block(e.p[0] - ih, e.p[1] - ih, ih * 2, ih * 2);
            if (e.b.dock) rings.push([e.b.body.id, e.p[0], e.p[1], Math.max(e.r + 4, (e.b.r + DOCK_RING) * z)]);
        });
        placer.block(star[0] - sr * 1.2, star[1] - sr * 1.2, sr * 2.4, sr * 2.4);
        if (data.gate) {
            const gp = P(data.gate.x, data.gate.y);
            placer.block(gp[0] - 17, gp[1] - 17, 34, 34);
        }
        if (data.player) {
            const pp = P(data.player.x, data.player.y);
            placer.block(pp[0] - 10, pp[1] - 10, 20, 20);
        }
        if (data.nav) {
            const np = P(data.nav.x, data.nav.y);
            placer.block(np[0] - 15, np[1] - 15, 30, 30);
        }
        const wanted = names.filter(function (e) {
            const id = e.b.body.id;
            const picked = (look.sel && look.sel.bodyId === id) || (look.hover && look.hover.bodyId === id);
            return picked || e.b.dock || z >= 3 * cam.z0;
        }).sort(function (a, b) {
            const pa = (look.sel && look.sel.bodyId === a.b.body.id) ? 0 : (a.b.dock ? 1 : 2);
            const pb = (look.sel && look.sel.bodyId === b.b.body.id) ? 0 : (b.b.dock ? 1 : 2);
            return pa - pb;
        });
        wanted.forEach(function (e) {
            const text = e.b.body.name;
            const tw = c2d.measureText(text).width;
            const reach = Math.max(iconHalf(e), e.b.dock ? Math.max(e.r + 4, (e.b.r + DOCK_RING) * z) : 0) + 5;
            const id = e.b.body.id;
            const spots = [
                [e.p[0] + reach, e.p[1] + 4], [e.p[0] - reach - tw, e.p[1] + 4],
                [e.p[0] - tw / 2, e.p[1] + reach + 11], [e.p[0] - tw / 2, e.p[1] - reach - 3],
                [e.p[0] + reach * 0.75, e.p[1] + reach * 0.75 + 12], [e.p[0] - reach * 0.75 - tw, e.p[1] + reach * 0.75 + 12],
                [e.p[0] + reach * 0.75, e.p[1] - reach * 0.75 - 2], [e.p[0] - reach * 0.75 - tw, e.p[1] - reach * 0.75 - 2]
            ];
            const at = placer.place(spots, tw, 14, function (x, y, bw, bh) {
                for (let i = 0; i < rings.length; i++) {
                    if (rings[i][0] !== id && M.rectCrossesCircle(x, y, bw, bh, rings[i][1], rings[i][2], rings[i][3])) return true;
                }
                return false;
            });
            if (at) M.outlined(c2d, text, at.x, at.y, e.b.dock ? accent : ink, SHADE);
        });
        const zoneLabel = look.labels && look.labels['startrader.map.jump_zone'];
        if (zoneLabel && zone > 24) {
            const zw = c2d.measureText(zoneLabel).width;
            if (placer.tryPlace(star[0] - zw / 2 - 2, star[1] - zone - 17, zw + 4, 14)) {
                c2d.save();
                c2d.globalAlpha = 0.7;
                M.outlined(c2d, zoneLabel, star[0] - zw / 2, star[1] - zone - 6, look.dim, SHADE);
                c2d.restore();
            }
        }
        const starName = system.name;
        const stw = c2d.measureText(starName).width;
        const sat = placer.place([[star[0] - stw / 2, star[1] + sr * 1.3 + 13], [star[0] - stw / 2, star[1] - sr * 1.3 - 3],
            [star[0] + sr * 1.3 + 3, star[1] + 4], [star[0] - sr * 1.3 - 3 - stw, star[1] + 4]], stw, 14);
        if (sat) M.outlined(c2d, starName, sat.x, sat.y, look.ink, SHADE);
        M.vignette(c2d, w, h);
    }

    function systemPoints(data, cam, w, h) {
        const M = ST.mapMath;
        const out = [];
        data.contacts.forEach(function (c) {
            const p = M.toScreen(cam, 'system', w, h, c.x, c.y);
            out.push({ kind: 'ship', g: data.g, s: data.s, entId: c.id, sx: p[0], sy: p[1] });
        });
        data.bodies.forEach(function (b) {
            const p = M.toScreen(cam, 'system', w, h, b.x, b.y);
            out.push({ kind: 'body', g: data.g, s: data.s, bodyId: b.body.id, sx: p[0], sy: p[1], hitR: Math.max(minDisc(b.body), b.r * cam.zoom) });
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

    // ---- universe mode ----------------------------------------------------------------------------------

    function universeData(world) {
        const universe = ST.galaxy.universe(world.seed);
        const stubs = universe.galaxies;
        const scale = ST.mapMath.universeScale(stubs);
        const pos = stubs.map(function (stub) { return [stub.mx * scale, stub.my * scale]; });
        return {
            mode: 'universe', universe: universe, stubs: stubs, pos: pos,
            bounds: { x0: -PAD_UNIVERSE, y0: -PAD_UNIVERSE, x1: 1000 + PAD_UNIVERSE, y1: 1000 + PAD_UNIVERSE }
        };
    }

    function sizeNorm(stub) {
        const v = Number(stub.size);
        if (!Number.isFinite(v)) return 0.5;
        return v <= 1 ? clamp(v, 0, 1) : clamp((v - 60) / 50, 0, 1);
    }

    function shapeGlyph(c2d, shape, x, y, r, pal, seedAngle) {
        const M = ST.mapMath;
        const halo = c2d.createRadialGradient(x, y, 0, x, y, r * 1.9);
        halo.addColorStop(0, M.rgba(pal.a, 0.5));
        halo.addColorStop(1, M.rgba(pal.a, 0));
        c2d.fillStyle = halo;
        c2d.fillRect(x - r * 1.9, y - r * 1.9, r * 3.8, r * 3.8);
        c2d.strokeStyle = pal.b;
        c2d.fillStyle = pal.a;
        c2d.lineWidth = Math.max(1.2, r * 0.22);
        c2d.lineCap = 'round';
        function arcs(n, span, rad, core) {
            for (let i = 0; i < n; i++) {
                const a0 = seedAngle + i * TWO_PI / n;
                c2d.beginPath();
                c2d.arc(x, y, rad, a0, a0 + span);
                c2d.stroke();
            }
            c2d.beginPath();
            c2d.arc(x, y, r * core, 0, TWO_PI);
            c2d.fill();
        }
        if (shape === 'spiral2') {
            arcs(2, Math.PI * 0.85, r * 0.8, 0.34);
        } else if (shape === 'spiral4') {
            arcs(4, Math.PI * 0.42, r * 0.8, 0.3);
        } else if (shape === 'barred') {
            c2d.beginPath();
            c2d.moveTo(x + Math.cos(seedAngle) * r * 0.7, y + Math.sin(seedAngle) * r * 0.7);
            c2d.lineTo(x - Math.cos(seedAngle) * r * 0.7, y - Math.sin(seedAngle) * r * 0.7);
            c2d.stroke();
            for (let i = 0; i < 2; i++) {
                const a0 = seedAngle + i * Math.PI;
                const ex = x + Math.cos(a0) * r * 0.7;
                const ey = y + Math.sin(a0) * r * 0.7;
                c2d.beginPath();
                c2d.arc(ex - Math.cos(a0 + Math.PI / 2) * r * 0.6, ey - Math.sin(a0 + Math.PI / 2) * r * 0.6, r * 0.6, a0 + Math.PI * 0.5, a0 + Math.PI * 1.2);
                c2d.stroke();
            }
            c2d.beginPath();
            c2d.arc(x, y, r * 0.28, 0, TWO_PI);
            c2d.fill();
        } else if (shape === 'elliptical') {
            c2d.save();
            c2d.translate(x, y);
            c2d.rotate(seedAngle);
            c2d.beginPath();
            c2d.ellipse(0, 0, r * 0.95, r * 0.55, 0, 0, TWO_PI);
            c2d.globalAlpha = 0.75;
            c2d.fill();
            c2d.globalAlpha = 1;
            c2d.beginPath();
            c2d.ellipse(0, 0, r * 0.95, r * 0.55, 0, 0, TWO_PI);
            c2d.stroke();
            c2d.restore();
        } else if (shape === 'ring') {
            c2d.beginPath();
            c2d.arc(x, y, r * 0.8, 0, TWO_PI);
            c2d.stroke();
            c2d.beginPath();
            c2d.arc(x, y, r * 0.2, 0, TWO_PI);
            c2d.fill();
        } else if (shape === 'cluster') {
            for (let i = 0; i < 7; i++) {
                const a = seedAngle + i * 2.4;
                const d = r * (0.18 + (i % 3) * 0.28);
                c2d.beginPath();
                c2d.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.16 + (i % 2) * 0.06), 0, TWO_PI);
                c2d.fill();
            }
        } else {
            for (let i = 0; i < 3; i++) {
                const a = seedAngle + i * 2.1;
                c2d.beginPath();
                c2d.arc(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42, r * (0.34 - i * 0.05), 0, TWO_PI);
                c2d.globalAlpha = 0.8;
                c2d.fill();
            }
            c2d.globalAlpha = 1;
        }
    }

    function drawUniverse(c2d, cam, w, h, data, look) {
        const M = ST.mapMath;
        const world = look.world;
        const k = cam.zoom / cam.z0;
        const P = function (i) { return M.toScreen(cam, 'universe', w, h, data.pos[i][0], data.pos[i][1]); };
        const scr = data.stubs.map(function (stub, i) { return P(i); });
        const cur = world.loc.g;
        const known = world.known || {};
        const course = look.course;

        M.backdrop(c2d, cam, w, h, look, 'map-universe', '#050816', 500, 500);

        // links
        c2d.save();
        c2d.strokeStyle = look.ink;
        c2d.globalAlpha = 0.22;
        c2d.lineWidth = 1;
        c2d.beginPath();
        data.stubs.forEach(function (stub, i) {
            stub.links.forEach(function (j) {
                if (j > i) {
                    c2d.moveTo(scr[i][0], scr[i][1]);
                    c2d.lineTo(scr[j][0], scr[j][1]);
                }
            });
        });
        c2d.stroke();
        c2d.restore();

        // planned gate route
        if (course && course.toG !== null && course.toG !== undefined && ST.course) {
            const gp = ST.course.galaxyPath(data.universe, cur, course.toG);
            if (gp && gp.length > 1) {
                c2d.save();
                c2d.strokeStyle = look.accent;
                c2d.lineWidth = 2.5;
                c2d.setLineDash([8, 6]);
                c2d.lineDashOffset = look.motion ? -((look.time * 28) % 14) : 0;
                c2d.beginPath();
                gp.forEach(function (g, i) {
                    if (i === 0) c2d.moveTo(scr[g][0], scr[g][1]);
                    else c2d.lineTo(scr[g][0], scr[g][1]);
                });
                c2d.stroke();
                c2d.restore();
            }
        }

        // galaxies
        const order = data.stubs.map(function (stub, i) { return i; });
        const rOf = function (stub) { return (4 + 6 * sizeNorm(stub)) * Math.sqrt(Math.min(2.5, k)); };
        order.forEach(function (i) {
            const stub = data.stubs[i];
            const p = scr[i];
            if (p[0] < -40 || p[1] < -40 || p[0] > w + 40 || p[1] > h + 40) return;
            c2d.save();
            c2d.globalAlpha = known[i] ? 1 : 0.5;
            shapeGlyph(c2d, stub.shape, p[0], p[1], rOf(stub), stub.palette, (i * 0.7) % TWO_PI);
            c2d.restore();
        });

        // marks
        function ring(pick, width, color, extra) {
            if (!pick || pick.kind !== 'galaxy' || !scr[pick.g]) return;
            const p = scr[pick.g];
            c2d.save();
            c2d.strokeStyle = color;
            c2d.lineWidth = width;
            c2d.beginPath();
            c2d.arc(p[0], p[1], rOf(data.stubs[pick.g]) + extra, 0, TWO_PI);
            c2d.stroke();
            c2d.restore();
        }
        ring({ kind: 'galaxy', g: cur }, 2, look.accent, 4);
        ring(look.hover, 1, look.ink, 3);
        ring(look.sel, 2, look.ink, 6);

        // names
        const cand = new Map();
        function add(g, pri) {
            if (!cand.has(g) || cand.get(g) > pri) cand.set(g, pri);
        }
        add(cur, 0);
        if (look.sel && look.sel.kind === 'galaxy') add(look.sel.g, 1);
        if (look.hover && look.hover.kind === 'galaxy') add(look.hover.g, 2);
        Object.keys(known).forEach(function (g) { add(Number(g), 3); });
        if (cam.zoom >= 1.3 * cam.z0) data.stubs.forEach(function (stub, i) { add(i, 4); });
        const placer = M.placer(w, h);
        c2d.font = FONT;
        c2d.textBaseline = 'alphabetic';
        c2d.textAlign = 'left';
        Array.from(cand.entries()).sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; }).forEach(function (e) {
            const stub = data.stubs[e[0]];
            const p = scr[e[0]];
            if (!stub || p[0] < -40 || p[1] < -20 || p[0] > w + 40 || p[1] > h + 20) return;
            const tw = c2d.measureText(stub.name).width;
            const r = rOf(stub);
            const spots = [[p[0] - tw / 2, p[1] + r + 14], [p[0] - tw / 2, p[1] - r - 7], [p[0] + r + 6, p[1] + 4], [p[0] - r - 6 - tw, p[1] + 4]];
            for (let i = 0; i < spots.length; i++) {
                if (placer.tryPlace(spots[i][0] - 2, spots[i][1] - 11, tw + 4, 14)) {
                    M.outlined(c2d, stub.name, spots[i][0], spots[i][1], e[1] === 0 ? look.accent : look.ink, SHADE);
                    break;
                }
            }
        });
        M.vignette(c2d, w, h);
    }

    function universePoints(data, cam, w, h) {
        const M = ST.mapMath;
        const k = cam.zoom / cam.z0;
        return data.stubs.map(function (stub, i) {
            const p = M.toScreen(cam, 'universe', w, h, data.pos[i][0], data.pos[i][1]);
            return { kind: 'galaxy', g: i, sx: p[0], sy: p[1], hitR: (4 + 6 * sizeNorm(stub)) * Math.sqrt(Math.min(2.5, k)) + 4 };
        });
    }

    ST.mapViewModes = ST.mapViewModes || {};
    ST.mapViewModes.system = {
        bounds: function (data) { return data.bounds; },
        data: systemData,
        draw: drawSystem,
        points: systemPoints,
        locate: systemLocate
    };
    ST.mapViewModes.universe = {
        bounds: function (data) { return data.bounds; },
        data: universeData,
        draw: drawUniverse,
        points: universePoints,
        locate: function (data, t) {
            return typeof t.g === 'number' && data.pos[t.g] ? data.pos[t.g] : null;
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
