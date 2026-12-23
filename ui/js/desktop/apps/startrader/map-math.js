/* StarTrader map-math: pure camera maths, picking, overlay colours, price cells, jump reach and the shared marks of the star map. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ZOOM = {
        galaxy: [0.8, 10],
        system: [0.8, 40],
        universe: [0.8, 4]
    };
    const STAR_PX = { O: 4.5, B: 4, A: 3.5, F: 3.2, G: 3, K: 2.8, M: 2.4, wd: 2, ns: 2, binary: 3.4 };
    const STANCE = { hostile: '#e04a3a', neutral: '#d8d4c8', friendly: '#6cc56a' };
    const SECURITY = ['#d8402f', '#e07a2f', '#e0b42f', '#b8d040', '#6cc56a', '#3fa7d6'];
    const ECONOMY = {
        agri: '#7cc35a', mining: '#b08a5a', industrial: '#a9b4c2', refinery: '#d9a441', hightech: '#5ab8e8',
        tourism: '#e86fb0', military: '#c8402c', research: '#9a7fe0', trade_hub: '#f2d24a', frontier: '#8c7a5a',
        pirate_haven: '#5a2a2a'
    };
    const NO_DATA = '#6a6f78';
    const PRICE_GOOD = '#3fbf6a';
    const PRICE_BAD = '#e04a3a';

    function clamp(v, lo, hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function fit(mode, w, h, bounds) {
        const bw = Math.max(1e-6, bounds.x1 - bounds.x0);
        const bh = Math.max(1e-6, bounds.y1 - bounds.y0);
        const z0 = Math.min(Math.max(1, w) / bw, Math.max(1, h) / bh);
        return { cx: (bounds.x0 + bounds.x1) / 2, cy: (bounds.y0 + bounds.y1) / 2, zoom: z0, z0: z0 };
    }

    function toScreen(cam, mode, w, h, x, y) {
        const sx = w / 2 + (x - cam.cx) * cam.zoom;
        const sy = mode === 'system' ? h / 2 - (y - cam.cy) * cam.zoom : h / 2 + (y - cam.cy) * cam.zoom;
        return [sx, sy];
    }

    function toWorld(cam, mode, w, h, sx, sy) {
        const x = cam.cx + (sx - w / 2) / cam.zoom;
        const y = mode === 'system' ? cam.cy - (sy - h / 2) / cam.zoom : cam.cy + (sy - h / 2) / cam.zoom;
        return [x, y];
    }

    function zoomLimits(mode, cam) {
        const z = ZOOM[mode] || ZOOM.galaxy;
        return [z[0] * cam.z0, z[1] * cam.z0];
    }

    function zoomAt(cam, mode, w, h, sx, sy, factor) {
        const lim = zoomLimits(mode, cam);
        const zoom = clamp(cam.zoom * factor, lim[0], lim[1]);
        const p = toWorld(cam, mode, w, h, sx, sy);
        const next = { cx: cam.cx, cy: cam.cy, zoom: zoom, z0: cam.z0 };
        next.cx = p[0] - (sx - w / 2) / zoom;
        next.cy = mode === 'system' ? p[1] + (sy - h / 2) / zoom : p[1] - (sy - h / 2) / zoom;
        return next;
    }

    /** Keeps the camera centre inside the bounds. */
    function clampCenter(cam, bounds) {
        return {
            cx: clamp(cam.cx, bounds.x0, bounds.x1), cy: clamp(cam.cy, bounds.y0, bounds.y1),
            zoom: cam.zoom, z0: cam.z0
        };
    }

    function pick(points, sx, sy, radiusPx) {
        let best = -1;
        let bestD = radiusPx * radiusPx;
        for (let i = 0; i < points.length; i++) {
            const dx = points[i][0] - sx;
            const dy = points[i][1] - sy;
            const d = dx * dx + dy * dy;
            if (d <= bestD && (best < 0 || d < bestD)) {
                best = i;
                bestD = d;
            }
        }
        return best;
    }

    function securityColor(level) {
        const n = Number(level);
        const i = clamp(Math.round(Number.isFinite(n) ? n : 0), 0, 5);
        return SECURITY[i];
    }

    function economyColor(id) {
        return Object.prototype.hasOwnProperty.call(ECONOMY, id) ? ECONOMY[id] : NO_DATA;
    }

    let tipOverride = null;
    let tipWarned = false;

    /** Runs fn with a tip list the caller computed once (a map paint asks for hundreds of cells); priceCell then skips the tips() signature work. */
    function withTips(list, fn) {
        tipOverride = Array.isArray(list) ? list : null;
        try { return fn(); } finally { tipOverride = null; }
    }

    /** Best price hint (news or rumour) for one good in one system, or null: { price, day, dockId }. */
    function tipBest(world, g, s, commodityId, side) {
        if (!ST.events || typeof ST.events.tips !== 'function') return null;
        let best = null;
        try {
            (tipOverride || ST.events.tips(world, g)).forEach(function (t) {
                if (t.s !== s || t.cid !== commodityId || t.side !== side) return;
                if (!best || (side === 'buy' ? t.est < best.price : t.est > best.price)) best = { price: t.est, day: t.day, dockId: t.dockId, rumour: true };
            });
        } catch (e) {
            if (!tipWarned && typeof console !== 'undefined') { tipWarned = true; console.warn('StarTrader: price tips failed', e); }
            return null;
        }
        return best;
    }

    /** Cheapest buy or best sell price the player knows in a system, as a colour cell; without a seen price a rumoured one (rumour: true, alpha 0.45). */
    function priceCell(world, g, s, commodityId, side) {
        if (!world || !ST.galaxy) return null;
        const system = ST.galaxy.system(world.seed, g, s);
        const known = world.known && world.known[g];
        const good = ST.goods && ST.goods.get(commodityId);
        if (!system || !good || !(good.base > 0)) return null;
        const seen = known && known.prices ? known.prices : {};
        const field = side === 'sell' ? 'sell' : 'buy';
        const docks = ST.galaxy.dockables(system);
        let best = null;
        for (let i = 0; i < docks.length; i++) {
            const entry = seen[docks[i].id];
            const table = entry && entry[field];
            const price = table ? table[commodityId] : undefined;
            if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue;
            const better = !best || (field === 'buy' ? price < best.price : price > best.price) ||
                (price === best.price && entry.day > best.day);
            if (better) best = { price: price, day: entry.day, dockId: docks[i].id };
        }
        if (!best) best = tipBest(world, g, s, commodityId, field);
        if (!best) return null;
        const ratio = best.price / good.base;
        let u = clamp(ST.util.invLerp(0.6, 1.6, ratio), 0, 1);
        if (field === 'sell') u = 1 - u;
        const age = Math.max(0, world.day - best.day);
        return {
            price: best.price, day: best.day, dockId: best.dockId, ratio: ratio,
            color: ST.util.mixHex(PRICE_GOOD, PRICE_BAD, u), alpha: best.rumour ? 0.45 : clamp(1 - age / 60, 0.35, 1), rumour: !!best.rumour
        };
    }

    function rgba(hex, alpha) {
        const c = ST.util.rgb(hex);
        return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
    }

    /** Text with a dark outline, so labels stay readable over stars and haze. */
    function outlined(c2d, text, x, y, color, shade) {
        c2d.lineJoin = 'round';
        c2d.lineWidth = 3;
        c2d.strokeStyle = shade;
        c2d.strokeText(text, x, y);
        c2d.fillStyle = color;
        c2d.fillText(text, x, y);
    }

    /** Sky colour plus a slowly sliding painted backdrop (parallax 0.3) when the art exists. */
    // The mark of a legend's lair, size = half its height: a skull with a heavy brow. The radar and both charts draw the same one.
    function skull(c2d, x, y, size, color, dark) {
        const k = size;
        c2d.save();
        c2d.translate(x, y);
        c2d.beginPath();
        c2d.moveTo(-0.5 * k, 0.95 * k);
        c2d.lineTo(-0.56 * k, 0.5 * k);
        c2d.bezierCurveTo(-1.02 * k, 0.4 * k, -1.02 * k, -0.02 * k, -0.94 * k, -0.3 * k);
        c2d.bezierCurveTo(-0.8 * k, -1.24 * k, 0.8 * k, -1.24 * k, 0.94 * k, -0.3 * k);
        c2d.bezierCurveTo(1.02 * k, -0.02 * k, 1.02 * k, 0.4 * k, 0.56 * k, 0.5 * k);
        c2d.lineTo(0.5 * k, 0.95 * k);
        c2d.closePath();
        c2d.lineJoin = 'round';
        c2d.lineWidth = Math.max(1.6, 0.34 * k);
        c2d.strokeStyle = dark;
        c2d.stroke();
        c2d.fillStyle = color;
        c2d.fill();
        // the sockets slant like a frown; the nose and the teeth need a few pixels to be readable
        c2d.fillStyle = dark;
        [-1, 1].forEach(function (s) {
            c2d.beginPath();
            c2d.moveTo(s * 0.13 * k, -0.02 * k);
            c2d.lineTo(s * 0.74 * k, -0.4 * k);
            c2d.bezierCurveTo(s * 0.86 * k, 0.06 * k, s * 0.56 * k, 0.3 * k, s * 0.36 * k, 0.26 * k);
            c2d.bezierCurveTo(s * 0.2 * k, 0.24 * k, s * 0.12 * k, 0.12 * k, s * 0.13 * k, -0.02 * k);
            c2d.fill();
        });
        if (k >= 6) {
            c2d.beginPath();
            c2d.moveTo(0, 0.24 * k);
            c2d.lineTo(0.12 * k, 0.48 * k);
            c2d.lineTo(-0.12 * k, 0.48 * k);
            c2d.closePath();
            c2d.fill();
            [-0.22, 0, 0.22].forEach(function (t) {
                c2d.fillRect((t - 0.03) * k, 0.64 * k, 0.07 * k, 0.32 * k);
            });
        }
        c2d.restore();
    }

    // A rock without its picture: a lit lump, cut from the same corners every time.
    const LUMP = [[1, 0.1], [0.62, 0.74], [-0.12, 0.96], [-0.82, 0.55], [-0.98, -0.22], [-0.4, -0.9], [0.42, -0.86]];
    function lump(c2d, x, y, r, color) {
        c2d.beginPath();
        LUMP.forEach(function (p, i) {
            if (i === 0) c2d.moveTo(x + p[0] * r, y + p[1] * r);
            else c2d.lineTo(x + p[0] * r, y + p[1] * r);
        });
        c2d.closePath();
        c2d.fillStyle = color;
        c2d.fill();
    }

    // The five rock pictures of the model pack and the colours that stand in for them.
    const ROCKS = {
        ore: ['vein-ore', '#c98545'], ice: ['vein-ice', '#9fd0ef'], crystal: ['vein-crystal', '#3fd0c0'], gem: ['vein-gems', '#e052b8'], volatile: ['volatile', '#ff7a35']
    };

    // One rock of a mining field; r is about half its drawn size.
    function rock(c2d, propArt, kind, x, y, r, angle) {
        const k = ROCKS[kind] || ROCKS.ore;
        const real = propArt && typeof propArt.draw === 'function' && propArt.draw(c2d, k[0], x, y, { length: r * 2, angle: angle || 0 }) === true;
        if (!real) lump(c2d, x, y, r, k[1]);
        return real;
    }

    // The mark of a mining field: up to five of its rocks in a loose heap, the big one in front. kinds = the rocks to show, the finest first.
    const HEAP = [[0.06, 0.2, 0.62], [-0.66, -0.3, 0.44], [0.62, -0.46, 0.4], [-0.72, 0.56, 0.32], [0.8, 0.5, 0.28]];
    function heap(c2d, propArt, kinds, x, y, size) {
        for (let i = Math.min(HEAP.length, kinds.length) - 1; i >= 0; i--) {
            rock(c2d, propArt, kinds[i], x + HEAP[i][0] * size, y + HEAP[i][1] * size, HEAP[i][2] * size, 0);
        }
    }

    const FIELD_INK = '#7dffd0'; // the light of the mining laser
    const LAIR_INK = '#ff9d8c';
    const LAIR_RED = '#ff5b45';

    // A dark pool under a mark lifts it off the dotted belt and the orbit lines.
    function pool(c2d, x, y, r) {
        const g = c2d.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(4,7,18,0.95)');
        g.addColorStop(0.72, 'rgba(4,7,18,0.82)');
        g.addColorStop(1, 'rgba(4,7,18,0)');
        c2d.fillStyle = g;
        c2d.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // The rocks of the heap: one of every kind first, the finest in front, then more of what there is most of.
    function heapOf(field) {
        const out = field.kinds.map(function (k) { return k.kind; });
        const most = field.kinds.slice().sort(function (a, b) { return b.count - a.count; });
        for (let i = 0; out.length < Math.min(5, field.left) && i < 5; i++) out.push(most[i % most.length].kind);
        return out;
    }

    // The mark of a mining field (a model of ST.mapModel.fieldOf): a heap of the very rocks that drift there inside a six-cornered frame.
    // An empty field keeps its frame, faintly.
    function fieldMark(c2d, propArt, field, x, y, r) {
        c2d.save();
        pool(c2d, x, y, r * 1.35);
        c2d.globalAlpha = field.left ? 1 : 0.3;
        heap(c2d, propArt, field.left ? heapOf(field) : ['ore', 'ore', 'ore'], x, y, r * 0.92);
        c2d.globalAlpha = field.left ? 0.95 : 0.4;
        c2d.strokeStyle = FIELD_INK;
        c2d.lineWidth = 1.4;
        c2d.lineJoin = 'round';
        c2d.beginPath();
        for (let i = 0; i < 6; i++) {
            const a = i * Math.PI / 3 - Math.PI / 2;
            const cx = x + Math.cos(a) * r;
            const cy = y + Math.sin(a) * r;
            const toward = function (s) {
                const b = a + s * Math.PI / 3;
                return [cx + (x + Math.cos(b) * r - cx) * 0.3, cy + (y + Math.sin(b) * r - cy) * 0.3];
            };
            const p = toward(-1);
            const q = toward(1);
            c2d.moveTo(p[0], p[1]);
            c2d.lineTo(cx, cy);
            c2d.lineTo(q[0], q[1]);
        }
        c2d.stroke();
        c2d.restore();
    }

    // The field close up: every rock at its own place (pos maps the simulation to the chart).
    function fieldSpread(c2d, propArt, field, p, r, pos, z) {
        c2d.save();
        c2d.strokeStyle = FIELD_INK;
        c2d.globalAlpha = 0.5;
        c2d.lineWidth = 1.2;
        c2d.setLineDash([2, 5]);
        c2d.beginPath();
        c2d.arc(p[0], p[1], r, 0, Math.PI * 2);
        c2d.stroke();
        c2d.setLineDash([]);
        c2d.globalAlpha = 1;
        field.rocks.forEach(function (k) {
            const at = pos(k.x, k.y);
            rock(c2d, propArt, k.volatile ? 'volatile' : k.kind, at[0], at[1], Math.max(8, k.r * z), -k.rot);
        });
        c2d.restore();
    }

    // The lair of a legend: a skull in a red ring; the hunted one glows.
    function lairMark(c2d, x, y, r, hunted) {
        c2d.save();
        pool(c2d, x, y, r * 1.5);
        if (hunted) {
            const g = c2d.createRadialGradient(x, y, 0, x, y, r * 1.7);
            g.addColorStop(0, rgba(LAIR_RED, 0.38));
            g.addColorStop(1, rgba(LAIR_RED, 0));
            c2d.fillStyle = g;
            c2d.fillRect(x - r * 1.7, y - r * 1.7, r * 3.4, r * 3.4);
        }
        c2d.strokeStyle = LAIR_RED;
        c2d.lineWidth = 1.5;
        c2d.beginPath();
        c2d.arc(x, y, r, 0, Math.PI * 2);
        for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2 + Math.PI / 4;
            c2d.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
            c2d.lineTo(x + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4));
        }
        c2d.stroke();
        c2d.restore();
        skull(c2d, x, y, r * 0.6, '#ffd9cf', '#1a0a10');
    }

    // The small arrow beside a mark that waits on the rim of the chart: it points to where the place really is.
    function pointer(c2d, x, y, r, angle, color) {
        c2d.save();
        c2d.translate(x, y);
        c2d.rotate(angle);
        c2d.beginPath();
        c2d.moveTo(r + 11, 0);
        c2d.lineTo(r + 4, -5);
        c2d.lineTo(r + 4, 5);
        c2d.closePath();
        c2d.lineWidth = 3;
        c2d.strokeStyle = 'rgba(8, 6, 18, 0.85)';
        c2d.stroke();
        c2d.fillStyle = color;
        c2d.fill();
        c2d.restore();
    }

    function backdrop(c2d, cam, w, h, look, artId, sky, cx, cy) {
        c2d.fillStyle = sky;
        c2d.fillRect(0, 0, w, h);
        if (!look.art || !look.art.draw) return;
        const mx = w * 0.12;
        const my = h * 0.12;
        const dx = clamp(-(cam.cx - cx) * cam.zoom * 0.3, -mx, mx);
        const dy = clamp(-(cam.cy - cy) * cam.zoom * 0.3, -my, my);
        try {
            look.art.draw(c2d, artId, 0, -mx + dx, -my + dy, w + 2 * mx, h + 2 * my, { fit: 'cover', alpha: 0.45, fallback: 'none' });
        } catch (e) {
            // missing art leaves the plain sky
        }
    }

    function vignette(c2d, w, h) {
        const g = c2d.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.42)');
        c2d.fillStyle = g;
        c2d.fillRect(0, 0, w, h);
    }

    function reach(stats, fuel) {
        const range = stats && Number.isFinite(stats.range) ? stats.range : 0;
        const rate = stats && Number.isFinite(stats.fuelRate) ? stats.fuelRate : 0;
        const have = Number.isFinite(fuel) ? fuel : 0;
        return { range: range, fuelReach: rate > 0 ? have / rate : Infinity };
    }

    function nextHop(world) {
        return ST.course.nextHop(world);
    }

    /** Universe-map units: the stubs carry 0..1000 (or 0..1 in older data), the map always works in 0..1000. */
    function universeScale(stubs) {
        for (let i = 0; i < stubs.length; i++) {
            if (stubs[i].mx > 1.0001 || stubs[i].my > 1.0001) return 1;
        }
        return 1000;
    }

    /**
     * A greedy label placer. block(x, y, w, h) reserves room for an icon; tryPlace(x, y, w, h) remembers a free box
     * inside the chart; place(spots, tw, th) tries candidate anchors [x, baselineY] in order and returns the first
     * that fits as { x, y } (or null; reject(x, y, w, h) may veto a spot), so every label avoids icons, other labels and the chart edge.
     */
    function placer(w, h) {
        const boxes = [];
        function free(x, y, bw, bh) {
            if (x < 2 || y < 2 || x + bw > w - 2 || y + bh > h - 2) return false;
            for (let i = 0; i < boxes.length; i++) {
                const b = boxes[i];
                if (x < b[0] + b[2] && x + bw > b[0] && y < b[1] + b[3] && y + bh > b[1]) return false;
            }
            return true;
        }
        return {
            block: function (x, y, bw, bh) {
                boxes.push([x, y, bw, bh]);
            },
            free: free,
            tryPlace: function (x, y, bw, bh) {
                if (!free(x, y, bw, bh)) return false;
                boxes.push([x, y, bw, bh]);
                return true;
            },
            place: function (spots, tw, th, reject) {
                const hh = th || 14;
                for (let i = 0; i < spots.length; i++) {
                    const sp = spots[i];
                    if (free(sp[0] - 2, sp[1] - hh + 3, tw + 4, hh) && !(reject && reject(sp[0] - 2, sp[1] - hh + 3, tw + 4, hh))) {
                        boxes.push([sp[0] - 2, sp[1] - hh + 3, tw + 4, hh]);
                        return { x: sp[0], y: sp[1] };
                    }
                }
                return null;
            }
        };
    }

    /** True when the rectangle crosses the outline of the circle (cx, cy, radius). */
    function rectCrossesCircle(x, y, w, h, cx, cy, radius) {
        const nx = Math.max(x, Math.min(cx, x + w));
        const ny = Math.max(y, Math.min(cy, y + h));
        const fx = Math.max(Math.abs(cx - x), Math.abs(cx - (x + w)));
        const fy = Math.max(Math.abs(cy - y), Math.abs(cy - (y + h)));
        return Math.hypot(nx - cx, ny - cy) <= radius && Math.hypot(fx, fy) >= radius;
    }

    /** True when the rectangle touches the ring between radius r0 and r1 around (cx, cy). */
    function rectHitsBand(x, y, w, h, cx, cy, r0, r1) {
        const nx = Math.max(x, Math.min(cx, x + w));
        const ny = Math.max(y, Math.min(cy, y + h));
        const fx = Math.max(Math.abs(cx - x), Math.abs(cx - (x + w)));
        const fy = Math.max(Math.abs(cy - y), Math.abs(cy - (y + h)));
        return Math.hypot(nx - cx, ny - cy) <= r1 && Math.hypot(fx, fy) >= r0;
    }

    // ---- galaxy chart backdrop: structured nebula and a fine star field, painted once per galaxy and size ------------------

    const nebCache = new Map();
    const NEB_CACHE_MAX = 4;
    const NEB_STEP = 160;

    function smooth(a, b, v) {
        const t = clamp((v - a) / (b - a), 0, 1);
        return t * t * (3 - 2 * t);
    }

    function noiseTable(rng) {
        const t = new Float32Array(1024);
        for (let i = 0; i < t.length; i++) t[i] = rng.next();
        return t;
    }

    function vnoise(t, x, y) {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const xf = x - xi;
        const yf = y - yi;
        const u = xf * xf * (3 - 2 * xf);
        const v = yf * yf * (3 - 2 * yf);
        const a = t[((xi * 73856093) ^ (yi * 19349663)) & 1023];
        const b = t[(((xi + 1) * 73856093) ^ (yi * 19349663)) & 1023];
        const c = t[((xi * 73856093) ^ ((yi + 1) * 19349663)) & 1023];
        const d = t[(((xi + 1) * 73856093) ^ ((yi + 1) * 19349663)) & 1023];
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }

    function fbm(t, x, y, octaves) {
        let sum = 0;
        let amp = 0.5;
        let norm = 0;
        let fx = x;
        let fy = y;
        for (let o = 0; o < octaves; o++) {
            sum += amp * vnoise(t, fx, fy);
            norm += amp;
            amp *= 0.52;
            const nx = fx * 1.97 + 17.3;
            fy = fy * 1.97 - 9.1;
            fx = nx;
        }
        return sum / norm;
    }

    /** The colours of the chart sky: the shared sky palette when it exists, else derived from the galaxy palette. */
    function skyColors(pal) {
        const sp = ST.skyPalette && typeof ST.skyPalette.of === 'function' ? (function () {
            try {
                return ST.skyPalette.of(pal);
            } catch (e) {
                return null;
            }
        })() : null;
        if (sp && sp.base && sp.cool && sp.warm && sp.third) return sp;
        const C = ST.util.rgb;
        return { base: C(pal.sky), cool: C(pal.a), warm: C(pal.c), third: C(pal.b) };
    }

    function paintNebula(cv, W, H, s, pal, rng, mk) {
        const g2 = cv.getContext('2d');
        const col = skyColors(pal);
        const base = col.base;
        g2.fillStyle = 'rgb(' + Math.round(base[0]) + ',' + Math.round(base[1]) + ',' + Math.round(base[2]) + ')';
        g2.fillRect(0, 0, cv.width, cv.height);
        // the cloud itself is evaluated at half resolution and scaled up; the stars are painted at full resolution afterwards
        const ds = 2;
        const nw = Math.max(8, Math.ceil(W / ds));
        const nh = Math.max(8, Math.ceil(H / ds));
        const small = mk(8, 8);
        const sg = small ? small.getContext('2d') : null;
        if (sg) {
            small.width = nw;
            small.height = nh;
            const img = sg.createImageData(nw, nh);
            const px = img.data;
            const t1 = noiseTable(rng);
            const t2 = noiseTable(rng);
            const t3 = noiseTable(rng);
            const t4 = noiseTable(rng);
            const cell = Math.max(150, Math.max(W, H) / 4.2);
            const ox = rng.next() * 50;
            const oy = rng.next() * 50;
            for (let j = 0; j < nh; j++) {
                for (let i = 0; i < nw; i++) {
                    const x = (i * ds) / cell + ox;
                    const y = (j * ds) / cell + oy;
                    const a = fbm(t1, x, y, 6);
                    const dens = smooth(0.4, 0.74, a);
                    const lane = fbm(t2, x * 1.6 + 9, y * 1.6, 4);
                    const ridge = 1 - Math.abs(lane * 2 - 1);
                    const dark = smooth(0.8, 0.96, ridge) * smooth(0.3, 0.6, a);
                    const tone = smooth(0.35, 0.65, fbm(t3, x * 0.8 + 40, y * 0.8, 3));
                    const hot = smooth(0.58, 0.86, fbm(t4, x * 2.3, y * 2.3, 5)) * dens;
                    const dust = (fbm(t3, x * 6.5, y * 6.5, 3) - 0.5) * 0.35;
                    const body = clamp(dens * (0.62 + dust) * (1 - 0.9 * dark), 0, 1);
                    const k = (j * nw + i) * 4;
                    for (let c = 0; c < 3; c++) {
                        const tint = col.cool[c] + (col.third[c] - col.cool[c]) * tone;
                        const v = base[c] * (1 - body * 0.5) + tint * body * 0.56 + col.warm[c] * hot * hot * 0.5;
                        px[k + c] = clamp(v, 0, 255);
                    }
                    px[k + 3] = 255;
                }
            }
            sg.putImageData(img, 0, 0);
            g2.imageSmoothingEnabled = true;
            g2.imageSmoothingQuality = 'high';
            g2.drawImage(small, 0, 0, cv.width, cv.height);
        }
        // fine crisp stars behind the nodes
        const n = Math.round(W * H / 520);
        const tints = ['#ffffff', '#ffffff', '#cfe0ff', '#ffe6c0', '#ffd0a0'];
        for (let i = 0; i < n; i++) {
            const x = rng.next() * W;
            const y = rng.next() * H;
            const r = rng.next();
            const tint = tints[Math.floor(rng.next() * tints.length)];
            if (r < 0.9) {
                g2.globalAlpha = 0.18 + rng.next() * 0.5;
                g2.fillStyle = tint;
                g2.fillRect(Math.round(x * s), Math.round(y * s), Math.max(1, Math.round(s * 0.75)), Math.max(1, Math.round(s * 0.75)));
            } else if (r < 0.985) {
                g2.globalAlpha = 0.55 + rng.next() * 0.4;
                g2.fillStyle = tint;
                g2.fillRect(Math.round(x * s), Math.round(y * s), Math.round(s * 1.5), Math.round(s * 1.5));
            } else {
                g2.globalAlpha = 0.9;
                g2.fillStyle = tint;
                const cx = Math.round(x * s);
                const cy = Math.round(y * s);
                const q = Math.round(s * 2);
                g2.fillRect(cx, cy, q, q);
                g2.globalAlpha = 0.35;
                g2.fillRect(cx - q * 2, cy + Math.round(q / 2) - 1, q * 5, Math.max(1, Math.round(s * 0.6)));
                g2.fillRect(cx + Math.round(q / 2) - 1, cy - q * 2, Math.max(1, Math.round(s * 0.6)), q * 5);
            }
        }
        g2.globalAlpha = 1;
    }

    /**
     * The galaxy chart's sky: structured nebula with dark lanes in the galaxy's colours and a fine star field, a canvas painted once per
     * galaxy and size and slid slowly with the camera (parallax 0.3). Returns false when it cannot be painted (the caller keeps its flat sky).
     */
    function nebula(c2d, cam, w, h, look, g, pal, cx, cy) {
        if (!look || typeof look.makeCanvas !== 'function' || !pal || !look.world) return false;
        const mx = w * 0.12;
        const my = h * 0.12;
        // sized in steps of NEB_STEP: resizing the frame by a few pixels does not paint the whole cloud again at every pixel of width
        const W = Math.ceil((w + 2 * mx) / NEB_STEP) * NEB_STEP;
        const H = Math.ceil((h + 2 * my) / NEB_STEP) * NEB_STEP;
        const s = Math.min(2, root.devicePixelRatio || 1);
        const key = look.world.seed + '|' + g + '|' + W + 'x' + H + '|' + s + '|' + [pal.a, pal.b, pal.c, pal.sky].join(',') + (ST.skyPalette ? '|sp' : '');
        let hit = nebCache.get(key);
        if (!hit) {
            const cv = look.makeCanvas(Math.round(W * s), Math.round(H * s));
            if (!cv || !cv.getContext || !cv.getContext('2d')) return false;
            try {
                paintNebula(cv, W, H, s, pal, ST.rng.stream(look.world.seed, 'mapnebula', g), look.makeCanvas);
            } catch (e) {
                return false;
            }
            hit = cv;
            if (nebCache.size >= NEB_CACHE_MAX) nebCache.delete(nebCache.keys().next().value);
            nebCache.set(key, hit);
        } else {
            nebCache.delete(key);
            nebCache.set(key, hit);
        }
        const dx = clamp(-(cam.cx - cx) * cam.zoom * 0.3, -mx, mx);
        const dy = clamp(-(cam.cy - cy) * cam.zoom * 0.3, -my, my);
        c2d.drawImage(hit, -mx + dx, -my + dy, W, H);
        return true;
    }

    ST.mapMath = {
        rectHitsBand: rectHitsBand,
        nebula: nebula,
        rectCrossesCircle: rectCrossesCircle,
        fit: fit,
        toScreen: toScreen,
        toWorld: toWorld,
        zoomAt: zoomAt,
        pick: pick,
        ZOOM: ZOOM,
        STAR_PX: STAR_PX,
        STANCE: STANCE,
        securityColor: securityColor,
        economyColor: economyColor,
        priceCell: priceCell,
        withTips: withTips,
        reach: reach,
        nextHop: nextHop,
        clampCenter: clampCenter,
        universeScale: universeScale,
        placer: placer,
        rgba: rgba,
        backdrop: backdrop,
        vignette: vignette,
        outlined: outlined,
        skull: skull,
        fieldMark: fieldMark,
        fieldSpread: fieldSpread,
        lairMark: lairMark, pointer: pointer,
        FIELD_INK: FIELD_INK,
        LAIR_INK: LAIR_INK,
        NO_DATA: NO_DATA
    };
})(typeof window !== 'undefined' ? window : globalThis);
