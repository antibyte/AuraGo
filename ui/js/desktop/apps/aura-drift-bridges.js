/* Aura Drift - bridges: the spanning structures that cross the road (pure part, node tested).
 *
 * AD.bridgeProps(track, fs, taken, spider) -> furniture placements of the biome's bridge, each over a
 *   straight, level piece of road whose piers stand on firm ground beside the asphalt, clear of
 *   arches, ramps, crossings, the spider's loop (spider is its arc length or null) and every other
 *   piece of furniture. Pure scenery: cars drive under the deck and nothing collides with it.
 * AD.bridgeSink(track, biomeId, p, nearCell, farCell) -> grounding offset (<= 0) that puts the
 *   piers and every extra foot on the rendered terrain while the deck stays above the cameras.
 *
 * Frame of the models: the road runs along X, the span along Z, HALF is the distance from the
 * centre to the inner pier face and CLEAR the underside of the deck, both in model metres. The
 * runtime scales Z by (halfWidth + MARGIN) / HALF and never scales Y, so the pier faces stand
 * MARGIN metres outside the asphalt.
 *
 * Never call AD.spiderSpot, AD.zombieSpot or AD.landmarkPlacements from here: they read
 * AD.furnitureProps, which calls this function. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const HALF = 15.5, PIER = 5.0, END = HALF + PIER, CLEAR = 13.5, MARGIN = 3.5, EMBED = 0.12;
    /* The road surface lies 0.4 m above the verge the model stands on, the highest camera drives
       at 10.5 m and the deck has to keep 12 m: the piers may sink at most FOOT_DROP + EMBED. */
    const FOOT_DROP = 0.75, DECK_MIN = 12.0;
    const BRIDGES = {
        alpine: 'alpine_bridge', desert: 'aqueduct', harbour: 'harbour_bridge', salt: 'salt_conveyor',
        forest: 'forest_bridge', industry: 'pipe_bridge', glacier: 'glacier_bridge', metro: 'metro_viaduct'
    };
    /* Model metres from the centre to every foot that touches the ground. */
    const FEET = {
        salt_conveyor: [HALF + PIER / 2, END + 2.7, END + 6.1],
        pipe_bridge: [HALF + PIER / 2, END + 3.2]
    };
    const PIER_FOOT = HALF + PIER / 2;
    const WANTED = [0.34, 0.7], SCAN = 600;

    function wrapDist(a, b, length) { const d = Math.abs(a - b) % length; return Math.min(d, length - d); }
    function feetOf(name) { return FEET[name] || [PIER_FOOT]; }

    /* The placement for arc length s, or null when no bridge fits there. */
    function fit(track, fs, taken, name, s, spider, keep) {
        const biomeId = track.biomeId, length = track.length;
        if (wrapDist(s, 0, length) < 150) return null;                    /* start line, gantry, grandstands */
        if (keep && wrapDist(s, spider, length) < keep) return null;       /* the spider walks its loop here */
        const p = AD.pointAt(track, s), sz = (p.halfWidth + MARGIN) / HALF;
        for (let d = -40; d <= 40; d += 10) {
            const q = AD.pointAt(track, s + d);
            if (track.curvature[AD.sampleTrack(track, q.x, q.y).index] > 0.006) return null;
            if (track.maxZ && AD.roadProfileAt) {
                const prof = AD.roadProfileAt(track, s + d);
                if (Math.abs(prof.slope) > 0.05 || Math.abs(prof.curveZ) > 0.003) return null;
            }
        }
        if (fs) {
            if (fs.ramps.some(r => wrapDist(r.s, s, length) < 60)) return null;          /* a jump under the deck */
            if (fs.crossings.some(c => wrapDist(c.s, s, length) < 40)) return null;
            if (fs.pads.some(b => wrapDist(b.s, s, length) < 30)) return null;
            if (fs.destructibles.some(d => wrapDist(d.s, s, length) < 20)) return null;
        }
        for (const f of taken) {
            if (f.bridge && wrapDist(f.s, s, length) < 280) return null;
            if (f.special && wrapDist(f.s, s, length) < 34) return null;    /* gantry and sector arches span the road too */
        }
        const gy = AD.groundHeight(track, biomeId, p.x, p.y);
        const waterY = biomeId === 'harbour' && typeof AD.HARBOUR_WATER_Y === 'number' ? AD.HARBOUR_WATER_Y : null;
        for (const side of [-1, 1]) {
            for (const z of feetOf(name)) {
                const d = side * z * sz, fx = p.x + p.nx * d, fy = p.y + p.ny * d;
                /* The piers keep a wide berth, the extra feet of the conveyor and the pipe bridge a small one. */
                if (taken.some(f => Math.hypot(f.x - fx, f.y - fy) < f.r + (z === PIER_FOOT ? 6 : 3))) return null;
                const h = AD.terrainMeshHeight(track, biomeId, fx, fy, 8);
                if (!(h >= gy - FOOT_DROP && h <= gy + 4)) return null;
                /* The harbour: the outer foot stands on the quay apron, so it has to stay above the water line. */
                if (waterY !== null && h < waterY + 0.8) return null;
            }
        }
        return {
            kind: 'furniture', name: name, biome: biomeId, bridge: true, s: s, side: 0, x: p.x, y: p.y,
            yaw: Math.atan2(p.ty, -p.tx), sx: 1, sy: 1, sz: sz, tint: 0.5, r: Math.max(5, (END + 1.5) * sz), h: 18,
            reach: 1, furniture: true, tags: 'hero'
        };
    }

    AD.bridgeProps = function (track, fs, taken, spider) {
        const name = BRIDGES[track.biomeId];
        if (!name || typeof AD.pointAt !== 'function' || typeof AD.groundHeight !== 'function' || typeof AD.terrainMeshHeight !== 'function') return [];
        const length = track.length, out = [], others = taken || [];
        /* The spider's loop reaches Lh + o along the road; a bridge keeps the margin the furniture keeps. */
        const loop = spider !== null && spider !== undefined && typeof AD.spiderLoop === 'function' ? AD.spiderLoop(track, spider) : null;
        const keep = loop ? loop.Lh + loop.o + 12 : 0;
        const place = s => {
            const hit = fit(track, fs, others.concat(out), name, ((s % length) + length) % length, spider, keep);
            if (hit) out.push(hit);
            return !!hit;
        };
        for (const frac of WANTED) {
            const base = length * frac;
            let done = false;
            for (let k = 0; k <= SCAN && !done; k += 10) done = place(base + k) || (k ? place(base - k) : false);
        }
        /* A track whose targets are all blocked still gets one bridge if any stretch fits. */
        if (!out.length) for (let s = 160; s < length - 160; s += 20) if (place(s)) break;
        return out;
    };

    /* Downward offset so the centre, the footprint ring and every pier foot touch the rendered
       terrain; the placement rule keeps the feet within FOOT_DROP, so the sink stays small. */
    AD.bridgeSink = function (track, biomeId, p, nearCell, farCell) {
        if (typeof AD.terrainMeshHeight !== 'function') return 0;
        const nc = nearCell || 8, gy = p.gy !== undefined ? p.gy : AD.propGroundAt(track, biomeId, p.x, p.y);
        const smp = AD.pointAt(track, p.s || 0), sz = p.sz || 1, footR = Math.min(Math.max((p.r || 2) * 0.65, 0.8), 7.5);
        const at = (x, y) => AD.terrainMeshHeight(track, biomeId, x, y, nc);
        let low = Math.min(gy, at(p.x, p.y));
        for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2;
            low = Math.min(low, at(p.x + Math.cos(a) * footR, p.y + Math.sin(a) * footR));
        }
        for (const z of feetOf(p.name)) for (const side of [-1, 1]) {
            const d = side * z * sz;
            low = Math.min(low, at(p.x + smp.nx * d, p.y + smp.ny * d));
        }
        return Math.min(0, low - gy) - EMBED;
    };

    AD.BRIDGE = { HALF: HALF, PIER: PIER, END: END, CLEAR: CLEAR, MARGIN: MARGIN, FOOT_DROP: FOOT_DROP, DECK_MIN: DECK_MIN, EMBED: EMBED, names: BRIDGES, feet: FEET };
})();
