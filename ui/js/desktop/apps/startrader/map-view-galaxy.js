/* StarTrader map-view-galaxy: galaxy mode of the star map (data, drawing and picking of one galaxy). Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TWO_PI = Math.PI * 2;
    const FONT = '11px "Share Tech Mono", monospace';
    const FONT_SMALL = '10px "Share Tech Mono", monospace';
    const DANGER = '#e04a3a';
    const LAIR_AT = 12; // the skull of a lair stands this far up and left of its star
    const PAD_GALAXY = 40;
    const PAD_EDGE_PX = 36;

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

    // ---- galaxy mode: data ----------------------------------------------------------------------------

    function diploState(world, g) {
        if (g === world.loc.g && ST.world && ST.world.diplo) {
            const live = safe(function () { return ST.world.diplo(world); }, null);
            if (live) return live;
        }
        return world.diplo && world.diplo[g] ? world.diplo[g] : null;
    }

    function galaxyData(world, target) {
        const g = target.g;
        const galaxy = ST.galaxy.galaxy(world.seed, g);
        if (!galaxy) return null;
        const state = diploState(world, g);
        const owners = galaxy.systems.map(function (sys, s) {
            if (state && ST.diplomacy) return ST.diplomacy.ownerOf(state, s);
            return galaxy.owner0 && galaxy.owner0[s] !== undefined ? galaxy.owner0[s] : -1;
        });
        const known = world.known && world.known[g];
        const visited = new Set(known && known.visited ? known.visited : []);
        if (g === world.loc.g) visited.add(world.loc.s);
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        galaxy.systems.forEach(function (sys) {
            x0 = Math.min(x0, sys.x);
            y0 = Math.min(y0, sys.y);
            x1 = Math.max(x1, sys.x);
            y1 = Math.max(y1, sys.y);
        });
        if (!Number.isFinite(x0)) {
            x0 = 0;
            y0 = 0;
            x1 = 1000;
            y1 = 1000;
        }
        const gateNames = {};
        (galaxy.gates || []).forEach(function (gate) {
            const stub = ST.galaxy.stub(world.seed, gate.toG);
            gateNames[gate.s] = stub ? stub.name : '';
        });
        return {
            mode: 'galaxy', g: g, galaxy: galaxy, stub: ST.galaxy.stub(world.seed, g), state: state, owners: owners,
            factions: ST.factions ? ST.factions.list(world.seed, g) : [], visited: visited,
            extent: { x0: x0, y0: y0, x1: x1, y1: y1 },
            bounds: { x0: x0 - PAD_GALAXY, y0: y0 - PAD_GALAXY, x1: x1 + PAD_GALAXY, y1: y1 + PAD_GALAXY },
            gateNames: gateNames, haze: null, info: {}, front: null, paint: {},
            lairs: safe(function () { return ST.mapModel.lairMarks(world, g); }, [])
        };
    }

    function sysInfo(data, s) {
        let info = data.info[s];
        if (info) return info;
        const system = data.galaxy.systems[s];
        const docks = ST.galaxy.dockables(system);
        let pirate = false;
        for (let i = 0; i < docks.length; i++) if (docks[i].economy === 'pirate_haven') pirate = true;
        info = { docks: docks, econ: docks.length ? docks[0].economy : null, pirate: pirate };
        data.info[s] = info;
        return info;
    }

    function frontlines(data, world) {
        if (data.front) return data.front;
        data.front = data.galaxy.systems.map(function (sys, s) {
            if (!data.state || !ST.diplomacy || !ST.diplomacy.frontline) return false;
            return !!safe(function () { return ST.diplomacy.frontline(world.seed, data.state, s); }, null);
        });
        return data.front;
    }

    /** Overlay colour of one star: { color, alpha, text } or null for the plain star colour. */
    function overlayPaint(data, look, s, world) {
        const key = look.overlay + '|' + look.commodity + '|' + look.side;
        const memo = data.paint[key] || (data.paint[key] = {});
        if (memo[s] !== undefined) return memo[s];
        let out = null;
        const M = ST.mapMath;
        if (look.overlay === 'economy') {
            const info = sysInfo(data, s);
            out = { color: M.economyColor(info.econ), alpha: 1, rim: info.pirate ? DANGER : null };
        } else if (look.overlay === 'security') {
            const level = data.state && ST.diplomacy ? ST.diplomacy.security(world.seed, data.state, s) : data.galaxy.systems[s].security0;
            out = { color: M.securityColor(level), alpha: 1 };
        } else if (look.overlay === 'price') {
            let cell = null;
            if (look.commodity) {
                // the tip list is read once per paint data, not once per star
                if (!data.tips) data.tips = ST.events && typeof ST.events.tips === 'function' ? ST.events.tips(world, data.g) : [];
                cell = M.withTips(data.tips, function () { return M.priceCell(world, data.g, s, look.commodity, look.side); });
            }
            out = cell ? { color: cell.color, alpha: cell.alpha, text: (cell.rumour ? '~' : '') + String(Math.round(cell.price)) } : { color: M.NO_DATA, alpha: 0.3 };
        }
        memo[s] = out;
        return out;
    }

    // ---- galaxy mode: drawing -------------------------------------------------------------------------

    function drawGraticule(c2d, cam, w, h, color) {
        const M = ST.mapMath;
        c2d.save();
        c2d.strokeStyle = color;
        c2d.globalAlpha = 0.07;
        c2d.lineWidth = 1;
        c2d.beginPath();
        for (let v = 0; v <= 1000; v += 100) {
            const a = M.toScreen(cam, 'galaxy', w, h, v, 0);
            const b = M.toScreen(cam, 'galaxy', w, h, 0, v);
            c2d.moveTo(Math.round(a[0]) + 0.5, 0);
            c2d.lineTo(Math.round(a[0]) + 0.5, h);
            c2d.moveTo(0, Math.round(b[1]) + 0.5);
            c2d.lineTo(w, Math.round(b[1]) + 0.5);
        }
        c2d.stroke();
        c2d.restore();
    }

    function hazeCanvas(data, look) {
        const key = data.g + '|' + look.overlay + '|' + data.owners.join(',');
        if (data.haze && data.haze.key === key) return data.haze.canvas;
        const canvas = look.makeCanvas ? look.makeCanvas(512, 512) : null;
        const c2d = canvas ? canvas.getContext('2d') : null;
        if (!c2d) return null;
        const k = 512 / 1000;
        const alpha = look.overlay === 'political' ? 0.34 : 0.2;
        data.galaxy.systems.forEach(function (sys, s) {
            const owner = data.owners[s];
            const faction = owner >= 0 ? data.factions[owner] : null;
            if (!faction) return;
            const x = sys.x * k;
            const y = sys.y * k;
            const grad = c2d.createRadialGradient(x, y, 0, x, y, 55 * k);
            grad.addColorStop(0, ST.mapMath.rgba(faction.colors.a, alpha));
            grad.addColorStop(1, ST.mapMath.rgba(faction.colors.a, 0));
            c2d.fillStyle = grad;
            c2d.fillRect(x - 55 * k, y - 55 * k, 110 * k, 110 * k);
        });
        data.haze = { key: key, canvas: canvas };
        return canvas;
    }

    function gateGlyph(c2d, x, y, color) {
        c2d.beginPath();
        c2d.arc(x, y, 9, 0, TWO_PI);
        c2d.stroke();
        c2d.beginPath();
        for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2;
            c2d.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
            c2d.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13);
        }
        c2d.strokeStyle = color;
        c2d.stroke();
    }

    function crossGlyph(c2d, x, y, r) {
        c2d.beginPath();
        c2d.moveTo(x - r, y - r);
        c2d.lineTo(x + r, y + r);
        c2d.moveTo(x + r, y - r);
        c2d.lineTo(x - r, y + r);
        c2d.stroke();
    }

    function polyline(c2d, pts) {
        c2d.beginPath();
        pts.forEach(function (p, i) {
            if (i === 0) c2d.moveTo(p[0], p[1]);
            else c2d.lineTo(p[0], p[1]);
        });
        c2d.stroke();
    }

    function drawGalaxy(c2d, cam, w, h, data, look) {
        const M = ST.mapMath;
        const world = look.world;
        const galaxy = data.galaxy;
        const pal = galaxy.palette;
        const loc = world.loc;
        const k = cam.zoom / cam.z0;
        const accent = look.accent;
        const ink = look.ink;
        const systems = galaxy.systems;
        const sxy = systems.map(function (sys) { return M.toScreen(cam, 'galaxy', w, h, sys.x, sys.y); });
        const here = data.g === loc.g;
        const shade = 'rgba(6,10,24,0.78)';

        const bx = (data.bounds.x0 + data.bounds.x1) / 2;
        const by = (data.bounds.y0 + data.bounds.y1) / 2;
        if (!M.nebula(c2d, cam, w, h, look, data.g, pal, bx, by)) M.backdrop(c2d, cam, w, h, look, 'map-galaxy', pal.sky, bx, by);
        else if (look.overlay !== 'none') {
            // an overlay paints its own colours over the stars: the sky steps back
            c2d.fillStyle = 'rgba(4,6,14,0.5)';
            c2d.fillRect(0, 0, w, h);
        }
        drawGraticule(c2d, cam, w, h, pal.c);

        // territory haze
        const haze = hazeCanvas(data, look);
        if (haze) {
            const o = M.toScreen(cam, 'galaxy', w, h, 0, 0);
            c2d.drawImage(haze, o[0], o[1], 1000 * cam.zoom, 1000 * cam.zoom);
        }

        // lanes
        c2d.save();
        c2d.globalAlpha = 0.35;
        c2d.strokeStyle = pal.c;
        c2d.lineWidth = 1;
        c2d.beginPath();
        galaxy.lanes.forEach(function (lane) {
            const a = sxy[lane[0]];
            const b = sxy[lane[1]];
            c2d.moveTo(a[0], a[1]);
            c2d.lineTo(b[0], b[1]);
        });
        c2d.stroke();
        c2d.restore();

        // gates
        c2d.save();
        c2d.lineWidth = 1.5;
        c2d.strokeStyle = ink;
        c2d.globalAlpha = 0.85;
        (galaxy.gates || []).forEach(function (gate) {
            const p = sxy[gate.s];
            if (p) gateGlyph(c2d, p[0], p[1], ink);
        });
        c2d.restore();

        // jump circles around the current system
        if (here && look.reach) {
            const p = sxy[loc.s];
            const range = look.reach.range;
            c2d.save();
            c2d.lineWidth = 1.2;
            c2d.strokeStyle = accent;
            if (range > 0 && Number.isFinite(range)) {
                c2d.globalAlpha = 0.7;
                c2d.setLineDash([6, 5]);
                c2d.beginPath();
                c2d.arc(p[0], p[1], range * cam.zoom, 0, TWO_PI);
                c2d.stroke();
            }
            if (look.reach.fuelReach < range && look.reach.fuelReach > 0) {
                c2d.globalAlpha = 0.85;
                c2d.setLineDash([]);
                c2d.beginPath();
                c2d.arc(p[0], p[1], look.reach.fuelReach * cam.zoom, 0, TWO_PI);
                c2d.stroke();
            }
            c2d.restore();
        }

        // routes
        const course = look.course && look.course.g === data.g ? look.course : null;
        const planned = look.planned && look.planned.g === data.g ? look.planned : null;
        const onRoute = new Set();
        if (course) {
            const pts = course.path.filter(function (s) { return sxy[s]; }).map(function (s) { return sxy[s]; });
            course.path.forEach(function (s) { onRoute.add(s); });
            c2d.save();
            c2d.strokeStyle = accent;
            c2d.lineWidth = 2.5;
            c2d.lineJoin = 'round';
            c2d.lineCap = 'round';
            polyline(c2d, pts);
            c2d.restore();
        }
        if (planned) {
            const pts = planned.path.filter(function (s) { return sxy[s]; }).map(function (s) { return sxy[s]; });
            planned.path.forEach(function (s) { onRoute.add(s); });
            c2d.save();
            c2d.strokeStyle = ink;
            c2d.globalAlpha = 0.9;
            c2d.lineWidth = 2;
            c2d.setLineDash([7, 6]);
            c2d.lineDashOffset = look.motion ? -((look.time * 28) % 13) : 0;
            polyline(c2d, pts);
            c2d.restore();
        }

        // stars
        const front = look.overlay === 'political' ? frontlines(data, world) : null;
        for (let s = 0; s < systems.length; s++) {
            const sys = systems[s];
            const p = sxy[s];
            if (p[0] < -30 || p[1] < -30 || p[0] > w + 30 || p[1] > h + 30) continue;
            const key = sys.star.binary ? 'binary' : sys.star.cls;
            const base = M.STAR_PX[key] || M.STAR_PX.G;
            const r = base * Math.sqrt(Math.min(2.5, k));
            const paint = overlayPaint(data, look, s, world);
            const visited = data.visited.has(s);
            const color = paint ? paint.color : (look.planetArt ? look.planetArt.starColor(sys.star.cls) : sys.star.color);
            const alpha = (paint ? paint.alpha : 1) * (visited ? 1 : 0.55);
            c2d.save();
            c2d.globalAlpha = alpha;
            const halo = c2d.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 3);
            halo.addColorStop(0, ST.mapMath.rgba(color, 0.45));
            halo.addColorStop(1, ST.mapMath.rgba(color, 0));
            c2d.fillStyle = halo;
            c2d.fillRect(p[0] - r * 3, p[1] - r * 3, r * 6, r * 6);
            c2d.fillStyle = color;
            c2d.beginPath();
            c2d.arc(p[0], p[1], r, 0, TWO_PI);
            c2d.fill();
            if (sys.star.binary) {
                c2d.beginPath();
                c2d.arc(p[0] + r * 1.6, p[1] - r * 0.4, r * 0.6, 0, TWO_PI);
                c2d.fill();
            }
            if (paint && paint.rim) {
                c2d.strokeStyle = paint.rim;
                c2d.lineWidth = 1.5;
                c2d.beginPath();
                c2d.arc(p[0], p[1], r + 2.5, 0, TWO_PI);
                c2d.stroke();
            }
            c2d.restore();
            if (front && front[s]) {
                c2d.save();
                c2d.strokeStyle = DANGER;
                c2d.lineWidth = 2;
                crossGlyph(c2d, p[0], p[1], r + 3);
                c2d.restore();
            }
        }

        // gate names
        if (cam.zoom >= 1.4 * cam.z0) {
            c2d.font = FONT_SMALL;
            c2d.textBaseline = 'alphabetic';
            (galaxy.gates || []).forEach(function (gate) {
                const p = sxy[gate.s];
                const name = data.gateNames[gate.s];
                if (!p || !name) return;
                c2d.textAlign = 'center';
                ST.mapMath.outlined(c2d, '> ' + name, p[0], p[1] + 25, ink, shade);
            });
        }

        // overlay price text
        if (look.overlay === 'price' && cam.zoom >= 1.5 * cam.z0) {
            c2d.font = FONT_SMALL;
            c2d.textAlign = 'center';
            for (let s = 0; s < systems.length; s++) {
                const paint = overlayPaint(data, look, s, world);
                const p = sxy[s];
                if (paint && paint.text && p[0] > 0 && p[1] > 0 && p[0] < w && p[1] < h) {
                    ST.mapMath.outlined(c2d, paint.text, p[0], p[1] + 17, paint.color, shade);
                }
            }
        }

        drawGalaxyLabels(c2d, cam, w, h, data, look, sxy, onRoute, shade, course);
        drawGalaxyMarks(c2d, cam, data, look, sxy, here, course);
        ST.mapMath.vignette(c2d, w, h);
    }

    function drawGalaxyLabels(c2d, cam, w, h, data, look, sxy, onRoute, shade, course) {
        const M = ST.mapMath;
        const systems = data.galaxy.systems;
        const loc = look.world.loc;
        const cand = new Map();
        function add(s, pri) {
            if (typeof s !== 'number' || !systems[s]) return;
            if (!cand.has(s) || cand.get(s) > pri) cand.set(s, pri);
        }
        if (data.g === loc.g) add(loc.s, 0);
        if (look.sel && look.sel.kind === 'system' && look.sel.g === data.g) add(look.sel.s, 1);
        if (look.hover && look.hover.kind === 'system' && look.hover.g === data.g) add(look.hover.s, 2);
        onRoute.forEach(function (s) { add(s, 3); });
        data.lairs.forEach(function (m) { add(m.s, 3); });
        data.visited.forEach(function (s) { add(s, 4); });
        if (cam.zoom >= 1.6 * cam.z0) for (let s = 0; s < systems.length; s++) add(s, 5);
        const order = Array.from(cand.entries()).sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
        const placer = M.placer(w, h);
        c2d.font = FONT;
        c2d.textBaseline = 'alphabetic';
        const k = cam.zoom / cam.z0;
        const gateAt = new Set((data.galaxy.gates || []).map(function (g) { return g.s; }));
        function discR(s) {
            return (M.STAR_PX[systems[s].star.binary ? 'binary' : systems[s].star.cls] || 3) * Math.sqrt(Math.min(2.5, k));
        }
        // every star disc, ring, gate glyph, route badge and the here-marker is an icon the labels must keep clear of
        for (let s = 0; s < systems.length; s++) {
            const p = sxy[s];
            if (p[0] < -30 || p[1] < -30 || p[0] > w + 30 || p[1] > h + 30) continue;
            const r = discR(s) + (systems[s].star.binary ? 5 : 2) + (gateAt.has(s) ? 5 : 0);
            placer.block(p[0] - r, p[1] - r, r * 2, r * 2);
        }
        data.lairs.forEach(function (m) {
            const p = sxy[m.s];
            if (p) placer.block(p[0] - LAIR_AT - 10, p[1] - LAIR_AT - 11, 20, 20);
        });
        const ringR = new Map();
        [[look.sel, 6], [look.hover, 4]].forEach(function (e) {
            const pick = e[0];
            if (!pick || pick.kind !== 'system' || pick.g !== data.g || !sxy[pick.s]) return;
            const p = sxy[pick.s];
            const r = 6 * Math.sqrt(Math.min(2.5, k)) + e[1] + 2;
            ringR.set(pick.s, Math.max(r, ringR.get(pick.s) || 0));
            placer.block(p[0] - r, p[1] - r, r * 2, r * 2);
        });
        if (course) {
            course.path.forEach(function (s, i) {
                const p = i > 0 && sxy[s];
                if (p) placer.block(p[0] + 1, p[1] - 17, 16, 16);
            });
        }
        if (data.g === loc.g && sxy[loc.s]) {
            const p = sxy[loc.s];
            const r = discR(loc.s);
            placer.block(p[0] - 9, p[1] - r - 26, 18, 22);
        }
        for (let i = 0; i < order.length; i++) {
            const s = order[i][0];
            const pri = order[i][1];
            const p = sxy[s];
            if (p[0] < -50 || p[1] < -20 || p[0] > w + 50 || p[1] > h + 20) continue;
            const text = systems[s].name;
            const tw = c2d.measureText(text).width;
            const r = Math.max(discR(s) + (gateAt.has(s) ? 5 : 0), ringR.get(s) || 0);
            const spots = [
                [p[0] + r + 5, p[1] + 4], [p[0] - r - 5 - tw, p[1] + 4],
                [p[0] - tw / 2, p[1] + r + 15], [p[0] - tw / 2, p[1] - r - 8],
                [p[0] + r + 3, p[1] + r + 13], [p[0] - r - 3 - tw, p[1] + r + 13],
                [p[0] + r + 3, p[1] - r - 5], [p[0] - r - 3 - tw, p[1] - r - 5]
            ];
            if (pri <= 3) {
                // the places that matter (here, selected, route) may sit one step further out
                const d = r + 13;
                spots.push([p[0] + d, p[1] + 4], [p[0] - d - tw, p[1] + 4], [p[0] - tw / 2, p[1] + d + 12], [p[0] - tw / 2, p[1] - d - 4],
                    [p[0] + d, p[1] + d + 8], [p[0] - d - tw, p[1] + d + 8], [p[0] + d, p[1] - d], [p[0] - d - tw, p[1] - d]);
            }
            const at = placer.place(spots, tw, 14);
            if (!at) continue;
            c2d.textAlign = 'left';
            ST.mapMath.outlined(c2d, text, at.x, at.y, pri === 0 ? look.accent : (pri <= 4 ? look.ink : look.dim), shade);
        }
    }

    // What the captain knows of the legends: a skull beside the star of a lair, a question mark where somebody has seen her.
    function drawLairs(c2d, data, sxy) {
        data.lairs.forEach(function (m) {
            const p = sxy[m.s];
            if (!p) return;
            const x = p[0] - LAIR_AT;
            const y = p[1] - LAIR_AT;
            c2d.save();
            c2d.fillStyle = 'rgba(20,8,14,0.92)';
            c2d.strokeStyle = m.hunted ? '#ff5b45' : 'rgba(255,91,69,0.6)';
            c2d.lineWidth = 1.4;
            c2d.beginPath();
            c2d.arc(x, y, 9, 0, TWO_PI);
            c2d.fill();
            c2d.stroke();
            if (m.kind === 'lair') {
                ST.mapMath.skull(c2d, x, y + 0.3, 5.6, '#ffd9cf', '#1a0a10');
            } else {
                c2d.font = 'bold 12px "Share Tech Mono", monospace';
                c2d.textAlign = 'center';
                c2d.textBaseline = 'middle';
                c2d.fillStyle = '#ffb4a6';
                c2d.fillText('?', x, y + 0.8);
            }
            c2d.restore();
        });
    }

    function drawGalaxyMarks(c2d, cam, data, look, sxy, here, course) {
        const loc = look.world.loc;
        const k = cam.zoom / cam.z0;
        drawLairs(c2d, data, sxy);
        function ring(pick, width, color, extra) {
            if (!pick || pick.kind !== 'system' || pick.g !== data.g || !sxy[pick.s]) return;
            const p = sxy[pick.s];
            c2d.save();
            c2d.strokeStyle = color;
            c2d.lineWidth = width;
            c2d.beginPath();
            c2d.arc(p[0], p[1], 6 * Math.sqrt(Math.min(2.5, k)) + extra, 0, TWO_PI);
            c2d.stroke();
            c2d.restore();
        }
        ring(look.hover, 1, look.ink, 3);
        ring(look.sel, 2, look.accent, 5);
        if (course) {
            const accent = look.accent;
            c2d.save();
            c2d.font = FONT_SMALL;
            c2d.textAlign = 'center';
            c2d.textBaseline = 'middle';
            course.path.forEach(function (s, i) {
                if (i === 0 || !sxy[s]) return;
                const p = sxy[s];
                c2d.fillStyle = accent;
                c2d.beginPath();
                c2d.arc(p[0] + 9, p[1] - 9, 7, 0, TWO_PI);
                c2d.fill();
                c2d.fillStyle = '#10141c';
                c2d.fillText(String(i), p[0] + 9, p[1] - 8.5);
            });
            c2d.restore();
        }
        if (here && sxy[loc.s]) {
            const p = sxy[loc.s];
            const pulse = look.motion ? 1 + 0.18 * Math.sin(look.time * TWO_PI) : 1;
            const size = 7 * pulse;
            const top = p[1] - 10 * Math.sqrt(Math.min(2.5, k)) - 4;
            c2d.save();
            c2d.fillStyle = look.accent;
            c2d.strokeStyle = '#10141c';
            c2d.lineWidth = 1;
            c2d.beginPath();
            c2d.moveTo(p[0], top + size);
            c2d.lineTo(p[0] - size * 0.8, top - size * 0.6);
            c2d.lineTo(p[0] + size * 0.8, top - size * 0.6);
            c2d.closePath();
            c2d.fill();
            c2d.stroke();
            c2d.restore();
        }
    }

    function galaxyPoints(data, cam, w, h) {
        const M = ST.mapMath;
        return data.galaxy.systems.map(function (sys, s) {
            const p = M.toScreen(cam, 'galaxy', w, h, sys.x, sys.y);
            return { kind: 'system', g: data.g, s: s, sx: p[0], sy: p[1] };
        });
    }

    // The chart keeps about PAD_EDGE_PX pixels of room around the outermost star (halo, name and marks stay inside the frame):
    // the padding in galaxy units follows the size of the frame it is fitted into.
    function galaxyBounds(data, w, h) {
        const e = data.extent;
        if (!(w > 0 && h > 0) || !e) return data.bounds;
        const ew = Math.max(1, e.x1 - e.x0);
        const eh = Math.max(1, e.y1 - e.y0);
        const padFor = function (extent, size) {
            return size > PAD_EDGE_PX * 3 ? PAD_EDGE_PX * extent / (size - 2 * PAD_EDGE_PX) : 200;
        };
        const pad = Math.max(PAD_GALAXY, padFor(ew, w), padFor(eh, h));
        return { x0: e.x0 - pad, y0: e.y0 - pad, x1: e.x1 + pad, y1: e.y1 + pad };
    }

    const galaxyMode = {
        bounds: function (data, w, h) { return galaxyBounds(data, w, h); },
        data: galaxyData,
        draw: drawGalaxy,
        points: galaxyPoints,
        locate: function (data, t) {
            const sys = typeof t.s === 'number' ? data.galaxy.systems[t.s] : null;
            return sys ? [sys.x, sys.y] : null;
        }
    };

    ST.mapViewModes = ST.mapViewModes || {};
    ST.mapViewModes.galaxy = galaxyMode;
})(typeof window !== 'undefined' ? window : globalThis);
