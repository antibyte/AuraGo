import { DataTexture, SRGBColorSpace } from 'three';
import { markRegion } from './texture-region.js';
import { groundMap } from './verges.js';
import { bounds, FALL, FRAME, FRACTURE } from './erosion.js';

// Share the same texel between precipitation, the surface pass and both
// reflection paths. Keep the two original material bits. The upper six
// encode the highest surviving cover in 40 cm steps. Never modify the
// gameplay map shared with other windows or later matches.
const roofKinds = new Set(['roof', 'loft', 'landing', 'awning']);
export function exposure(world) {
    const { pixels, width, height } = groundMap(world.index);
    const data = pixels.slice(), texture = new DataTexture(data, width, height);
    texture.colorSpace = SRGBColorSpace;
    const decks = world.walls.filter(a => roofKinds.has(a.kind) || (a.kind === 'trim' && a.d === 2.8));
    const scale = width / 120;
    const u = x => Math.ceil((x + 60) * scale - 0.5);
    const v = z => Math.ceil((z + 40) * scale - 0.5);
    let first = 0;
    function refresh(x0, z0, x1, z1) {
        const left = Math.max(0, u(x0)), right = Math.min(width, u(x1));
        const near = Math.max(0, v(z0)), far = Math.min(height, v(z1));
        if (left >= right || near >= far) return;
        for (let z = near; z < far; z++) {
            for (let p = (z * width + left) * 4 + 3; p < (z * width + right) * 4; p += 4) data[p] &= 3;
        }
        function add(x, z, endX, endZ, top) {
            if (x >= x1 || z >= z1 || endX <= x0 || endZ <= z0) return;
            const i = Math.max(left, u(x)), j = Math.min(right, u(endX));
            const last = Math.min(far, v(endZ)), code = Math.min(63, Math.round(top / 0.4)) << 2;
            for (let row = Math.max(near, v(z)); row < last; row++) {
                for (let p = (row * width + i) * 4 + 3; p < (row * width + j) * 4; p += 4)
                    if (code > data[p]) data[p] = code | (data[p] & 3);
            }
        }
        if (world.pass) for (const a of world.pass.stone) add(a.x0, a.z0, a.x1, a.z1, 8);
        for (const a of decks) {
            if (a.gone || a.parent?.gone) continue;
            for (const b of a.solids || [bounds(a)]) add(b[0], b[2], b[3], b[5], b[4]);
        }
        markRegion(texture, left, near, 0, right, far, 1);
    }
    refresh(-60, -40, 60, 40);
    function sync() {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (; first < world.cuts.length; first++) {
            const c = world.cuts[first];
            if (c[7] !== FRAME && c[7] !== FALL && c[7] !== FRACTURE &&
                !((c[7] === 2 || c[7] === 0) && decks.includes(world.walls[c[6]]))) continue;
            x0 = Math.min(x0, c[0]);
            z0 = Math.min(z0, c[2]);
            x1 = Math.max(x1, c[3]);
            z1 = Math.max(z1, c[5]);
        }
        if (x1 > x0) refresh(x0, z0, x1, z1);
    }
    function ceiling(x, z) {
        if (x < -60 || x >= 60 || z < -40 || z >= 40) return 0;
        const i = Math.floor((x + 60) * scale), j = Math.floor((z + 40) * scale);
        return (data[(j * width + i) * 4 + 3] >> 2) * 0.4;
    }
    return { texture, sync, ceiling };
}
