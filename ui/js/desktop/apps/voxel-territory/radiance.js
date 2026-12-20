import * as T from 'three';
import { markRegion } from './texture-region.js';
import { FRAME, FALL, HILL, LADDER, visibleCut } from './erosion.js';

// One radiance sample per 2x2x2 light cells, in world X/Z/Y order.
// Mipmaps filter premultiplied surface colour and coverage for wide cones.
const W = 192,
    H = 128,
    D = 33,
    N = W * H,
    P = 1.5;
const GLOW = 0x2000000;

export function bounceGrid() {
    const surfaces = new Uint32Array(N * D);
    function paint(x, y, z, w, h, d, color, shade = 1, glow = false) {
        if (y + h / 2 < 0.19 || (glow ? Math.max(w * h, d * h, w * d) < 0.054 : Math.max(w, h, d) < 0.31)) return;
        // Thin windows on cell boundaries must still contribute light.
        const inset = glow ? 0 : 0.07;
        const x0 = Math.max(0, Math.floor((x - w / 2) * P + W / 2 + inset)),
            x1 = Math.min(W, Math.ceil((x + w / 2) * P + W / 2 - inset)),
            z0 = Math.max(0, Math.floor((z - d / 2) * P + H / 2 + inset)),
            z1 = Math.min(H, Math.ceil((z + d / 2) * P + H / 2 - inset)),
            y0 = Math.max(0, Math.floor((y - h / 2) * P + inset)),
            y1 = Math.min(D, Math.ceil((y + h / 2) * P - inset));
        const stamp = (glow ? GLOW : 0x1000000) | color | (Math.min(31, Math.round(shade * 16)) << 26);
        for (let a = y0; a < y1; a++)
            for (let b = z0; b < z1; b++) {
                const row = a * N + b * W;
                for (let u = row + x0; u < row + x1; u++) {
                    // Frames and shutters often occupy the same cell as a pane.
                    if (glow || !(surfaces[u] & GLOW)) surfaces[u] = stamp;
                }
            }
    }

    function bake(fine, night) {
        const data = new Uint8Array(4 * N * D);
        const row = W * 2,
            plane = N * 4;
        // Sample incoming sky and sun just beyond the six faces. Interior
        // samples would be black because masonry blocks direct illumination.
        const offsets = [-2, 3, -2 * row, 3 * row, 3 * plane, -plane];
        for (let y = 0; y < D; y++)
            for (let z = 1; z < H - 1; z++)
                for (let x = 1; x < W - 1; x++) {
                    const i = y * N + z * W + x,
                        stamp = surfaces[i];
                    if (!stamp) continue;
                    const source = (y * plane + z * row + x) * 2;
                    let sun = 0,
                        sky = 0;
                    for (const offset of offsets) {
                        const f = 2 * (source + offset);
                        if (f < 0 || f >= fine.length) continue;
                        sun = Math.max(sun, fine[f]);
                        sky = Math.max(sky, fine[f + 1]);
                    }
                    const emission = stamp & GLOW;
                    const tint = Math.sqrt((stamp >>> 26) / 16);
                    const ambient = Math.sqrt(0.022 + (sky * (night ? 0.12 : 0.31)) / 255);
                    const direct = (sun * (night ? 0.105 : 0.41)) / 255;
                    // Square-root encoding preserves dim coloured light in RGBA8.
                    const gain = (emission ? 0.87 : (ambient + direct) * 0.55) * tint;
                    const j = i * 4;
                    data[j] = Math.min(255, ((stamp >> 16) & 255) * gain * (emission ? 1 : night ? 0.76 : 1));
                    data[j + 1] = Math.min(255, ((stamp >> 8) & 255) * gain * (emission ? 0.86 : night ? 0.92 : 0.95));
                    data[j + 2] = Math.min(255, (stamp & 255) * gain * (emission ? 0.68 : night ? 1.18 : 0.87));
                    data[j + 3] = 255;
                }
        const texture = new T.Data3DTexture(data, W, H, D);
        texture.generateMipmaps = true;
        texture.minFilter = T.LinearMipmapLinearFilter;
        texture.magFilter = T.LinearFilter;
        texture.needsUpdate = true;
        return texture;
    }
    return { paint, bake };
}

// A lamp can share a grid cell with a wall or a nearby window. Only
// neutralise matching emission and keep the solid coverage for ray tests.
export function extinguishBounce(texture, box) {
    const data = texture.image.data;
    const gain = 0.87 * Math.sqrt(Math.min(31, Math.round(box[7] * 16)) / 16);
    const color = box[6];
    const r = Math.min(255, ((color >> 16) & 255) * gain) | 0;
    const g = Math.min(255, ((color >> 8) & 255) * gain * 0.86) | 0;
    const b = Math.min(255, (color & 255) * gain * 0.68) | 0;
    const x0 = Math.max(0, Math.floor(box[0] * P + W / 2)), x1 = Math.min(W, Math.ceil(box[3] * P + W / 2));
    const y0 = Math.max(0, Math.floor(box[1] * P)), y1 = Math.min(D, Math.ceil(box[4] * P));
    const z0 = Math.max(0, Math.floor(box[2] * P + H / 2)), z1 = Math.min(H, Math.ceil(box[5] * P + H / 2));
    let dirty = false;
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
        const k = 4 * (y * N + z * W + x);
        if (data[k] !== r || data[k + 1] !== g || data[k + 2] !== b) continue;
        data.fill(0, k, k + 3);
        dirty = true;
    }
    if (dirty) markRegion(texture, x0, z0, y0, x1, z1, y1);
}

// Clear windows and breaches once per log update. A small chip or a
// surface crack leaves the enclosing voxel intact. Replays use this path too.
export function cutBounce(texture, cuts, first, world) {
    const data = texture.image.data;
    for (let i = first; i < cuts.length; i++) {
        const c = visibleCut(world, cuts[i]);
        if (c[7] !== 1 && c[7] !== 2 && c[7] !== FALL && c[7] !== FRAME && c[7] !== LADDER && c[7] !== HILL) continue;
        // Emissive panes stamp every cell they overlap in paint(), including
        // the edges. Keep centre sampling for thin masonry cuts and their trim.
        const low = c[7] === 1 ? Math.floor : Math.round;
        const high = c[7] === 1 ? Math.ceil : Math.round;
        const x0 = Math.max(0, low(c[0] * P + W / 2)),
            x1 = Math.min(W, high(c[3] * P + W / 2));
        const y0 = Math.max(0, low(c[1] * P)),
            y1 = Math.min(D, high(c[4] * P));
        const z0 = Math.max(0, low(c[2] * P + H / 2)),
            z1 = Math.min(H, high(c[5] * P + H / 2));
        let dirty = false;
        for (let y = y0; y < y1; y++)
            for (let z = z0; z < z1; z++)
                for (let x = x0; x < x1; x++) {
                    const k = 4 * (y * N + z * W + x);
                    if (!data[k + 3]) continue;
                    data.fill(0, k, k + 4);
                    dirty = true;
                }
        if (dirty) markRegion(texture, x0, z0, y0, x1, z1, y1);
    }
}
