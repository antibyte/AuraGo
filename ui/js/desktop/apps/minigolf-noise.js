import * as THREE from 'three';

// One tileable noise field for the water, the shore foam and the flames, sampled
// with mipmaps so that fine detail fades out in the distance instead of shimmering.
//   r, g  slope of a soft wave field (0.5 is level)
//   b     the wave height itself, 0..1
//   a     distance to the nearest cell wall of a cellular field (0 on the wall)
export const NOISE_SIZE = 256;
const WAVE_OCTAVES = [[4, .55], [8, .28], [16, .13], [32, .04]];
const CELLS = 7;

function hash(x, y, salt) {
    let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Gradient noise on a wrapping lattice of `period` cells.
function gradientNoise(x, y, period, salt) {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const dot = (ix, iy, dx, dy) => {
        const a = hash((x0 + ix) % period, (y0 + iy) % period, salt) * Math.PI * 2;
        return Math.cos(a) * dx + Math.sin(a) * dy;
    };
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const top = dot(0, 0, fx, fy) * (1 - u) + dot(1, 0, fx - 1, fy) * u;
    const bottom = dot(0, 1, fx, fy - 1) * (1 - u) + dot(1, 1, fx - 1, fy - 1) * u;
    return top * (1 - v) + bottom * v;
}

function cellWall(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    let first = 9, second = 9;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const ix = cx + ox, iy = cy + oy, wx = (ix + CELLS) % CELLS, wy = (iy + CELLS) % CELLS;
        const d = Math.hypot(ix + .15 + .7 * hash(wx, wy, 7) - x, iy + .15 + .7 * hash(wx, wy, 11) - y);
        if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    return Math.min(1, second - first);
}

let cached = null;
function pixels() {
    if (cached) return cached;
    const n = NOISE_SIZE, height = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let h = 0;
        for (let o = 0; o < WAVE_OCTAVES.length; o++) {
            const [period, gain] = WAVE_OCTAVES[o];
            h += gain * gradientNoise(x / n * period, y / n * period, period, o + 1);
        }
        height[y * n + x] = h;
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        const dx = height[y * n + (x + 1) % n] - height[y * n + (x + n - 1) % n];
        const dy = height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x];
        const byte = value => Math.max(0, Math.min(255, Math.round(value * 255)));
        data[i] = byte(.5 + dx * 5.5);
        data[i + 1] = byte(.5 + dy * 5.5);
        data[i + 2] = byte(.5 + height[y * n + x] * 1.25);
        data[i + 3] = byte(cellWall(x / n * CELLS, y / n * CELLS));
    }
    return cached = data;
}

// The pixels are computed once; every caller owns and disposes its texture.
export function createNoiseTexture() {
    const texture = new THREE.DataTexture(pixels(), NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
}
