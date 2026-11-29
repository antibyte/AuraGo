/* StarTrader map-math: pure camera maths, picking, overlay colours, price cells and jump reach of the star map. DOM-free. */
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

    /** Cheapest buy or best sell price the player knows in a system, as a colour cell. */
    function priceCell(world, g, s, commodityId, side) {
        if (!world || !ST.galaxy) return null;
        const system = ST.galaxy.system(world.seed, g, s);
        const known = world.known && world.known[g];
        const good = ST.goods && ST.goods.get(commodityId);
        if (!system || !known || !known.prices || !good || !(good.base > 0)) return null;
        const field = side === 'sell' ? 'sell' : 'buy';
        const docks = ST.galaxy.dockables(system);
        let best = null;
        for (let i = 0; i < docks.length; i++) {
            const entry = known.prices[docks[i].id];
            const table = entry && entry[field];
            const price = table ? table[commodityId] : undefined;
            if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue;
            const better = !best || (field === 'buy' ? price < best.price : price > best.price) ||
                (price === best.price && entry.day > best.day);
            if (better) best = { price: price, day: entry.day, dockId: docks[i].id };
        }
        if (!best) return null;
        const ratio = best.price / good.base;
        let u = clamp(ST.util.invLerp(0.6, 1.6, ratio), 0, 1);
        if (field === 'sell') u = 1 - u;
        const age = Math.max(0, world.day - best.day);
        return {
            price: best.price, day: best.day, dockId: best.dockId, ratio: ratio,
            color: ST.util.mixHex(PRICE_GOOD, PRICE_BAD, u), alpha: clamp(1 - age / 60, 0.35, 1)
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

    ST.mapMath = {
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
        reach: reach,
        nextHop: nextHop,
        clampCenter: clampCenter,
        universeScale: universeScale,
        placer: placer,
        rgba: rgba,
        backdrop: backdrop,
        vignette: vignette,
        outlined: outlined,
        NO_DATA: NO_DATA
    };
})(typeof window !== 'undefined' ? window : globalThis);
