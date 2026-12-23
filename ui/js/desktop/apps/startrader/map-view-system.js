/* StarTrader map-view-system: system mode of the star map (data, body layout, drawing and picking). The universe mode lives in map-view-universe.js. Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TWO_PI = Math.PI * 2;
    const FONT = '11px "Share Tech Mono", monospace';
    const SHADE = 'rgba(6,10,24,0.78)';
    const ZONE_FALLBACK = 2500; // the core's JUMP_CLEAR, read from ST.sim.C when the core is there
    const DOCK_RING = 400;
    const PAD = 6; // the least air between two drawn bodies
    const SR_MIN = 16; // the least drawn star radius in pixels (its disc is CORE_K of it): a star always reads as a star
    const CORE_K = 0.55; // the star's drawn disc, as a share of its radius in pixels
    const COMPANION_AT = 2.5; // G8: the companion's centre in star radii (+x of the simulation plane) ...
    const COMPANION_R = 0.6; // ... and its radius in star radii
    const GATE_MAX = 19800;
    const DOCK_COLOR = '#f2a93b';
    const SHIP_PX = 26;
    const FIELD_PX = 17;
    const LAIR_PX = 14;
    const RIM_PX = 14; // how far a mark on the rim of the chart keeps from the edge
    const SPREAD_PX = 46; // a field drawn larger than this shows every rock at its own place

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
            bounds: { x0: -extent, y0: -extent, x1: extent, y1: extent }, specks: specks, contacts: [], player: null, lay: null,
            field: safe(function () { return ST.mapModel.fieldOf(world, g, s, sim); }, null), lair: safe(function () { return ST.mapModel.lairOf(world, g, s, sim); }, null)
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

    function jumpClear() {
        const C = ST.sim && ST.sim.C;
        return C && Number.isFinite(C.JUMP_CLEAR) ? C.JUMP_CLEAR : ZONE_FALLBACK;
    }

    function stationLikeOf(b) {
        return b.body.kind === 'station' || (b.body.kind === 'asteroid' && !!b.dock);
    }

    // The chart is a chart, not a scale drawing: where the true orbits would draw bodies on each other or on the star (a red dwarf with
    // close orbits), the distances from the star are stretched just enough to keep every orbit clear of the star and of the next
    // orbit. The stretch is one increasing function of the distance from the star (anchors: the star's clearance, each orbit of a
    // planet or moon, the two edges of the belt), so order and directions stay true, and so does "inside or outside a ring round the star".
    function radialMap(items, system, z, starClear) {
        const anchors = [];
        items.forEach(function (it) {
            if (stationLikeOf(it.b)) return;
            anchors.push({ t: Math.hypot(it.b.x, it.b.y) * z, rad: it.r * (it.b.body.rings ? 1.5 : 1), belt: -1 });
        });
        if (system.belt) {
            anchors.push({ t: system.belt.r0 * z, rad: 0, belt: 0 });
            anchors.push({ t: system.belt.r1 * z, rad: 0, belt: 1 });
        }
        anchors.sort(function (a, b) { return a.t - b.t || a.belt - b.belt; });
        const merged = [];
        anchors.forEach(function (a) {
            const back = merged[merged.length - 1];
            if (back && a.belt < 0 && back.belt < 0 && Math.abs(a.t - back.t) < 0.5) back.rad = Math.max(back.rad, a.rad); // one orbit, the larger body counts
            else merged.push({ t: a.t, rad: a.rad, belt: a.belt });
        });
        const T = [0];
        const D = [0];
        let prevD = 0;
        let prevRad = starClear;
        let first = true;
        let beltT = 0;
        let beltD = 0;
        let shift = 0;
        merged.forEach(function (a) {
            let need = prevD + prevRad + a.rad + (first ? 0 : PAD);
            if (a.belt === 0) beltT = a.t;
            if (a.belt === 1) need = Math.max(need, beltD + (a.t - beltT));
            const d = Math.max(a.t, need);
            if (a.belt === 0) beltD = d;
            T.push(a.t);
            D.push(d);
            shift = Math.max(shift, d - a.t);
            prevD = d;
            prevRad = a.rad;
            first = false;
        });
        if (shift <= 4) {
            // drawn apart by a few pixels at most: the true chart stands
            const same = function (d) { return d; };
            same.shift = 0;
            same.outer = 0;
            return same;
        }
        const n = T.length;
        const last = D[n - 1] - T[n - 1];
        const fn = function (d) {
            if (!(d > 0)) return 0;
            if (d >= T[n - 1]) return d + last;
            for (let i = 1; i < n; i++) {
                if (d <= T[i]) {
                    const k = (d - T[i - 1]) / ((T[i] - T[i - 1]) || 1);
                    return D[i - 1] + k * (D[i] - D[i - 1]);
                }
            }
            return d;
        };
        fn.shift = shift;
        fn.outer = last; // the stretch beyond the outermost orbit, in pixels
        return fn;
    }

    // The mining field and the lair, at a size a player can read. Where a mark would sit on a body, the gate or the star it slides along its
    // own orbit to the nearest free place (never far; a field drawn at its true size stays where it is). A mark outside the chart waits on its
    // rim, in its true direction from the middle, with `off` as the angle its pointer shows.
    function marksOf(data, lay, z, f, w, h) {
        const out = [];
        const busy = lay.items.map(function (it) { return [it.p[0], it.p[1], it.r * (it.b.body.rings ? 1.7 : (it.b.dock ? 1.3 : 1)) + (it.b.dock ? 5 : 0)]; });
        busy.push([lay.star[0], lay.star[1], lay.starClear]);
        if (data.gate) busy.push(lay.pos(data.gate.x, data.gate.y).concat(15));
        [['field', data.field, FIELD_PX], ['lair', data.lair, LAIR_PX]].forEach(function (e) {
            const at = e[1];
            if (!at) return;
            const size = e[2] * clamp(f, 0.72, 1.35);
            const real = lay.pos(at.x, at.y);
            const wide = at.r * z;
            const inside = real[0] > -wide && real[1] > -wide && real[0] < w + wide && real[1] < h + wide;
            const spread = e[0] === 'field' && wide > SPREAD_PX && inside;
            const r = spread ? wide : size;
            const fit = function (x, y) { return rim(x, y, w, h, r + RIM_PX); };
            const p = spread ? real : freeSpot(busy, lay.star, real, r, fit);
            const off = !spread && (real[0] < 0 || real[1] < 0 || real[0] > w || real[1] > h) ? Math.atan2(real[1] - p[1], real[0] - p[0]) : null;
            out.push({ kind: e[0], p: p, r: r, spread: spread, off: off });
            busy.push([p[0], p[1], r]);
        });
        return out;
    }

    // The point itself, or where its line from the middle of the chart meets the rim (gap: how far the rim keeps from the edge).
    function rim(x, y, w, h, gap) {
        const dx = x - w / 2;
        const dy = y - h / 2;
        const k = Math.min(1, Math.max(1, w / 2 - gap) / Math.max(1e-6, Math.abs(dx)), Math.max(1, h / 2 - gap) / Math.max(1e-6, Math.abs(dy)));
        return [w / 2 + dx * k, h / 2 + dy * k];
    }

    function freeSpot(busy, star, p, r, fit) {
        const d = Math.hypot(p[0] - star[0], p[1] - star[1]);
        const a = Math.atan2(p[1] - star[1], p[0] - star[0]);
        for (let i = 0; i < 24 && d > 1; i++) {
            const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 6 / d;
            const q = fit(star[0] + Math.cos(b) * d, star[1] + Math.sin(b) * d);
            if (busy.every(function (o) { return Math.hypot(o[0] - q[0], o[1] - q[1]) >= o[2] + r + 3; })) return q;
        }
        return fit(p[0], p[1]);
    }

    function markOf(lay, kind) {
        return lay.marks.find(function (m) { return m.kind === kind; }) || null;
    }

    function layoutOf(data, cam, w, h) {
        const key = w + 'x' + h + '|' + cam.cx + '|' + cam.cy + '|' + cam.zoom;
        if (data.lay && data.lay.key === key) return data.lay;
        const M = ST.mapMath;
        const z = cam.zoom;
        // the drawn sizes follow the zoom a little and the size of the frame a lot (a small chart gets smaller spheres)
        const f = clamp(Math.sqrt(z / cam.z0), 0.85, 2) * clamp(Math.min(w, h) / 440, 0.5, 1.1);
        const star = M.toScreen(cam, 'system', w, h, 0, 0);
        const sr = Math.max(SR_MIN, data.system.star.radius * z);
        const starClear = sr * CORE_K * (data.system.star.binary ? COMPANION_AT + COMPANION_R : 1) + 8;
        const items = data.bodies.map(function (b, idx) {
            const p = M.toScreen(cam, 'system', w, h, b.x, b.y);
            return { b: b, idx: idx, id: b.body.id, p: p, r: clamp(Math.max(nominalR(b.body) * f, b.r * z), 3, 2000), true_: [p[0], p[1]], moved: false, flex: b.r * z < nominalR(b.body) * f };
        });
        const radial = radialMap(items, data.system, z, starClear);
        const warped = radial.shift > 0;
        // every point of the chart (a body, the ship, traffic, the gate) is stretched the same way
        const pos = function (x, y) {
            const p = M.toScreen(cam, 'system', w, h, x, y);
            if (!warped) return p;
            const dx = p[0] - star[0];
            const dy = p[1] - star[1];
            const d = Math.hypot(dx, dy);
            if (d < 1e-6) return p;
            const k = radial(d) / d;
            return [star[0] + dx * k, star[1] + dy * k];
        };
        if (warped) {
            items.forEach(function (it) {
                it.p = pos(it.b.x, it.b.y);
                it.true_ = [it.p[0], it.p[1]];
            });
        }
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
        const b0 = belt ? radial(belt.r0 * z) : 0;
        const b1 = belt ? radial(belt.r1 * z) : 0;
        if (belt) {
            items.forEach(function (it) {
                // a mining rig (a docked rock) is a station too: its icon and ring leave the band
                if (it.b.body.kind !== 'station' && !(it.b.body.kind === 'asteroid' && it.b.dock)) return;
                const dx = it.p[0] - star[0];
                const dy = it.p[1] - star[1];
                const d = Math.hypot(dx, dy) || 1;
                // the dock ring (1.25 r + 5) and the halo of the icon stay clear of the dotted band as well
                const pad = it.r * 1.25 + 12;
                if (d + pad > b0 && d - pad < b1) {
                    const to = (d - b0) < (b1 - d) ? Math.max(b0 - pad, starClear + pad) : b1 + pad;
                    it.p = [star[0] + dx / d * to, star[1] + dy / d * to];
                    it.moved = true;
                }
            });
        }
        // a station never sits on another body's disc or ring: it moves to the nearest free spot around its parent (or where it is)
        const stationLike = function (it) { return stationLikeOf(it.b); };
        const discR = function (o) { return o.r * (o.b.body.rings ? 2.1 : 1); };
        const b0s = b0;
        const b1s = b1;
        items.forEach(function (it) {
            if (!stationLike(it)) return;
            const mine = it.r * 1.25 + 6;
            const hits = function (x, y) {
                for (let i = 0; i < items.length; i++) {
                    const o = items[i];
                    if (o === it) continue;
                    if (Math.hypot(x - o.p[0], y - o.p[1]) < discR(o) + mine + (stationLike(o) ? it.r * 0.4 : 0)) return true;
                }
                if (Math.hypot(x - star[0], y - star[1]) < mine + starClear) return true; // never on the star (or its companion)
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
            for (let k = 0; k < 8; k++) {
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
            // nothing free around it: at least off the star, in its own direction
            const sd = Math.hypot(it.p[0] - star[0], it.p[1] - star[1]);
            if (sd < mine + starClear) {
                const ux = sd < 0.5 ? 1 : (it.p[0] - star[0]) / sd;
                const uy = sd < 0.5 ? 0 : (it.p[1] - star[1]) / sd;
                it.p = [star[0] + ux * (mine + starClear + 2), star[1] + uy * (mine + starClear + 2)];
                it.moved = true;
            }
        });
        const byId = {};
        items.forEach(function (it) { byId[it.id] = it; });
        // the orbit lines and the belt band as drawn, and the stretch itself for the ring round the star
        const orbits = [];
        const seenOrbit = new Set();
        data.bodies.forEach(function (b) {
            const orbit = Math.round(Math.hypot(b.x, b.y));
            if (seenOrbit.has(orbit) || orbit < 1) return;
            seenOrbit.add(orbit);
            orbits.push(radial(orbit * z));
        });
        const lay = { items: items, star: star, starClear: starClear, pos: pos };
        const marks = marksOf(data, lay, z, f, w, h);
        data.lay = { key: key, marks: marks, items: items, byId: byId, star: star, pos: pos, radial: radial, warped: warped, orbits: orbits, band: belt ? [b0, b1] : null, starClear: starClear, sr: sr };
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
        const Q = lay.pos; // a place of the simulation on the chart, drawn apart near the star like the bodies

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

        // no-jump zones: the core refuses a jump within (radius + JUMP_CLEAR) of the star and of every body, round its true place. On a
        // chart drawn apart near the star only the star's zone is drawn (round the star, so "inside" stays true under the stretch).
        const clear = jumpClear();
        const zone = lay.radial((system.star.radius + clear) * z);
        c2d.save();
        c2d.fillStyle = ink;
        c2d.globalAlpha = 0.06;
        c2d.beginPath();
        c2d.moveTo(star[0] + zone, star[1]);
        c2d.arc(star[0], star[1], zone, 0, TWO_PI);
        if (!lay.warped) {
            data.bodies.forEach(function (b) {
                if (b.body.kind === 'gate') return;
                const p = P(b.x, b.y);
                const rr = (b.r + clear) * z;
                c2d.moveTo(p[0] + rr, p[1]);
                c2d.arc(p[0], p[1], rr, 0, TWO_PI);
            });
        }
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
        const orbitPx = lay.orbits;
        orbitPx.forEach(function (rr) {
            c2d.beginPath();
            c2d.arc(star[0], star[1], rr, 0, TWO_PI);
            c2d.stroke();
        });
        c2d.restore();
        const band = lay.band;
        if (band) {
            const mid = (band[0] + band[1]) / 2;
            const width = Math.max(2, band[1] - band[0]);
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
        const sr = lay.sr;
        const glow = c2d.createRadialGradient(star[0], star[1], 0, star[0], star[1], sr * 2.6);
        glow.addColorStop(0, M.rgba(starColor, 0.95));
        glow.addColorStop(0.38, M.rgba(starColor, 0.5));
        glow.addColorStop(1, M.rgba(starColor, 0));
        c2d.fillStyle = glow;
        c2d.fillRect(star[0] - sr * 2.6, star[1] - sr * 2.6, sr * 5.2, sr * 5.2);
        c2d.fillStyle = starColor;
        c2d.beginPath();
        c2d.arc(star[0], star[1], sr * CORE_K, 0, TWO_PI);
        c2d.fill();
        if (system.star.binary) {
            // G8: the companion, as in the other views: a disc of 0.6 star radii, its centre 2.5 star radii from the star's centre in +x
            // (the drawn disc stands for the star's radius), in the star's colour darkened by a fifth
            const vr = sr * CORE_K;
            const cc = ST.util.mixHex(starColor, '#000000', 0.2);
            const cx = star[0] + COMPANION_AT * vr;
            const cg = c2d.createRadialGradient(cx, star[1], 0, cx, star[1], vr * COMPANION_R * 2.4);
            cg.addColorStop(0, M.rgba(cc, 0.55));
            cg.addColorStop(1, M.rgba(cc, 0));
            c2d.fillStyle = cg;
            c2d.fillRect(cx - vr * COMPANION_R * 2.4, star[1] - vr * COMPANION_R * 2.4, vr * COMPANION_R * 4.8, vr * COMPANION_R * 4.8);
            c2d.fillStyle = cc;
            c2d.beginPath();
            c2d.arc(cx, star[1], vr * COMPANION_R, 0, TWO_PI);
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
            const p = Q(data.gate.x, data.gate.y);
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

        lay.marks.forEach(function (m) {
            if (m.kind === 'lair') M.lairMark(c2d, m.p[0], m.p[1], m.r, data.lair.hunted);
            else if (m.spread) M.fieldSpread(c2d, look.propArt, data.field, m.p, m.r, Q, z);
            else M.fieldMark(c2d, look.propArt, data.field, m.p[0], m.p[1], m.r);
            if (m.off !== null) M.pointer(c2d, m.p[0], m.p[1], m.r, m.off, m.kind === 'lair' ? M.LAIR_INK : M.FIELD_INK);
        });

        // the nav target of the flight: a diamond, and a dashed line from the ship
        if (data.nav) {
            const navIt = data.nav.id ? lay.byId[data.nav.id] || markOf(lay, data.nav.id) : null;
            const p = navIt ? navIt.p : Q(data.nav.x, data.nav.y);
            c2d.save();
            if (data.player) {
                const from = Q(data.player.x, data.player.y);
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
            const p = Q(c.x, c.y);
            arrow(c2d, p[0], p[1], c.heading, 5, M.STANCE[c.stance] || M.STANCE.neutral);
        });
        // the player: in flight at the ship's place, docked beside the port's body (outward, heading along the orbit)
        let shipAt = null;
        const ownShip = world.player && world.player.ship ? world.player.ship : null;
        if (data.player) {
            const p = Q(data.player.x, data.player.y);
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
                if (c) p = Q(c.x, c.y);
            } else if (pick.kind === 'gate' && data.gate) {
                p = Q(data.gate.x, data.gate.y);
                rr = 15;
            } else if ((pick.kind === 'field' || pick.kind === 'lair') && markOf(lay, pick.kind)) {
                p = markOf(lay, pick.kind).p;
                rr = markOf(lay, pick.kind).r;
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
            const gp = o.lay.pos(data.gate.x, data.gate.y);
            placer.block(gp[0] - 17, gp[1] - 17, 34, 34);
        }
        o.lay.marks.forEach(function (m) {
            const mr = Math.min(m.r, SPREAD_PX) + 4;
            placer.block(m.p[0] - mr, m.p[1] - mr, mr * 2, mr * 2);
        });
        if (o.shipAt) placer.block(o.shipAt.x - SHIP_PX * 0.7, o.shipAt.y - SHIP_PX * 0.7, SHIP_PX * 1.4, SHIP_PX * 1.4);
        if (data.nav) {
            const np = o.lay.pos(data.nav.x, data.nav.y);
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
        // the field and the lair say what they are, right beside their mark
        o.lay.marks.forEach(function (m) {
            const key = m.kind === 'lair' ? data.lair.name.key : 'startrader.map.field.name';
            const text = look.labels && look.labels[key];
            if (!text) return;
            const tw = c2d.measureText(text).width;
            const rr = m.r + 7;
            const x = m.p[0];
            const y = m.p[1];
            const at = placer.place([[x - tw / 2, y + rr + 11], [x + rr, y + 4], [x - rr - tw, y + 4], [x - tw / 2, y - rr - 3],
                [x + rr * 0.8, y + rr + 6], [x - rr * 0.8 - tw, y + rr + 6], [x + rr * 0.8, y - rr], [x - rr * 0.8 - tw, y - rr]], tw, 14);
            if (at) M.outlined(c2d, text, at.x, at.y, m.kind === 'lair' ? M.LAIR_INK : M.FIELD_INK, SHADE);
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
            const p = lay.pos(c.x, c.y);
            out.push({ kind: 'ship', g: data.g, s: data.s, entId: c.id, sx: p[0], sy: p[1] });
        });
        lay.items.forEach(function (it) {
            out.push({ kind: 'body', g: data.g, s: data.s, bodyId: it.id, sx: it.p[0], sy: it.p[1], hitR: it.r + 2 });
        });
        if (data.gate) {
            const p = lay.pos(data.gate.x, data.gate.y);
            out.push({ kind: 'gate', g: data.g, s: data.s, sx: p[0], sy: p[1] });
        }
        lay.marks.forEach(function (m) {
            out.push({ kind: m.kind, g: data.g, s: data.s, sx: m.p[0], sy: m.p[1], hitR: m.r + 3 });
        });
        const sp = M.toScreen(cam, 'system', w, h, 0, 0);
        out.push({ kind: 'system', g: data.g, s: data.s, sx: sp[0], sy: sp[1], hitR: Math.max(6, data.system.star.radius * cam.zoom) });
        return out;
    }

    function systemLocate(data, t) {
        if (t.bodyId && data.bodyPos[t.bodyId]) return data.bodyPos[t.bodyId];
        if (t.home) return data.player ? [data.player.x, data.player.y] : [0, 0];
        return null;
    }

    // The fitted extent, with the stretch of a chart drawn apart near the star added (the outer bodies move out by that much).
    function boundsOf(data, w, h) {
        if (!(w > 0 && h > 0) || !ST.mapMath) return data.bounds;
        const key = w + 'x' + h;
        if (data.fitKey === key) return data.fitBounds;
        let b = data.bounds;
        for (let i = 0; i < 2; i++) {
            const cam = ST.mapMath.fit('system', w, h, b);
            const lay = layoutOf(data, cam, w, h);
            const add = lay.radial.outer / (cam.zoom || 1);
            if (!(add > 0)) break;
            const e = data.bounds.x1 + add;
            b = { x0: -e, y0: -e, x1: e, y1: e };
        }
        data.fitKey = key;
        data.fitBounds = b;
        return b;
    }

    ST.mapViewModes = ST.mapViewModes || {};
    ST.mapViewModes.system = {
        bounds: boundsOf,
        data: systemData,
        draw: drawSystem,
        points: systemPoints,
        locate: systemLocate,
        layout: layoutOf
    };
})(typeof window !== 'undefined' ? window : globalThis);
