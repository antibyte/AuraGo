// The lamps of the ray-traced Ultra level: gathers the lamps of the map, lit
// fittings and the lights of the scene, keeps the most important ones and marks
// them in the light tiles. ray-scene.js owns the buffers and the boxes.

const FITTING_REACH = 40;
const linear = hex => [16, 8, 0].map(s => {
    const c = ((hex >> s) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

// 'maskAt' is the byte offset of the light tiles in gpu.cells.
export function rayLamps(device, layout, gpu, maskAt) {
    const LAMPS = layout.lights;
    const candidates = new Float32Array(512 * 8), order = new Float32Array(512);
    const lightData = new Float32Array(LAMPS * 8), taken = new Uint8Array(512), chosen = new Uint16Array(LAMPS);
    const tiles = layout.tiles, TILE_LAYERS = tiles.layers.length + 1;
    const masks = new Uint32Array(tiles.across[0] * tiles.across[1] * TILE_LAYERS * 4);
    const fittings = [], clusters = [], joined = new Map(), glowing = new Set(), wired = [], noted = new Set();
    let glowDirty = false, lightCount = 0, lampCount = 0;
    let boxData, boxWords, eyeX = 0, eyeY = 0, eyeZ = 0;
    // Warm stone multiplies a lamp's hue with every bounce: the rays' lamps are
    // paler than the ones the raster levels draw.
    const street = [1, 0.6, 0.3], flame = [1, 0.5, 0.2], tube = linear(0x9bdffc);
    const PALE = [0xffaf58, 0xffaf4f, 0xffae51], tint = [0, 0, 0];
    const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // A warm colour a quarter of the way to white, as bright as before.
    function paler(r, g, b) {
        const white = r > b ? Math.max(r, g) * 0.25 : 0, keep = white ? 0.75 : 1;
        tint[0] = r * keep + white;
        tint[1] = g * keep + white;
        tint[2] = b * keep + white;
        const scale = white ? luminance(r, g, b) / luminance(tint[0], tint[1], tint[2]) : 1;
        tint[0] *= scale;
        tint[1] *= scale;
        tint[2] *= scale;
        return tint;
    }
    // Sources between 0.11 and 0.8 have a housing that rays can hit. All others
    // are flames and flashes, which mirrors draw as a sphere of this radius.
    function lamp(x, y, z, reach, r, g, b, radius, priority) {
        if (lampCount === 512) return;
        const k = lampCount * 8;
        candidates[k] = x;
        candidates[k + 1] = y;
        candidates[k + 2] = z;
        candidates[k + 3] = reach;
        candidates[k + 4] = r;
        candidates[k + 5] = g;
        candidates[k + 6] = b;
        candidates[k + 7] = radius;
        order[lampCount++] = priority;
    }
    // Lit fittings the game gives no lamp of its own: desk and ceiling lamps,
    // lanterns, strips in doorways. They are the small solid boxes that glow
    // brightly, away from every lamp. Neighbours share a light, placed and sized
    // by those still there. Who belongs to whom is decided once, so that losing
    // one box never regroups, moves or brightens another light. A broken fitting
    // is cut from the grid and an unpowered one darkened: both drop out.
    function gatherFittings() {
        fittings.length = 0;
        for (const cluster of clusters) cluster.area = cluster.x = cluster.y = cluster.z = cluster.r = cluster.g = cluster.b = cluster.size = 0;
        for (const id of glowing) {
            const k = id * 8, w = boxData[k + 4] - boxData[k], h = boxData[k + 5] - boxData[k + 1], d = boxData[k + 6] - boxData[k + 2];
            const size = Math.max(w, h, d), face = 2 * (w * h + h * d + d * w);
            // Flecks, flat markers and long glazing are no lamps.
            if (face < 0.15 || size > 1.3 || Math.min(w, h, d) < 0.05) continue;
            const word = boxWords[k + 3], glow = boxData[k + 7];
            const red = 2 * ((word & 255) / 255) ** 2, green = 2 * ((word >>> 8 & 255) / 255) ** 2;
            const blue = 2 * ((word >>> 16 & 255) / 255) ** 2;
            if (luminance(red, green, blue) * glow < 1) continue;
            const x = boxData[k] + w / 2, y = boxData[k + 1] + h / 2, z = boxData[k + 2] + d / 2;
            let lamped = false;
            for (let i = 0; i < wired.length && !lamped; i += 3)
                lamped = (wired[i] - x) ** 2 + (wired[i + 1] - y) ** 2 + (wired[i + 2] - z) ** 2 < 1.44;
            if (lamped) continue;
            const key = x.toFixed(2) + ',' + y.toFixed(2) + ',' + z.toFixed(2);
            let cluster = joined.get(key);
            if (!cluster) {
                cluster = clusters.find(c => (c.cx - x) ** 2 + (c.cy - y) ** 2 + (c.cz - z) ** 2 < 2.56);
                if (!cluster) clusters.push(cluster = { cx: x, cy: y, cz: z, area: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, size: 0 });
                joined.set(key, cluster);
            }
            const most = Math.max(red, green, blue);
            cluster.area += face;
            cluster.x += x * face;
            cluster.y += y * face;
            cluster.z += z * face;
            cluster.r += red / most * face;
            cluster.g += green / most * face;
            cluster.b += blue / most * face;
            cluster.size = Math.max(cluster.size, size);
        }
        for (const c of clusters) {
            if (!c.area) continue;
            const colour = paler(c.r / c.area, c.g / c.area, c.b / c.area);
            fittings.push({ x: c.x / c.area, y: c.y / c.area, z: c.z / c.area, r: colour[0], g: colour[1], b: colour[2],
                area: c.area, size: c.size });
        }
    }
    // Every place the game has ever had a lamp: its glass stays without a light
    // of its own, also after the lamp is gone.
    function noteLamps(world) {
        let grown = false;
        for (const list of [world.lights, world.tunnelLamps]) for (const p of list ?? []) {
            if (noted.has(p)) continue;
            noted.add(p);
            wired.push(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]);
            grown = true;
        }
        return grown;
    }

    // 'data' and 'words' are the static boxes, eight to a box.
    function collect(lamps, world, eye, data, words) {
        boxData = data;
        boxWords = words;
        eyeX = eye.x;
        eyeY = eye.y;
        eyeZ = eye.z;
        lampCount = 0;
        const night = world?.index === 0 || world?.index === 4;
        const power = (night ? 24 : 9.3) * 0.38;
        for (const p of world?.lights ?? []) {
            const x = p.x ?? p[0], y = p.y ?? p[1], z = p.z ?? p[2];
            const d = Math.hypot(x - eyeX, y - eyeY, z - eyeZ);
            if (d < 60) lamp(x, y, z, 12, street[0] * power, street[1] * power, street[2] * power, 0.16, d);
        }
        const tunnel = world?.tunnelLamps;
        if (tunnel) {
            const crypt = world.tunnel?.ports?.[0]?.well, colour = crypt ? flame : tube;
            for (const p of tunnel) {
                const d = Math.hypot(p.x - eyeX, p.y - eyeY, p.z - eyeZ);
                if (d < 40) lamp(p.x, p.y, p.z, 10, colour[0] * 3.6, colour[1] * 3.6, colour[2] * 3.6,
                    crypt ? 0.1 : 0.12, d);
            }
        }
        if (world) {
            if (noteLamps(world) || glowDirty) gatherFittings();
            glowDirty = false;
            for (const f of fittings) {
                const d = Math.hypot(f.x - eyeX, f.y - eyeY, f.z - eyeZ);
                if (d >= FITTING_REACH) continue;
                // Fade out towards the reach: no light may pop as the eye moves.
                const root = Math.sqrt(f.area), strength = Math.min(2.6, 3 * root) * (night ? 1.5 : 1) *
                    Math.min(1, (FITTING_REACH - d) / 8);
                lamp(f.x, f.y, f.z, Math.min(8, 3.5 + 5 * root), f.r * strength, f.g * strength, f.b * strength,
                    Math.max(0.12, Math.min(0.5, f.size / 2)), d * 1.25);
            }
        }
        const fixed = lampCount;
        for (const source of lamps ?? []) {
            if (!(source.intensity > 0.001) || !source.visible) continue;
            const m = source.matrixWorld.elements, x = m[12], y = m[13], z = m[14];
            // The classic path places its four point lights on the nearest
            // lamps, which are in the list already.
            let twin = false;
            for (let i = 0; i < fixed && !twin; i++) {
                const k = i * 8;
                twin = Math.abs(candidates[k] - x) < 0.05 && Math.abs(candidates[k + 1] - y) < 0.05 &&
                    Math.abs(candidates[k + 2] - z) < 0.05;
            }
            if (twin) continue;
            const blast = !!source.userData.blast, reach = source.distance || 9;
            const d = Math.hypot(x - eyeX, y - eyeY, z - eyeZ);
            if (d > 60 + reach) continue;
            const scale = source.intensity * (blast ? 0.61 : 0.38), c = source.color;
            // Fire and muzzle flashes keep their colour, the warm lamps do not.
            const shade = !blast && PALE.includes(c.getHex()) ? paler(c.r, c.g, c.b) : null;
            lamp(x, y, z, reach, (shade ? shade[0] : c.r) * scale, (shade ? shade[1] : c.g) * scale,
                (shade ? shade[2] : c.b) * scale,
                blast ? 0.9 : reach < 4 ? 0.05 : 0.3, blast ? -1 : d * 0.5);
        }
        lightCount = Math.min(LAMPS, lampCount);
        taken.fill(0, 0, lampCount);
        let full = Infinity;
        for (let n = 0; n < lightCount; n++) {
            let best = -1;
            if (lampCount <= LAMPS) best = n;
            else for (let i = 0; i < lampCount; i++)
                if (!taken[i] && (best < 0 || order[i] < order[best])) best = i;
            taken[best] = 1;
            for (let j = 0; j < 8; j++) lightData[n * 8 + j] = candidates[best * 8 + j];
            chosen[n] = best;
        }
        // With more lights than places, those next in line to drop out are dim
        // already.
        if (lampCount > LAMPS) {
            for (let i = 0; i < lampCount; i++) if (!taken[i] && order[i] < full) full = order[i];
            for (let n = 0; n < lightCount; n++) {
                const keep = Math.min(1, Math.max(0, (full - order[chosen[n]]) / 6));
                for (let j = 4; j < 7; j++) lightData[n * 8 + j] *= keep;
            }
        }
        if (lightCount) device.queue.writeBuffer(gpu.lights, 0, lightData, 0, lightCount * 8);
        maskLights();
    }

    // Mark each light in the tiles its range reaches into.
    function maskLights() {
        masks.fill(0);
        const [across, deep] = tiles.across, span = tiles.span;
        const left = layout.origin[0], front = layout.origin[2];
        const tile = (value, most) => Math.max(0, Math.min(most - 1, Math.floor(value / span)));
        for (let n = 0; n < lightCount; n++) {
            const k = n * 8, x = lightData[k], y = lightData[k + 1], z = lightData[k + 2];
            // A little more than the range: the shader rounds in single precision.
            const reach = lightData[k + 3] + 0.05;
            for (let layer = 0; layer < TILE_LAYERS; layer++) {
                const dy = Math.max(0, (layer ? tiles.layers[layer - 1] : -Infinity) - y,
                    y - (layer < tiles.layers.length ? tiles.layers[layer] : Infinity));
                if (dy >= reach) continue;
                const flat = Math.sqrt(reach * reach - dy * dy);
                for (let j = tile(z - flat - front, deep); j <= tile(z + flat - front, deep); j++) {
                    const dz = Math.max(0, front + j * span - z, z - front - (j + 1) * span);
                    for (let i = tile(x - flat - left, across); i <= tile(x + flat - left, across); i++) {
                        const dx = Math.max(0, left + i * span - x, x - left - (i + 1) * span);
                        if (dx * dx + dz * dz >= flat * flat) continue;
                        masks[4 * (i + across * (j + deep * layer)) + (n >> 5)] |= 1 << (n & 31);
                    }
                }
            }
        }
        device.queue.writeBuffer(gpu.cells, maskAt, masks);
    }

    return {
        maskWords: masks.length,
        collect,
        reset() {
            clusters.length = fittings.length = wired.length = 0;
            joined.clear();
            glowing.clear();
            noted.clear();
            glowDirty = true;
        },
        // A static box that glows may be a fitting; one that is gone or dark is none.
        glows(id, on) {
            if (on) glowing.add(id);
            else if (!glowing.delete(id)) return;
            glowDirty = true;
        },
        get count() { return lightCount; },
    };
}
