/* StarTrader map-view-universe: universe mode of the star map (galaxy glyphs, gate links, planned gate route, picking). Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TWO_PI = Math.PI * 2;
    const FONT = '11px "Share Tech Mono", monospace';
    const SHADE = 'rgba(6,10,24,0.78)';
    const PAD_UNIVERSE = 60;
    const SKY = { a: '#3b4f9e', b: '#8a3f86', c: '#2f7f92', sky: '#050816' };

    function clamp(v, lo, hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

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

        // the sky between the galaxies: the same structured cloud and star field as the galaxy chart, in deep blue and violet, held back
        if (M.nebula(c2d, cam, w, h, look, 'universe', SKY, 500, 500)) {
            c2d.fillStyle = 'rgba(4,6,14,0.45)';
            c2d.fillRect(0, 0, w, h);
        } else {
            M.backdrop(c2d, cam, w, h, look, 'map-universe', '#050816', 500, 500);
        }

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
        let hopPath = null;
        if (course && course.toG !== null && course.toG !== undefined && ST.course) {
            const gp = ST.course.galaxyPath(data.universe, cur, course.toG);
            if (gp && gp.length > 1) {
                hopPath = gp;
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

        // the gate hops of the course, numbered: the last number is the count the side panel and the toast name
        if (hopPath) {
            c2d.save();
            c2d.font = '10px "Share Tech Mono", monospace';
            c2d.textAlign = 'center';
            c2d.textBaseline = 'middle';
            hopPath.forEach(function (g, i) {
                if (i === 0 || !scr[g]) return;
                const bx = scr[g][0] + 11;
                const by = scr[g][1] - 11;
                c2d.fillStyle = look.accent;
                c2d.beginPath();
                c2d.arc(bx, by, 7, 0, TWO_PI);
                c2d.fill();
                c2d.fillStyle = '#10141c';
                c2d.fillText(String(i), bx, by + 0.5);
            });
            c2d.restore();
        }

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
        if (hopPath) hopPath.forEach(function (g, i) { if (i > 0 && scr[g]) placer.block(scr[g][0] + 3, scr[g][1] - 19, 16, 16); });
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
