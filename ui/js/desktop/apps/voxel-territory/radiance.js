import * as T from 'three';
import { FALL, LADDER } from './erosion.js';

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

// Clear windows and breaches once per log update. A small chip or a
// surface crack leaves the enclosing voxel intact. Replays use this path too.
export function cutBounce(texture, cuts, first) {
    const data = texture.image.data;
    let dirty = false;
    for (let i = first; i < cuts.length; i++) {
        const c = cuts[i];
        if (c[7] !== 1 && c[7] !== 2 && c[7] !== FALL && c[7] !== LADDER) continue;
        // Breaches arrive in thin horizontal slices. Select the centres
        // within the opening so surviving trim keeps its indirect light.
        const pad = c[7] === 1 ? 0.12 : 0;
        const x0 = Math.max(0, Math.round(c[0] * P + W / 2 - pad)),
            x1 = Math.min(W, Math.round(c[3] * P + W / 2 + pad));
        const y0 = Math.max(0, Math.round(c[1] * P - pad)),
            y1 = Math.min(D, Math.round(c[4] * P + pad));
        const z0 = Math.max(0, Math.round(c[2] * P + H / 2 - pad)),
            z1 = Math.min(H, Math.round(c[5] * P + H / 2 + pad));
        for (let y = y0; y < y1; y++)
            for (let z = z0; z < z1; z++)
                for (let x = x0; x < x1; x++) {
                    const k = 4 * (y * N + z * W + x);
                    if (!data[k + 3]) continue;
                    data.fill(0, k, k + 4);
                    dirty = true;
                }
    }
    if (dirty) texture.needsUpdate = true;
}
